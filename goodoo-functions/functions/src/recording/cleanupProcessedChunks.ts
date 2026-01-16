import { onSchedule } from "firebase-functions/v2/scheduler";
import { getFirestoreInstance, getStorageInstance } from "../utils/firebaseAdmin";
import { logger } from "firebase-functions/v2";
import * as admin from "firebase-admin";

/**
 * Scheduled function that cleans up processed chunks after successful concatenation.
 * Runs every 15 minutes and only deletes chunks when:
 * 1. Concatenation is complete (concatenating=false)
 * 2. Final file path exists
 * 3. At least 30 minutes have passed since last update
 * 4. Final file is verified to exist in storage
 */
export const cleanupProcessedChunks = onSchedule(
  { schedule: "*/15 * * * *", memory: "1GiB" },
  async () => {
  logger.info("Starting cleanup of processed chunks...");

  const db = getFirestoreInstance();
  const bucket = getStorageInstance().bucket();
  const now = new Date();
  const thirtyMinutesAgo = new Date(now.getTime() - 30 * 60 * 1000);

  try {
    // Find recordings that are old enough to be considered for cleanup
    const candidateRecordingsQuery = db
      .collection("Recordings")
      .where("status.concatenating", "==", false)
      .where("metadata.updatedAt", "<", thirtyMinutesAgo);

    const snapshot = await candidateRecordingsQuery.get();
    
    if (snapshot.empty) {
      logger.info("No candidate recordings found for chunk cleanup.");
      return;
    }

    // Filter for recordings that have a finalPath, which is not possible in the query directly
    const recordingsToProcess = snapshot.docs.filter(doc => doc.data().finalPath);

    if (recordingsToProcess.length === 0) {
      logger.info("No recordings ready for chunk cleanup after filtering.");
      return;
    }

    logger.info(`Found ${recordingsToProcess.length} recordings ready for chunk cleanup.`);
    let totalCleaned = 0;

    for (const doc of recordingsToProcess) {
      const recordingId = doc.id;
      const recordingData = doc.data();
      const finalPath = recordingData.finalPath;

      try {
        // Verify final file exists in storage
        const finalFile = bucket.file(finalPath);
        const [exists] = await finalFile.exists();
        
        if (!exists) {
          logger.warn(`Final file ${finalPath} does not exist. Skipping cleanup for ${recordingId}.`);
          continue;
        }

        // Get all chunk documents
        const chunksSnapshot = await db
          .collection("Recordings")
          .doc(recordingId)
          .collection("Chunks")
          .get();

        if (chunksSnapshot.empty) {
          logger.info(`Recording ${recordingId} has no chunks to clean up.`);
          continue;
        }

        const chunkPaths = chunksSnapshot.docs.map(chunkDoc => 
          chunkDoc.data().filePath
        ).filter(path => path); // Filter out any null/undefined paths

        // Delete chunks from storage in batches of 10
        const batchSize = 10;
        let cleaned = 0;
        
        for (let i = 0; i < chunkPaths.length; i += batchSize) {
          const batch = chunkPaths.slice(i, i + batchSize);
          const deletePromises = batch.map(async (filePath) => {
            try {
              await bucket.file(filePath).delete();
              cleaned++;
              return true;
            } catch (error) {
              // Check if error is because file doesn't exist (already deleted)
              if (error instanceof Error && (error as any).code === 404) {
                logger.info(`Chunk ${filePath} already deleted.`);
                cleaned++;
                return true;
              }
              logger.error(`Failed to delete chunk ${filePath}:`, error);
              return false;
            }
          });
          
          await Promise.all(deletePromises);
        }

        // Update chunk documents to mark as deleted
        const firestoreBatch = db.batch();
        chunksSnapshot.docs.forEach(chunkDoc => {
          firestoreBatch.update(chunkDoc.ref, {
            deleted: true,
            deletedAt: admin.firestore.FieldValue.serverTimestamp()
          });
        });
        await firestoreBatch.commit();

        logger.info(`Cleaned up ${cleaned}/${chunkPaths.length} chunks for recording ${recordingId}.`);
        totalCleaned += cleaned;

      } catch (error) {
        logger.error(`Error cleaning up chunks for recording ${recordingId}:`, error);
      }
    }

    logger.info(`Total chunks cleaned up: ${totalCleaned}`);
  } catch (error) {
    logger.error("Error during chunk cleanup:", error);
  }
});