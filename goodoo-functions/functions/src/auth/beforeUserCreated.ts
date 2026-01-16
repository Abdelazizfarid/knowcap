import * as admin from "firebase-admin";
import { beforeUserCreated } from "firebase-functions/v2/identity";
import * as logger from "firebase-functions/logger";

// Initialize Firebase Admin if not already initialized
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

/**
 * Firebase Authentication beforeUserCreated hook
 * Creates a user document in Firestore with a 'pending' status.
 * The rest of the user setup is handled by the onUserCreated function.
 */
export const createUserDocument = beforeUserCreated(
  {
    timeoutSeconds: 30,    // Increase timeout from 7 to 30 seconds
    memory: "1GiB",        // Ensure enough memory
    minInstances: 1,       // Keep 1 instance always warm (no cold starts)
  },
  async (event) => {
    try {
      if (!event.data) {
        logger.error("No user data provided in event");
        return;
      }

      const { email, displayName, uid } = event.data;
      const now = new Date();
      const userRef = db.collection("Users").doc(uid);

      const nameParts = displayName?.split(" ") || [];
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";

      await userRef.set({
        displayName: displayName || "",
        firstName,
        lastName,
        email: email || "",
        status: "pending", // Set status to pending
        activityStatus: "active", // Initialize activity status
        metadata: {
          createdAt: now,
          updatedAt: now,
        },
      });

      logger.info(`Initial user document created for ${uid} with pending status.`);
    } catch (error) {
      logger.error("Error creating initial user document:", error);
      // We don't re-throw the error to ensure the user account is still created in Firebase Auth
    }
  }
);
