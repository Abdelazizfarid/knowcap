import * as admin from "firebase-admin";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

/**
 * Handles cascading updates when a user's firstName or lastName is changed.
 * Updates the user's firstName and lastName in all Organizations and Projects
 * where they are a member.
 */
export const onUserUpdated = onDocumentUpdated(
  {
    document: "Users/{userId}",
    timeoutSeconds: 540,
    memory: "1GiB",
  },
  async (event) => {
    try {
      const beforeData = event.data?.before.data();
      const afterData = event.data?.after.data();
      const userId = event.params.userId;

      if (!beforeData || !afterData) {
        logger.info("No data associated with the event. Exiting.");
        return;
      }

      // Check if firstName or lastName was actually changed
      const oldFirstName = beforeData.firstName;
      const oldLastName = beforeData.lastName;
      const newFirstName = afterData.firstName;
      const newLastName = afterData.lastName;

      if (oldFirstName === newFirstName && oldLastName === newLastName) {
        logger.info(`User ${userId} name unchanged. No cascading updates needed.`);
        return;
      }

      logger.info(`User ${userId} name changed from "${oldFirstName} ${oldLastName}" to "${newFirstName} ${newLastName}". Updating member records...`);

      // 1. Update Organizations where user is a member
      const organizationsQuery = await db
        .collectionGroup("Members")
        .where("userId", "==", userId)
        .get();

      const organizationUpdates: Promise<any>[] = [];
      for (const memberDoc of organizationsQuery.docs) {
        // Check if this is an Organization member (not a Project member)
        const parentPath = memberDoc.ref.parent.parent?.path;
        if (parentPath?.startsWith("Organizations/")) {
          logger.info(`Updating member record in ${parentPath}`);
          organizationUpdates.push(
            memberDoc.ref.update({
              firstName: newFirstName,
              lastName: newLastName,
            })
          );
        }
      }

      // 2. Update Projects where user is a member
      const projectUpdates: Promise<any>[] = [];
      for (const memberDoc of organizationsQuery.docs) {
        // Check if this is a Project member
        const parentPath = memberDoc.ref.parent.parent?.path;
        if (parentPath?.startsWith("Projects/")) {
          logger.info(`Updating member record in ${parentPath}`);
          projectUpdates.push(
            memberDoc.ref.update({
              firstName: newFirstName,
              lastName: newLastName,
            })
          );
        }
      }

      // Execute all updates in parallel
      const allUpdates = [...organizationUpdates, ...projectUpdates];
      if (allUpdates.length > 0) {
        await Promise.all(allUpdates);
        logger.info(
          `Successfully updated ${organizationUpdates.length} organization member records and ${projectUpdates.length} project member records for user ${userId}.`
        );
      } else {
        logger.info(`No member records found to update for user ${userId}.`);
      }

      // If firstName was previously missing and now set, update user status to completed
      if (!oldFirstName && newFirstName && event.data) {
        await event.data.after.ref.update({
          status: "completed",
        });
        logger.info(`User ${userId} status updated to 'completed' after setting firstName.`);
      }
    } catch (error) {
      logger.error("Error updating user member records:", error);
      // Don't throw - we don't want to block the user update
    }
  }
);
