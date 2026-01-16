/**
 * Firebase onCall function to generate a public URL for a public artifact.
 */
import { onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { v4 as uuidv4 } from "uuid";
import { defineString } from "firebase-functions/params";

// Define the base URL for the artifact viewer function.
// This should be configured in Firebase environment settings.
const artifactFunctionUrl = defineString("GET_ARTIFACT_URL", {
  default: "https://share.knowcap.ai",
  description: "The public URL of the 'artifact' cloud function.",
});

interface GeneratePublicUrlRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    artifactId: string;
    versionId?: string; // Optional: for sharing a specific version
  };
}

export const generatePublicUrl = onCall(
  { minInstances: 1, memory: "1GiB" },
  async (request: GeneratePublicUrlRequest) => {
    if (!request.auth) {
      throw new Error("Authentication required.");
    }
    const { uid } = request.auth;

    const { projectId, artifactId, versionId } = request.data;
    if (!projectId || !artifactId) {
      throw new Error("Missing projectId or artifactId.");
    }

    const db = getFirestore();

    // Check project status
    const projectDoc = await db.collection("Projects").doc(projectId).get();
    const projectData = projectDoc.data();
    if (projectData?.status === "archived" || projectData?.status === "deleted") {
      throw new Error(`Cannot perform this action because the project is ${projectData.status}.`);
    }

    const artifactVersionRef = versionId
      ? db
        .collection("Projects")
        .doc(projectId)
        .collection("Artifacts")
        .doc(artifactId)
        .collection("Versions")
        .doc(versionId)
      : db
        .collection("Projects")
        .doc(projectId)
        .collection("Artifacts")
        .doc(artifactId);

    try {
      const publicUrl = await db.runTransaction(async (transaction) => {
        const artifactVersionDoc = await transaction.get(artifactVersionRef);

        if (!artifactVersionDoc.exists) {
          throw new Error("Artifact version not found.");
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
          artifactId,
          versionId: versionId || null, // Store versionId, or null for v1
          versionNumber: versionId ? artifactVersionDoc.data()?.version : null,
          type: "artifact-public-key",
          analytics: {
            clicks: 0,
          },
          metadata: {
            createdAt: FieldValue.serverTimestamp(),
            createdBy: uid,
          },
        });

        // Update the specific version to be public.
        transaction.update(artifactVersionRef, { privacy: "public" });

        return `${artifactFunctionUrl.value()}?token=${token}`;
      });

      logger.info(
        `Generated public URL for artifact ${artifactId}: ${publicUrl}`,
      );

      return { success: true, url: publicUrl };
    } catch (error) {
      logger.error(
        `Failed to generate public URL for artifact ${artifactId}:`,
        error,
      );
      throw new Error(
        `Failed to generate public URL: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  }
);
