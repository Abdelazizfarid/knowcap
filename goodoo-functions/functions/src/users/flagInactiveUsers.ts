import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { Timestamp } from "firebase-admin/firestore";

/**
 * Scheduled job to flag users as inactive if they haven't been active for 90 days.
 * Runs daily at midnight.
 */
export const flagInactiveUsers = onSchedule(
  { schedule: "0 0 * * *", memory: "1GiB" },
  async (event) => {
  logger.info("Starting inactive user flagging process...");

  const db = getFirestoreInstance();
  const now = Timestamp.now();
  const ninetyDaysAgo = new Date(now.toMillis() - 90 * 24 * 60 * 60 * 1000);
  const cutoffTimestamp = Timestamp.fromDate(ninetyDaysAgo);

  try {
    // Query users who are active but haven't been active since the cutoff
    const inactiveUsersQuery = db.collection("Users")
      .where("activityStatus", "==", "active") // Only check active users
      .where("lastActiveAt", "<", cutoffTimestamp)
      .limit(500); // Process in batches

    const snapshot = await inactiveUsersQuery.get();

    if (snapshot.empty) {
      logger.info("No inactive users found.");
      return;
    }

    const batch = db.batch();
    let count = 0;

    snapshot.docs.forEach((doc) => {
      batch.update(doc.ref, {
        activityStatus: "inactive",
        // We don't change lastActiveAt, just the status
      });
      count++;
    });

    await batch.commit();
    logger.info(`Successfully flagged ${count} users as inactive.`);

    if (count === 500) {
      logger.warn("Processed a full batch of 500 users. More may be pending for the next run.");
    }

  } catch (error) {
    logger.error("Error flagging inactive users:", error);
  }
});
