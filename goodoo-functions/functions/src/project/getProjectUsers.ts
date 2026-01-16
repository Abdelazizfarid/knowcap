import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";

interface GetProjectUsersRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
  };
}

export const getProjectUsers = onCall(
  {
    memory: "1GiB",
  },
  async (request: GetProjectUsersRequest) => {
    if (!request.auth) {
      logger.error("Authentication required for getProjectUsers.");
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const { projectId } = request.data;

    if (!projectId) {
      logger.error("Missing projectId in request.");
      throw new HttpsError("invalid-argument", "Missing projectId.");
    }

    const db = getFirestoreInstance();

    try {
      // 1. Get project data to find organizationId
      const projectRef = db.collection("Projects").doc(projectId);
      const projectDoc = await projectRef.get();

      if (!projectDoc.exists) {
        throw new HttpsError("not-found", "Project not found.");
      }

      const projectData = projectDoc.data();
      const organizationId = projectData?.organizationId;

      if (!organizationId) {
        throw new HttpsError("failed-precondition", "Project has no organization.");
      }

      // 2. Check permissions: Project Member OR Org Admin/Owner
      const callerMemberRef = projectRef.collection("Members").doc(uid);
      const callerMemberDoc = await callerMemberRef.get();
      let hasAccess = callerMemberDoc.exists;

      if (!hasAccess) {
        // Check if Org Admin/Owner
        const orgMemberRef = db
          .collection("Organizations")
          .doc(organizationId)
          .collection("Members")
          .doc(uid);
        const orgMemberDoc = await orgMemberRef.get();
        if (orgMemberDoc.exists) {
          const role = orgMemberDoc.data()?.role;
          if (role === "owner" || role === "admin") {
            hasAccess = true;
          }
        }
      }

      if (!hasAccess) {
        throw new HttpsError(
          "permission-denied",
          "You do not have permission to view users of this project."
        );
      }

      // 3. Fetch all members directly from the Members subcollection
      const membersSnapshot = await projectRef.collection("Members").get();

      if (membersSnapshot.empty) {
        return [];
      }

      // 3. Map member documents to the required format (excluding soft-deleted)
      const users = membersSnapshot.docs
        .filter((memberDoc) => memberDoc.data()?.deleted !== true)
        .map((memberDoc) => {
          const memberData = memberDoc.data();
          return {
            id: memberDoc.id,
            userId: memberData.userId,
            email: memberData.email,
            firstName: memberData.firstName,
            lastName: memberData.lastName,
            role: memberData.role,
          };
        });

      return users;
    } catch (error) {
      logger.error(
        `Failed to fetch users for project ${projectId}:`,
        error
      );
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        "Failed to fetch project users."
      );
    }
  }
);
