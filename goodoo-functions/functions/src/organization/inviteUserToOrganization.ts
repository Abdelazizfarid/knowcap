import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { OrganizationRole } from "./types";
import { sendEmailFromTemplate } from "../utils/emailManager";
import { defineString } from "firebase-functions/params";
import { updateUserActivity } from "../utils/activity";

const invitationBaseUrl = defineString("INVITATION_BASE_URL", {
  description: "The base URL for organization invitation links.",
});

interface InviteUserToOrganizationRequest {
  auth?: {
    uid: string;
  };
  data: {
    organizationId: string;
    email: string;
    role: OrganizationRole;
  };
}

export const inviteUserToOrganization = onCall(
  { secrets: ["SENDGRID_API_KEY"], memory: "1GiB" },
  async (request: InviteUserToOrganizationRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid: inviterId } = request.auth;
    const { organizationId, email, role } = request.data;

    if (!organizationId || !email || !role) {
      throw new HttpsError(
        "invalid-argument",
        "Missing required fields: organizationId, email, or role."
      );
    }

    const db = getFirestoreInstance();

    try {
      // 1. Check if the inviter has permission (is an owner or admin)
      const memberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(inviterId);
      const memberDoc = await memberRef.get();

      if (!memberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "You are not a member of this organization."
        );
      }

      const memberData = memberDoc.data();
      const inviterRole = memberData?.role;

      if (inviterRole !== "owner" && inviterRole !== "admin") {
        throw new HttpsError(
          "permission-denied",
          "Only organization owners or admins can invite users."
        );
      }

      if (inviterRole === "admin" && role !== "member") {
        throw new HttpsError(
          "permission-denied",
          "Admins can only invite members."
        );
      }

      // 2. Check if a user with this email is already a member or was soft-deleted
      const usersRef = db.collection("Users");
      const userQuery = await usersRef.where("email", "==", email).limit(1).get();

      if (!userQuery.empty) {
        const invitedUserDoc = userQuery.docs[0];
        const invitedUserId = invitedUserDoc.id;
        const invitedMemberRef = db
          .collection("Organizations")
          .doc(organizationId)
          .collection("Members")
          .doc(invitedUserId);
        const invitedMemberDoc = await invitedMemberRef.get();

        if (invitedMemberDoc.exists) {
          const memberData = invitedMemberDoc.data();

          // If member exists and is NOT soft-deleted, throw error.
          // If they ARE soft-deleted, we proceed to create a new invitation (re-invite).
          if (memberData?.deleted !== true) {
            throw new HttpsError(
              "already-exists",
              `User ${email} is already a member of this organization.`
            );
          }
        }
      }

      // 3. Check for an existing pending invitation for this email
      const invitationsRef = db.collection("OrganizationInvitations");
      const existingInvitationQuery = await invitationsRef
        .where("organizationId", "==", organizationId)
        .where("email", "==", email)
        .where("status", "==", "pending")
        .limit(1)
        .get();

      if (!existingInvitationQuery.empty) {
        throw new HttpsError(
          "already-exists",
          `An invitation for ${email} to this organization is already pending.`
        );
      }

      const organizationDoc = await db.collection("Organizations").doc(organizationId).get();
      if (!organizationDoc.exists) {
        throw new HttpsError("not-found", `Organization with ID ${organizationId} not found.`);
      }
      const organizationData = organizationDoc.data();
      const organizationName = organizationData?.name;
      const verifiedDomains = organizationData?.verifiedDomains || [];

      // Determine membership type
      const emailDomain = email.split("@")[1];
      const membershipType = verifiedDomains.includes(emailDomain) ? "internal" : "external";

      // 4. Check User Limits
      const planId = organizationData?.subscription?.planId;
      if (planId) {
        const planDoc = await db.collection("Plans").doc(planId).get();
        const maxUsers = planDoc.data()?.maxUsers || 5; // Default to 5 if not specified

        // Count active members
        const membersSnapshot = await db.collection("Organizations").doc(organizationId).collection("Members").where("deleted", "!=", true).get();
        const activeMembersCount = membersSnapshot.size;

        // Count pending invitations
        const pendingInvitationsSnapshot = await db.collection("OrganizationInvitations")
          .where("organizationId", "==", organizationId)
          .where("status", "==", "pending")
          .get();
        const pendingInvitationsCount = pendingInvitationsSnapshot.size;

        if (activeMembersCount + pendingInvitationsCount >= maxUsers) {
          throw new HttpsError("resource-exhausted", `Organization has reached the maximum limit of ${maxUsers} users.`);
        }
      }

      // 5. Create the invitation document
      const invitationRef = invitationsRef.doc();
      const now = FieldValue.serverTimestamp();

      await invitationRef.set({
        organizationId,
        organizationName,
        email,
        role,
        membershipType, // Store the determined membership type
        status: "pending",
        metadata: {
          createdBy: inviterId,
          createdAt: now,
          updatedAt: now,
        },
      });

      logger.info(
        `User ${inviterId} invited ${email} to organization ${organizationId} with role ${role}.`
      );

      // 6. Send the invitation email
      try {
        const inviterDoc = await db.collection("Users").doc(inviterId).get();
        const inviterName = inviterDoc.data()?.displayName || "A team member";

        const invitationLink = `${invitationBaseUrl.value()}?id=${invitationRef.id}`;

        await sendEmailFromTemplate("organization-invitation", email, {
          organizationName: organizationName || "an organization",
          inviterName,
          invitationLink,
          role,
        });
      } catch (emailError) {
        logger.error(
          `Failed to send invitation email to ${email} for organization ${organizationId}, but invitation was created.`,
          emailError
        );
      }

      // Track user activity
      updateUserActivity(inviterId).catch(err =>
        logger.error(`Error tracking activity for user ${inviterId}:`, err)
      );

      return { success: true, invitationId: invitationRef.id };
    } catch (error) {
      if (error instanceof HttpsError) {
        logger.error(`HttpsError inviting user: ${error.code} - ${error.message}`, {
          organizationId,
          email,
          role,
          error: error.toJSON(),
        });
        throw error;
      }

      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      const errorStack = error instanceof Error ? error.stack : undefined;

      logger.error("Unexpected error inviting user to organization:", {
        organizationId,
        email,
        role,
        message: errorMessage,
        stack: errorStack,
        error,
      });

      throw new HttpsError(
        "internal",
        `Failed to invite user: ${errorMessage}`
      );
    }
  }
);
