import { onDocumentCreated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { PubSub } from "@google-cloud/pubsub";

const pubSubClient = new PubSub();
const PDF_GENERATION_TOPIC = "artifact-pdf-generation";

// Trigger for Version 1 (the main artifact document)
export const onArtifactCreatedV1 = onDocumentCreated(
  {
    document: "Projects/{projectId}/Artifacts/{artifactId}",
    memory: "1GiB",
    timeoutSeconds: 60,
  },
  async (event) => {
    if (!event.data) return;

    const data = event.data.data();
    // If it already has PDF status, it might be a re-trigger or already processed.
    if (data.pdfGenerationStatus) {
      return;
    }

    const { projectId, artifactId } = event.params;
    const payload = {
      projectId,
      artifactId,
      isV1: true,
    };

    try {
      await pubSubClient.topic(PDF_GENERATION_TOPIC).publishMessage({ json: payload });
      logger.info(`Published PDF generation job for V1 artifact ${artifactId}.`);
    } catch (error) {
      logger.error(`Failed to publish PDF generation job for V1 artifact ${artifactId}:`, error);
      // Optionally, update the document with a "queue_failed" status
      await event.data.ref.update({
        pdfGenerationStatus: "queue_failed",
        pdfGenerationError: "Failed to publish PDF generation job.",
      });
    }
  },
);

// Trigger for Versions 2+ (documents in the Versions subcollection)
export const onArtifactVersionCreated = onDocumentCreated(
  {
    document: "Projects/{projectId}/Artifacts/{artifactId}/Versions/{versionId}",
    memory: "1GiB",
    timeoutSeconds: 60,
  },
  async (event) => {
    if (!event.data) return;

    const { projectId, artifactId, versionId } = event.params;
    const payload = {
      projectId,
      artifactId,
      versionId,
      isV1: false,
    };

    try {
      await pubSubClient.topic(PDF_GENERATION_TOPIC).publishMessage({ json: payload });
      logger.info(`Published PDF generation job for artifact version ${versionId}.`);
    } catch (error) {
      logger.error(`Failed to publish PDF generation job for artifact version ${versionId}:`, error);
      await event.data.ref.update({
        pdfGenerationStatus: "queue_failed",
        pdfGenerationError: "Failed to publish PDF generation job.",
      });
    }
  },
);
