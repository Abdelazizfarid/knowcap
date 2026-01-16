/**
 * Firebase onCall function to check if a project owner has sufficient credits.
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "./firebaseAdmin";
import { hasSufficientCredits } from "./limitation";

// Define the request interface for the callable function
interface CheckCreditsRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
  };
}

export const checkCredits = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: CheckCreditsRequest) => {
    // 1. Validate authentication
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const { projectId } = request.data;

    // 2. Validate input
    if (!projectId) {
      throw new HttpsError(
        "invalid-argument",
        "Missing required field: projectId.",
      );
    }

    const db = getFirestoreInstance();

    try {
      // 3. Verify user is a member of the project
      const memberRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Members")
        .doc(uid);
      const memberDoc = await memberRef.get();

      if (!memberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "You are not a member of this project.",
        );
      }

      // 4. Get the project's organization ID
      const projectRef = db.collection("Projects").doc(projectId);
      const projectDoc = await projectRef.get();

      if (!projectDoc.exists) {
        throw new HttpsError("not-found", "Project not found.");
      }

      const organizationId = projectDoc.data()?.organizationId;
      if (!organizationId) {
        throw new HttpsError(
          "not-found",
          `Project ${projectId} has no organization.`,
        );
      }

      // 5. Check the organization's credits
      const sufficient = await hasSufficientCredits(organizationId);

      return { sufficient };
    } catch (error) {
      logger.error(
        `Error checking credits for project ${projectId} by user ${uid}:`,
        error,
      );
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError("internal", "An internal error occurred.");
    }
  },
);
