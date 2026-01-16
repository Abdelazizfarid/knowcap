import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { PubSub } from "@google-cloud/pubsub";

const pubSubClient = new PubSub();
const CONCATENATION_TOPIC = "recording-concatenation-queue";

export const onRecordingReadyForConcat = onDocumentUpdated(
  { document: "Recordings/{recordingId}", memory: "1GiB" },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) {
      return;
    }

    const recordingData = snapshot.after.data();
    const recordingId = event.params.recordingId;

    // Exit if concatenation has already been triggered or the recording hasn't been stopped yet.
    if (recordingData.status.concatenation_triggered === true || recordingData.status.recording === true) {
      return;
    }

    const totalChunks = recordingData.metadata?.totalChunks;
    const chunksTranscoded = recordingData.metadata?.chunksTranscoded;

    // THE CORRECTED GOLDEN CONDITION:
    // 1. Is the recording stopped? (status.recording === false)
    // 2. Do we know the total number of chunks?
    // 3. Have all chunks been successfully transcoded?
    if (
      typeof totalChunks === "number" &&
      totalChunks > 0 &&
      typeof chunksTranscoded === "number" &&
      chunksTranscoded >= totalChunks
    ) {
      logger.info(`[${recordingId}] All ${totalChunks} chunks have been transcoded. Triggering concatenation.`);

      const db = getFirestoreInstance();
      const recordingRef = snapshot.after.ref;

      // Use a transaction to guarantee we only trigger concatenation once.
      const shouldTrigger = await db.runTransaction(async (transaction) => {
        const freshDoc = await transaction.get(recordingRef);
        if (freshDoc.data()?.status.concatenation_triggered !== true) {
          transaction.update(recordingRef, {
            "status.concatenating": true,
            "status.concatenation_triggered": true,
          });
          return true;
        }
        return false;
      });

      if (shouldTrigger) {
        const concatenationMessageData = JSON.stringify({
          recordingId: recordingId,
          projectId: recordingData.projectId,
        });
        const dataBuffer = Buffer.from(concatenationMessageData);

        await pubSubClient.topic(CONCATENATION_TOPIC).publishMessage({
          data: dataBuffer,
          orderingKey: recordingId,
        });

        logger.info(`[${recordingId}] Concatenation job published successfully.`);
      }
    }
  }
);