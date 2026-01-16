import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";

interface GetOrganizationMembersRequest {
  auth?: {
    uid: string;
  };
  data: {
    organizationId: string;
    role?: string; // Optional role filter
  };
}

export const getOrganizationMembers = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB" },
  async (request: GetOrganizationMembersRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const { organizationId, role } = request.data;

    if (!organizationId) {
      throw new HttpsError("invalid-argument", "organizationId is required.");
    }

    const db = getFirestoreInstance();

    try {
      // Verify user is a member of the organization
      const memberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(uid);
      const memberDoc = await memberRef.get();

      if (!memberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "You are not a member of this organization."
        );
      }

      // Get all members (excluding soft-deleted ones)
      const membersSnapshot = await db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .get();

      let members = membersSnapshot.docs
        .filter((doc) => doc.data()?.deleted !== true)
        .map((doc) => ({
          userId: doc.id,
          ...doc.data(),
        }));

      // Filter by role if provided
      if (role) {
        members = members.filter((member: any) => member.role === role);
      }

      return { members };
    } catch (error) {
      logger.error("Error getting organization members:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to get members: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }
);
