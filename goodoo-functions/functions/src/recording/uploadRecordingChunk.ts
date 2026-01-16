import { onRequest } from "firebase-functions/v2/https";
import {
  getFirestoreInstance,
  getStorageInstance,
} from "../utils/firebaseAdmin";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import * as crypto from "crypto";
import { hasSufficientCredits } from "../utils/limitation";
import { PubSub } from "@google-cloud/pubsub";

const pubSubClient = new PubSub();
const TOPIC_NAME = "chunk-transcoding-queue";

export const uploadRecordingChunk = onRequest(
  { cors: true, timeoutSeconds: 60, memory: "1GiB", invoker: "public" },
  async (req, res) => {
    logger.info(
      `uploadRecordingChunk called - Method: ${req.method}, Content-Type: ${
        req.headers["content-type"]
      }`,
    );

    if (req.method !== "POST") {
      logger.warn(`Invalid method: ${req.method}`);
      res.status(405).send("Method Not Allowed");
      return;
    }

    const recordingId = req.query.recordingId as string;
    const token = req.headers["x-recording-token"] as string;

    if (!recordingId) {
      logger.error("Recording ID is missing");
      res.status(400).send("Recording ID is required.");
      return;
    }

    if (!token) {
      logger.error("X-Recording-Token header is missing");
      res.status(401).send("Unauthorized: Missing token.");
      return;
    }

    const key = token;

    try {
      const db = getFirestoreInstance();
      const recordingRef = db.collection("Recordings").doc(recordingId);
      const recordingDoc = await recordingRef.get();

      if (!recordingDoc.exists) {
        logger.error(`Recording ${recordingId} not found`);
        res.status(404).send("Recording not found.");
        return;
      }

      const recordingData = recordingDoc.data();
      const keyHash = recordingData?.auth?.keyHash;

      if (!keyHash) {
        logger.error("Recording has no authentication key");
        res.status(403).send("Recording has no authentication key.");
        return;
      }

      const hashedKey = crypto.createHash("sha256").update(key).digest("hex");

      if (hashedKey !== keyHash) {
        logger.error("Invalid authentication key - hash mismatch");
        res.status(403).send("Invalid authentication key.");
        return;
      }

      const ownerId = recordingData?.userId;
      const projectId = recordingData?.projectId;

      if (!ownerId || !projectId) {
        logger.error(`Recording ${recordingId} has no owner (userId) or projectId.`);
        res.status(500).send("Recording data is invalid.");
        return;
      }

      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const organizationId = projectDoc.data()?.organizationId;

      if (!organizationId) {
        logger.error(`Project ${projectId} has no organization.`);
        res.status(500).send("Project organization is invalid.");
        return;
      }

      const { chunkIndex } = req.body;
      const sufficient = await hasSufficientCredits(organizationId);
      if (!sufficient) {
        logger.warn(
          `Organization ${organizationId} has insufficient credits. Stopping recording ${recordingId}.`,
        );

        await recordingRef.update({
          "status.recording": false,
          "status.analyzing": true,
          "status.stopReason": "insufficient_credits",
          "metadata.totalChunks": recordingData?.metadata?.chunksUploaded || 0,
          "metadata.updatedAt": FieldValue.serverTimestamp(),
          "metadata.stoppedBy": "system_credit_limit",
        });

        res.status(402).send({
          success: false,
          error: "INSUFFICIENT_CREDITS",
          message:
            "You have run out of credits. The recording has been stopped and saved.",
        });
        return;
      }

      const bucket = getStorageInstance().bucket();
      let chunkFilename: string;
      let destination: string;

      try {
        const { chunkData, chunkType } = req.body;

        if (!chunkData || chunkData.length === 0) {
          logger.error("No chunk data received");
          res.status(400).send("No chunk data provided");
          return;
        }

        if (typeof chunkIndex === "number") {
          chunkFilename = `chunk_${chunkIndex}.webm`;
        } else {
          chunkFilename = `chunk_${Date.now()}.webm`;
        }
        destination = `recordings/${recordingId}/chunks/${chunkFilename}`;

        const buffer = Buffer.from(chunkData, "base64");

        const file = bucket.file(destination);
        await file.save(buffer, {
          metadata: {
            contentType: chunkType || "video/webm",
            chunkIndex: chunkIndex !== undefined ? String(chunkIndex) : undefined,
          },
        });

        const updateData: { [key: string]: any } = {
          "metadata.updatedAt": FieldValue.serverTimestamp(),
          "metadata.chunksUploaded": FieldValue.increment(1),
          "status.analyzing": true,
        };

        const lastPingAt = recordingData?.metadata?.lastPingAt;
        const now = new Date();

        if (lastPingAt && lastPingAt.toDate() >= now) {
          logger.info(`Chunk upload for recording ${recordingId} is not newer than existing ping at ${lastPingAt.toDate().toISOString()}. Skipping lastPingAt update.`);
        } else {
          updateData["metadata.lastPingAt"] = FieldValue.serverTimestamp();
        }

        await recordingRef.update(updateData);

        const chunksRef = db.collection("Recordings").doc(recordingId).collection("Chunks");
        await chunksRef.doc(chunkFilename).set({
          filePath: destination,
          fileName: chunkFilename,
          chunkIndex: chunkIndex !== undefined ? chunkIndex : null,
          uploadedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          analyzed: false,
          concatenated: false,
          status: 'queued', // New status for the ordered queue
        });

        // Publish a message to Pub/Sub to trigger ordered analysis
        const messageData = JSON.stringify({ recordingId: recordingId, chunkId: chunkFilename });
        const dataBuffer = Buffer.from(messageData);

        await pubSubClient.topic(TOPIC_NAME).publishMessage({ 
            data: dataBuffer, 
            orderingKey: recordingId 
        });

        logger.info(`Successfully queued chunk ${chunkFilename} for analysis.`);

        res.status(200).send({ success: true, path: destination });
      } catch (error) {
        logger.error(`Error processing chunk upload: ${error}`);
        res.status(500).send("Failed to process chunk upload");
      }
    } catch (error) {
      logger.error(
        `Error uploading chunk for recording ${recordingId}:`,
        error,
      );
      res.status(500).send("Internal Server Error");
    }
  },
);
