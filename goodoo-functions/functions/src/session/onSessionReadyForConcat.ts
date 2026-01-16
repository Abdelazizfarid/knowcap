import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { PubSub } from "@google-cloud/pubsub";

const pubSubClient = new PubSub();
const CONCATENATION_TOPIC = "session-concatenation-queue";

export const onSessionReadyForConcat = onDocumentUpdated(
  { document: "Sessions/{sessionId}", memory: "1GiB" },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) {
      return;
    }

    const beforeData = snapshot.before.data();
    const sessionData = snapshot.after.data();
    const sessionId = event.params.sessionId;

    // Exit if concatenation has already been triggered or status hasn't changed.
    if (
      sessionData.concatenation_triggered === true ||
      beforeData.concatenating === true
    ) {
      return;
    }

    const totalChunks = sessionData.totalChunks;
    const chunksTranscoded = sessionData.metadata?.transcodedChunks;

    // THE GOLDEN CONDITION for triggering session concatenation:
    // 1. The stream has stopped (status is 'uploading').
    // 2. We know the total number of chunks.
    // 3. All chunks have been successfully transcoded.
    if (
      sessionData.status === "uploading" &&
      typeof totalChunks === "number" &&
      totalChunks > 0 &&
      typeof chunksTranscoded === "number" &&
      chunksTranscoded >= totalChunks
    ) {
      logger.info(
        `[${sessionId}] All ${totalChunks} session chunks have been transcoded. Triggering concatenation.`,
      );

      const db = getFirestoreInstance();
      const sessionRef = snapshot.after.ref;

      // Use a transaction to guarantee we only trigger concatenation once.
      const shouldTrigger = await db.runTransaction(async (transaction) => {
        const freshDoc = await transaction.get(sessionRef);
        if (freshDoc.data()?.concatenation_triggered !== true) {
          transaction.update(sessionRef, {
            "concatenating": true,
            "concatenation_triggered": true,
          });
          return true;
        }
        return false;
      });

      if (shouldTrigger) {
        const concatenationMessageData = JSON.stringify({
          sessionId: sessionId,
          projectId: sessionData.projectId,
        });
        const dataBuffer = Buffer.from(concatenationMessageData);

        await pubSubClient.topic(CONCATENATION_TOPIC).publishMessage({
          data: dataBuffer,
          orderingKey: sessionId,
        });

        logger.info(
          `[${sessionId}] Session concatenation job published successfully.`,
        );
      }
    }
  },
);
