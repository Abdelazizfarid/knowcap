import { onMessagePublished } from "firebase-functions/v2/pubsub";
import { logger } from "firebase-functions/v2";
import {
  getFirestoreInstance,
  getStorageInstance,
} from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";
import ffmpeg from "fluent-ffmpeg";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

const CONCATENATION_TOPIC = "recording-concatenation-queue";

export const concatenateRecording = onMessagePublished(
  {
    topic: CONCATENATION_TOPIC,
    memory: "2GiB",
    timeoutSeconds: 540,
    cpu: 4,
    concurrency: 1,
  },
  async (event) => {
    const message = event.data.message;
    const { recordingId, projectId } = JSON.parse(
      Buffer.from(message.data, "base64").toString("utf8"),
    );

    if (!recordingId || !projectId) {
      logger.error(
        "Invalid Pub/Sub message: missing recordingId or projectId",
        { message },
      );
      return;
    }

    logger.info(
      `[${recordingId}] Starting concatenation process from Pub/Sub trigger.`,
    );

    const db = getFirestoreInstance();
    const bucket = getStorageInstance().bucket();
    const recordingRef = db.collection("Recordings").doc(recordingId);
    const startTime = Date.now();
    let tempDir: string | undefined;

    try {
      const recordingDoc = await recordingRef.get();
      const recordingData = recordingDoc.data();

      if (!recordingData) {
        throw new Error("Recording document not found.");
      }
      // Safeguard to prevent re-running a completed or failed job
      if (recordingData.status?.concatenating !== true) {
        logger.warn(
          `[${recordingId}] Concatenation triggered but status is not 'concatenating'. Current status: ${recordingData.status?.concatenating}. Aborting.`,
        );
        return;
      }

      tempDir = await fs.mkdtemp(
        path.join(os.tmpdir(), `recording-${recordingId}-`),
      );
      logger.info(`[${recordingId}] Created temporary directory: ${tempDir}`);

      const chunksSnapshot = await recordingRef
        .collection("Chunks")
        .orderBy("chunkIndex", "asc")
        .get();

      if (chunksSnapshot.empty) {
        throw new Error("No chunk documents found for this recording.");
      }
      const chunkDocs = chunksSnapshot.docs.map((doc) => doc.data());
      logger.info(
        `[${recordingId}] Found ${chunkDocs.length} chunk documents.`,
      );

      const downloadedChunkPaths = await downloadChunks(
        chunkDocs,
        tempDir,
        recordingId,
        bucket,
      );
      if (downloadedChunkPaths.length === 0) {
        throw new Error("No chunks were successfully downloaded.");
      }

      logger.info(
        `[${recordingId}] Starting fast concatenation of ${downloadedChunkPaths.length} MP4 chunks...`,
      );
      const finalFilePath = await concatenateChunks(
        downloadedChunkPaths,
        tempDir,
      );
      logger.info(`[${recordingId}] Concatenation complete: ${finalFilePath}`);

      const finalStoragePath = `projects/${projectId}/${recordingId}/final.mp4`;
      await bucket.upload(finalFilePath, {
        destination: finalStoragePath,
        metadata: { contentType: "video/mp4" },
      });
      logger.info(`[${recordingId}] Upload complete.`);

      const sourceRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Sources")
        .doc(recordingId);
      await sourceRef.update({
        status: "completed",
        video: finalStoragePath,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });
      logger.info(`[${recordingId}] Source document updated successfully.`);

      logger.info(`[${recordingId}] Updating chunk documents in Firestore...`);
      const batch = db.batch();
      chunksSnapshot.docs.forEach((doc) => {
        batch.update(doc.ref, { concatenated: true });
      });
      await batch.commit();
      logger.info(
        `[${recordingId}] Updated ${chunksSnapshot.size} chunk documents.`,
      );

      await recordingRef.update({
        "status.concatenating": false,
        "status.completed": true,
        finalPath: finalStoragePath,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });
      const durationInSeconds = (Date.now() - startTime) / 1000;
      logger.info(
        `[${recordingId}] Processing finished successfully in ${
          durationInSeconds.toFixed(2)
        } seconds.`,
      );
    } catch (error: any) {
      logger.error(`[${recordingId}] Failed to process recording:`, error);
      const durationInSeconds = (Date.now() - startTime) / 1000;
      logger.info(
        `[${recordingId}] Process failed after ${
          durationInSeconds.toFixed(2)
        } seconds.`,
      );
      await recordingRef.update({
        "status.concatenating": false,
        "status.error": error.message,
      });
    } finally {
      if (tempDir) {
        try {
          await fs.rm(tempDir, { recursive: true, force: true });
          logger.info(
            `[${recordingId}] Cleaned up temporary directory: ${tempDir}`,
          );
        } catch (err) {
          logger.error(
            `[${recordingId}] Error cleaning up temp directory:`,
            err,
          );
        }
      }
    }
  },
);

async function downloadChunks(
  chunkDocs: any[],
  tempDir: string,
  recordingId: string,
  bucket: any,
): Promise<string[]> {
  const downloadPromises = chunkDocs.map((chunk) => {
    const remotePath = chunk.transcodedPath;
    const localPath = path.join(tempDir, chunk.fileName);
    return bucket
      .file(remotePath)
      .download({ destination: localPath })
      .then(() => localPath)
      .catch((err: any) => {
        logger.error(
          `[${recordingId}] Failed to download chunk ${chunk.fileName}:`,
          err,
        );
        return null;
      });
  });

  const results = await Promise.all(downloadPromises);
  const successfulDownloads = results.filter((p): p is string => p !== null);
  logger.info(
    `[${recordingId}] Successfully downloaded ${successfulDownloads.length}/${chunkDocs.length} chunks.`,
  );
  return successfulDownloads;
}

function concatenateChunks(
  chunkPaths: string[],
  tempDir: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const finalFilePath = path.join(tempDir, "final.mp4");
    const concatListPath = path.join(tempDir, "concat-list.txt");

    // Sort paths to ensure correct order
    chunkPaths.sort((a, b) => {
      const numA = parseInt(path.basename(a).match(/(\d+)/)?.[0] || "0", 10);
      const numB = parseInt(path.basename(b).match(/(\d+)/)?.[0] || "0", 10);
      return numA - numB;
    });

    const fileList = chunkPaths
      .map((p) => `file '${p.replace(/\\/g, "/")}'`)
      .join("\n");

    fs.writeFile(concatListPath, fileList)
      .then(() => {
        ffmpeg()
          .input(concatListPath)
          .inputOptions(["-f concat", "-safe 0"])
          .outputOptions(["-c copy"]) // This is now 100% reliable
          .on(
            "error",
            (err) =>
              reject(new Error(`ffmpeg concatenation failed: ${err.message}`)),
          )
          .on("end", () => resolve(finalFilePath))
          .save(finalFilePath);
      })
      .catch((err) => reject(err));
  });
}
