import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

interface DeclineOrganizationInvitationRequest {
  auth?: {
    uid: string;
    token: {
      email?: string;
    };
  };
  data: {
    invitationId: string;
  };
}

export const declineOrganizationInvitation = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB" },
  async (request: DeclineOrganizationInvitationRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const userEmail = request.auth.token.email;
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

      // Verify the email matches
      if (invitationData.email !== userEmail) {
        throw new HttpsError(
          "permission-denied",
          "This invitation is not for your email address."
        );
      }

      // Verify the invitation is still pending
      if (invitationData.status !== "pending") {
        throw new HttpsError(
          "failed-precondition",
          `Invitation status is ${invitationData.status}, not pending.`
        );
      }

      // Update invitation status
      await invitationRef.update({
        status: "declined",
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      logger.info(`User declined invitation ${invitationId}.`);

      return { success: true };
    } catch (error) {
      logger.error("Error declining organization invitation:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to decline invitation: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }
);
