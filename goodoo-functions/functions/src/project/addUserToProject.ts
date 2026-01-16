/**
 * Cloud function to add an organization member directly to a project
 * No invitation needed - user must already be a member of the organization
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { MemberRole } from "./types";

interface AddUserToProjectRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    userId: string;
    role: MemberRole;
  };
}

export const addUserToProject = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: AddUserToProjectRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const { uid: adderId } = request.auth;
    const { projectId, userId, role } = request.data;

    if (!projectId || !userId || !role) {
      throw new HttpsError(
        "invalid-argument",
        "projectId, userId, and role are required"
      );
    }

    const db = getFirestoreInstance();

    try {
      // 1. Get project to verify adder has permission and get organizationId
      const projectRef = db.collection("Projects").doc(projectId);
      const projectDoc = await projectRef.get();

      if (!projectDoc.exists) {
        throw new HttpsError("not-found", "Project not found");
      }

      const projectData = projectDoc.data();
      if (projectData?.status === "archived" || projectData?.status === "deleted") {
        throw new HttpsError(
          "failed-precondition",
          `Cannot perform this action because the project is ${projectData.status}.`
        );
      }

      const organizationId = projectData?.organizationId;

      if (!organizationId) {
        throw new HttpsError(
          "failed-precondition",
          "Project is not associated with an organization"
        );
      }

      // 2. Verify adder is owner or admin of the organization
      const adderOrgMemberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(adderId);
      const adderOrgMemberDoc = await adderOrgMemberRef.get();

      if (!adderOrgMemberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "You are not a member of this organization"
        );
      }

      const adderRole = adderOrgMemberDoc.data()?.role;
      if (adderRole !== "owner" && adderRole !== "admin") {
        throw new HttpsError(
          "permission-denied",
          "Only organization owners or admins can add users to projects"
        );
      }

      // 3. Verify user to be added is a member of the organization
      const userOrgMemberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(userId);
      const userOrgMemberDoc = await userOrgMemberRef.get();

      if (!userOrgMemberDoc.exists) {
        throw new HttpsError(
          "failed-precondition",
          "User is not a member of this organization"
        );
      }

      // 4. Check if user is already a member of the project
      const projectMemberRef = projectRef.collection("Members").doc(userId);
      const projectMemberDoc = await projectMemberRef.get();

      if (projectMemberDoc.exists && projectMemberDoc.data()?.deleted !== true) {
        throw new HttpsError(
          "already-exists",
          "User is already a member of this project"
        );
      }

      // 5. Get user data
      const userDoc = await db.collection("Users").doc(userId).get();
      if (!userDoc.exists) {
        throw new HttpsError("not-found", "User not found");
      }

      const userData = userDoc.data();
      const firstName = userData?.firstName || "";
      const lastName = userData?.lastName || "";
      const email = userData?.email || "";

      // 6. Add user to project in a transaction (or restore if soft-deleted)
      const wasSoftDeleted = projectMemberDoc.exists && projectMemberDoc.data()?.deleted === true;

      await db.runTransaction(async (transaction) => {
        if (wasSoftDeleted) {
          // Restore soft-deleted member
          transaction.update(projectMemberRef, {
            deleted: FieldValue.delete(),
            deletedAt: FieldValue.delete(),
            deletedBy: FieldValue.delete(),
            role, // Update role to the new one
            firstName,
            lastName,
          });
        } else {
          // Create new member document
          transaction.set(projectMemberRef, {
            email,
            firstName,
            lastName,
            role,
            userId,
          });
        }

        // Add user to project members array
        transaction.update(projectRef, {
          members: FieldValue.arrayUnion(userId),
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
      });

      logger.info(
        `User ${adderId} added user ${userId} to project ${projectId} with role ${role}`
      );

      return { success: true };
    } catch (error) {
      logger.error("Error adding user to project", {
        error: error instanceof Error ? error.message : String(error),
        adderId,
        projectId,
        userId,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError(
        "internal",
        `Failed to add user to project: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }
  }
);
