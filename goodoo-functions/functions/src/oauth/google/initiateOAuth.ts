/**
 * Initiate Google OAuth Flow
 * Returns the authorization URL for the frontend to redirect to
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { createGoogleOAuth2Client, generateGoogleAuthUrl } from "./client";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");
const googleOAuthRedirectUrl = defineString("GOOGLE_OAUTH_REDIRECT_URL", {
  default: "https://us-central1-knowcap-ai.cloudfunctions.net/googleOAuthCallback",
});

interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: Record<string, unknown>;
}

/**
 * Generate OAuth URL for Google authentication
 * The frontend should redirect the user to this URL
 */
export const initiateGoogleOAuth = onCall(
  {
    secrets: [googleClientId, googleClientSecret],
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
        provider: "google",
        createdAt: FieldValue.serverTimestamp(),
        // State expires in 10 minutes
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      // Create OAuth client and generate auth URL
      const oauth2Client = createGoogleOAuth2Client(
        googleClientId.value(),
        googleClientSecret.value(),
        googleOAuthRedirectUrl.value()
      );

      const authUrl = generateGoogleAuthUrl(oauth2Client, state);

      logger.info(`Generated Google OAuth URL for user ${userId}`);

      return {
        success: true,
        authUrl,
      };
    } catch (error) {
      logger.error("Error initiating Google OAuth", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
      throw new HttpsError("internal", "Failed to initiate Google OAuth");
    }
  }
);
