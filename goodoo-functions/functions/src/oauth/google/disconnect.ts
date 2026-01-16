/**
 * Disconnect Google Account
 * Revokes OAuth tokens and removes all Google integrations
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import { google } from "googleapis";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { getOAuthToken, deleteOAuthToken } from "../tokenManager";
import { cancelScheduledTask } from "../../integrations/calendar/cloudTasks";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");

interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: Record<string, unknown>;
}

/**
 * Disconnect Google account for a user
 * - Revokes OAuth tokens
 * - Stops calendar watch channel
 * - Cancels all scheduled meetings
 * - Removes stored data
 */
export const disconnectGoogleAccount = onCall(
  {
    secrets: [googleClientId, googleClientSecret],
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
      const token = await getOAuthToken(userId, "google");

      if (token) {
        // Try to revoke the token
        try {
          const oauth2Client = new google.auth.OAuth2(
            googleClientId.value(),
            googleClientSecret.value()
          );
          oauth2Client.setCredentials({
            access_token: token.accessToken,
            refresh_token: token.refreshToken,
          });
          await oauth2Client.revokeToken(token.accessToken);
          logger.info(`Revoked Google OAuth token for user ${userId}`);
        } catch (revokeError) {
          // Token might already be revoked, continue anyway
          logger.warn("Failed to revoke Google token", {
            error: revokeError instanceof Error ? revokeError.message : String(revokeError),
          });
        }
      }

      // Stop calendar watch channel if exists
      const subscriptionDoc = await db
        .collection("Users")
        .doc(userId)
        .collection("CalendarSubscriptions")
        .doc("google")
        .get();

      if (subscriptionDoc.exists) {
        const subData = subscriptionDoc.data();

        // Try to stop the watch channel
        if (subData?.channelId && subData?.resourceId && token) {
          try {
            const oauth2Client = new google.auth.OAuth2(
              googleClientId.value(),
              googleClientSecret.value()
            );
            oauth2Client.setCredentials({
              access_token: token.accessToken,
            });
            const calendar = google.calendar({ version: "v3", auth: oauth2Client });
            await calendar.channels.stop({
              requestBody: {
                id: subData.channelId,
                resourceId: subData.resourceId,
              },
            });
          } catch (stopError) {
            // Channel might already be expired
            logger.warn("Failed to stop Google Calendar channel", {
              error: stopError instanceof Error ? stopError.message : String(stopError),
            });
          }
        }

        // Delete subscription document
        await subscriptionDoc.ref.delete();
      }

      // Cancel all scheduled meetings for this user from Google
      const scheduledMeetings = await db
        .collection("ScheduledMeetings")
        .where("userId", "==", userId)
        .where("provider", "==", "google")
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
      await deleteOAuthToken(userId, "google");

      // Update user document
      await db.collection("Users").doc(userId).update({
        "connectedAccounts.google": FieldValue.delete(),
        "settings.calendarSettings.google": FieldValue.delete(),
      });

      logger.info(`Successfully disconnected Google account for user ${userId}`);

      return {
        success: true,
        message: "Google account disconnected successfully",
      };
    } catch (error) {
      logger.error("Error disconnecting Google account", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError("internal", "Failed to disconnect Google account");
    }
  }
);
