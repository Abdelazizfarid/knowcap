
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";

interface PingRecordingRequest {
  auth?: {
    uid: string;
  };
  data: {
    recordingId: string;
    chunksAwaitingUpload: number;
  };
}

export const pingRecording = onCall(
  {
    timeoutSeconds: 30,
    memory: "1GiB",
  },
  async (request: PingRecordingRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const { uid } = request.auth;
    const { recordingId, chunksAwaitingUpload } = request.data;

    if (!recordingId) {
      throw new HttpsError(
        "invalid-argument",
        "Recording ID is required",
      );
    }

    const db = getFirestoreInstance();

    try {
      const recordingRef = db.collection("Recordings").doc(recordingId);
      const recordingDoc = await recordingRef.get();

      if (!recordingDoc.exists) {
        throw new HttpsError("not-found", `Recording with ID ${recordingId} not found.`);
      }

      const recordingData = recordingDoc.data();
      if (recordingData?.userId !== uid) {
        throw new HttpsError("permission-denied", "User does not have permission to ping this recording");
      }

      if (recordingData?.status?.recording === true) {
        const lastPingAt = recordingData.metadata?.lastPingAt;
        const now = new Date();

        if (lastPingAt && lastPingAt.toDate() >= now) {
          logger.info(`Ping for recording ${recordingId} is not newer than existing ping at ${lastPingAt.toDate().toISOString()}. Skipping update.`);
          return { success: true, message: "Ping ignored as it is not newer." };
        }

        await recordingRef.update({
          "metadata.lastPingAt": FieldValue.serverTimestamp(),
          "metadata.chunksAwaitingUpload": chunksAwaitingUpload,
        });
        return { success: true };
      } else {
        logger.warn(`Ping received for non-active recording ${recordingId}.`);
        return { success: false, message: "Recording is not active." };
      }
    } catch (error) {
      logger.error("Error pinging recording", {
        error: error instanceof Error ? error.message : String(error),
        userId: uid,
        recordingId,
      });
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to ping recording: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);
