import { HttpsError, onCall } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance, getStorageInstance } from "../utils/firebaseAdmin";
import JSZip from "jszip";

// Define the request interface for the callable function
interface ExportProjectTranscriptionsRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
  };
}

interface TranscriptionEntry {
  content: string;
  timestamp: string;
  timestamp_seconds?: number;
  speaker?: string;
  type?: string;
}

interface SourceData {
  title?: string;
  type: string;
  version_transcriptions?: number;
  transcription?: TranscriptionEntry[];
  status?: string;
}

/**
 * Checks if the user is a superadmin
 */
async function isSuperAdmin(uid: string): Promise<boolean> {
  const db = getFirestoreInstance();
  const userDoc = await db.collection("Users").doc(uid).get();
  if (!userDoc.exists) {
    return false;
  }
  const userData = userDoc.data();
  return userData?.type === "superadmin";
}

/**
 * Validates that the user has permission to export project transcriptions
 * Only superadmins are allowed to use this function
 */
async function validatePermissions(uid: string): Promise<void> {
  const isAdmin = await isSuperAdmin(uid);
  if (!isAdmin) {
    throw new HttpsError(
      "permission-denied",
      "Only superadmins can export project transcriptions.",
    );
  }
  logger.info(`User ${uid} is a superadmin, granting access to export project transcriptions.`);
}

/**
 * Formats transcription entries into readable text
 */
function formatTranscription(entries: TranscriptionEntry[]): string {
  if (!entries || entries.length === 0) {
    return "No transcription available.";
  }

  return entries
    .map((entry) => {
      const timestamp = entry.timestamp || "00:00.000";
      const speaker = entry.speaker ? `${entry.speaker}: ` : "";
      const content = entry.content || "";
      return `[${timestamp}] ${speaker}${content}`;
    })
    .join("\n");
}

/**
 * Sanitizes a filename to remove invalid characters
 */
function sanitizeFilename(name: string): string {
  // Replace invalid characters with underscores
  return name
    .replace(/[<>:"/\\|?*]/g, "_")
    .replace(/\s+/g, "_")
    .substring(0, 200); // Limit filename length
}

/**
 * Generates a signed URL for a file in Cloud Storage
 */
async function generateSignedUrl(storagePath: string): Promise<string> {
  const bucket = getStorageInstance().bucket();
  const file = bucket.file(storagePath);

  const [exists] = await file.exists();
  if (!exists) {
    throw new HttpsError("not-found", "The specified file does not exist in storage.");
  }

  const [url] = await file.getSignedUrl({
    action: "read",
    expires: Date.now() + 15 * 60 * 1000, // 15 minutes
  });
  return url;
}

/**
 * Export all transcriptions from recording/meeting/video/audio sources in a project as a zip file
 *
 * This function:
 * 1. Queries all sources of type recording, meeting, video, or audio in the project
 * 2. For each source, retrieves its transcription (handles both v1 inline and v2 subcollection)
 * 3. Saves each transcription as a text file named after the source title
 * 4. Zips all text files together
 * 5. Returns a signed URL for downloading the zip file
 *
 * Only superadmins can use this function.
 */
export const exportProjectTranscriptions = onCall(
  { memory: "1GiB", timeoutSeconds: 300, minInstances: 0 },
  async (request: ExportProjectTranscriptionsRequest) => {
    // Authentication check
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const uid = request.auth.uid;
    const { projectId } = request.data;

    // Validate required parameters
    if (!projectId) {
      throw new HttpsError("invalid-argument", "projectId is required.");
    }

    // Validate superadmin permissions
    await validatePermissions(uid);

    const db = getFirestoreInstance();

    try {
      // Verify project exists
      const projectRef = db.collection("Projects").doc(projectId);
      const projectDoc = await projectRef.get();

      if (!projectDoc.exists) {
        throw new HttpsError("not-found", `Project ${projectId} not found.`);
      }

      logger.info(`Exporting transcriptions for project ${projectId}`);

      // Query all sources of the specified types
      const sourcesRef = projectRef.collection("Sources");
      const targetTypes = ["recording", "meeting", "video", "audio"];

      // We need to query for each type since Firestore doesn't support 'IN' queries across different values
      const sourcePromises = targetTypes.map((type) =>
        sourcesRef.where("type", "==", type).get()
      );

      const sourceSnapshots = await Promise.all(sourcePromises);

      // Combine all sources
      const allSources: Array<{ id: string; data: SourceData }> = [];
      for (const snapshot of sourceSnapshots) {
        snapshot.docs.forEach((doc) => {
          allSources.push({
            id: doc.id,
            data: doc.data() as SourceData,
          });
        });
      }

      if (allSources.length === 0) {
        throw new HttpsError(
          "not-found",
          "No sources of type recording, meeting, video, or audio found in this project."
        );
      }

      logger.info(`Found ${allSources.length} sources to export transcriptions from.`);

      // Create a zip file
      const zip = new JSZip();
      const usedFilenames = new Set<string>();

      // Process each source and add its transcription to the zip
      for (const source of allSources) {
        const sourceId = source.id;
        const sourceData = source.data;

        // Generate a unique filename based on source title
        let baseFilename = sourceData.title
          ? sanitizeFilename(sourceData.title)
          : `source_${sourceId}`;

        // Ensure unique filename
        let filename = `${baseFilename}.txt`;
        let counter = 1;
        while (usedFilenames.has(filename)) {
          filename = `${baseFilename}_${counter}.txt`;
          counter++;
        }
        usedFilenames.add(filename);

        // Retrieve transcription based on version
        let transcriptionEntries: TranscriptionEntry[] = [];

        if (sourceData.version_transcriptions === 2) {
          // v2: Transcriptions stored in subcollection
          const transcriptionsSnapshot = await sourcesRef
            .doc(sourceId)
            .collection("Transcriptions")
            .orderBy("timestamp_seconds")
            .get();

          if (!transcriptionsSnapshot.empty) {
            transcriptionEntries = transcriptionsSnapshot.docs.map(
              (doc) => doc.data() as TranscriptionEntry
            );
          }
        } else {
          // v1 or undefined: Transcriptions stored inline in the source document
          if (sourceData.transcription && Array.isArray(sourceData.transcription)) {
            transcriptionEntries = sourceData.transcription;
          }
        }

        // Format the transcription as text
        const transcriptionText = formatTranscription(transcriptionEntries);

        // Add metadata header to the file
        const fileContent = [
          `Source: ${sourceData.title || "Untitled"}`,
          `Type: ${sourceData.type}`,
          `Source ID: ${sourceId}`,
          `Status: ${sourceData.status || "unknown"}`,
          `Transcription Version: ${sourceData.version_transcriptions === 2 ? "v2 (subcollection)" : "v1 (inline)"}`,
          `Total Entries: ${transcriptionEntries.length}`,
          "",
          "--- TRANSCRIPTION ---",
          "",
          transcriptionText,
        ].join("\n");

        // Add to zip
        zip.file(filename, fileContent);
        logger.info(`Added transcription for source ${sourceId} (${filename})`);
      }

      // Generate the zip buffer
      const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });

      // Upload to Cloud Storage
      const bucket = getStorageInstance().bucket();
      const timestamp = Date.now();
      const zipFileName = `project_transcriptions_${projectId}_${timestamp}.zip`;
      const filePath = `exports/transcriptions/${uid}/${zipFileName}`;
      const file = bucket.file(filePath);

      await file.save(zipBuffer, {
        metadata: {
          contentType: "application/zip",
        },
      });

      logger.info(`Uploaded zip file to ${filePath}`);

      // Generate a signed URL for download
      const url = await generateSignedUrl(filePath);

      logger.info(
        `Successfully exported ${allSources.length} transcriptions for project ${projectId}`
      );

      return {
        success: true,
        url,
        filename: zipFileName,
        sourceCount: allSources.length,
        message: `Successfully exported transcriptions from ${allSources.length} sources.`,
      };
    } catch (error) {
      if (error instanceof HttpsError) {
        throw error;
      }
      logger.error("Error exporting project transcriptions:", error);
      throw new HttpsError(
        "internal",
        `Failed to export project transcriptions: ${error instanceof Error ? error.message : "Unknown error"}`
      );
    }
  }
);
