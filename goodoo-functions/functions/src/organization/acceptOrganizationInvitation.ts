import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

interface AcceptOrganizationInvitationRequest {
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

export const acceptOrganizationInvitation = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB"
  },
  async (request: AcceptOrganizationInvitationRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const userEmail = request.auth.token.email;
    const { invitationId } = request.data;

    if (!invitationId) {
      throw new HttpsError("invalid-argument", "invitationId is required.");
    }

    const db = getFirestoreInstance();

    try {
      // Run in a transaction to ensure atomicity
      await db.runTransaction(async (transaction) => {
        const invitationRef = db.collection("OrganizationInvitations").doc(invitationId);
        const invitationDoc = await transaction.get(invitationRef);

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

        const { organizationId, role, membershipType } = invitationData;

        // Get user data
        const userRef = db.collection("Users").doc(uid);
        const userDoc = await transaction.get(userRef);
        if (!userDoc.exists) {
          throw new HttpsError("not-found", "User not found.");
        }

        const userData = userDoc.data();
        const displayName = userData?.displayName || "";
        const nameParts = displayName.split(" ");
        const firstName = nameParts[0] || "";
        const lastName = nameParts.slice(1).join(" ") || "";

        // Get organization to update members array
        const organizationRef = db.collection("Organizations").doc(organizationId);
        const organizationDoc = await transaction.get(organizationRef);

        if (!organizationDoc.exists) {
          throw new HttpsError("not-found", "Organization not found.");
        }

        // Check if member was previously soft-deleted
        const memberRef = organizationRef.collection("Members").doc(uid);
        const existingMemberDoc = await transaction.get(memberRef);

        // Update invitation status
        transaction.update(invitationRef, {
          status: "accepted",
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });

        if (existingMemberDoc.exists && existingMemberDoc.data()?.deleted === true) {
          // Restore soft-deleted member
          transaction.update(memberRef, {
            deleted: FieldValue.delete(),
            deletedAt: FieldValue.delete(),
            deletedBy: FieldValue.delete(),
            role, // Update role from invitation
            membershipType: membershipType || "external", // Update membership type, default to external if missing
            firstName,
            lastName,
          });
        } else {
          // Create new member document
          transaction.set(memberRef, {
            email: userEmail,
            firstName,
            lastName,
            role,
            membershipType: membershipType || "external", // Default to external if missing
            userId: uid,
          });
        }

        // Add user to organization members array
        transaction.update(organizationRef, {
          members: FieldValue.arrayUnion(uid),
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });

        // Add organization to user's organizations array
        transaction.update(userRef, {
          organizations: FieldValue.arrayUnion(organizationId),
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });

        // Check if there's a target project to join (from project-level invitation)
        const targetProjectId = invitationData.targetProjectId;
        const targetProjectRole = invitationData.targetProjectRole;

        if (targetProjectId) {
          const projectRef = db.collection("Projects").doc(targetProjectId);
          const projectMemberRef = projectRef.collection("Members").doc(uid);

          transaction.set(projectMemberRef, {
            email: userEmail,
            firstName,
            lastName,
            role: targetProjectRole || "member",
            userId: uid,
            joinedAt: FieldValue.serverTimestamp(),
            deleted: FieldValue.delete(),
            deletedAt: FieldValue.delete(),
            deletedBy: FieldValue.delete(),
          }, { merge: true });

          transaction.update(projectRef, {
            members: FieldValue.arrayUnion(uid),
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });

          logger.info(`Auto-added user ${uid} to project ${targetProjectId} upon accepting organization invitation.`);
        }
      });

      logger.info(`User ${uid} accepted invitation ${invitationId}.`);

      return { success: true };
    } catch (error) {
      logger.error("Error accepting organization invitation:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to accept invitation: ${error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }
);
