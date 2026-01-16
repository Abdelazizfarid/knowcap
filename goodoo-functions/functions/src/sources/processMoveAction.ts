/**
 * Firebase Pub/Sub function to process a single action in a source move plan.
 * This function is part of a chained-message workflow orchestrated by the `moveSource` function.
 * It is responsible for executing one atomic step and then publishing a message for the next step.
 *
 * The Pub/Sub topic `source-move-jobs` MUST have message ordering enabled.
 */
import { onMessagePublished } from "firebase-functions/v2/pubsub";
import * as logger from "firebase-functions/logger";
import {
  getFirestoreInstance,
  getStorageInstance,
} from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { PubSub } from "@google-cloud/pubsub";

const pubSubClient = new PubSub();
const MOVE_JOBS_TOPIC = "source-move-jobs";
const BATCH_SIZE = 499; // Firestore batch limit is 500 operations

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

interface MoveJobPayload {
  originalProjectId: string;
  targetProjectId: string;
  sourceId: string;
  userId: string;
  plan: Action[];
  currentActionIndex: number;
}

export const processMoveAction = onMessagePublished(
  {
    topic: MOVE_JOBS_TOPIC,
    timeoutSeconds: 540, // 9 minutes for potentially long subcollection copies
    memory: "1GiB",
  },
  async (event) => {
    const payload = event.data.message.json as MoveJobPayload;
    const {
      originalProjectId,
      targetProjectId,
      sourceId,
      plan,
      currentActionIndex,
    } = payload;

    const db = getFirestoreInstance();
    const storage = getStorageInstance();
    const bucket = storage.bucket();

    const originalSourceRef = db
      .collection("Projects")
      .doc(originalProjectId)
      .collection("Sources")
      .doc(sourceId);
    const targetSourceRef = db
      .collection("Projects")
      .doc(targetProjectId)
      .collection("Sources")
      .doc(sourceId);

    const action = plan[currentActionIndex];

    const handleError = async (error: any) => {
      const errorMessage = error instanceof Error
        ? error.message
        : "An unknown error occurred.";
      logger.error(
        `Error processing move action for source ${sourceId} at step ${currentActionIndex} (${action.type}):`,
        error,
      );
      await originalSourceRef.set(
        {
          moveStatus: {
            inProgress: false,
            error: `Action '${action.type}' failed: ${errorMessage}`,
          },
        },
        { merge: true },
      );
    };

    try {
      logger.info(`Executing action ${action.type} for source ${sourceId}`);

      switch (action.type) {
        case "copyStorageObject": {
          if (action.source && action.destination) {
            const sourceFile = bucket.file(action.source);
            const destFile = bucket.file(action.destination);
            await sourceFile.copy(destFile);
          }
          break;
        }
        case "copyStorageDirectory": {
          if (action.source) {
            const [files] = await bucket.getFiles({ prefix: action.source });
            await Promise.all(files.map((file) => {
              const destination = file.name; // Keep the same path in the new location
              return file.copy(bucket.file(destination));
            }));
          }
          break;
        }
        case "copySubcollection": {
          if (action.sourceCollection && action.destinationCollection) {
            const sourceCollectionRef = originalSourceRef.collection(
              action.sourceCollection,
            );
            const destCollectionRef = targetSourceRef.collection(
              action.destinationCollection,
            );
            const snapshot = await sourceCollectionRef.get();
            let batch = db.batch();
            let count = 0;
            for (const doc of snapshot.docs) {
              batch.set(destCollectionRef.doc(doc.id), doc.data());
              count++;
              if (count >= BATCH_SIZE) {
                await batch.commit();
                batch = db.batch();
                count = 0;
              }
            }
            if (count > 0) {
              await batch.commit();
            }
          }
          break;
        }
        case "copyDocument": {
          const doc = await originalSourceRef.get();
          if (doc.exists) {
            const data = doc.data();
            if (data) {
              // Ensure createdByOG is set, preserving the original creator
              if (!data.metadata.createdByOG) {
                data.metadata.createdByOG = data.metadata.createdBy;
              }
              // Set the new createdBy to the user who is moving the source
              data.metadata.createdBy = payload.userId;

              // Update paths in the document data itself
              if (data.storagePath) {
                data.storagePath = data.storagePath.replace(
                  `projects/${originalProjectId}/`,
                  `projects/${targetProjectId}/`,
                );
              }
              if (data.video) {
                data.video = data.video.replace(
                  `projects/${originalProjectId}/`,
                  `projects/${targetProjectId}/`,
                );
              }
              await targetSourceRef.set(data);
            }
          }
          break;
        }
        case "deleteSubcollection":
          if (action.sourceCollection) {
            const sourceCollectionRef = originalSourceRef.collection(
              action.sourceCollection,
            );
            const snapshot = await sourceCollectionRef.get();
            let batch = db.batch();
            let count = 0;
            for (const doc of snapshot.docs) {
              batch.delete(doc.ref);
              count++;
              if (count >= BATCH_SIZE) {
                await batch.commit();
                batch = db.batch();
                count = 0;
              }
            }
            if (count > 0) {
              await batch.commit();
            }
          }
          break;

        case "deleteDocument": {
          await originalSourceRef.delete();
          break;
        }
        case "deleteStorageObject": {
          if (action.source) {
            await bucket.file(action.source).delete({ ignoreNotFound: true });
          }
          break;
        }
        case "deleteStorageDirectory": {
          if (action.source) {
            await bucket.deleteFiles({ prefix: action.source });
          }
          break;
        }
        default:
          throw new Error(`Unknown action type: ${(action as any).type}`);
      }

      // --- Success Handling ---
      const nextActionIndex = currentActionIndex + 1;
      if (nextActionIndex < plan.length) {
        // Publish message for the next action
        const nextPayload: MoveJobPayload = {
          ...payload,
          currentActionIndex: nextActionIndex,
        };
        await pubSubClient
          .topic(MOVE_JOBS_TOPIC)
          .publishMessage({ json: nextPayload, orderingKey: sourceId });
      } else {
        // This was the last action, finalize the move
        await targetSourceRef.update({
          moveStatus: FieldValue.delete(),
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
        logger.info(
          `Successfully completed move for source ${sourceId} to project ${targetProjectId}.`,
        );
      }
    } catch (error) {
      await handleError(error);
    }
  },
);
