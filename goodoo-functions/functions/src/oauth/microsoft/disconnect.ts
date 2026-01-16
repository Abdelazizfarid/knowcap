/**
 * Disconnect Microsoft Account
 * Revokes OAuth tokens and removes all Microsoft integrations
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { getOAuthToken, deleteOAuthToken } from "../tokenManager";
import { getAuthenticatedGraphClient } from "./client";
import { cancelScheduledTask } from "../../integrations/calendar/cloudTasks";

const microsoftClientId = defineSecret("MICROSOFT_CLIENT_ID");
const microsoftClientSecret = defineSecret("MICROSOFT_CLIENT_SECRET");

interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: Record<string, unknown>;
}

/**
 * Disconnect Microsoft account for a user
 * - Deletes Graph API subscription
 * - Cancels all scheduled meetings
 * - Removes stored data
 */
export const disconnectMicrosoftAccount = onCall(
  {
    secrets: [microsoftClientId, microsoftClientSecret],
    timeoutSeconds: 120,
    memory: "1GiB",
  },
  async (request: CallableRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;
    const db = getFirestoreInstance();

    try {
      // Get existing token
      const token = await getOAuthToken(userId, "microsoft");

      // Delete Graph API subscription if exists
      const subscriptionDoc = await db
        .collection("Users")
        .doc(userId)
        .collection("CalendarSubscriptions")
        .doc("microsoft")
        .get();

      if (subscriptionDoc.exists && token) {
        const subData = subscriptionDoc.data();

        // Try to delete the subscription
        if (subData?.channelId) {
          try {
            const graphClient = await getAuthenticatedGraphClient(
              userId,
              microsoftClientId.value(),
              microsoftClientSecret.value()
            );

            if (graphClient) {
              await graphClient
                .api(`/subscriptions/${subData.channelId}`)
                .delete();
            }
          } catch (deleteError) {
            // Subscription might already be expired
            logger.warn("Failed to delete Microsoft subscription", {
              error: deleteError instanceof Error ? deleteError.message : String(deleteError),
            });
          }
        }

        // Delete subscription document
        await subscriptionDoc.ref.delete();
      }

      // Cancel all scheduled meetings for this user from Microsoft
      const scheduledMeetings = await db
        .collection("ScheduledMeetings")
        .where("userId", "==", userId)
        .where("provider", "==", "microsoft")
        .where("status", "==", "scheduled")
        .get();

      const cancelPromises = scheduledMeetings.docs.map(async (doc) => {
        const data = doc.data();
        if (data.cloudTaskName) {
          try {
            await cancelScheduledTask(data.cloudTaskName);
          } catch {
            // Task might already be executed
          }
        }
        await doc.ref.update({ status: "cancelled" });
      });

      await Promise.all(cancelPromises);

      // Delete OAuth token
      await deleteOAuthToken(userId, "microsoft");

      // Update user document
      await db.collection("Users").doc(userId).update({
        "connectedAccounts.microsoft": FieldValue.delete(),
        "settings.calendarSettings.microsoft": FieldValue.delete(),
      });

      logger.info(`Successfully disconnected Microsoft account for user ${userId}`);

      return {
        success: true,
        message: "Microsoft account disconnected successfully",
      };
    } catch (error) {
      logger.error("Error disconnecting Microsoft account", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError("internal", "Failed to disconnect Microsoft account");
    }
  }
);
