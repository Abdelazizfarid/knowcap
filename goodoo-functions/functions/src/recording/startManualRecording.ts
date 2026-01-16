import { HttpsError, onCall } from "firebase-functions/v2/https";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import * as crypto from "crypto";
import { hasSufficientCredits } from "../utils/limitation";
import * as semver from "semver";

interface StartRecordingRequest {
  auth?: {
    uid: string;
  };
  data: {
    projectId: string;
    type: "screen" | "camera" | "microphone";
    chunkDurationSecs?: number;
    version: string;
  };
}

export const startManualRecording = onCall(
  {
    timeoutSeconds: 60,
    minInstances: 0,
    memory: "1GiB" },
  async (request: StartRecordingRequest) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const { uid } = request.auth;
    const {
      projectId,
      type,
      chunkDurationSecs = 10,
      version,
    } = request.data;

    if (!projectId || !type) {
      throw new HttpsError(
        "invalid-argument",
        "Project ID and recording type are required",
      );
    }

    const db = getFirestoreInstance();

    try {
      // Version check
      if (!version) {
        throw new HttpsError("invalid-argument", "BEX version is required.");
      }
      const versionDoc = await db.collection("Global").doc("version").get();
      if (!versionDoc.exists) {
        throw new HttpsError("not-found", "Version document not found.");
      }
      const versions = versionDoc.data();
      if (
        versions?.bex &&
        (!semver.valid(version) || !semver.gte(version, versions.bex))
      ) {
        throw new HttpsError(
          "failed-precondition",
          `BEX version mismatch. Required: ${versions.bex} or newer, but got: ${version}. Please update your extension.`,
        );
      }

      // Check credits before proceeding
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const projectData = projectDoc.data();
      if (projectData?.status === "archived" || projectData?.status === "deleted") {
        throw new HttpsError(
          "failed-precondition",
          `Cannot perform this action because the project is ${projectData.status}.`
        );
      }

      const organizationId = projectData?.organizationId;
      if (!organizationId) {
        throw new HttpsError(
          "not-found",
          `Project ${projectId} has no organization.`,
        );
      }
      if (!(await hasSufficientCredits(organizationId))) {
        throw new HttpsError(
          "failed-precondition",
          "Insufficient credits. Please upgrade your plan or buy more credits.",
        );
      }

      const recordingRef = db.collection("Recordings").doc();
      // Use the same ID for the source for easy linking
      const sourceRef = db
        .collection("Projects")
        .doc(projectId)
        .collection("Sources")
        .doc(recordingRef.id);

      // Generate a secure key for the recording session
      const key = crypto.randomBytes(32).toString("hex");
      const hashedKey = crypto.createHash("sha256").update(key).digest("hex");

      await db.runTransaction(async (transaction) => {
        const now = FieldValue.serverTimestamp();

        // 1. Set the recording document
        transaction.set(recordingRef, {
          projectId,
          userId: uid,
          type,
          chunkDurationSecs,
          status: {
            recording: true,
            analyzing: false,
            concatenating: false,
          },
          auth: {
            keyHash: hashedKey,
          },
          metadata: {
            createdAt: now,
            updatedAt: now,
            chunksUploaded: 0,
          },
        });

        // 2. Set the source document
        transaction.set(sourceRef, {
          type: "recording",
          media_type: type,
          title: `Recording - ${new Date().toISOString()}`,
          description: "",
          version_transcriptions: 2,
          status: "recording", // This status is on the Source, not the Recording
          privacy: "public",
          video: "",
          transcribing: true, // Transcription is in progress
          metadata: {
            createdBy: uid,
            createdByOG: uid,
            createdAt: now,
            updatedAt: now,
          },
        });
      });

      logger.info(
        `Recording ${recordingRef.id} and Source started by user ${uid}`,
        {
          projectId,
          type,
        },
      );

      return {
        success: true,
        recordingId: recordingRef.id,
        key: key, // Return the unhashed key to the client
      };
    } catch (error) {
      logger.error("Error starting recording", {
        error: error instanceof Error ? error.message : String(error),
        userId: uid,
        projectId,
      });
      if (error instanceof HttpsError) {
        throw error;
      }
      throw new HttpsError(
        "internal",
        `Failed to start recording: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  },
);
