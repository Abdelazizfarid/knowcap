import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { MemberRole } from "./types";
import { sendEmailFromTemplate } from "../utils/emailManager";
import { defineString } from "firebase-functions/params";

const invitationBaseUrl = defineString("INVITATION_BASE_URL", {
    description: "The base URL for organization invitation links.",
});

interface InviteUserRequest {
    auth?: {
        uid: string;
    };
    data: {
        projectId: string;
        email: string;
        role: MemberRole;
    };
}

/**
 * Bridges organization invitations and project membership.
 * 1. If user is already in the organization, adds them directly to the project.
 * 2. If user is NOT in the organization, invites them to the organization
 *    and records the projectId for auto-addition later.
 */
export const inviteUser = onCall(
    { secrets: ["SENDGRID_API_KEY"], memory: "1GiB" },
    async (request: InviteUserRequest) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "Authentication required.");
        }

        const { uid: inviterId } = request.auth;
        const { projectId, email, role } = request.data;

        if (!projectId || !email || !role) {
            throw new HttpsError(
                "invalid-argument",
                "Missing required fields: projectId, email, or role."
            );
        }

        const db = getFirestoreInstance();

        try {
            // 1. Get project and its organization
            const projectRef = db.collection("Projects").doc(projectId);
            const projectDoc = await projectRef.get();

            if (!projectDoc.exists) {
                throw new HttpsError("not-found", "Project not found.");
            }

            const projectData = projectDoc.data();
            const organizationId = projectData?.organizationId;
            const projectName = projectData?.name || "Project";

            logger.info(`Inviting ${email} to project ${projectId} (Org: ${organizationId})`);

            if (!organizationId) {
                throw new HttpsError(
                    "failed-precondition",
                    "Project is not associated with an organization."
                );
            }

            // 2. Verify inviter has permission in the organization
            const inviterMemberRef = db
                .collection("Organizations")
                .doc(organizationId)
                .collection("Members")
                .doc(inviterId);
            const inviterMemberDoc = await inviterMemberRef.get();

            if (!inviterMemberDoc.exists) {
                throw new HttpsError(
                    "permission-denied",
                    "You are not a member of this organization."
                );
            }

            const inviterRole = inviterMemberDoc.data()?.role;
            if (inviterRole !== "owner" && inviterRole !== "admin") {
                throw new HttpsError(
                    "permission-denied",
                    "Only organization owners or admins can invite users."
                );
            }

            // 3. Check if user exists and is already in the project
            const userQuery = await db.collection("Users").where("email", "==", email.toLowerCase()).limit(1).get();

            if (!userQuery.empty) {
                const userId = userQuery.docs[0].id;
                const projectMemberRef = projectRef.collection("Members").doc(userId);
                const projectMemberDoc = await projectMemberRef.get();

                if (projectMemberDoc.exists && projectMemberDoc.data()?.deleted !== true) {
                    throw new HttpsError("already-exists", "User is already a member of this project.");
                }
            }

            // 4. If not in organization, create an organization invitation
            // We also store the projectId so frontend or backend can pick it up
            const invitationsRef = db.collection("OrganizationInvitations");
            const existingInvitation = await invitationsRef
                .where("organizationId", "==", organizationId)
                .where("email", "==", email.toLowerCase())
                .where("targetProjectId", "==", projectId)
                .where("status", "==", "pending")
                .limit(1)
                .get();

            if (!existingInvitation.empty) {
                throw new HttpsError("already-exists", "A pending invitation for this user to this project already exists.");
            }

            // Determine membership type
            const orgDoc = await db.collection("Organizations").doc(organizationId).get();
            const organizationData = orgDoc.data();
            const verifiedDomains = organizationData?.verifiedDomains || [];
            const emailDomain = email.toLowerCase().split("@")[1];
            const membershipType = verifiedDomains.includes(emailDomain) ? "internal" : "external";

            const invitationRef = invitationsRef.doc();
            const now = FieldValue.serverTimestamp();

            const invitationData = {
                organizationId,
                organizationName: organizationData?.name || projectData?.organizationName || "Your Organization",
                email: email.toLowerCase(),
                role: "member", // Default org role
                membershipType,
                targetProjectId: projectId, // Record the project they were invited to
                targetProjectRole: role,
                status: "pending",
                metadata: {
                    createdBy: inviterId,
                    createdAt: now,
                    updatedAt: now,
                },
            };

            await invitationRef.set(invitationData);

            // 5. Send Email
            let emailSent = false;
            try {
                const inviterDoc = await db.collection("Users").doc(inviterId).get();
                const inviterName = inviterDoc.data()?.displayName || "A team member";
                const invitationLink = `${invitationBaseUrl.value()}?id=${invitationRef.id}`;

                await sendEmailFromTemplate("organization-invitation", email.toLowerCase(), {
                    organizationName: invitationData.organizationName,
                    projectName: projectName,
                    inviterName,
                    invitationLink,
                    role,
                });
                emailSent = true;
            } catch (emailError) {
                logger.error("Failed to send invitation email", emailError);
            }

            return {
                success: true,
                invitationId: invitationRef.id,
                emailSent,
                message: emailSent ? "Invitation sent successfully" : "Invitation created but failed to send email"
            };
        } catch (error) {
            logger.error("Error in inviteUser:", error);
            if (error instanceof HttpsError) throw error;
            throw new HttpsError("internal", error instanceof Error ? error.message : "Internal error");
        }
    }
);
