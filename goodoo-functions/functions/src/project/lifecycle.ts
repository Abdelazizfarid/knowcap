import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

/**
 * Archives a project.
 * Archived projects are read-only but remain visible.
 */
export const archiveProject = onCall(
  { timeoutSeconds: 60 , memory: "1GiB" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { projectId } = request.data;
    if (!projectId) {
      throw new HttpsError("invalid-argument", "Project ID is required.");
    }

    const db = getFirestoreInstance();
    const projectRef = db.collection("Projects").doc(projectId);

    try {
      await db.runTransaction(async (transaction) => {
        const projectDoc = await transaction.get(projectRef);
        if (!projectDoc.exists) {
          throw new HttpsError("not-found", "Project not found.");
        }

        const data = projectDoc.data();
        if (data?.ownedBy !== request.auth?.uid) {
          throw new HttpsError("permission-denied", "Only the project owner can archive the project.");
        }

        if (data?.status === "archived") {
          throw new HttpsError("failed-precondition", "Project is already archived.");
        }

        transaction.update(projectRef, {
          status: "archived",
          "metadata.updatedAt": FieldValue.serverTimestamp(),
          archivedAt: FieldValue.serverTimestamp(),
        });
      });

      logger.info(`Project ${projectId} archived by ${request.auth.uid}`);
      return { success: true };
    } catch (error) {
      logger.error(`Failed to archive project ${projectId}:`, error);
      if (error instanceof HttpsError) throw error;
      throw new HttpsError("internal", "Failed to archive project.");
    }
  }
);

/**
 * Soft-deletes a project.
 * Sets status to 'deleted' and schedules hard deletion in 30 days.
 */
export const softDeleteProject = onCall(
  { timeoutSeconds: 60 , memory: "1GiB" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { projectId } = request.data;
    if (!projectId) {
      throw new HttpsError("invalid-argument", "Project ID is required.");
    }

    const db = getFirestoreInstance();
    const projectRef = db.collection("Projects").doc(projectId);

    try {
      await db.runTransaction(async (transaction) => {
        const projectDoc = await transaction.get(projectRef);
        if (!projectDoc.exists) {
          throw new HttpsError("not-found", "Project not found.");
        }

        const data = projectDoc.data();
        if (data?.ownedBy !== request.auth?.uid) {
          throw new HttpsError("permission-denied", "Only the project owner can delete the project.");
        }

        // Calculate deletion date (30 days from now)
        const now = new Date();
        const deletionDate = new Date(now);
        deletionDate.setDate(deletionDate.getDate() + 30);

        transaction.update(projectRef, {
          status: "deleted",
          "metadata.updatedAt": FieldValue.serverTimestamp(),
          deletedAt: FieldValue.serverTimestamp(),
          scheduledForDeletionAt: Timestamp.fromDate(deletionDate),
        });
      });

      logger.info(`Project ${projectId} soft-deleted by ${request.auth.uid}, scheduled for cleanup in 30 days.`);
      return { success: true };
    } catch (error) {
      logger.error(`Failed to soft-delete project ${projectId}:`, error);
      if (error instanceof HttpsError) throw error;
      throw new HttpsError("internal", "Failed to delete project.");
    }
  }
);

/**
 * Restores an archived or soft-deleted project to 'active' status.
 */
export const restoreProject = onCall(
  { timeoutSeconds: 60 , memory: "1GiB" },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const { projectId } = request.data;
    if (!projectId) {
      throw new HttpsError("invalid-argument", "Project ID is required.");
    }

    const db = getFirestoreInstance();
    const projectRef = db.collection("Projects").doc(projectId);

    try {
      await db.runTransaction(async (transaction) => {
        const projectDoc = await transaction.get(projectRef);
        if (!projectDoc.exists) {
          throw new HttpsError("not-found", "Project not found.");
        }

        const data = projectDoc.data();
        if (data?.ownedBy !== request.auth?.uid) {
          throw new HttpsError("permission-denied", "Only the project owner can restore the project.");
        }

        if (data?.status === "active" || !data?.status) {
           // Already active or undefined status (legacy)
           return; 
        }

        transaction.update(projectRef, {
          status: "active",
          "metadata.updatedAt": FieldValue.serverTimestamp(),
          // Clear lifecycle flags
          archivedAt: FieldValue.delete(),
          deletedAt: FieldValue.delete(),
          scheduledForDeletionAt: FieldValue.delete(),
        });
      });

      logger.info(`Project ${projectId} restored by ${request.auth.uid}`);
      return { success: true };
    } catch (error) {
      logger.error(`Failed to restore project ${projectId}:`, error);
      if (error instanceof HttpsError) throw error;
      throw new HttpsError("internal", "Failed to restore project.");
    }
  }
);
