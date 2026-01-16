/**
 * Renew Google Calendar Subscriptions
 * Scheduled function to renew watch channels before they expire
 */

import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { google } from "googleapis";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance } from "../../../utils/firebaseAdmin";
import { getAuthenticatedGoogleClient } from "../../../oauth/google/client";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");
const googleCalendarWebhookUrl = defineString("GOOGLE_CALENDAR_WEBHOOK_URL", {
  default: "https://us-central1-knowcap-ai.cloudfunctions.net/googleCalendarWebhook",
});

/**
 * Scheduled function to renew Google Calendar subscriptions
 * Runs daily to check for expiring subscriptions
 */
export const renewGoogleCalendarSubscriptions = onSchedule(
  {
    schedule: "0 0 * * *", // Every day at midnight
    secrets: [googleClientId, googleClientSecret],
    timeoutSeconds: 300,
    memory: "1GiB",
  },
  async () => {
    const db = getFirestoreInstance();
    logger.info("Starting Google Calendar subscription renewal check");

    // Find all Google calendar subscriptions expiring in the next 24 hours
    const expirationThreshold = new Date();
    expirationThreshold.setDate(expirationThreshold.getDate() + 1);

    try {
      // Get all users with Google calendar subscriptions
      const usersSnapshot = await db.collection("Users").get();

      let renewed = 0;
      let failed = 0;

      for (const userDoc of usersSnapshot.docs) {
        const userId = userDoc.id;

        try {
          const subscriptionDoc = await db
            .collection("Users")
            .doc(userId)
            .collection("CalendarSubscriptions")
            .doc("google")
            .get();

          if (!subscriptionDoc.exists) {
            continue;
          }

          const subData = subscriptionDoc.data();
          if (!subData) continue;

          const expiration = subData.expiration?.toDate?.();
          if (!expiration || expiration > expirationThreshold) {
            // Not expiring soon, skip
            continue;
          }

          logger.info(`Renewing Google Calendar subscription for user ${userId}`);

          // Get authenticated client
          const oauth2Client = await getAuthenticatedGoogleClient(
            userId,
            googleClientId.value(),
            googleClientSecret.value()
          );

          if (!oauth2Client) {
            logger.warn(`No valid OAuth client for user ${userId}, skipping renewal`);
            failed++;
            continue;
          }

          const calendar = google.calendar({ version: "v3", auth: oauth2Client });

          // Stop old watch channel
          if (subData.channelId && subData.resourceId) {
            try {
              await calendar.channels.stop({
                requestBody: {
                  id: subData.channelId,
                  resourceId: subData.resourceId,
                },
              });
            } catch {
              // Channel might already be expired, continue
            }
          }

          // Create new watch channel
          const newChannelId = uuidv4();
          const newExpiration = new Date();
          newExpiration.setDate(newExpiration.getDate() + 7);

          const watchResponse = await calendar.events.watch({
            calendarId: "primary",
            requestBody: {
              id: newChannelId,
              type: "web_hook",
              address: googleCalendarWebhookUrl.value(),
              token: userId,
              expiration: String(newExpiration.getTime()),
            },
          });

          // Update subscription
          await subscriptionDoc.ref.update({
            channelId: newChannelId,
            resourceId: watchResponse.data.resourceId,
            expiration: Timestamp.fromDate(newExpiration),
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });

          logger.info(`Renewed Google Calendar subscription for user ${userId}`, {
            newChannelId,
            newExpiration: newExpiration.toISOString(),
          });

          renewed++;
        } catch (error) {
          logger.error(`Failed to renew subscription for user ${userId}`, {
            error: error instanceof Error ? error.message : String(error),
          });
          failed++;
        }
      }

      logger.info("Completed Google Calendar subscription renewal check", {
        renewed,
        failed,
      });
    } catch (error) {
      logger.error("Error in subscription renewal job", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
);
