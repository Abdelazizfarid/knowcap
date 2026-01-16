import { onDocumentDeleted } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance, getStorageInstance } from "../utils/firebaseAdmin";
import path from "path";

export const onSourceDeleted = onDocumentDeleted(
  { document: "Projects/{projectId}/Sources/{sourceId}", memory: "1GiB" },
  async (event) => {
    const { projectId, sourceId } = event.params;
    const db = getFirestoreInstance();

    if (!event.data) {
      logger.info(`Event for source ${sourceId} in project ${projectId} had no data. Skipping.`);
      return;
    }

    // Delete associated public keys
    const keysRef = db.collection("Projects").doc(projectId).collection("Keys");
    const keysQuery = keysRef.where("sourceId", "==", sourceId);
    const keysSnapshot = await keysQuery.get();

    if (!keysSnapshot.empty) {
      const batch = db.batch();
      let deletedKeysCount = 0;
      keysSnapshot.docs.forEach((doc) => {
        batch.delete(doc.ref);
        deletedKeysCount++;
      });
      await batch.commit();
      logger.info(
        `Deleted ${deletedKeysCount} public keys associated with source ${sourceId}.`,
      );
    }

    const deletedData = event.data.data();

    if (!deletedData) {
      logger.info(
        `No data found for deleted source ${sourceId} in project ${projectId}. Nothing to delete from Storage.`,
      );
      return;
    }

    const storagePath = deletedData.storagePath;

    if (!storagePath) {
      logger.warn(
        `Source ${sourceId} in project ${projectId} was deleted, but it had no 'storagePath' property. No file to delete.`,
      );
      return;
    }

    const bucket = getStorageInstance().bucket();
    const deletionPromises = [];

    // Attempt to delete the original file
    const originalFile = bucket.file(storagePath);
    const deleteOriginalPromise = originalFile.delete()
      .then(() => {
        logger.info(`Successfully deleted file ${storagePath} from Storage for source ${sourceId}.`);
      })
      .catch((error) => {
        if ((error as any).code === 404) {
          logger.warn(`File ${storagePath} for source ${sourceId} was not found in Storage. It might have been deleted already.`);
        } else {
          logger.error(`Failed to delete file ${storagePath} from Storage for source ${sourceId}:`, error);
        }
      });
    deletionPromises.push(deleteOriginalPromise);

    // If it's a Word document, also attempt to delete the generated PDF
    const parsedPath = path.parse(storagePath);
    const isWordDoc = [".doc", ".docx"].includes(parsedPath.ext.toLowerCase());

    if (isWordDoc) {
      const pdfPath = path.join(parsedPath.dir, `${parsedPath.name}.pdf`);
      const pdfFile = bucket.file(pdfPath);
      const deletePdfPromise = pdfFile.delete()
        .then(() => {
          logger.info(`Successfully deleted PDF ${pdfPath} from Storage for source ${sourceId}.`);
        })
        .catch((error) => {
          if ((error as any).code === 404) {
            logger.warn(`PDF file ${pdfPath} for source ${sourceId} was not found in Storage. It might have been deleted already or never existed.`);
          } else {
            logger.error(`Failed to delete PDF file ${pdfPath} from Storage for source ${sourceId}:`, error);
          }
        });
      deletionPromises.push(deletePdfPromise);
    }

    await Promise.all(deletionPromises);
  },
);
