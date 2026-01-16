import { onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import * as admin from "firebase-admin";

// Ensure Firebase Admin is initialized
if (!admin.apps.length) {
  admin.initializeApp();
}

interface CreateCustomTokenRequest {
  data: {
    idToken: string;
  };
}

export const createCustomToken = onCall(
  {
    memory: "1GiB",
  },
  async (request: CreateCustomTokenRequest) => {
  const { idToken } = request.data;

  if (!idToken) {
    logger.error("No idToken provided in request.");
    throw new Error("Authentication token is required.");
  }

  try {
    // Verify the ID token passed from the client.
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const uid = decodedToken.uid;

    // Create a custom token for the verified user.
    const customToken = await admin.auth().createCustomToken(uid);

    logger.info(`Successfully created custom token for UID: ${uid}`);
    return { customToken };
  } catch (error) {
    logger.error("Error creating custom token:", error);
    // Throw a specific error for the client to handle.
    throw new Error("Invalid token or authentication error.");
  }
});
