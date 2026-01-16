/**
 * Initiate Microsoft OAuth Flow
 * Returns the authorization URL for the frontend to redirect to
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { generateMicrosoftAuthUrl } from "./client";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";

const microsoftClientId = defineSecret("MICROSOFT_CLIENT_ID");
const microsoftOAuthRedirectUrl = defineString("MICROSOFT_OAUTH_REDIRECT_URL", {
  default: "https://us-central1-knowcap-ai.cloudfunctions.net/microsoftOAuthCallback",
});

interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: Record<string, unknown>;
}

/**
 * Generate OAuth URL for Microsoft authentication
 * The frontend should redirect the user to this URL
 */
export const initiateMicrosoftOAuth = onCall(
  {
    secrets: [microsoftClientId],
    memory: "1GiB",
  },
  async (request: CallableRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;

    try {
      // Generate a unique state token to prevent CSRF
      const state = uuidv4();

      // Store the state token temporarily for verification during callback
      const db = getFirestoreInstance();
      await db.collection("OAuthStates").doc(state).set({
        userId,
        provider: "microsoft",
        createdAt: FieldValue.serverTimestamp(),
        // State expires in 10 minutes
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      // Generate auth URL
      const authUrl = generateMicrosoftAuthUrl(
        microsoftClientId.value(),
        microsoftOAuthRedirectUrl.value(),
        state
      );

      logger.info(`Generated Microsoft OAuth URL for user ${userId}`);

      return {
        success: true,
        authUrl,
      };
    } catch (error) {
      logger.error("Error initiating Microsoft OAuth", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
      throw new HttpsError("internal", "Failed to initiate Microsoft OAuth");
    }
  }
);
