/**
 * OAuth Token Manager
 * Handles storage, retrieval, and refresh of OAuth tokens
 */

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import { google } from "googleapis";
import { ConfidentialClientApplication } from "@azure/msal-node";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { OAuthToken, OAuthProvider } from "./types";

// Token refresh buffer (refresh 5 minutes before expiry)
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

/**
 * Get OAuth token for a user and provider
 */
export async function getOAuthToken(
  userId: string,
  provider: OAuthProvider
): Promise<OAuthToken | null> {
  const db = getFirestoreInstance();
  const tokenDoc = await db
    .collection("Users")
    .doc(userId)
    .collection("OAuthTokens")
    .doc(provider)
    .get();

  if (!tokenDoc.exists) {
    return null;
  }

  return tokenDoc.data() as OAuthToken;
}

/**
 * Save OAuth token for a user
 */
export async function saveOAuthToken(
  userId: string,
  provider: OAuthProvider,
  accessToken: string,
  refreshToken: string,
  expiresIn: number,
  scope: string
): Promise<void> {
  const db = getFirestoreInstance();
  const now = Timestamp.now();
  const expiresAt = Timestamp.fromMillis(Date.now() + expiresIn * 1000);

  const tokenData: OAuthToken = {
    provider,
    accessToken,
    refreshToken,
    expiresAt,
    scope,
    metadata: {
      createdAt: now,
      updatedAt: now,
    },
  };

  await db
    .collection("Users")
    .doc(userId)
    .collection("OAuthTokens")
    .doc(provider)
    .set(tokenData);

  logger.info(`Saved OAuth token for user ${userId}, provider ${provider}`);
}

/**
 * Update OAuth token (after refresh)
 */
export async function updateOAuthToken(
  userId: string,
  provider: OAuthProvider,
  accessToken: string,
  expiresIn: number,
  refreshToken?: string
): Promise<void> {
  const db = getFirestoreInstance();
  const expiresAt = Timestamp.fromMillis(Date.now() + expiresIn * 1000);

  const updateData: Record<string, unknown> = {
    accessToken,
    expiresAt,
    "metadata.updatedAt": FieldValue.serverTimestamp(),
  };

  if (refreshToken) {
    updateData.refreshToken = refreshToken;
  }

  await db
    .collection("Users")
    .doc(userId)
    .collection("OAuthTokens")
    .doc(provider)
    .update(updateData);

  logger.info(`Updated OAuth token for user ${userId}, provider ${provider}`);
}

/**
 * Delete OAuth token for a user
 */
export async function deleteOAuthToken(
  userId: string,
  provider: OAuthProvider
): Promise<void> {
  const db = getFirestoreInstance();
  await db
    .collection("Users")
    .doc(userId)
    .collection("OAuthTokens")
    .doc(provider)
    .delete();

  logger.info(`Deleted OAuth token for user ${userId}, provider ${provider}`);
}

/**
 * Check if token needs refresh
 */
export function tokenNeedsRefresh(token: OAuthToken): boolean {
  const expiresAtMs = token.expiresAt.toMillis();
  return Date.now() >= expiresAtMs - TOKEN_REFRESH_BUFFER_MS;
}

/**
 * Get a valid access token, refreshing if necessary
 */
export async function getValidAccessToken(
  userId: string,
  provider: OAuthProvider,
  clientId: string,
  clientSecret: string
): Promise<string | null> {
  const token = await getOAuthToken(userId, provider);

  if (!token) {
    logger.warn(`No OAuth token found for user ${userId}, provider ${provider}`);
    return null;
  }

  if (!tokenNeedsRefresh(token)) {
    return token.accessToken;
  }

  // Token needs refresh
  logger.info(`Refreshing OAuth token for user ${userId}, provider ${provider}`);

  try {
    if (provider === "google") {
      return await refreshGoogleToken(userId, token, clientId, clientSecret);
    } else {
      return await refreshMicrosoftToken(userId, token, clientId, clientSecret);
    }
  } catch (error) {
    logger.error(`Failed to refresh token for user ${userId}, provider ${provider}`, {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * Refresh Google OAuth token
 */
async function refreshGoogleToken(
  userId: string,
  token: OAuthToken,
  clientId: string,
  clientSecret: string
): Promise<string> {
  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({
    refresh_token: token.refreshToken,
  });

  const { credentials } = await oauth2Client.refreshAccessToken();

  if (!credentials.access_token) {
    throw new Error("No access token returned from Google");
  }

  await updateOAuthToken(
    userId,
    "google",
    credentials.access_token,
    credentials.expiry_date
      ? Math.floor((credentials.expiry_date - Date.now()) / 1000)
      : 3600,
    credentials.refresh_token || undefined
  );

  return credentials.access_token;
}

/**
 * Refresh Microsoft OAuth token
 */
async function refreshMicrosoftToken(
  userId: string,
  token: OAuthToken,
  clientId: string,
  clientSecret: string
): Promise<string> {
  const msalConfig = {
    auth: {
      clientId,
      clientSecret,
      authority: "https://login.microsoftonline.com/common",
    },
  };

  const cca = new ConfidentialClientApplication(msalConfig);

  const result = await cca.acquireTokenByRefreshToken({
    refreshToken: token.refreshToken,
    scopes: token.scope.split(" "),
  });

  if (!result?.accessToken) {
    throw new Error("No access token returned from Microsoft");
  }

  await updateOAuthToken(
    userId,
    "microsoft",
    result.accessToken,
    result.expiresOn
      ? Math.floor((result.expiresOn.getTime() - Date.now()) / 1000)
      : 3600
  );

  return result.accessToken;
}

/**
 * Check if user has a valid connection for a provider
 */
export async function hasValidConnection(
  userId: string,
  provider: OAuthProvider
): Promise<boolean> {
  const token = await getOAuthToken(userId, provider);
  return token !== null;
}
