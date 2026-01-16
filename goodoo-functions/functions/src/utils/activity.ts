import { getFirestore, Timestamp } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";

/**
 * Updates the user's lastActiveAt timestamp.
 * Throttled to run at most once every 24 hours to save writes.
 *
 * @param userId The ID of the user to update.
 */
export async function updateUserActivity(userId: string): Promise<void> {
  if (!userId) return;

  const db = getFirestore();
  const userRef = db.collection("Users").doc(userId);

  try {
    const userDoc = await userRef.get();
    if (!userDoc.exists) return;

    const userData = userDoc.data();
    const lastActiveAt = userData?.lastActiveAt;

    const now = Timestamp.now();
    const twentyFourHoursAgo = new Date(now.toMillis() - 24 * 60 * 60 * 1000);

    // Only update if lastActiveAt is missing or older than 24 hours
    if (!lastActiveAt || lastActiveAt.toDate() < twentyFourHoursAgo) {
      await userRef.update({
        lastActiveAt: now,
        // Ensure activityStatus is active if they were previously inactive
        ...(userData?.activityStatus === "inactive" ? { activityStatus: "active" } : {}),
      });
      logger.info(`Updated lastActiveAt for user ${userId}`);
    }
  } catch (error) {
    // Log but don't fail the parent operation
    logger.error(`Failed to update activity for user ${userId}:`, error);
  }
}
