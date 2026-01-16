/**
 * Firebase onCall function to INITIATE moving a source from one project to another.
 * This function does not perform the move itself. Instead, it validates the request,
 * generates a detailed plan of actions, and publishes the first message to a Pub/Sub topic
 * to begin an asynchronous, chained-message workflow.
 */
import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { PubSub } from "@google-cloud/pubsub";

const pubSubClient = new PubSub();
const MOVE_JOBS_TOPIC = "source-move-jobs";

interface MoveSourceRequest {
  auth?: {
    uid: string;
  };
  data: {
    sourceId: string;
    originalProjectId: string;
    targetProjectId: string;
  };
}

interface Action {
  type:
    | "copyStorageObject"
    | "copyStorageDirectory"
    | "copySubcollection"
    | "copyDocument"
    | "deleteSubcollection"
    | "deleteDocument"
    | "deleteStorageObject"
    | "deleteStorageDirectory";
  source?: string;
  destination?: string;
  sourceCollection?: string;
  destinationCollection?: string;
}

export const moveSource = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: MoveSourceRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { uid: userId } = request.auth;
    const { sourceId, originalProjectId, targetProjectId } = request.data;

    if (!sourceId || !originalProjectId || !targetProjectId) {
      throw new HttpsError(
        "invalid-argument",
        "Missing required fields: sourceId, originalProjectId, or targetProjectId.",
      );
    }

    if (originalProjectId === targetProjectId) {
      throw new HttpsError(
        "invalid-argument",
        "Source and target projects cannot be the same.",
      );
    }

    const db = getFirestoreInstance();

    try {
      // 1. Verify user permissions in both projects
      const originalMemberRef = db
        .collection("Projects")
        .doc(originalProjectId)
        .collection("Members")
        .doc(userId);
      const targetMemberRef = db
        .collection("Projects")
        .doc(targetProjectId)
        .collection("Members")
        .doc(userId);

      const originalProjectRef = db.collection("Projects").doc(originalProjectId);
      const targetProjectRef = db.collection("Projects").doc(targetProjectId);

      const [originalMemberDoc, targetMemberDoc, originalProjectDoc, targetProjectDoc] = await Promise.all([
        originalMemberRef.get(),
        targetMemberRef.get(),
        originalProjectRef.get(),
        targetProjectRef.get(),
      ]);

      if (!originalMemberDoc.exists || !targetMemberDoc.exists) {
        throw new HttpsError(
          "permission-denied",
          "User must be a member of both the source and target projects.",
        );
      }

      const originalProjectData = originalProjectDoc.data();
      const targetProjectData = targetProjectDoc.data();

      if (
        originalProjectData?.status === "archived" ||
        originalProjectData?.status === "deleted" ||
        targetProjectData?.status === "archived" ||
        targetProjectData?.status === "deleted"
      ) {
        throw new HttpsError(
          "failed-precondition",
          "Cannot move source if either the source or target project is archived or deleted.",
        );
      }

      // 2. Get the source document and check for existing move lock
      const originalSourceRef = db
        .collection("Projects")
        .doc(originalProjectId)
        .collection("Sources")
        .doc(sourceId);
      const originalSourceDoc = await originalSourceRef.get();

      if (!originalSourceDoc.exists) {
        throw new HttpsError(
          "not-found",
          "Source document not found in the original project.",
        );
      }

      const sourceData = originalSourceDoc.data();
      if (!sourceData) {
        throw new HttpsError("not-found", "Source data is missing.");
      }

      if (sourceData.moveStatus?.inProgress === true) {
        throw new HttpsError(
          "failed-precondition",
          "A move is already in progress for this source.",
        );
      }

      // 3. Dynamic Plan Generation based on source type
      const plan: Action[] = [];
      const sourceType = sourceData.type;

      // --- Define assets based on type ---
      const singleFileAsset = sourceData.storagePath;
      const videoAsset = sourceData.video;
      const hasV2Transcriptions = sourceData.version_transcriptions === 2;
      const recordingChunksDir = `recordings/${sourceId}/`; // Used by 'recording' type

      // --- Build Plan ---

      // Phase 1: Copying
      if (singleFileAsset) {
        plan.push({
          type: "copyStorageObject",
          source: singleFileAsset,
          destination: singleFileAsset.replace(
            `projects/${originalProjectId}/`,
            `projects/${targetProjectId}/`,
          ),
        });
      }
      if (videoAsset) {
        plan.push({
          type: "copyStorageObject",
          source: videoAsset,
          destination: videoAsset.replace(
            `projects/${originalProjectId}/`,
            `projects/${targetProjectId}/`,
          ),
        });
      }
      if (sourceType === "recording") {
         plan.push({
           type: "copyStorageDirectory",
           source: recordingChunksDir,
           destination: recordingChunksDir, // Destination is relative to bucket root
         });
      }
      if (hasV2Transcriptions) {
        plan.push({
          type: "copySubcollection",
          sourceCollection: "Transcriptions",
          destinationCollection: "Transcriptions",
        });
      }
      plan.push({ type: "copyDocument" });

      // Phase 2: Deletion
      if (hasV2Transcriptions) {
        plan.push({
          type: "deleteSubcollection",
          sourceCollection: "Transcriptions",
        });
      }
      plan.push({ type: "deleteDocument" });
      if (singleFileAsset) {
        plan.push({ type: "deleteStorageObject", source: singleFileAsset });
      }
      if (videoAsset) {
        plan.push({ type: "deleteStorageObject", source: videoAsset });
      }
       if (sourceType === "recording") {
         plan.push({
           type: "deleteStorageDirectory",
           source: recordingChunksDir,
         });
       }


      // 4. Lock the document and publish the first message
      await originalSourceRef.update({
        moveStatus: {
          inProgress: true,
          targetProjectId: targetProjectId,
          statusMessage: "Starting move process...",
          error: null,
          startedAt: FieldValue.serverTimestamp(),
        },
      });

      const messageData = {
        originalProjectId,
        targetProjectId,
        sourceId,
        userId,
        plan,
        currentActionIndex: 0,
      };

      await pubSubClient
        .topic(MOVE_JOBS_TOPIC)
        .publishMessage({ json: messageData, orderingKey: sourceId });

      logger.info(
        `Successfully initiated move for source ${sourceId} from project ${originalProjectId} to ${targetProjectId}.`,
        { plan },
      );

      return {
        success: true,
        message: "Source move initiated successfully.",
      };
    } catch (error) {
      logger.error("Error initiating source move:", error);
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to initiate source move: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);
