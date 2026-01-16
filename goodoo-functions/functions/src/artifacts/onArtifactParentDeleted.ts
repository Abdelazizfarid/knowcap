import { onDocumentDeleted } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance, getStorageInstance } from "../utils/firebaseAdmin";

/**
 * Triggers when a parent artifact document is deleted.
 * This function is responsible for cleaning up all associated subcollections and storage files.
 */
export const onArtifactParentDeleted = onDocumentDeleted(
  { document: "Projects/{projectId}/Artifacts/{artifactId}", memory: "1GiB" },
  async (event) => {
    const { projectId, artifactId } = event.params;
    const db = getFirestoreInstance();
    const bucket = getStorageInstance().bucket();

    logger.info(
      `Parent artifact ${artifactId} deleted in project ${projectId}. Starting cleanup.`,
    );

    const batch = db.batch();
    let deletedKeysCount = 0;
    let deletedVersionsCount = 0;

    try {
      // 1. Delete all documents in the 'Versions' subcollection
      const versionsRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Artifacts")
        .doc(artifactId)
        .collection("Versions");
      const versionsSnapshot = await versionsRef.get();
      if (!versionsSnapshot.empty) {
        versionsSnapshot.docs.forEach((doc) => {
          batch.delete(doc.ref);
          deletedVersionsCount++;
        });
      }

      // 2. Delete associated public keys (for artifact sharing, not embedded sources)
      const keysRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Keys");
      const publicKeysQuery = keysRef.where("artifactId", "==", artifactId);
      const publicKeysSnapshot = await publicKeysQuery.get();
      if (!publicKeysSnapshot.empty) {
        publicKeysSnapshot.docs.forEach((doc) => {
          batch.delete(doc.ref);
          deletedKeysCount++;
        });
      }

      // Commit Firestore deletions
      if (deletedVersionsCount > 0 || deletedKeysCount > 0) {
        await batch.commit();
        logger.info(
          `Deleted ${deletedVersionsCount} versions and ${deletedKeysCount} keys from Firestore.`,
        );
      }

      // 3. Delete all files in the artifact's private GCS folder (for PDFs, etc.)
      const privatePrefix = `projects/${projectId}/artifacts/${artifactId}/`;
      await bucket.deleteFiles({ prefix: privatePrefix });
      logger.info(`Deleted all storage files under private prefix: ${privatePrefix}`);

      // 4. Delete public media files linked in the artifact content
      const deletedData = event.data?.data();
      const content = deletedData?.content;

      if (content && typeof content === "string") {
        const urlRegex = /https:\/\/storage\.googleapis\.com\/[^/]+\/(projects\/[^/]+\/public\/[^/]+\/[^"\s]+)/g;
        let match;
        const publicFilesToDelete = new Set<string>();

        while ((match = urlRegex.exec(content)) !== null) {
          publicFilesToDelete.add(match[1]);
        }

        if (publicFilesToDelete.size > 0) {
          logger.info(`Found ${publicFilesToDelete.size} public files to delete.`);
          for (const filePath of publicFilesToDelete) {
            try {
              await bucket.file(filePath).delete();
              logger.info(`Successfully deleted public file: ${filePath}`);
            } catch (fileError: any) {
              if (fileError.code === 404) {
                logger.warn(`Public file not found, skipping deletion: ${filePath}`);
              } else {
                logger.error(`Failed to delete public file ${filePath}:`, fileError);
              }
            }
          }
        }
      }

      logger.info(
        `Cleanup for artifact ${artifactId} completed successfully.`,
      );
    } catch (error) {
      logger.error(
        `Failed during cleanup for artifact ${artifactId} in project ${projectId}:`,
        error,
      );
    }
  },
);