/**
 * Import file from Google Drive to Sources
 * Downloads a file from Google Drive and uploads to GCS
 */

import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { google } from "googleapis";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance, getStorageInstance } from "../../utils/firebaseAdmin";
import { getAuthenticatedGoogleClient } from "../../oauth/google/client";
import { hasValidConnection } from "../../oauth/tokenManager";
import { hasSufficientCredits } from "../../utils/limitation";
import { Readable } from "stream";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");

// Maximum file size: 1GB
const MAX_FILE_SIZE = 1024 * 1024 * 1024;

// Supported MIME types and their extensions
const SUPPORTED_MIME_TYPES: Record<string, string> = {
  // Video
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/x-msvideo": "avi",
  "video/webm": "webm",
  // Audio
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-m4a": "m4a",
  "audio/flac": "flac",
  "audio/aac": "aac",
  // Documents
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "text/markdown": "md",
  // Data
  "application/json": "json",
  "text/csv": "csv",
  "application/x-yaml": "yaml",
  "text/yaml": "yaml",
  "text/xml": "xml",
  "application/xml": "xml",
  // Code
  "text/javascript": "js",
  "application/javascript": "js",
  "text/typescript": "ts",
  "text/x-python": "py",
  "text/html": "html",
  "text/css": "css",
  // Images
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

// Google Docs export MIME types
const GOOGLE_DOCS_EXPORT: Record<string, { mimeType: string; extension: string }> = {
  "application/vnd.google-apps.document": {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extension: "docx",
  },
  "application/vnd.google-apps.spreadsheet": {
    mimeType: "text/csv",
    extension: "csv",
  },
  "application/vnd.google-apps.presentation": {
    mimeType: "application/pdf",
    extension: "pdf",
  },
};

interface CallableRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    fileId: string;
    fileName?: string;
  };
}

/**
 * Import a file from Google Drive to a project's sources
 */
export const createSourceFromGoogleDrive = onCall(
  {
    secrets: [googleClientId, googleClientSecret],
    timeoutSeconds: 300, // 5 minutes for large files
    memory: "1GiB",
  },
  async (request: CallableRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const userId = request.auth.uid;
    const { projectId, fileId, fileName: providedFileName } = request.data;

    if (!projectId) {
      throw new HttpsError("invalid-argument", "Project ID is required");
    }

    if (!fileId) {
      throw new HttpsError("invalid-argument", "File ID is required");
    }

    const db = getFirestoreInstance();

    try {
      // Check if user has Google connection
      if (!(await hasValidConnection(userId, "google"))) {
        throw new HttpsError(
          "failed-precondition",
          "Google account not connected. Please connect your Google account first."
        );
      }

      // Check project exists and user has access
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      if (!projectDoc.exists) {
        throw new HttpsError("not-found", "Project not found");
      }

      const projectData = projectDoc.data();
      if (projectData?.status === "archived" || projectData?.status === "deleted") {
        throw new HttpsError(
          "failed-precondition",
          `Cannot perform this action because the project is ${projectData.status}.`
        );
      }

      const ownerId = projectData?.ownedBy;
      const organizationId = projectData?.organizationId;

      // Check if user is owner or member
      const isOwner = ownerId === userId;
      const memberDoc = await db
        .collection("Projects")
        .doc(projectId)
        .collection("Members")
        .doc(userId)
        .get();
      const isMember = memberDoc.exists;

      if (!isOwner && !isMember) {
        throw new HttpsError("permission-denied", "You don't have access to this project");
      }

      if (!organizationId) {
        throw new HttpsError(
          "not-found",
          `Project ${projectId} has no organization.`,
        );
      }

      // Check credits
      if (!(await hasSufficientCredits(organizationId))) {
        throw new HttpsError(
          "failed-precondition",
          "Insufficient credits. Please upgrade your plan."
        );
      }

      // Get authenticated Google client
      const oauth2Client = await getAuthenticatedGoogleClient(
        userId,
        googleClientId.value(),
        googleClientSecret.value()
      );

      if (!oauth2Client) {
        throw new HttpsError(
          "failed-precondition",
          "Failed to authenticate with Google. Please reconnect your account."
        );
      }

      const drive = google.drive({ version: "v3", auth: oauth2Client });

      // Get file metadata
      const fileMetadata = await drive.files.get({
        fileId,
        fields: "id,name,mimeType,size",
      });

      const driveFileName = fileMetadata.data.name || "unknown_file";
      const mimeType = fileMetadata.data.mimeType || "";
      const fileSize = parseInt(fileMetadata.data.size || "0", 10);

      logger.info(`Importing file from Google Drive`, {
        fileId,
        fileName: driveFileName,
        mimeType,
        fileSize,
        userId,
        projectId,
      });

      // Check file size
      if (fileSize > MAX_FILE_SIZE) {
        throw new HttpsError(
          "failed-precondition",
          `File size exceeds maximum allowed (1GB). File is ${Math.round(fileSize / 1024 / 1024)}MB.`
        );
      }

      // Determine if it's a Google Docs file that needs export
      const isGoogleDocsFile = mimeType.startsWith("application/vnd.google-apps.");
      let downloadMimeType = mimeType;
      let fileExtension = "";
      let finalFileName = providedFileName || driveFileName;

      if (isGoogleDocsFile) {
        const exportConfig = GOOGLE_DOCS_EXPORT[mimeType];
        if (!exportConfig) {
          throw new HttpsError(
            "invalid-argument",
            `Google Docs file type "${mimeType}" is not supported for import.`
          );
        }
        downloadMimeType = exportConfig.mimeType;
        fileExtension = exportConfig.extension;

        // Update filename with correct extension
        const baseNameMatch = finalFileName.match(/^(.+?)(\.[^.]+)?$/);
        const baseName = baseNameMatch ? baseNameMatch[1] : finalFileName;
        finalFileName = `${baseName}.${fileExtension}`;
      } else {
        // Check if MIME type is supported
        if (!SUPPORTED_MIME_TYPES[mimeType]) {
          throw new HttpsError(
            "invalid-argument",
            `File type "${mimeType}" is not supported for import.`
          );
        }
        fileExtension = SUPPORTED_MIME_TYPES[mimeType];
      }

      // Generate source ID
      const sourceId = uuidv4();
      const storagePath = `projects/${projectId}/sources/${sourceId}/${finalFileName}`;

      // Download file from Drive
      let fileStream: Readable;

      if (isGoogleDocsFile) {
        // Export Google Docs file
        const response = await drive.files.export(
          {
            fileId,
            mimeType: downloadMimeType,
          },
          { responseType: "stream" }
        );
        fileStream = response.data as Readable;
      } else {
        // Download regular file
        const response = await drive.files.get(
          {
            fileId,
            alt: "media",
          },
          { responseType: "stream" }
        );
        fileStream = response.data as Readable;
      }

      // Upload to GCS
      const storage = getStorageInstance();
      const bucket = storage.bucket();
      const file = bucket.file(storagePath);

      await new Promise<void>((resolve, reject) => {
        const writeStream = file.createWriteStream({
          metadata: {
            contentType: downloadMimeType,
            metadata: {
              uploadedBy: userId,
              importedFrom: "google-drive",
              originalFileId: fileId,
            },
          },
          resumable: false,
        });

        fileStream
          .pipe(writeStream)
          .on("error", (error) => {
            logger.error("Error uploading to GCS", { error });
            reject(error);
          })
          .on("finish", () => {
            resolve();
          });
      });

      logger.info(`Successfully imported file from Google Drive`, {
        sourceId,
        storagePath,
        fileName: finalFileName,
        userId,
        projectId,
      });

      // The onFileUploaded trigger will create the source document
      // Return the source ID so frontend can track it
      return {
        success: true,
        sourceId,
        fileName: finalFileName,
        message: "File imported successfully. Processing will begin shortly.",
      };
    } catch (error) {
      logger.error("Error importing file from Google Drive", {
        error: error instanceof Error ? error.message : String(error),
        userId,
        projectId,
        fileId,
      });

      if (error instanceof HttpsError) {
        throw error;
      }

      throw new HttpsError(
        "internal",
        `Failed to import file: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }
);
