/**
 * Renew Microsoft Calendar Subscriptions
 * Scheduled function to renew Graph API subscriptions before they expire
 */

import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance } from "../../../utils/firebaseAdmin";
import { getAuthenticatedGraphClient } from "../../../oauth/microsoft/client";

const microsoftClientId = defineSecret("MICROSOFT_CLIENT_ID");
const microsoftClientSecret = defineSecret("MICROSOFT_CLIENT_SECRET");
const microsoftCalendarWebhookUrl = defineString("MICROSOFT_CALENDAR_WEBHOOK_URL", {
  default: "https://us-central1-knowcap-ai.cloudfunctions.net/microsoftCalendarWebhook",
});

/**
 * Scheduled function to renew Microsoft Calendar subscriptions
 * Runs daily to check for expiring subscriptions
 */
export const renewMicrosoftCalendarSubscriptions = onSchedule(
  {
    schedule: "0 0 * * *", // Every day at midnight
    secrets: [microsoftClientId, microsoftClientSecret],
    timeoutSeconds: 300,
    memory: "1GiB",
  },
  async () => {
    const db = getFirestoreInstance();
    logger.info("Starting Microsoft Calendar subscription renewal check");

    // Find all Microsoft calendar subscriptions expiring in the next 12 hours
    // (Microsoft allows max 3 days, so we check more frequently)
    const expirationThreshold = new Date();
    expirationThreshold.setHours(expirationThreshold.getHours() + 12);

    try {
      // Get all users with Microsoft calendar subscriptions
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
            .doc("microsoft")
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

          logger.info(`Renewing Microsoft Calendar subscription for user ${userId}`);

          // Get authenticated client
          const graphClient = await getAuthenticatedGraphClient(
            userId,
            microsoftClientId.value(),
            microsoftClientSecret.value()
          );

          if (!graphClient) {
            logger.warn(`No valid Graph client for user ${userId}, skipping renewal`);
            failed++;
            continue;
          }

          // Try to renew the existing subscription
          const newExpiration = new Date();
          newExpiration.setDate(newExpiration.getDate() + 3);

          let newSubscriptionId = subData.channelId;
          let newClientState = subData.clientState;

          try {
            // Try to update the existing subscription
            await graphClient
              .api(`/subscriptions/${subData.channelId}`)
              .patch({
                expirationDateTime: newExpiration.toISOString(),
              });
          } catch {
            // Subscription might be expired, create a new one
            logger.info(`Creating new subscription for user ${userId} (old one may have expired)`);

            newClientState = uuidv4();

            const subscription = await graphClient.api("/subscriptions").post({
              changeType: "created,updated,deleted",
              notificationUrl: microsoftCalendarWebhookUrl.value(),
              resource: "/me/events",
              expirationDateTime: newExpiration.toISOString(),
              clientState: `${userId}:${newClientState}`,
            });

            newSubscriptionId = subscription.id;
          }

          // Update subscription
          await subscriptionDoc.ref.update({
            channelId: newSubscriptionId,
            clientState: newClientState,
            expiration: Timestamp.fromDate(newExpiration),
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });

          logger.info(`Renewed Microsoft Calendar subscription for user ${userId}`, {
            subscriptionId: newSubscriptionId,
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

      logger.info("Completed Microsoft Calendar subscription renewal check", {
        renewed,
        failed,
      });
    } catch (error) {
      logger.error("Error in Microsoft subscription renewal job", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
);
