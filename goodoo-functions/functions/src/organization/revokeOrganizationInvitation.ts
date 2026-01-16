import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

interface RevokeOrganizationInvitationRequest {
  auth?: {
    uid: string;
  };
  data: {
    invitationId: string;
  };
}

export const revokeOrganizationInvitation = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB" },
  async (request: RevokeOrganizationInvitationRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const { invitationId } = request.data;

    if (!invitationId) {
      throw new HttpsError("invalid-argument", "invitationId is required.");
    }

    const db = getFirestoreInstance();

    try {
      const invitationRef = db.collection("OrganizationInvitations").doc(invitationId);
      const invitationDoc = await invitationRef.get();

      if (!invitationDoc.exists) {
        throw new HttpsError("not-found", "Invitation not found.");
      }

      const invitationData = invitationDoc.data();
      if (!invitationData) {
        throw new HttpsError("not-found", "Invitation data not found.");
      }

      const { organizationId } = invitationData;

      // Check if the revoker has permission (is an owner or admin)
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

      const memberData = memberDoc.data();
      if (memberData?.role !== "owner" && memberData?.role !== "admin") {
        throw new HttpsError(
          "permission-denied",
          "Only organization owners or admins can revoke invitations."
        );
      }

      // Verify the invitation is still pending
      if (invitationData.status !== "pending") {
        throw new HttpsError(
          "failed-precondition",
          `Cannot revoke invitation with status ${invitationData.status}.`
        );
      }

      // Update invitation status
      await invitationRef.update({
        status: "revoked",
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      logger.info(`User ${uid} revoked invitation ${invitationId}.`);

      return { success: true };
    } catch (error) {
      logger.error("Error revoking organization invitation:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to revoke invitation: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }
);
