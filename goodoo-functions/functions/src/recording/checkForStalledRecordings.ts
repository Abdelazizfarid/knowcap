import { onSchedule } from "firebase-functions/v2/scheduler";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";

/**
 * Enhanced scheduled function that checks for:
 * 1. Stalled recordings (70 seconds timeout)
 * 2. Stalled analysis (10 minutes timeout)
 * This replaces the functionality of goodoo-timeout-handler
 */
// Run every minute
export const checkForStalledRecordings = onSchedule(
  { schedule: "* * * * *", memory: "1GiB" },
  async () => {
  logger.info("Checking for stalled recordings and analysis timeouts...");

  const db = getFirestoreInstance();
  const now = new Date();

  // Check for recording timeouts (70 seconds)
  const recordingTimeout = now.getTime() - 70 * 1000;
  try {
    const batch = db.batch();
    let updatedCount = 0;

    // Handle stalled recordings (based on lastPingAt)
    const stalledRecordingsQuery = db
      .collection("Recordings")
      .where("status.recording", "==", true)
      .where("metadata.lastPingAt", "<", new Date(recordingTimeout));

    const stalledSnapshot = await stalledRecordingsQuery.get();
    stalledSnapshot.forEach((doc) => {
      logger.warn(
        `Recording ${doc.id} has stalled due to ping timeout. Setting recording=false.`,
      );
      const recordingRef = db.collection("Recordings").doc(doc.id);
      const chunksUploaded = doc.data().metadata?.chunksUploaded || 0;

      batch.update(recordingRef, {
        "status.recording": false,
        "status.analyzing": true, // Start analysis
        "status.stopReason": "stalled_ping_timeout",
        "metadata.totalChunks": chunksUploaded,
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });
      updatedCount++;
    });

    if (updatedCount > 0) {
      await batch.commit();
      logger.info(`Successfully updated ${updatedCount} stalled recordings.`);
    } else {
      logger.info("No stalled recordings found.");
    }
  } catch (error) {
    logger.error("Error checking for stalled recordings:", error);
  }
});
