import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

interface RevokeInvitationRequest {
    auth?: {
        uid: string;
    };
    data: {
        invitationId: string;
    };
}

/**
 * Revokes a project-level organization invitation.
 */
export const revokeInvitation = onCall(
    { memory: "1GiB" },
    async (request: RevokeInvitationRequest) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "Authentication required.");
        }

        const { uid: revokerId } = request.auth;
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
            const organizationId = invitationData?.organizationId;

            if (!organizationId) {
                throw new HttpsError("failed-precondition", "Invitation is not associated with an organization.");
            }

            // Check if revoker is owner or admin of the organization
            const revokerMemberRef = db
                .collection("Organizations")
                .doc(organizationId)
                .collection("Members")
                .doc(revokerId);
            const revokerMemberDoc = await revokerMemberRef.get();

            if (!revokerMemberDoc.exists) {
                throw new HttpsError("permission-denied", "You are not a member of this organization.");
            }

            const revokerRole = revokerMemberDoc.data()?.role;
            if (revokerRole !== "owner" && revokerRole !== "admin") {
                throw new HttpsError("permission-denied", "Only organization owners or admins can revoke invitations.");
            }

            // Update status to revoked
            await invitationRef.update({
                status: "revoked",
                revokedBy: revokerId,
                "metadata.updatedAt": FieldValue.serverTimestamp(),
            });

            logger.info(`User ${revokerId} revoked invitation ${invitationId} from organization ${organizationId}`);

            return { success: true };
        } catch (error) {
            logger.error("Error revoking invitation:", error);
            if (error instanceof HttpsError) throw error;
            throw new HttpsError("internal", error instanceof Error ? error.message : "Internal error");
        }
    }
);
