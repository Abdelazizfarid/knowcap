
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

/**
 * Triggered when a user's document is updated.
 * Checks if the activityStatus has changed and cascades the update to all organizations
 * where the user is a member.
 */
export const onUserActivityUpdated = onDocumentUpdated(
  { document: "Users/{userId}", memory: "1GiB" },
  async (event) => {
    const beforeData = event.data?.before.data();
    const afterData = event.data?.after.data();

    // If data is missing, we can't do anything
    if (!beforeData || !afterData) {
      return;
    }

    const previousStatus = beforeData.activityStatus;
    const currentStatus = afterData.activityStatus;

    // Only proceed if activityStatus has changed
    if (previousStatus === currentStatus) {
      return;
    }

    // Only proceed if the status is one we care about (active/inactive)
    if (currentStatus !== "active" && currentStatus !== "inactive") {
      logger.info(`User ${event.params.userId} status changed to ${currentStatus} (not active/inactive), skipping cascade.`);
      return;
    }

    logger.info(`User ${event.params.userId} activity status changed from ${previousStatus} to ${currentStatus}. Cascading to organizations...`);

    const db = getFirestoreInstance();
    const userId = event.params.userId;

    try {
      // Find all organizations where this user is a member
      // Note: This assumes 'members' array in Organization document contains user IDs
      const orgsSnapshot = await db
        .collection("Organizations")
        .where("members", "array-contains", userId)
        .get();

      if (orgsSnapshot.empty) {
        logger.info(`User ${userId} is not a member of any organizations.`);
        return;
      }

      logger.info(`Found ${orgsSnapshot.size} organizations to update for user ${userId}.`);

      const batch = db.batch();
      let operationCount = 0;

      for (const orgDoc of orgsSnapshot.docs) {
        const memberRef = orgDoc.ref.collection("Members").doc(userId);
        
        batch.update(memberRef, {
            activityStatus: currentStatus,
            updatedAt: FieldValue.serverTimestamp()
        });
        operationCount++;
      }

      if (operationCount > 0) {
        await batch.commit();
        logger.info(`Successfully updated member status to ${currentStatus} in ${operationCount} organizations.`);
      } else {
          logger.info("No updates were necessary.");
      }

    } catch (error) {
      logger.error(`Error cascading user activity update for ${userId}:`, error);
    }
  }
);
