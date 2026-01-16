import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";

interface GetUserOrganizationsRequest {
  auth?: {
    uid: string;
  };
  data?: Record<string, never>; // No data parameters needed
}

export const getUserOrganizations = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB" },
  async (request: GetUserOrganizationsRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const db = getFirestoreInstance();

    try {
      // Get all organizations where the user is a member
      const organizationsSnapshot = await db
        .collection("Organizations")
        .where("members", "array-contains", uid)
        .get();

      const organizations = await Promise.all(
        organizationsSnapshot.docs.map(async (doc) => {
          // Get the user's role in this organization
          const memberDoc = await doc.ref.collection("Members").doc(uid).get();
          const role = memberDoc.data()?.role || "member";

          return {
            organizationId: doc.id,
            ...doc.data(),
            userRole: role,
          };
        })
      );

      return { organizations };
    } catch (error) {
      logger.error("Error getting user organizations:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to get organizations: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }
);
