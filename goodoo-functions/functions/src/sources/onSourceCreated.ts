import { onDocumentCreated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { PubSub } from "@google-cloud/pubsub";

const pubSubClient = new PubSub();
const ANALYSIS_TOPIC = "source-analysis-queue";

export const onSourceCreated = onDocumentCreated(
  {
    document: "Projects/{projectId}/Sources/{sourceId}",
    memory: "1GiB",
    timeoutSeconds: 60,
  },
  async (event) => {
    const { projectId, sourceId } = event.params;
    const sourceSnapshot = event.data;

    if (!sourceSnapshot) {
      logger.info(`No data for event on source ${sourceId}. Exiting.`);
      return;
    }

    const sourceData = sourceSnapshot.data();

    if (sourceData.status !== "analyzing") {
      logger.info(
        `Source ${sourceId} is not in 'analyzing' state (status: ${sourceData.status}). Skipping queue publish.`,
      );
      return;
    }

    try {
      const messageData = { projectId, sourceId };
      await pubSubClient.topic(ANALYSIS_TOPIC).publishMessage({ json: messageData });
      logger.info(`Successfully published analysis job for source ${sourceId} to topic ${ANALYSIS_TOPIC}.`);
    } catch (error) {
      logger.error(`Failed to publish analysis job for source ${sourceId}:`, error);
      // Update the source to failed status so it doesn't get stuck in analyzing
      await sourceSnapshot.ref.update({
        status: "failed",
        error: "Failed to queue for analysis.",
      });
    }
  },
);
