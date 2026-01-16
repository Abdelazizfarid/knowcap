/**
 * Enable Microsoft Calendar Sync
 * Sets up Graph API subscriptions for calendar changes
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance } from "../../../utils/firebaseAdmin";
import { getAuthenticatedGraphClient } from "../../../oauth/microsoft/client";
import { hasValidConnection } from "../../../oauth/tokenManager";
import { processMicrosoftCalendarEvents } from "./webhook";
import { cancelScheduledTask } from "../cloudTasks";

const microsoftClientId = defineSecret("MICROSOFT_CLIENT_ID");
const microsoftClientSecret = defineSecret("MICROSOFT_CLIENT_SECRET");
const microsoftCalendarWebhookUrl = defineString("MICROSOFT_CALENDAR_WEBHOOK_URL", {
  default: "https://us-central1-knowcap-ai.cloudfunctions.net/microsoftCalendarWebhook",
});

interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: {
    // No parameters required
  };
}

/**
 * Enable Microsoft Calendar sync for a user
 * Creates a Graph API subscription for calendar events
 */
export const enableMicrosoftCalendarSync = onCall(
  {
    secrets: [microsoftClientId, microsoftClientSecret],
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: CallableRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;
    // We don't take projectId as input anymore, we use the user's default project settings

    const db = getFirestoreInstance();

    try {
      // Check if user has Microsoft connection
      if (!(await hasValidConnection(userId, "microsoft"))) {
        throw new HttpsError(
          "failed-precondition",
          "Microsoft account not connected. Please connect your Microsoft account first."
        );
      }

      // Get authenticated Graph client
      const graphClient = await getAuthenticatedGraphClient(
        userId,
        microsoftClientId.value(),
        microsoftClientSecret.value()
      );

      if (!graphClient) {
        throw new HttpsError(
          "failed-precondition",
          "Failed to authenticate with Microsoft. Please reconnect your account."
        );
      }

      // Generate a unique client state for verification
      const clientState = uuidv4();

      // Microsoft Graph subscriptions expire after max 3 days for calendar
      const expiration = new Date();
      expiration.setDate(expiration.getDate() + 3);

      // Create subscription
      const subscription = await graphClient.api("/subscriptions").post({
        changeType: "created,updated,deleted",
        notificationUrl: microsoftCalendarWebhookUrl.value(),
        resource: "/me/events",
        expirationDateTime: expiration.toISOString(),
        clientState: `${userId}:${clientState}`,
      });

      logger.info(`Created Microsoft Calendar subscription`, {
        userId,
        subscriptionId: subscription.id,
        expiration: expiration.toISOString(),
      });

      // Save subscription info
      const subscriptionRef = db
        .collection("Users")
        .doc(userId)
        .collection("CalendarSubscriptions")
        .doc("microsoft");

      await subscriptionRef.set({
        provider: "microsoft",
        channelId: subscription.id,
        clientState,
        expiration: Timestamp.fromDate(expiration),
        metadata: {
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
      });

      // Update user settings
      await db.collection("Users").doc(userId).update({
        "settings.calendarSettings.microsoft.enabled": true,
        "settings.calendarSettings.microsoft.autoJoinEnabled": true,
      });

      // Do an initial sync of upcoming meetings if we have a default project
      const userDoc = await db.collection("Users").doc(userId).get();
      const userData = userDoc.data();
      const defaultProjectId = userData?.settings?.defaultProjectId || userData?.settings?.calendarSettings?.microsoft?.defaultProjectId;

      if (defaultProjectId) {
        await processMicrosoftCalendarEvents(
          userId,
          defaultProjectId,
          microsoftClientId.value(),
          microsoftClientSecret.value()
        );
      } else {
        logger.warn(`No default project ID found for user ${userId}, skipping initial meeting sync.`);
      }

      return {
        success: true,
        message: "Microsoft Calendar sync enabled successfully",
        expiration: expiration.toISOString(),
      };
    } catch (error) {
      logger.error("Error enabling Microsoft Calendar sync", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError(
        "internal",
        `Failed to enable calendar sync: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }
);

/**
 * Disable Microsoft Calendar sync for a user
 */
export const disableMicrosoftCalendarSync = onCall(
  {
    secrets: [microsoftClientId, microsoftClientSecret],
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: CallableRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;
    const db = getFirestoreInstance();

    try {
      // Get existing subscription
      const subscriptionDoc = await db
        .collection("Users")
        .doc(userId)
        .collection("CalendarSubscriptions")
        .doc("microsoft")
        .get();

      if (subscriptionDoc.exists) {
        const subData = subscriptionDoc.data();

        // Try to delete the Graph API subscription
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
            // Subscription might already be expired, continue anyway
            logger.warn("Failed to delete Microsoft subscription", {
              error: deleteError instanceof Error ? deleteError.message : String(deleteError),
            });
          }
        }

        // Delete subscription document
        await subscriptionDoc.ref.delete();
      }

      // Update user settings
      await db.collection("Users").doc(userId).update({
        "settings.calendarSettings.microsoft.enabled": false,
        "settings.calendarSettings.microsoft.autoJoinEnabled": false,
      });

      // Cancel any pending scheduled meetings for this user from Microsoft
      const scheduledMeetings = await db
        .collection("ScheduledMeetings")
        .where("userId", "==", userId)
        .where("provider", "==", "microsoft")
        .where("status", "==", "scheduled")
        .get();

      const cancelPromises = scheduledMeetings.docs.map(async (doc) => {
        const data = doc.data();
        if (data.cloudTaskName) {
          await cancelScheduledTask(data.cloudTaskName);
        }
        await doc.ref.update({ status: "cancelled" });
      });

      await Promise.all(cancelPromises);

      logger.info(`Disabled Microsoft Calendar sync for user ${userId}`);

      return {
        success: true,
        message: "Microsoft Calendar sync disabled",
      };
    } catch (error) {
      logger.error("Error disabling Microsoft Calendar sync", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError("internal", "Failed to disable calendar sync");
    }
  }
);
