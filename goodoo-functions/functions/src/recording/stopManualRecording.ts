import { onCall } from "firebase-functions/v2/https";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";

interface StopRecordingRequest {
  auth?: {
    uid: string;
  };
  data: {
    recordingId: string;
    totalChunks: number; // Added totalChunks
  };
}

export const stopManualRecording = onCall(
  {
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (request: StopRecordingRequest) => {
    if (!request.auth) {
      throw new Error("Authentication required");
    }

    const { uid } = request.auth;
    const { recordingId, totalChunks } = request.data;

    if (!recordingId) {
      throw new Error("Recording ID is required");
    }

    if (typeof totalChunks !== "number" || totalChunks <= 0) {
        throw new Error("A valid totalChunks count is required");
    }

    const db = getFirestoreInstance();

    try {
      const recordingRef = db.collection("Recordings").doc(recordingId);
      const recordingDoc = await recordingRef.get();

      if (!recordingDoc.exists) {
        throw new Error(`Recording with ID ${recordingId} not found.`);
      }

      const recordingData = recordingDoc.data();
      if (recordingData?.userId !== uid) {
        throw new Error("User does not have permission to stop this recording");
      }

      // Only update if the recording is currently active
      if (recordingData?.status?.recording === true) {
        // Use transaction to prevent race conditions
        await db.runTransaction(async (transaction) => {
          const freshDoc = await transaction.get(recordingRef);
          const freshData = freshDoc.data();
          
          // Double-check status in transaction
          if (freshData?.status?.recording === true) {
            transaction.update(recordingRef, {
              "status.recording": false,
              "status.analyzing": true, // Start analysis immediately
              "status.stopReason": "user_initiated",
              "metadata.totalChunks": totalChunks, // Store the total number of expected chunks
              "metadata.updatedAt": FieldValue.serverTimestamp(),
              "metadata.stoppedBy": uid,
            });
            logger.info(`Recording ${recordingId} stopped by user ${uid}. Expecting ${totalChunks} chunks. Analysis started.`);
          } else {
            logger.warn(`Recording ${recordingId} was already stopped during transaction.`);
          }
        });
      } else {
        logger.warn(
          `Stop recording called for ${recordingId}, but it was not in a recording state.`,
        );
      }

      return {
        success: true,
      };
    } catch (error) {
      logger.error("Error stopping recording", {
        error: error instanceof Error ? error.message : String(error),
        userId: uid,
        recordingId,
      });
      throw new Error(
        `Failed to stop recording: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);

