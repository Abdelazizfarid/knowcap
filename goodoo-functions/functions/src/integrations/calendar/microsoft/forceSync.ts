/**
 * Force Microsoft Calendar Sync
 * Manually trigger a sync of upcoming meetings
 */

import { onCall, CallableRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../../../utils/firebaseAdmin";
import { processMicrosoftCalendarEvents } from "./webhook";
import { hasValidConnection } from "../../../oauth/tokenManager";

const microsoftClientId = defineSecret("MICROSOFT_CLIENT_ID");
const microsoftClientSecret = defineSecret("MICROSOFT_CLIENT_SECRET");

export const forceMicrosoftCalendarSync = onCall(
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
      // Check if user has Microsoft connection
      if (!(await hasValidConnection(userId, "microsoft"))) {
        throw new HttpsError(
          "failed-precondition",
          "Microsoft account not connected. Please connect your Microsoft account first."
        );
      }

      // Get user settings for project ID
      const userDoc = await db.collection("Users").doc(userId).get();
      const userData = userDoc.data();
      
      if (!userData?.settings?.calendarSettings?.microsoft?.enabled) {
         throw new HttpsError(
          "failed-precondition",
          "Microsoft Calendar sync is not enabled for this user."
        );
      }

      const defaultProjectId = userData?.settings?.defaultProjectId || userData?.settings?.calendarSettings?.microsoft?.defaultProjectId;

      if (!defaultProjectId) {
        throw new HttpsError(
          "failed-precondition",
          "No default project configured. Please set a default project in settings."
        );
      }

      logger.info(`Force syncing Microsoft Calendar for user ${userId} to project ${defaultProjectId}`);

      await processMicrosoftCalendarEvents(
        userId,
        defaultProjectId,
        microsoftClientId.value(),
        microsoftClientSecret.value()
      );

      return {
        success: true,
        message: "Microsoft Calendar sync triggered successfully",
      };
    } catch (error) {
      logger.error("Error forcing Microsoft Calendar sync", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
      
      if (error instanceof HttpsError) {
        throw error;
      }
      
      throw new HttpsError("internal", "Failed to force calendar sync");
    }
  }
);
