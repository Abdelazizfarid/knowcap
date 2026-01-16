/**
 * Microsoft OAuth Client Helper
 */

import { ConfidentialClientApplication, Configuration } from "@azure/msal-node";
import { Client } from "@microsoft/microsoft-graph-client";
import { getValidAccessToken } from "../tokenManager";

// Microsoft Graph scopes needed for Calendar access
export const MICROSOFT_SCOPES = [
  "offline_access",
  "User.Read",
  "Calendars.Read",
  "OnlineMeetings.Read",
];

/**
 * Create MSAL configuration
 */
export function createMsalConfig(
  clientId: string,
  clientSecret: string
): Configuration {
  return {
    auth: {
      clientId,
      clientSecret,
      authority: "https://login.microsoftonline.com/common",
    },
  };
}

/**
 * Create MSAL Confidential Client Application
 */
export function createMsalClient(
  clientId: string,
  clientSecret: string
): ConfidentialClientApplication {
  const config = createMsalConfig(clientId, clientSecret);
  return new ConfidentialClientApplication(config);
}

/**
 * Generate Microsoft OAuth authorization URL
 */
export function generateMicrosoftAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: MICROSOFT_SCOPES.join(" "),
    state,
    prompt: "consent",
  });

  return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`;
}

/**
 * Exchange authorization code for tokens
 */
export async function exchangeMicrosoftCode(
  cca: ConfidentialClientApplication,
  code: string,
  redirectUri: string
): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope: string;
}> {
  const result = await cca.acquireTokenByCode({
    code,
    scopes: MICROSOFT_SCOPES,
    redirectUri,
  });

  if (!result?.accessToken) {
    throw new Error("No access token returned from Microsoft");
  }

  // MSAL doesn't expose refresh token directly in the result
  // We need to get it from the cache
  const tokenCache = cca.getTokenCache();
  const serializedCache = await tokenCache.serialize();
  const cacheData = JSON.parse(serializedCache);

  // Find the refresh token in the cache
  let refreshToken = "";
  if (cacheData.RefreshToken) {
    const refreshTokenKeys = Object.keys(cacheData.RefreshToken);
    if (refreshTokenKeys.length > 0) {
      refreshToken = cacheData.RefreshToken[refreshTokenKeys[0]]?.secret || "";
    }
  }

  if (!refreshToken) {
    throw new Error("No refresh token obtained from Microsoft");
  }

  return {
    accessToken: result.accessToken,
    refreshToken,
    expiresIn: result.expiresOn
      ? Math.floor((result.expiresOn.getTime() - Date.now()) / 1000)
      : 3600,
    scope: result.scopes.join(" "),
  };
}

/**
 * Get authenticated Microsoft Graph client
 */
export async function getAuthenticatedGraphClient(
  userId: string,
  clientId: string,
  clientSecret: string
): Promise<Client | null> {
  const accessToken = await getValidAccessToken(
    userId,
    "microsoft",
    clientId,
    clientSecret
  );

  if (!accessToken) {
    return null;
  }

  return Client.init({
    authProvider: (done) => {
      done(null, accessToken);
    },
  });
}

/**
 * Get user email from Microsoft Graph
 */
export async function getMicrosoftUserEmail(
  graphClient: Client
): Promise<string | null> {
  try {
    const user = await graphClient.api("/me").select("mail,userPrincipalName").get();
    return user.mail || user.userPrincipalName || null;
  } catch {
    return null;
  }
}
