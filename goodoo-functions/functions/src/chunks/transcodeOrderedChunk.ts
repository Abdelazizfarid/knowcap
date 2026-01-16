import { onMessagePublished } from "firebase-functions/v2/pubsub";
import { logger } from "firebase-functions/v2";
import {
  getFirestoreInstance,
  getStorageInstance,
} from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { PubSub } from "@google-cloud/pubsub";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";
import ffmpeg from "fluent-ffmpeg";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";

// Set the path for the ffmpeg binary
ffmpeg.setFfmpegPath(ffmpegInstaller.path);

const pubSubClient = new PubSub();

// This function is the FIRST step in the pipeline.
const TRANSCODING_TOPIC = "chunk-transcoding-queue";
// This is the NEXT topic in the pipeline.
const ANALYSIS_TOPIC = "chunk-analysis-queue";

export const transcodeOrderedChunk = onMessagePublished(
  {
    topic: TRANSCODING_TOPIC,
    timeoutSeconds: 540,
    memory: "1GiB",
    cpu: 2,
    concurrency: 1, // Process one chunk at a time to manage resources
    retry: true, // Enable infrastructure retries
  },
  async (event) => {
    const message = event.data.message;
    const { recordingId, chunkId } = JSON.parse(
      Buffer.from(message.data, "base64").toString("utf8"),
    );

    if (!recordingId || !chunkId) {
      logger.error("Invalid Pub/Sub message: missing recordingId or chunkId", {
        message,
      });
      return; // Acknowledge to prevent retries on malformed data
    }

    const db = getFirestoreInstance();
    const bucket = getStorageInstance().bucket();
    const chunkRef = db.collection("Recordings").doc(recordingId).collection(
      "Chunks",
    ).doc(chunkId);
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), `transcode-${chunkId}-`),
    );

    try {
      const chunkSnapshot = await chunkRef.get();
      if (!chunkSnapshot.exists) {
        throw new Error(`Chunk document ${chunkId} not found.`);
      }
      const chunkData = chunkSnapshot.data();
      if (!chunkData || !chunkData.filePath) {
        throw new Error(`Chunk data or filePath is missing for ${chunkId}.`);
      }

      // 1. Download original chunk
      const originalFilePath = chunkData.filePath;
      const localOriginalPath = path.join(
        tempDir,
        path.basename(originalFilePath),
      );
      await bucket.file(originalFilePath).download({
        destination: localOriginalPath,
      });
      logger.info(
        `[${chunkId}] Downloaded original chunk to ${localOriginalPath}`,
      );

      // 2. Probe the original file to determine its streams for transcoding
      const originalProbeData = await new Promise<ffmpeg.FfprobeData>(
        (resolve, reject) => {
          ffmpeg.ffprobe(localOriginalPath, (err, data) => {
            if (err) return reject(new Error(`FFProbe failed: ${err.message}`));
            resolve(data);
          });
        },
      );

      logger.info(`[${chunkId}] Original FFProbe Result:`, {
        probeData: originalProbeData,
      });

      const hasVideo = originalProbeData.streams.some((s) =>
        s.codec_type === "video"
      );
      const hasAudio = originalProbeData.streams.some((s) =>
        s.codec_type === "audio"
      );

      // Validate that we have at least one stream
      if (!hasVideo && !hasAudio) {
        throw new Error(`[${chunkId}] No valid video or audio streams found`);
      }

      // Check for problematic metadata on the original file for logging
      const videoStream = originalProbeData.streams.find((s) =>
        s.codec_type === "video"
      );
      const hasValidFrameRate = videoStream?.avg_frame_rate &&
        videoStream.avg_frame_rate !== "0/0" &&
        videoStream.avg_frame_rate !== "N/A" &&
        videoStream.r_frame_rate !== "0/0";

      const hasDuration = originalProbeData.format.duration &&
        typeof originalProbeData.format.duration === "number" &&
        originalProbeData.format.duration > 0;

      logger.info(
        `[${chunkId}] Original probe results: hasVideo=${hasVideo}, hasAudio=${hasAudio}, hasValidFrameRate=${hasValidFrameRate}, hasDuration=${hasDuration}`,
      );

      // --- STEP 1: REPAIR CHUNK ---
      const localRepairedPath = path.join(
        tempDir,
        `repaired-${path.basename(originalFilePath)}`,
      );
      let inputPathForTranscode = localOriginalPath;

      await new Promise<void>((resolve) => {
        ffmpeg(localOriginalPath)
          .outputOptions("-c", "copy")
          .on("error", (err) => {
            logger.warn(
              `[${chunkId}] Repair failed, using original file: ${err.message}`,
            );
            resolve(); // Proceed with the original, un-repaired file
          })
          .on("end", () => {
            logger.info(`[${chunkId}] Repair successful.`);
            inputPathForTranscode = localRepairedPath; // Use the clean file for transcoding
            resolve();
          })
          .save(localRepairedPath);
      });

      // --- STEP 2: TRANSCODE TO FINAL MP4 FORMAT ---
      const finalChunkName = `${path.parse(originalFilePath).name}.mp4`;
      const localTranscodedPath = path.join(tempDir, finalChunkName);

      await new Promise<void>((resolve, reject) => {
        logger.info(`[${chunkId}] Starting FINAL transcode to MP4...`);

        const command = ffmpeg(inputPathForTranscode);

        command.inputOptions("-fflags +genpts");

        if (hasVideo) {
          command.videoFilter([
            // Scale and pad to a fixed 1920x1080 resolution
            "scale=w=1920:h=1080:force_original_aspect_ratio=decrease",
            "pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black",
          ])
            .outputOptions([
              "-c:v libx264", // Use the standard H.264 video codec
              "-crf 18", // Visually lossless quality
              "-preset veryfast", // A good balance of speed and quality for cloud functions
              "-r 30", // Set a constant 30 fps frame rate
            ]);
        } else {
          command.outputOptions("-vn"); // No video
        }

        if (hasAudio) {
          command.outputOptions([
            "-c:a aac", // Use the standard AAC audio codec
            "-b:a 192k", // High-quality audio
          ]);
        } else {
          command.outputOptions("-an"); // No audio
        }

        command.outputOptions("-shortest");
        command.outputOptions("-max_muxing_queue_size", "9999");

        command
          .on(
            "start",
            (cmd) => logger.info(`[${chunkId}] FFmpeg command: ${cmd}`),
          )
          .on("error", (err, stdout, stderr) => { // fluent-ffmpeg also provides stderr in the error callback
            logger.error(`[${chunkId}] FFMPEG transcoding failed:`, {
              error: err.message,
              stdout: stdout,
              stderr: stderr, // You can log the full stderr output on failure here
            });
            reject(new Error(`FFMPEG transcoding failed: ${err.message}`));
          }).on("end", () => {
            logger.info(`[${chunkId}] Transcoding to MP4 finished.`);
            resolve();
          })
          .save(localTranscodedPath);
      });

      // --- STEP 3: UPLOAD FINAL MP4 CHUNK ---
      const transcodedStoragePath =
        `recordings/${recordingId}/transcoded_chunks_mp4/${finalChunkName}`;
      await bucket.upload(localTranscodedPath, {
        destination: transcodedStoragePath,
        metadata: { contentType: "video/mp4" }, // IMPORTANT: Set correct content type
      });
      logger.info(
        `[${chunkId}] Uploaded transcoded chunk to ${transcodedStoragePath}`,
      );

      // --- STEP 4: UPDATE FIRESTORE & PUBLISH ---
      logger.info(`[${chunkId}] Probing transcoded file for final metadata...`);
      const probeData = await new Promise<ffmpeg.FfprobeData>(
        (resolve, reject) => {
          ffmpeg.ffprobe(localTranscodedPath, (err, data) => {
            if (err) {
              return reject(
                new Error(`FFProbe on transcoded file failed: ${err.message}`),
              );
            }
            resolve(data);
          });
        },
      );

      logger.info(`[${chunkId}] Transcoded FFProbe Result:`, { probeData });

      const durationInSeconds = probeData.format.duration;
      const durationInMs = durationInSeconds
        ? Math.round(durationInSeconds * 1000)
        : 0;

      const recordingRef = db.collection("Recordings").doc(recordingId);
      const batch = db.batch();

      batch.update(chunkRef, {
        vid_metadata: JSON.stringify(probeData),
        duration: durationInMs,
        transcodedPath: transcodedStoragePath,
        "status.transcoding": "completed",
      });

      // Add the duration to the top-level chunkDurations map on the parent recording
      batch.update(recordingRef, {
        [`chunkDurations.${chunkData.chunkIndex}`]: durationInMs,
      });

      await batch.commit();

      // Atomically increment the counter for transcoded chunks on the parent document.
      await recordingRef.update({
        "metadata.chunksTranscoded": FieldValue.increment(1),
      });

      const nextMessageData = JSON.stringify({
        recordingId: recordingId,
        chunkId: chunkId,
        filePath: transcodedStoragePath, // Pass the new path to the next stage
      });
      const dataBuffer = Buffer.from(nextMessageData);

      logger.info(
        `[${chunkId}] Preparing to publish to analysis queue with data:`,
        { nextMessageData },
      );

      await pubSubClient.topic(ANALYSIS_TOPIC).publishMessage({
        data: dataBuffer,
        orderingKey: recordingId,
      });
      logger.info(`[${chunkId}] Published job to analysis queue.`);
    } catch (error) {
      logger.error(`[${chunkId}] Failed to transcode chunk:`, error);
      await chunkRef.update({
        "status.transcoding": "failed",
        error: error instanceof Error ? error.message : "Unknown error",
      });
      // Re-throw to trigger Pub/Sub retry policy
      throw error;
    } finally {
      // 6. Cleanup local files
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  },
);
