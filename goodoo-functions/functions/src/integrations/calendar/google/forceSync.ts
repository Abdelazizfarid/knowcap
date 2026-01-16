/**
 * Force Google Calendar Sync
 * Manually trigger a sync of upcoming meetings
 */

import { onCall, CallableRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../../../utils/firebaseAdmin";
import { processGoogleCalendarEvents } from "./webhook";
import { hasValidConnection } from "../../../oauth/tokenManager";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");

export const forceGoogleCalendarSync = onCall(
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
      // Check if user has Google connection
      if (!(await hasValidConnection(userId, "google"))) {
        throw new HttpsError(
          "failed-precondition",
          "Google account not connected. Please connect your Google account first."
        );
      }

      // Get user settings for project ID
      const userDoc = await db.collection("Users").doc(userId).get();
      const userData = userDoc.data();
      
      if (!userData?.settings?.calendarSettings?.google?.enabled) {
         throw new HttpsError(
          "failed-precondition",
          "Google Calendar sync is not enabled for this user."
        );
      }

      const defaultProjectId = userData?.settings?.defaultProjectId || userData?.settings?.calendarSettings?.google?.defaultProjectId;

      if (!defaultProjectId) {
        throw new HttpsError(
          "failed-precondition",
          "No default project configured. Please set a default project in settings."
        );
      }

      logger.info(`Force syncing Google Calendar for user ${userId} to project ${defaultProjectId}`);

      // Get current sync token if available
      const subscriptionDoc = await db
        .collection("Users")
        .doc(userId)
        .collection("CalendarSubscriptions")
        .doc("google")
        .get();
      const syncToken = subscriptionDoc.data()?.syncToken;

      try {
        await processGoogleCalendarEvents(
          userId,
          defaultProjectId,
          googleClientId.value(),
          googleClientSecret.value(),
          syncToken
        );

        return {
          success: true,
          message: "Google Calendar sync triggered successfully",
        };
      } catch (processError) {
        const errorMessage = processError instanceof Error ? processError.message : String(processError);
        const errorStack = processError instanceof Error ? processError.stack : undefined;
        logger.error(`Error in processGoogleCalendarEvents: ${errorMessage}`, {
          error: errorMessage,
          stack: errorStack,
          userId,
          defaultProjectId,
        });
        throw processError;
      }
    } catch (error) {
      logger.error("Error forcing Google Calendar sync", {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        userId,
      });
      
      if (error instanceof HttpsError) {
        throw error;
      }
      
      // Provide more context in the error message
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new HttpsError(
        "internal", 
        `Failed to force calendar sync: ${errorMessage}`
      );
    }
  }
);
