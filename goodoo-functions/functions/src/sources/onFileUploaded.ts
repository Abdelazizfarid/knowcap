import { onObjectFinalized } from "firebase-functions/v2/storage";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import path from "path";
import { hasSufficientCredits } from "../utils/limitation";

const getFileType = (fileName: string): string => {
  const extension = path.extname(fileName).toLowerCase().substring(1);

  if (["mp4", "mov", "avi", "webm"].includes(extension)) return "video";
  if (["mp3", "wav", "m4a", "flac", "aac"].includes(extension)) return "audio";
  if (["pdf"].includes(extension)) return "pdf";
  if (["doc", "docx"].includes(extension)) return "word";
  if (["txt", "md"].includes(extension)) return "text";
  if (["json", "csv", "yaml", "yml", "xml", "graphql", "ipynb"].includes(extension)) return "data";
  if (
    [
      "js",
      "ts",
      "py",
      "rb",
      "java",
      "c",
      "cpp",
      "cs",
      "php",
      "swift",
      "kt",
      "rs",
      "sql",
      "sh",
      "html",
      "css",
      "jsx",
      "tsx",
      "vue",
      "go",
      "scss",
      "less",
      "Dockerfile",
    ].includes(extension)
  )
    return "code";
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(extension)) return "image";

  return "file";
};

export const onFileUploaded = onObjectFinalized(
  {
    memory: "2GiB",
    timeoutSeconds: 300, // 5 minutes
  },
  async (event) => {
    const filePath = event.data.name;
    const contentType = event.data.contentType;

    if (!contentType) {
      logger.warn(`File ${filePath} is missing 'contentType'. Skipping.`);
      return;
    }

    const match = filePath.match(/^projects\/([^/]+)\/sources\/([^/]+)\/(.+)$/);

    if (!match) {
      logger.info(
        `File ${filePath} does not match the expected path for a source file upload. Skipping.`,
      );
      return;
    }

    const [, projectId, sourceId, fileName] = match;

    logger.info(`File uploaded: ${filePath}. Matched for processing.`, {
      projectId,
      sourceId,
      fileName,
    });

    if (fileName.endsWith("/")) {
      logger.info("This is a folder, skipping.");
      return;
    }

    const uploadedBy = event.data.metadata?.uploadedBy;
    if (!uploadedBy) {
      logger.error(
        `File ${filePath} is missing 'uploadedBy' metadata. Aborting.`,
      );
      return;
    }

    const db = getFirestoreInstance();

    // Check credits before creating the source document
    try {
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const organizationId = projectDoc.data()?.organizationId;
      if (!organizationId) {
        logger.error(`Project ${projectId} has no organization.`);
        return;
      }
      if (!(await hasSufficientCredits(organizationId))) {
        logger.error(
          `Insufficient credits for organization ${organizationId} on project ${projectId} during file upload.`,
        );
        // We stop here to prevent creating a source that will fail analysis.
        return;
      }
    } catch (error) {
      logger.error(
        `Credit check failed for user on project ${projectId} during file upload:`,
        error,
      );
      // We stop here to prevent creating a source that will fail analysis.
      return;
    }

    const sourceRef = db
      .collection("Projects")
      .doc(projectId)
      .collection("Sources")
      .doc(sourceId);

    const sourceDoc = await sourceRef.get();
    if (sourceDoc.exists) {
      logger.info(`Source ${sourceId} already exists. Skipping creation.`);
      return;
    }

    const fileType = getFileType(fileName);

    const sourceData: any = {
      type: fileType,
      title: fileName,
      description: "",
      storagePath: filePath,
      contentType: contentType,
      status: "analyzing", // This will trigger onSourceCreated for non-PDFs
      privacy: "public",
      metadata: {
        createdBy: uploadedBy,
        createdByOG: uploadedBy,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
    };

    // Add transcribing flag for audio/video sources
    if (fileType === "audio" || fileType === "video") {
      sourceData.transcribing = true;
    }

    await sourceRef.set(sourceData);

    logger.info(
      `Successfully created source ${sourceId} for file ${fileName}. Analysis will be handled by onSourceCreated.`,
    );
  },
);
