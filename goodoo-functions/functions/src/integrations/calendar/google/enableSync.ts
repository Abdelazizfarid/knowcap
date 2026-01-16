/**
 * Enable Google Calendar Sync
 * Sets up push notifications for calendar changes
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { google } from "googleapis";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance } from "../../../utils/firebaseAdmin";
import { getAuthenticatedGoogleClient } from "../../../oauth/google/client";
import { hasValidConnection } from "../../../oauth/tokenManager";
import { processGoogleCalendarEvents } from "./webhook";
import { cancelScheduledTask } from "../cloudTasks";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");
const googleCalendarWebhookUrl = defineString("GOOGLE_CALENDAR_WEBHOOK_URL", {
  default: "https://us-central1-knowcap-ai.cloudfunctions.net/googleCalendarWebhook",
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
 * Enable Google Calendar sync for a user
 * Creates a watch channel for push notifications
 */
export const enableGoogleCalendarSync = onCall(
  {
    secrets: [googleClientId, googleClientSecret],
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
      // Check if user has Google connection
      if (!(await hasValidConnection(userId, "google"))) {
        throw new HttpsError(
          "failed-precondition",
          "Google account not connected. Please connect your Google account first."
        );
      }

      // Get authenticated Google client
      const oauth2Client = await getAuthenticatedGoogleClient(
        userId,
        googleClientId.value(),
        googleClientSecret.value()
      );

      if (!oauth2Client) {
        throw new HttpsError(
          "failed-precondition",
          "Failed to authenticate with Google. Please reconnect your account."
        );
      }

      const calendar = google.calendar({ version: "v3", auth: oauth2Client });

      // Generate unique channel ID
      const channelId = uuidv4();

      // Set expiration to 7 days (maximum for Google Calendar)
      const expiration = new Date();
      expiration.setDate(expiration.getDate() + 7);

      // Create watch channel
      const watchResponse = await calendar.events.watch({
        calendarId: "primary",
        requestBody: {
          id: channelId,
          type: "web_hook",
          address: googleCalendarWebhookUrl.value(),
          token: userId, // We use the userId as the token for identification
          expiration: String(expiration.getTime()),
        },
      });

      logger.info(`Created Google Calendar watch channel`, {
        userId,
        channelId,
        resourceId: watchResponse.data.resourceId,
        expiration: expiration.toISOString(),
      });

      // Save subscription info
      const subscriptionRef = db
        .collection("Users")
        .doc(userId)
        .collection("CalendarSubscriptions")
        .doc("google");

      await subscriptionRef.set({
        provider: "google",
        channelId,
        resourceId: watchResponse.data.resourceId,
        expiration: Timestamp.fromDate(expiration),
        metadata: {
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
      });

      // Update user settings
      await db.collection("Users").doc(userId).update({
        "settings.calendarSettings.google.enabled": true,
        "settings.calendarSettings.google.autoJoinEnabled": true,
      });

      // Do an initial sync of upcoming meetings if we have a default project
      const userDoc = await db.collection("Users").doc(userId).get();
      const userData = userDoc.data();
      const defaultProjectId = userData?.settings?.defaultProjectId || userData?.settings?.calendarSettings?.google?.defaultProjectId;

      if (defaultProjectId) {
        await processGoogleCalendarEvents(
          userId,
          defaultProjectId,
          googleClientId.value(),
          googleClientSecret.value()
        );
      } else {
        logger.warn(`No default project ID found for user ${userId}, skipping initial meeting sync.`);
      }

      return {
        success: true,
        message: "Google Calendar sync enabled successfully",
        expiration: expiration.toISOString(),
      };
    } catch (error) {
      logger.error("Error enabling Google Calendar sync", {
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
 * Disable Google Calendar sync for a user
 */
export const disableGoogleCalendarSync = onCall(
  {
    secrets: [googleClientId, googleClientSecret],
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
        .doc("google")
        .get();

      if (subscriptionDoc.exists) {
        const subData = subscriptionDoc.data();

        // Try to stop the watch channel
        if (subData?.channelId && subData?.resourceId) {
          try {
            const oauth2Client = await getAuthenticatedGoogleClient(
              userId,
              googleClientId.value(),
              googleClientSecret.value()
            );

            if (oauth2Client) {
              const calendar = google.calendar({ version: "v3", auth: oauth2Client });
              await calendar.channels.stop({
                requestBody: {
                  id: subData.channelId,
                  resourceId: subData.resourceId,
                },
              });
            }
          } catch (stopError) {
            // Channel might already be expired, continue anyway
            logger.warn("Failed to stop Google Calendar channel", {
              error: stopError instanceof Error ? stopError.message : String(stopError),
            });
          }
        }

        // Delete subscription document
        await subscriptionDoc.ref.delete();
      }

      // Update user settings
      await db.collection("Users").doc(userId).update({
        "settings.calendarSettings.google.enabled": false,
        "settings.calendarSettings.google.autoJoinEnabled": false,
      });

      // Cancel any pending scheduled meetings for this user from Google
      const scheduledMeetings = await db
        .collection("ScheduledMeetings")
        .where("userId", "==", userId)
        .where("provider", "==", "google")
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

      logger.info(`Disabled Google Calendar sync for user ${userId}`);

      return {
        success: true,
        message: "Google Calendar sync disabled",
      };
    } catch (error) {
      logger.error("Error disabling Google Calendar sync", {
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
