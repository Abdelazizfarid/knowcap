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

// Define Pub/Sub topics for the session pipeline
const TRANSCODING_TOPIC = "session-chunk-transcoding-queue";
const ANALYSIS_TOPIC = "session-chunk-analysis-queue";

export const transcodeSessionChunk = onMessagePublished(
  {
    topic: TRANSCODING_TOPIC,
    timeoutSeconds: 540,
    memory: "1GiB", // TS files can be large
    cpu: 2,
    concurrency: 5, // Allow concurrent transcoding
    retry: true,
  },
  async (event) => {
    const message = event.data.message;
    const { sessionId, projectId, chunkId, rawChunkPath, chunkIndex } =
      JSON.parse(Buffer.from(message.data, "base64").toString("utf8"));

    if (!sessionId || !projectId || !chunkId || !rawChunkPath || typeof chunkIndex === 'undefined') {
      logger.error("Invalid Pub/Sub message", { message });
      return; // Acknowledge to prevent retries
    }

    const db = getFirestoreInstance();
    const bucket = getStorageInstance().bucket();
    
    // Correctly reference the chunk document within the session
    const chunkRef = db.collection("Sessions").doc(sessionId).collection("Chunks").doc(chunkId);

    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), `transcode-session-${chunkId}-`),
    );

    try {
      // 1. Download original raw chunk (.ts)
      const localOriginalPath = path.join(tempDir, path.basename(rawChunkPath));
      await bucket.file(rawChunkPath).download({
        destination: localOriginalPath,
      });
      logger.info(
        `[${chunkId}] Downloaded original session chunk to ${localOriginalPath}`,
      );

      // 2. Transcode to a standard MP4 format
      const finalChunkName = `${path.parse(rawChunkPath).name}.mp4`;
      const localTranscodedPath = path.join(tempDir, finalChunkName);

      await new Promise<void>((resolve, reject) => {
        logger.info(`[${chunkId}] Starting transcode to MP4...`);
        ffmpeg(localOriginalPath)
          .outputOptions([
            "-c:v", "copy",
            "-c:a", "aac", // Ensure audio is in a standard format
            "-b:a", "192k",
            "-movflags", "+faststart",
            "-bsf:a", "aac_adtstoasc", // Bitstream filter for AAC
          ])
          .format("mp4")
          .on("start", (cmd) => logger.info(`[${chunkId}] FFmpeg command: ${cmd}`))
          .on("error", (err, stdout, stderr) => {
            logger.error(`[${chunkId}] FFMPEG transcoding failed:`, {
              error: err.message,
              stdout,
              stderr,
            });
            reject(new Error(`FFMPEG transcoding failed: ${err.message}`));
          })
          .on("end", () => {
            logger.info(`[${chunkId}] Transcoding to MP4 finished.`);
            resolve();
          })
          .save(localTranscodedPath);
      });

      // 3. Upload the final MP4 chunk
      const transcodedStoragePath = `sessions/${sessionId}/transcoded_chunks_mp4/${finalChunkName}`;
      await bucket.upload(localTranscodedPath, {
        destination: transcodedStoragePath,
        metadata: { contentType: "video/mp4" },
      });
      logger.info(
        `[${chunkId}] Uploaded transcoded chunk to ${transcodedStoragePath}`,
      );

      // 4. Probe for final metadata (duration)
      const probeData = await new Promise<ffmpeg.FfprobeData>(
        (resolve, reject) => {
          ffmpeg.ffprobe(localTranscodedPath, (err, data) => {
            if (err) return reject(new Error(`FFProbe on transcoded file failed: ${err.message}`));
            resolve(data);
          });
        },
      );

      const durationInSeconds = probeData.format.duration;
      const durationInMs = durationInSeconds ? Math.round(durationInSeconds * 1000) : 0;

      // 5. Update Firestore and publish to the next topic
      const sessionRef = db.collection("Sessions").doc(sessionId);
      const batch = db.batch();

      // Create the chunk document now, as it wasn't created by the RTMP server
      batch.set(chunkRef, {
        fileName: finalChunkName,
        chunkIndex: chunkIndex,
        uploadedAt: FieldValue.serverTimestamp(),
        status: { transcoding: "completed" },
        duration: durationInMs,
        transcodedPath: transcodedStoragePath,
      }, { merge: true });

      // Add the duration to the top-level chunkDurations map on the parent session
      batch.update(sessionRef, {
        [`chunkDurations.${chunkIndex}`]: durationInMs,
        "metadata.transcodedChunks": FieldValue.increment(1),
      });

      await batch.commit();

      // 6. Publish a message to the analysis queue
      const nextMessageData = JSON.stringify({
        sessionId,
        projectId,
        chunkId,
        chunkIndex,
        transcodedPath: transcodedStoragePath,
      });
      const dataBuffer = Buffer.from(nextMessageData);

      await pubSubClient.topic(ANALYSIS_TOPIC).publishMessage({
        data: dataBuffer,
        orderingKey: sessionId,
      });
      logger.info(`[${chunkId}] Published job to analysis queue.`);

    } catch (error) {
      logger.error(`[${chunkId}] Failed to transcode session chunk:`, error);
      await chunkRef.set({
        status: { transcoding: "failed" },
        error: error instanceof Error ? error.message : "Unknown error",
      }, { merge: true });
      throw error; // Re-throw to trigger Pub/Sub retry
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  },
);
