/**
 * Unified Force Calendar Sync
 * Manually trigger a sync of upcoming meetings for all enabled providers
 */

import { onCall, CallableRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { hasValidConnection } from "../../oauth/tokenManager";
import { 
  fetchGoogleCalendarEvents, 
  getGoogleEventUpdates, 
  applyEventUpdates as applyGoogleUpdates 
} from "./google/webhook";
import { 
  fetchMicrosoftCalendarEvents, 
  getMicrosoftEventUpdates, 
  applyEventUpdates as applyMicrosoftUpdates 
} from "./microsoft/webhook";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");
const microsoftClientId = defineSecret("MICROSOFT_CLIENT_ID");
const microsoftClientSecret = defineSecret("MICROSOFT_CLIENT_SECRET");

export const forceCalendarSync = onCall(
  {
    secrets: [
      googleClientId, 
      googleClientSecret, 
      microsoftClientId, 
      microsoftClientSecret
    ],
    timeoutSeconds: 300, // Longer timeout for multiple syncs
    memory: "1GiB",
  },
  async (request: CallableRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;
    const db = getFirestoreInstance();

    try {
      // 1. Get user settings to determine enabled providers
      const userDoc = await db.collection("Users").doc(userId).get();
      const userData = userDoc.data();
      
      const googleEnabled = userData?.settings?.calendarSettings?.google?.enabled;
      const microsoftEnabled = userData?.settings?.calendarSettings?.microsoft?.enabled;
      
      const defaultProjectId = userData?.settings?.defaultProjectId || 
                             userData?.settings?.calendarSettings?.google?.defaultProjectId || 
                             userData?.settings?.calendarSettings?.microsoft?.defaultProjectId;

      if (!defaultProjectId) {
         throw new HttpsError(
          "failed-precondition",
          "No default project configured. Please set a default project in settings."
        );
      }

      // Get user's autoJoinBot setting
      const autoJoinBot = userData?.settings?.autoJoinBot !== false; // Default to true for backward compatibility

      const syncResults: { google: string; microsoft: string } = { google: "skipped", microsoft: "skipped" };
      
      // 2. Fetch events from enabled providers (Parallel External Calls)
      // These must be done OUTSIDE the transaction
      const fetchPromises: Promise<any>[] = [];
      let googleEvents: any[] = [];
      let microsoftEvents: any[] = [];

      if (googleEnabled) {
        if (await hasValidConnection(userId, "google")) {
            // Get sync token
            const subscriptionDoc = await db
                .collection("Users")
                .doc(userId)
                .collection("CalendarSubscriptions")
                .doc("google")
                .get();
            const syncToken = subscriptionDoc.data()?.syncToken;

            // Fetch
            fetchPromises.push(
                fetchGoogleCalendarEvents(
                    userId, 
                    googleClientId.value(), 
                    googleClientSecret.value(), 
                    syncToken
                ).then(result => {
                    googleEvents = result.events;
                    syncResults.google = "fetched";
                    return result; // return result if we want to update sync token later
                }).catch(err => {
                    logger.error("Error fetching Google events", { error: err });
                    syncResults.google = "failed";
                })
            );
        } else {
             syncResults.google = "not_connected";
        }
      }

      if (microsoftEnabled) {
        if (await hasValidConnection(userId, "microsoft")) {
            fetchPromises.push(
                fetchMicrosoftCalendarEvents(
                    userId,
                    microsoftClientId.value(),
                    microsoftClientSecret.value()
                ).then(events => {
                    microsoftEvents = events;
                    syncResults.microsoft = "fetched";
                }).catch(err => {
                    logger.error("Error fetching Microsoft events", { error: err });
                     syncResults.microsoft = "failed";
                })
            );
        } else {
            syncResults.microsoft = "not_connected";
        }
      }

      await Promise.all(fetchPromises);

      // 3. Execute Unified Transaction
      // Reads first, then Writes
      if (syncResults.google === "fetched" || syncResults.microsoft === "fetched") {
          await db.runTransaction(async (t) => {
             // A. Transactional Reads
             let googleOps: any[] = [];
             let microsoftOps: any[] = [];

             if (syncResults.google === "fetched" && googleEvents.length > 0) {
                 googleOps = await getGoogleEventUpdates(googleEvents, userId, defaultProjectId, t, autoJoinBot);
             }

             if (syncResults.microsoft === "fetched" && microsoftEvents.length > 0) {
                 microsoftOps = await getMicrosoftEventUpdates(microsoftEvents, userId, defaultProjectId, t, autoJoinBot);
             }

             // B. Transactional Writes
             if (googleOps.length > 0) {
                 await applyGoogleUpdates(googleOps, t);
             }
             if (microsoftOps.length > 0) {
                 await applyMicrosoftUpdates(microsoftOps, t);
             }
          });
          
          logger.info(`Unified calendar sync completed for user ${userId}`, syncResults);
      } else {
          logger.info(`No calendars synced for user ${userId}`, syncResults);
      }

      return {
        success: true,
        results: syncResults
      };

    } catch (error) {
      logger.error("Error in unified calendar sync", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
      
      if (error instanceof HttpsError) {
        throw error;
      }
      
      throw new HttpsError("internal", "Failed to sync calendars");
    }
  }
);
