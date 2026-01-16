/**
 * Microsoft OAuth Callback Handler
 * Handles the redirect from Microsoft after user authorization
 */

import { onRequest } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { createMsalClient, exchangeMicrosoftCode, getMicrosoftUserEmail } from "./client";
import { saveOAuthToken } from "../tokenManager";
import { Client } from "@microsoft/microsoft-graph-client";

const microsoftClientId = defineSecret("MICROSOFT_CLIENT_ID");
const microsoftClientSecret = defineSecret("MICROSOFT_CLIENT_SECRET");
const microsoftOAuthRedirectUrl = defineString("MICROSOFT_OAUTH_REDIRECT_URL", {
  default: "https://us-central1-knowcap-ai.cloudfunctions.net/microsoftOAuthCallback",
});
const frontendOAuthSuccessUrl = defineString("FRONTEND_OAUTH_SUCCESS_URL", {
  default: "https://app.knowcap.ai/settings",
});

/**
 * OAuth callback endpoint
 * Microsoft redirects here after user authorization
 */
export const microsoftOAuthCallback = onRequest(
  {
    secrets: [microsoftClientId, microsoftClientSecret],
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (req, res) => {
    const { code, state, error, error_description } = req.query;

    const frontendUrl = frontendOAuthSuccessUrl.value();

    // Handle error from Microsoft
    if (error) {
      logger.warn("Microsoft OAuth error", { error, error_description });
      res.redirect(`${frontendUrl}?success=false&error=${encodeURIComponent(String(error))}&provider=microsoft&path=integrations`);
      return;
    }

    // Validate required parameters
    if (!code || !state) {
      logger.warn("Missing code or state in Microsoft OAuth callback");
      res.redirect(`${frontendUrl}?success=false&error=missing_parameters&provider=microsoft&path=integrations`);
      return;
    }

    try {
      const db = getFirestoreInstance();

      // Verify state token
      const stateDoc = await db.collection("OAuthStates").doc(String(state)).get();

      if (!stateDoc.exists) {
        logger.warn("Invalid state token in Microsoft OAuth callback");
        res.redirect(`${frontendUrl}?success=false&error=invalid_state&provider=microsoft&path=integrations`);
        return;
      }

      const stateData = stateDoc.data();

      if (!stateData || stateData.provider !== "microsoft") {
        logger.warn("State token provider mismatch");
        res.redirect(`${frontendUrl}?success=false&error=invalid_state&provider=microsoft&path=integrations`);
        return;
      }

      // Check if state is expired
      const expiresAt = stateData.expiresAt?.toDate?.() || stateData.expiresAt;
      if (expiresAt && new Date(expiresAt) < new Date()) {
        logger.warn("Expired state token in Microsoft OAuth callback");
        await stateDoc.ref.delete();
        res.redirect(`${frontendUrl}?success=false&error=expired_state&provider=microsoft&path=integrations`);
        return;
      }

      const userId = stateData.userId;

      // Delete the state token (one-time use)
      await stateDoc.ref.delete();

      // Exchange code for tokens
      const cca = createMsalClient(
        microsoftClientId.value(),
        microsoftClientSecret.value()
      );

      const tokens = await exchangeMicrosoftCode(
        cca,
        String(code),
        microsoftOAuthRedirectUrl.value()
      );

      // Get user email for display purposes
      const graphClient = Client.init({
        authProvider: (done) => {
          done(null, tokens.accessToken);
        },
      });
      const email = await getMicrosoftUserEmail(graphClient);

      // Save tokens to Firestore
      await saveOAuthToken(
        userId,
        "microsoft",
        tokens.accessToken,
        tokens.refreshToken,
        tokens.expiresIn,
        tokens.scope
      );

      // Update user document with Microsoft email if available
      if (email) {
        await db.collection("Users").doc(userId).update({
          "connectedAccounts.microsoft.email": email,
          "connectedAccounts.microsoft.connectedAt": new Date(),
        });
      }

      logger.info(`Successfully connected Microsoft account for user ${userId}`);

      // Redirect to frontend with success
      res.redirect(`${frontendUrl}?success=true&provider=microsoft&path=integrations`);
    } catch (error) {
      logger.error("Error in Microsoft OAuth callback", {
        error: error instanceof Error ? error.message : String(error),
      });
      res.redirect(`${frontendUrl}?success=false&error=exchange_failed&provider=microsoft&path=integrations`);
    }
  }
);
