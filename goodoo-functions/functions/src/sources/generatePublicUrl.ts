/**
 * Firebase onCall function to generate a public URL for a source.
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { v4 as uuidv4 } from "uuid";
import { defineString } from "firebase-functions/params";

// Define the base URL for the source viewer function.
const sourceFunctionUrl = defineString("GET_SOURCE_URL", {
  default: "https://share.knowcap.ai",
  description: "The public URL of the 'source' cloud function.",
});

interface GeneratePublicUrlRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    sourceId: string;
  };
}

export const generatePublicUrl = onCall(
  { minInstances: 0, memory: "1GiB" },
  async (request: GeneratePublicUrlRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }
    const { uid } = request.auth;

    const { projectId, sourceId } = request.data;
    if (!projectId || !sourceId) {
      throw new HttpsError(
        "invalid-argument",
        "Missing projectId or sourceId.",
      );
    }

    const db = getFirestore();

    // Check project status
    const projectDoc = await db.collection("Projects").doc(projectId).get();
    const projectData = projectDoc.data();
    if (projectData?.status === "archived" || projectData?.status === "deleted") {
      throw new HttpsError(
        "failed-precondition",
        `Cannot perform this action because the project is ${projectData.status}.`
      );
    }

    const sourceRef = db
      .collection("Projects")
      .doc(projectId)
      .collection("Sources")
      .doc(sourceId);

    try {
      const publicUrl = await db.runTransaction(async (transaction) => {
        const sourceDoc = await transaction.get(sourceRef);

        if (!sourceDoc.exists) {
          throw new HttpsError("not-found", "Source not found.");
        }

        const token = uuidv4();

        const publicLinkRef = db
          .collection("Projects")
          .doc(projectId)
          .collection("Keys")
          .doc(token);

        transaction.set(publicLinkRef, {
          key: token,
          projectId,
          sourceId,
          type: "source-public-key",
          analytics: {
            clicks: 0,
          },
          metadata: {
            createdAt: FieldValue.serverTimestamp(),
            createdBy: uid,
          },
        });

        // Update the source to be public.
        transaction.update(sourceRef, { privacy: "public" });

        return `${sourceFunctionUrl.value()}?token=${token}`;
      });

      logger.info(
        `Generated public URL for source ${sourceId}: ${publicUrl}`,
      );

      return { success: true, url: publicUrl };
    } catch (error) {
      logger.error(
        `Failed to generate public URL for source ${sourceId}:`,
        error,
      );
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to generate public URL: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);
