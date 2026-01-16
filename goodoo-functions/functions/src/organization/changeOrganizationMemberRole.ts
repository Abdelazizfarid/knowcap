import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { OrganizationRole } from "./types";

interface ChangeOrganizationMemberRoleRequest {
  auth?: {
    uid: string;
  };
  data: {
    organizationId: string;
    userId: string;
    newRole: OrganizationRole;
  };
}

export const changeOrganizationMemberRole = onCall(
  {
    memory: "1GiB",
  },
  async (request: ChangeOrganizationMemberRoleRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid: requesterId } = request.auth;
    const { organizationId, userId, newRole } = request.data;

    if (!organizationId || !userId || !newRole) {
      throw new HttpsError(
        "invalid-argument",
        "Missing required fields: organizationId, userId, or newRole."
      );
    }

    // Validate that the new role is either 'member' or 'admin'
    if (newRole !== "member" && newRole !== "admin") {
      throw new HttpsError(
        "invalid-argument",
        "Only 'member' and 'admin' roles can be assigned. Cannot change to 'owner' role."
      );
    }

    const db = getFirestoreInstance();

    try {
      // 1. Verify that the requester is the organization owner
      const requesterMemberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(requesterId);
      const requesterMemberDoc = await requesterMemberRef.get();

      if (!requesterMemberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "You are not a member of this organization."
        );
      }

      const requesterData = requesterMemberDoc.data();
      if (requesterData?.role !== "owner") {
        throw new HttpsError(
          "permission-denied",
          "Only organization owners can change member roles."
        );
      }

      // 2. Verify that the target user is a member of the organization
      const targetMemberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(userId);
      const targetMemberDoc = await targetMemberRef.get();

      if (!targetMemberDoc.exists) {
        throw new HttpsError(
          "not-found",
          "The specified user is not a member of this organization."
        );
      }

      const targetData = targetMemberDoc.data();

      // 3. Prevent changing the owner's role
      if (targetData?.role === "owner") {
        throw new HttpsError(
          "permission-denied",
          "Cannot change the role of the organization owner."
        );
      }

      // 4. Update the member's role
      await targetMemberRef.update({
        role: newRole,
      });

      logger.info(
        `User ${requesterId} changed role of user ${userId} to ${newRole} in organization ${organizationId}.`
      );

      return { success: true };
    } catch (error) {
      logger.error("Error changing organization member role:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to change member role: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }
);
