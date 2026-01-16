/**
 * Cloud function to create a new project
 * - Creates a project document
 * - Creates a member document in the project's subcollection
 */
import { onCall } from "firebase-functions/v2/https";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import { updateUserActivity } from "../utils/activity";

interface CreateProjectRequest {
  auth?: {
    uid: string;
  };
  data: {
    name: string;
    description: string;
    organizationId: string; // Required organization ID
  };
}

export const createProject = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: CreateProjectRequest) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }

    const { uid } = request.auth;
    const { name, description, organizationId } = request.data;

    if (!name) {
      throw new Error("Project name is required");
    }

    if (!organizationId) {
      throw new Error("Organization ID is required");
    }

    const db = getFirestoreInstance();

    try {
      // 1. Verify user is a member of the organization
      const orgMemberRef = db
        .collection("Organizations")
        .doc(organizationId)
        .collection("Members")
        .doc(uid);
      const orgMemberDoc = await orgMemberRef.get();

      if (!orgMemberDoc.exists) {
        throw new Error("You are not a member of this organization");
      }

      // 2. Verify organization has sufficient credits
      const organizationRef = db.collection("Organizations").doc(
        organizationId,
      );
      const organizationDoc = await organizationRef.get();

      if (!organizationDoc.exists) {
        throw new Error("Organization not found");
      }

      const organizationCredits =
        organizationDoc.data()?.subscription?.credits || 0;
      if (organizationCredits <= 0) {
        throw new Error("Organization has insufficient credits");
      }

      // Project limit check removed

      // 4. Fetch user data to get firstName and lastName from displayName
      const userDocRef = db.collection("Users").doc(uid);
      const userDoc = await userDocRef.get();

      if (!userDoc.exists) {
        throw new Error("User not found");
      }

      const userData = userDoc.data();
      const displayName = userData?.displayName || "";
      const email = userData?.email || "";
      const nameParts = displayName.split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || "";

      // 4. Create project document
      const projectRef = db.collection("Projects").doc();
      const now = FieldValue.serverTimestamp();

      await projectRef.set({
        name,
        description: description || "",
        status: "active",
        organizationId, // Associate project with organization
        ownedBy: uid,
        members: [uid],
        metadata: {
          createdAt: now,
          updatedAt: now,
        },
      });

      // 5. Create member document in subcollection
      const memberRef = projectRef.collection("Members").doc(uid);
      await memberRef.set({
        email,
        firstName,
        lastName,
        role: "owner",
        userId: uid,
      });

      logger.info(
        `Project ${projectRef.id} created by user ${uid} in organization ${organizationId}`,
      );

      // Track user activity
      updateUserActivity(uid).catch((err) =>
        logger.error(`Error tracking activity for user ${uid}:`, err)
      );

      return {
        success: true,
        projectId: projectRef.id,
      };
    } catch (error) {
      logger.error("Error creating project", {
        error: error instanceof Error ? error.message : String(error),
        userId: uid,
      });
      throw new Error(
        `Failed to create project: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);
