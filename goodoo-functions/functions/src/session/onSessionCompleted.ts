import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

export const onSessionCompleted = onDocumentUpdated(
  {
    document: "Sessions/{sessionId}",
    memory: "1GiB",
    timeoutSeconds: 60,
  },
  async (event) => {
    const beforeData = event.data?.before.data();
    const afterData = event.data?.after.data();
    const sessionId = event.params.sessionId;

    if (beforeData?.status === "completed" || afterData?.status !== "completed") {
      logger.info(`Session ${sessionId} was not just completed, skipping.`);
      return;
    }

    const db = getFirestoreInstance();
    const { projectId, userId } = afterData;

    if (!projectId || !userId) {
      logger.error(`Session ${sessionId} is missing projectId or userId. Cannot update source or user.`);
      return;
    }

    const userRef = db.collection("Users").doc(userId);
    const sourceRef = db.collection("Projects").doc(projectId).collection("Sources").doc(sessionId);

    try {
      await db.runTransaction(async (transaction) => {
        const sourceDoc = await transaction.get(sourceRef);

        // Release the user's session lock
        transaction.update(userRef, { activeSessionId: FieldValue.delete() });

        // Mark the source as completed, if it exists
        if (sourceDoc.exists) {
          transaction.update(sourceRef, {
            status: "completed",
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });
        }
      });

      logger.info(`Successfully processed completion for session ${sessionId}: User lock released and source marked as completed.`);
    } catch (error) {
      logger.error(`Transaction failed for session ${sessionId} completion:`, error);
    }
  },
);
