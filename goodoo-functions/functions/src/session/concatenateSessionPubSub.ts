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

const CONCATENATION_TOPIC = "session-concatenation-queue";

export const concatenateSessionPubSub = onMessagePublished(
  {
    topic: CONCATENATION_TOPIC,
    memory: "2GiB",
    timeoutSeconds: 540,
    cpu: 4,
    concurrency: 1,
  },
  async (event) => {
    const message = event.data.message;
    const { sessionId, projectId } = JSON.parse(
      Buffer.from(message.data, "base64").toString("utf8"),
    );

    if (!sessionId || !projectId) {
      logger.error("Invalid Pub/Sub message: missing sessionId or projectId", {
        message,
      });
      return;
    }

    logger.info(
      `[${sessionId}] Starting session concatenation process from Pub/Sub trigger.`,
    );

    const db = getFirestoreInstance();
    const bucket = getStorageInstance().bucket();
    const sessionRef = db.collection("Sessions").doc(sessionId);
    const startTime = Date.now();
    let tempDir: string | undefined;

    try {
      const sessionDoc = await sessionRef.get();
      const sessionData = sessionDoc.data();

      if (!sessionData) {
        throw new Error("Session document not found.");
      }
      if (sessionData.concatenating !== true) {
        logger.warn(
          `[${sessionId}] Concatenation triggered but status is not 'concatenating'. Aborting.`,
        );
        return;
      }

      tempDir = await fs.mkdtemp(
        path.join(os.tmpdir(), `session-${sessionId}-`),
      );
      logger.info(`[${sessionId}] Created temporary directory: ${tempDir}`);

      const chunksSnapshot = await sessionRef
        .collection("Chunks")
        .orderBy("chunkIndex", "asc")
        .get();

      if (chunksSnapshot.empty) {
        throw new Error("No chunk documents found for this session.");
      }
      const chunkDocs = chunksSnapshot.docs.map((doc) => doc.data());
      logger.info(
        `[${sessionId}] Found ${chunkDocs.length} chunk documents.`,
      );

      const downloadedChunkPaths = await downloadChunks(
        chunkDocs,
        tempDir,
        sessionId,
        bucket,
      );
      if (downloadedChunkPaths.length === 0) {
        throw new Error("No chunks were successfully downloaded.");
      }

      logger.info(
        `[${sessionId}] Starting concatenation of ${downloadedChunkPaths.length} MP4 chunks...`,
      );
      const finalFilePath = await concatenateChunks(
        downloadedChunkPaths,
        tempDir,
      );
      logger.info(`[${sessionId}] Concatenation complete: ${finalFilePath}`);

      const finalStoragePath = `projects/${projectId}/${sessionId}/meeting.mp4`;
      await bucket.upload(finalFilePath, {
        destination: finalStoragePath,
        metadata: { contentType: "video/mp4" },
      });
      logger.info(`[${sessionId}] Upload complete to ${finalStoragePath}.`);

      const sourceRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Sources")
        .doc(sessionId);
      await sourceRef.update({
        status: "completed",
        video: finalStoragePath,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });
      logger.info(`[${sessionId}] Source document updated successfully.`);

      await sessionRef.update({
        status: "completed", // Final status
        fullVideoPath: finalStoragePath,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });
      const durationInSeconds = (Date.now() - startTime) / 1000;
      logger.info(
        `[${sessionId}] Session processing finished successfully in ${
          durationInSeconds.toFixed(2)
        } seconds.`,
      );
    } catch (error: any) {
      logger.error(`[${sessionId}] Failed to process session:`, error);
      await sessionRef.update({
        status: "concatenation_failed",
        error: error.message,
      });
    } finally {
      if (tempDir) {
        try {
          await fs.rm(tempDir, { recursive: true, force: true });
          logger.info(
            `[${sessionId}] Cleaned up temporary directory: ${tempDir}`,
          );
        } catch (err) {
          logger.error(
            `[${sessionId}] Error cleaning up temp directory:`,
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
  sessionId: string,
  bucket: any,
): Promise<string[]> {
  const downloadPromises = chunkDocs.map((chunk) => {
    const remotePath = chunk.transcodedPath;
    if (!remotePath) {
      logger.warn(
        `[${sessionId}] Chunk document is missing a transcodedPath. Skipping download.`,
      );
      return Promise.resolve(null);
    }
    const localPath = path.join(tempDir, chunk.fileName);
    return bucket
      .file(remotePath)
      .download({ destination: localPath })
      .then(() => localPath)
      .catch((err: any) => {
        logger.error(
          `[${sessionId}] Failed to download chunk ${chunk.fileName}:`,
          err,
        );
        return null;
      });
  });

  const results = await Promise.all(downloadPromises);
  const successfulDownloads = results.filter((p): p is string => p !== null);
  logger.info(
    `[${sessionId}] Successfully downloaded ${successfulDownloads.length}/${chunkDocs.length} chunks.`,
  );
  return successfulDownloads;
}

function concatenateChunks(
  chunkPaths: string[],
  tempDir: string,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const finalFilePath = path.join(tempDir, "meeting.mp4");
    const concatListPath = path.join(tempDir, "concat-list.txt");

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
          .outputOptions(["-c copy"])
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
