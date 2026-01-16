/**
 * Get Connected Accounts
 * Returns the status of connected OAuth accounts for a user
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { ConnectedAccount, OAuthProvider } from "./types";
import { getOAuthToken } from "./tokenManager";

interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: Record<string, unknown>;
}

/**
 * Get all connected accounts for the current user
 */
export const getConnectedAccounts = onCall(
  { memory: "1GiB" },
  async (request: CallableRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;
    const db = getFirestoreInstance();

    try {
      const providers: OAuthProvider[] = ["google", "microsoft"];
      const accounts: ConnectedAccount[] = [];

      // Get user document for email info
      const userDoc = await db.collection("Users").doc(userId).get();
      const userData = userDoc.data();

      for (const provider of providers) {
        const token = await getOAuthToken(userId, provider);
        const connected = token !== null;

        // Get calendar subscription status
        const subscriptionDoc = await db
          .collection("Users")
          .doc(userId)
          .collection("CalendarSubscriptions")
          .doc(provider)
          .get();

        const calendarSyncEnabled = subscriptionDoc.exists;

        // Get auto-join setting
        const autoJoinEnabled =
          userData?.settings?.calendarSettings?.[provider]?.autoJoinEnabled || false;

        // Get stored email
        const email = userData?.connectedAccounts?.[provider]?.email;

        accounts.push({
          provider,
          connected,
          email: email || undefined,
          calendarSyncEnabled,
          autoJoinEnabled,
        });
      }

      logger.info(`Retrieved connected accounts for user ${userId}`);

      return {
        success: true,
        accounts,
      };
    } catch (error) {
      logger.error("Error getting connected accounts", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });

      throw new HttpsError("internal", "Failed to get connected accounts");
    }
  }
);
