/**
 * Google OAuth Callback Handler
 * Handles the redirect from Google after user authorization
 */

import { onRequest } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { createGoogleOAuth2Client, exchangeGoogleCode, getGoogleUserEmail } from "./client";
import { saveOAuthToken } from "../tokenManager";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");
const googleOAuthRedirectUrl = defineString("GOOGLE_OAUTH_REDIRECT_URL", {
  default: "https://us-central1-knowcap-ai.cloudfunctions.net/googleOAuthCallback",
});
const frontendOAuthSuccessUrl = defineString("FRONTEND_OAUTH_SUCCESS_URL", {
  default: "https://app.knowcap.ai/settings",
});

/**
 * OAuth callback endpoint
 * Google redirects here after user authorization
 */
export const googleOAuthCallback = onRequest(
  {
    secrets: [googleClientId, googleClientSecret],
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (req, res) => {
    const { code, state, error } = req.query;

    const frontendUrl = frontendOAuthSuccessUrl.value();

    // Handle error from Google
    if (error) {
      logger.warn("Google OAuth error", { error });
      res.redirect(`${frontendUrl}?success=false&error=${encodeURIComponent(String(error))}&provider=google&path=integrations`);
      return;
    }

    // Validate required parameters
    if (!code || !state) {
      logger.warn("Missing code or state in Google OAuth callback");
      res.redirect(`${frontendUrl}?success=false&error=missing_parameters&provider=google&path=integrations`);
      return;
    }

    try {
      const db = getFirestoreInstance();

      // Verify state token
      const stateDoc = await db.collection("OAuthStates").doc(String(state)).get();

      if (!stateDoc.exists) {
        logger.warn("Invalid state token in Google OAuth callback");
        res.redirect(`${frontendUrl}?success=false&error=invalid_state&provider=google&path=integrations`);
        return;
      }

      const stateData = stateDoc.data();

      if (!stateData || stateData.provider !== "google") {
        logger.warn("State token provider mismatch");
        res.redirect(`${frontendUrl}?success=false&error=invalid_state&provider=google&path=integrations`);
        return;
      }

      // Check if state is expired
      const expiresAt = stateData.expiresAt?.toDate?.() || stateData.expiresAt;
      if (expiresAt && new Date(expiresAt) < new Date()) {
        logger.warn("Expired state token in Google OAuth callback");
        await stateDoc.ref.delete();
        res.redirect(`${frontendUrl}?success=false&error=expired_state&provider=google&path=integrations`);
        return;
      }

      const userId = stateData.userId;

      // Delete the state token (one-time use)
      await stateDoc.ref.delete();

      // Exchange code for tokens
      const oauth2Client = createGoogleOAuth2Client(
        googleClientId.value(),
        googleClientSecret.value(),
        googleOAuthRedirectUrl.value()
      );

      const tokens = await exchangeGoogleCode(oauth2Client, String(code));

      // Get user email for display purposes
      oauth2Client.setCredentials({
        access_token: tokens.accessToken,
      });
      const email = await getGoogleUserEmail(oauth2Client);

      // Save tokens to Firestore
      await saveOAuthToken(
        userId,
        "google",
        tokens.accessToken,
        tokens.refreshToken,
        tokens.expiresIn,
        tokens.scope
      );

      // Update user document with Google email if available
      if (email) {
        await db.collection("Users").doc(userId).update({
          "connectedAccounts.google.email": email,
          "connectedAccounts.google.connectedAt": new Date(),
        });
      }

      logger.info(`Successfully connected Google account for user ${userId}`);

      // Redirect to frontend with success
      res.redirect(`${frontendUrl}?success=true&provider=google&path=integrations`);
    } catch (error) {
      logger.error("Error in Google OAuth callback", {
        error: error instanceof Error ? error.message : String(error),
      });
      res.redirect(`${frontendUrl}?success=false&error=exchange_failed&provider=google&path=integrations`);
    }
  }
);
