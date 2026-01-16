/**
 * Google OAuth Client Helper
 */

import { google, Auth } from "googleapis";
import { getValidAccessToken } from "../tokenManager";

// Google OAuth scopes needed for Drive and Calendar
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/calendar", // Full calendar access needed for watch/push notifications
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
];

/**
 * Create a Google OAuth2 client for authorization flow
 */
export function createGoogleOAuth2Client(
  clientId: string,
  clientSecret: string,
  redirectUri: string
): Auth.OAuth2Client {
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

/**
 * Generate Google OAuth authorization URL
 */
export function generateGoogleAuthUrl(
  oauth2Client: Auth.OAuth2Client,
  state: string
): string {
  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: GOOGLE_SCOPES,
    state,
    prompt: "consent", // Force consent to get refresh token
  });
}

/**
 * Exchange authorization code for tokens
 */
export async function exchangeGoogleCode(
  oauth2Client: Auth.OAuth2Client,
  code: string
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope: string;
}> {
  const { tokens } = await oauth2Client.getToken(code);

  if (!tokens.access_token || !tokens.refresh_token) {
    throw new Error("Missing access_token or refresh_token from Google");
  }

  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresIn: tokens.expiry_date
      ? Math.floor((tokens.expiry_date - Date.now()) / 1000)
      : 3600,
    scope: tokens.scope || GOOGLE_SCOPES.join(" "),
  };
}

/**
 * Get authenticated Google OAuth2 client for API calls
 */
export async function getAuthenticatedGoogleClient(
  userId: string,
  clientId: string,
  clientSecret: string
): Promise<Auth.OAuth2Client | null> {
  const accessToken = await getValidAccessToken(
    userId,
    "google",
    clientId,
    clientSecret
  );

  if (!accessToken) {
    return null;
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({
    access_token: accessToken,
  });

  return oauth2Client;
}

/**
 * Get user email from Google
 */
export async function getGoogleUserEmail(
  oauth2Client: Auth.OAuth2Client
): Promise<string | null> {
  try {
    const oauth2 = google.oauth2({ version: "v2", auth: oauth2Client });
    const { data } = await oauth2.userinfo.get();
    return data.email || null;
  } catch {
    return null;
  }
}
