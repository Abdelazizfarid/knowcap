/**
 * Firebase onCall function to create a source from raw text content.
 * This function now creates the source with a status of 'analyzing'
 * and relies on the onSourceCreated trigger to queue it for processing.
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { hasSufficientCredits } from "../utils/limitation";

// Define the request interface for the callable function
interface CreateSourceFromTextRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    text: string;
  };
}

export const createSourceFromText = onCall(
  {
    memory: "1GiB",
    timeoutSeconds: 60,
    minInstances: 0,
  },
  async (request: CreateSourceFromTextRequest) => {
    // 1. Validate authentication and input data
    if (!request.auth) {
      logger.error("Authentication required for createSourceFromText.");
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { projectId, text } = request.data;
    if (!projectId || !text) {
      logger.error("Missing projectId or text in request.");
      throw new HttpsError(
        "invalid-argument",
        "Missing projectId or text.",
      );
    }

    const { uid } = request.auth;
    const db = getFirestoreInstance();

    try {
      // 2. Check credits before proceeding
      const projectDoc = await db.collection("Projects").doc(projectId).get();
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
          "not-found",
          `Project ${projectId} has no organization.`,
        );
      }
      if (!(await hasSufficientCredits(organizationId))) {
        throw new HttpsError(
          "failed-precondition",
          "Insufficient credits. Please upgrade your plan or buy more credits.",
        );
      }

      // 3. Create a new source document with 'analyzing' status
      const sourcesRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Sources");

      const newSourceRef = sourcesRef.doc();

      await newSourceRef.set({
        type: "text",
        title: "Untitled Text", // Placeholder title
        description: "Processing...", // Placeholder description
        tags: [],
        content: text,
        status: "analyzing", // Set status to trigger the analysis function
        privacy: "public",
        metadata: {
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          createdBy: uid,
          createdByOG: uid,
        },
      });

      logger.info(
        `Successfully created text source ${newSourceRef.id} in project ${projectId}. It is now queued for analysis.`,
      );

      return {
        success: true,
        sourceId: newSourceRef.id,
      };
    } catch (error) {
      logger.error(
        `Failed to create text source in project ${projectId}:`,
        error,
      );
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError("internal", "Failed to create source from text.");
    }
  },
);
