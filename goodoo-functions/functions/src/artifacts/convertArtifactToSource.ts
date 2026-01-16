/**
 * Firebase onCall function to convert an artifact to a source.
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { hasSufficientCredits } from "../utils/limitation";

// Define the request interface for the callable function
interface ConvertArtifactToSourceRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    artifactId: string;
    versionId?: string; // Optional: specify a version, otherwise latest is used
  };
}

export const convertArtifactToSource = onCall(
  { memory: "1GiB", timeoutSeconds: 60, minInstances: 0 },
  async (request: ConvertArtifactToSourceRequest) => {
    // 1. Validate authentication and input data
    if (!request.auth) {
      logger.error("Authentication required for convertArtifactToSource.");
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { projectId, artifactId, versionId } = request.data;
    if (!projectId || !artifactId) {
      logger.error("Missing projectId or artifactId in request.");
      throw new HttpsError(
        "invalid-argument",
        "Missing projectId or artifactId.",
      );
    }

    const { uid } = request.auth;
    const db = getFirestore();

    try {
      // 0. Check credits before proceeding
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

      // 2. Fetch the artifact version document
      let artifactVersionDoc;
      if (versionId) {
        // Fetch a specific version
        const artifactVersionRef = db
          .collection("Projects")
          .doc(projectId)
          .collection("Artifacts")
          .doc(artifactId)
          .collection("Versions")
          .doc(versionId);
        artifactVersionDoc = await artifactVersionRef.get();
      } else {
        // Fetch the latest version
        const versionsRef = db
          .collection("Projects")
          .doc(projectId)
          .collection("Artifacts")
          .doc(artifactId)
          .collection("Versions");
        const latestVersionSnapshot = await versionsRef
          .orderBy("version", "desc")
          .limit(1)
          .get();

        if (!latestVersionSnapshot.empty) {
          artifactVersionDoc = latestVersionSnapshot.docs[0];
        } else {
          // Fallback to the root artifact document (v1)
          const rootArtifactRef = db
            .collection("Projects")
            .doc(projectId)
            .collection("Artifacts")
            .doc(artifactId);
          artifactVersionDoc = await rootArtifactRef.get();
        }
      }

      if (!artifactVersionDoc.exists) {
        logger.error(
          `Artifact version not found for artifactId: ${artifactId}, versionId: ${versionId}`,
        );
        throw new HttpsError("not-found", "Artifact version not found.");
      }

      const artifactData = artifactVersionDoc.data();
      if (!artifactData) {
        logger.error(`Artifact version ${artifactVersionDoc.id} has no data.`);
        throw new HttpsError("not-found", "Artifact has no data.");
      }

      // 3. Create a new source document from the artifact data
      const sourcesRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Sources");

      const newSourceRef = sourcesRef.doc();

      await newSourceRef.set({
        type: "artifact",
        title: artifactData.name || "Untitled Artifact",
        description: artifactData.description || "",
        content: artifactData.content || "",
        tags: artifactData.tags || [],
        status: "completed",
        privacy: "public",
        metadata: {
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          createdBy: uid,
          createdByOG: uid,
          originalArtifactId: artifactId,
          originalArtifactVersion: artifactData.version || 1,
        },
      });

      logger.info(
        `Successfully converted artifact ${artifactId} to source ${newSourceRef.id} in project ${projectId}.`,
      );

      return {
        success: true,
        sourceId: newSourceRef.id,
      };
    } catch (error) {
      logger.error(
        `Failed to convert artifact ${artifactId} to source in project ${projectId}:`,
        error,
      );
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        "Failed to convert artifact to source.",
      );
    }
  },
);