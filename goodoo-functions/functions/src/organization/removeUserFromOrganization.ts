import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

interface RemoveUserFromOrganizationRequest {
  auth?: {
    uid: string;
  };
  data: {
    organizationId: string;
    userId: string;
  };
}

export const removeUserFromOrganization = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB" },
  async (request: RemoveUserFromOrganizationRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid: removerId } = request.auth;
    const { organizationId, userId } = request.data;

    if (!organizationId || !userId) {
      throw new HttpsError(
        "invalid-argument",
        "organizationId and userId are required."
      );
    }

    const db = getFirestoreInstance();

    try {
      // 1. Check if the remover has permission (is an owner or admin)
      const removerMemberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(removerId);
      const removerMemberDoc = await removerMemberRef.get();

      if (!removerMemberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "You are not a member of this organization."
        );
      }

      const removerRole = removerMemberDoc.data()?.role;

      // 2. Get the user to be removed's role
      const userMemberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(userId);
      const userMemberDoc = await userMemberRef.get();

      if (!userMemberDoc.exists || userMemberDoc.data()?.deleted === true) {
        throw new HttpsError(
          "not-found",
          "User is not a member of this organization."
        );
      }

      const userRole = userMemberDoc.data()?.role;

      // 3. Get organization to check ownership
      const organizationRef = db.collection("Organizations").doc(organizationId);
      const organizationDoc = await organizationRef.get();

      if (!organizationDoc.exists) {
        throw new HttpsError("not-found", "Organization not found.");
      }

      const organizationOwnerId = organizationDoc.data()?.ownedBy;

      // 4. Apply removal rules
      // - Nobody can remove the organization owner
      // - Owner can remove anyone except themselves
      // - Admin can only remove members (not owners or other admins)
      if (userId === organizationOwnerId) {
        throw new HttpsError(
          "permission-denied",
          "Cannot remove the organization owner."
        );
      }

      if (removerRole === "admin") {
        if (userRole !== "member") {
          throw new HttpsError(
            "permission-denied",
            "Admins can only remove members, not owners or other admins."
          );
        }
      } else if (removerRole !== "owner") {
        throw new HttpsError(
          "permission-denied",
          "Only organization owners or admins can remove users."
        );
      }

      // 5. Find all projects in this organization where the user is a member
      const projectsQuery = await db
        .collection("Projects")
        .where("organizationId", "==", organizationId)
        .where("members", "array-contains", userId)
        .get();

      // 6. Soft-delete the user in a transaction
      await db.runTransaction(async (transaction) => {
        // Mark member document as deleted (soft-delete)
        transaction.update(userMemberRef, {
          deleted: true,
          deletedAt: Timestamp.now(),
          deletedBy: removerId,
        });

        // Remove user from organization members array
        transaction.update(organizationRef, {
          members: FieldValue.arrayRemove(userId),
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });

        // Remove organization from user's organizations array
        transaction.update(db.collection("Users").doc(userId), {
          organizations: FieldValue.arrayRemove(organizationId),
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });

        // Remove user from all projects in the organization
        projectsQuery.docs.forEach((projectDoc) => {
          const projectRef = projectDoc.ref;
          const projectData = projectDoc.data();
          const projectMemberRef = projectRef.collection("Members").doc(userId);

          // Check if the user being removed is the project owner
          if (projectData.ownedBy === userId) {
             // Transfer ownership to Organization Owner to prevent orphan
             if (organizationOwnerId && organizationOwnerId !== userId) {
                transaction.update(projectRef, {
                   ownedBy: organizationOwnerId,
                   members: FieldValue.arrayUnion(organizationOwnerId)
                });
                
                // Ensure Org Owner has a member record in the project
                const orgOwnerMemberRef = projectRef.collection("Members").doc(organizationOwnerId);
                transaction.set(orgOwnerMemberRef, {
                   userId: organizationOwnerId,
                   role: "owner",
                   // We rely on other flows or eventual consistency for email/name if missing
                }, { merge: true });
                
                logger.info(`Transferred project ${projectDoc.id} ownership to Org Owner ${organizationOwnerId}.`);
             }
          }

          // Remove from project members array
          transaction.update(projectRef, {
            members: FieldValue.arrayRemove(userId),
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });

          // Soft-delete project member document
          // We use set with merge to handle cases where the doc might be missing (though unlikely)
          transaction.set(
            projectMemberRef,
            {
              deleted: true,
              deletedAt: Timestamp.now(),
              deletedBy: removerId,
            },
            { merge: true }
          );
        });
      });

      logger.info(
        `User ${removerId} removed user ${userId} from organization ${organizationId} and ${projectsQuery.size} projects.`
      );

      return { success: true };
    } catch (error) {
      logger.error("Error removing user from organization:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to remove user: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }
);
