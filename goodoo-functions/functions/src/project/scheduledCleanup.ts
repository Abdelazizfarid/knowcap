import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance, getStorageInstance } from "../utils/firebaseAdmin";
import { Timestamp } from "firebase-admin/firestore";

/**
 * Scheduled job to permanently remove projects that were soft-deleted 30+ days ago.
 * Runs daily.
 */
export const scheduledProjectCleanup = onSchedule(
  { schedule: "0 0 * * *", memory: "1GiB" },
  async (event) => {
  logger.info("Starting scheduled project cleanup...");

  const db = getFirestoreInstance();
  const bucket = getStorageInstance().bucket();
  const now = Timestamp.now();

  try {
    // Query projects marked as 'deleted' where the cooling-off period has expired
    const expiredProjectsQuery = db.collection("Projects")
      .where("status", "==", "deleted")
      .where("scheduledForDeletionAt", "<=", now);

    const snapshot = await expiredProjectsQuery.get();

    if (snapshot.empty) {
      logger.info("No expired projects found for cleanup.");
      return;
    }

    logger.info(`Found ${snapshot.size} projects to permanently delete.`);

    for (const doc of snapshot.docs) {
      const projectId = doc.id;
      logger.info(`Permanently deleting project ${projectId}...`);

      try {
        // 1. Delete all files in Storage for this project
        // The folder convention is 'projects/{projectId}/...'
        const projectStoragePrefix = `projects/${projectId}/`;
        await bucket.deleteFiles({ prefix: projectStoragePrefix });
        logger.info(`Deleted storage files for project ${projectId}`);

        // 2. Recursive delete of the project document and all subcollections
        // firebase-admin's recursiveDelete handles this efficiently
        await db.recursiveDelete(doc.ref);
        logger.info(`Deleted Firestore document and subcollections for project ${projectId}`);

      } catch (err) {
        logger.error(`Failed to cleanup project ${projectId}:`, err);
        // Continue to next project even if one fails
      }
    }

    logger.info("Scheduled project cleanup completed.");
  } catch (error) {
    logger.error("Error during scheduled project cleanup:", error);
  }
});
