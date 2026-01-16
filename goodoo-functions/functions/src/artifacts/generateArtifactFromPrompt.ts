import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { hasSufficientCredits } from "../utils/limitation";

interface GenerateArtifactRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    sourceIds: string[];
    promptId: string;
  };
}

export const generateArtifactFromPrompt = onCall(
  {
    memory: "1GiB",
    timeoutSeconds: 60,
  },
  async (request: GenerateArtifactRequest) => {
    if (!request.auth) {
      logger.error("Authentication required.");
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid } = request.auth;
    const { projectId, sourceIds, promptId } = request.data;

    if (!projectId || !sourceIds || !promptId) {
      logger.error("Missing required parameters.");
      throw new HttpsError(
        "invalid-argument",
        "Missing projectId, sourceIds, or promptId.",
      );
    }

    const db = getFirestoreInstance();

    try {
      // 0. Check credits before proceeding
      const projectDocCheck = await db
        .collection("Projects")
        .doc(projectId)
        .get();
      const projectData = projectDocCheck.data();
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

      // 1. Check if the user is a member of the project
      const memberRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Members")
        .doc(uid);
      const memberDoc = await memberRef.get();

      if (!memberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "Permission denied. You are not a member of this project.",
        );
      }

      // 2. Fetch the prompt to check for type restrictions
      const promptRef = db.collection("ArtifactPrompts").doc(promptId);
      const promptDoc = await promptRef.get();

      if (!promptDoc.exists) {
        throw new HttpsError(
          "not-found",
          `Artifact prompt with ID ${promptId} not found.`,
        );
      }
      const promptData = promptDoc.data();
      const acceptedTypes = promptData?.acceptedSourceTypes;

      // 3. If there are restrictions, validate source types
      if (
        acceptedTypes &&
        Array.isArray(acceptedTypes) &&
        acceptedTypes.length > 0
      ) {
        const sourcesRef = db
          .collection("Projects")
          .doc(projectId)
          .collection("Sources");
        const sourceGetPromises = sourceIds.map((id) => sourcesRef.doc(id).get());
        const sourceDocs = await Promise.all(sourceGetPromises);

        for (const sourceDoc of sourceDocs) {
          if (!sourceDoc.exists) {
            // Or, you could choose to ignore missing sources
            logger.warn(
              `Source with ID ${sourceDoc.id} not found during validation.`,
            );
            continue;
          }
          const sourceType = sourceDoc.data()?.type;
          if (!sourceType || !acceptedTypes.includes(sourceType)) {
            throw new HttpsError(
              "invalid-argument",
              `The selected prompt does not support one of the source types provided (type: "${sourceType}").`,
            );
          }
        }
      }

      // 4. Create a new item in the ArtifactQueue
      const queueRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("ArtifactQueue")
        .doc();

      await queueRef.set({
        status: "pending",
        createdAt: FieldValue.serverTimestamp(),
        uid,
        projectId,
        sourceIds,
        promptId,
      });

      logger.info(
        `Successfully queued artifact generation ${queueRef.id} from prompt ${promptId}.`,
      );

      return {
        success: true,
        queueId: queueRef.id,
      };
    } catch (error) {
      logger.error(
        `Error queueing artifact generation from prompt ${promptId}:`,
        error,
      );
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        "Failed to queue artifact generation.",
      );
    }
  },
);
