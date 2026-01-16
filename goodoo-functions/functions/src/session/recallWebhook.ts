import { onRequest } from "firebase-functions/v2/https";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";

// Define the expected structure of the Recall.ai webhook payload
interface RecallWebhookPayload {
  event: string;
  data: {
    bot: {
      id: string;
    };
    data: {
      participant: {
        id: number;
        name: string | null;
        is_host?: boolean;
        platform?: string | null;
        extra_data?: Record<string, any>;
      };
      timestamp: {
        absolute: string;
        relative: number;
      };
      // For chat_message events
      data?: {
        text?: string;
        to?: string;
      } | null;
    };
    // Additional metadata fields
    realtime_endpoint?: {
      id: string;
      metadata: Record<string, any>;
    };
    participant_events?: {
      id: string;
      metadata: Record<string, any>;
    };
    recording?: {
      id: string;
      metadata: Record<string, any>;
    };
  };
}

export const recallWebhook = onRequest(
  {
    timeoutSeconds: 60,
    region: "us-central1", // Explicitly set the region
    memory: "1GiB",
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).send("Method Not Allowed");
      return;
    }

    try {
      const payload = req.body as RecallWebhookPayload;
      const { event, data } = payload;

      const eventData = data.data;

      if (!data.bot || !data.bot.id) {
        logger.warn("Webhook received without bot ID", { payload });
        res.status(400).send("Missing bot ID");
        return;
      }

      const db = getFirestore();
      const sessionsRef = db.collection("Sessions");

      // Find the session associated with the recallBotId
      const sessionQuery = await sessionsRef
        .where("recallBotId", "==", data.bot.id)
        .limit(1)
        .get();

      if (sessionQuery.empty) {
        logger.warn("No session found for recallBotId", { botId: data.bot.id });
        // Return a 200 to prevent Recall.ai from retrying a webhook for a session that may have been deleted
        res.status(200).send("No session found");
        return;
      }

      const sessionDoc = sessionQuery.docs[0];
      const sessionId = sessionDoc.id;
      const sessionData = sessionDoc.data();

      // Handle participant events
      if (!eventData || !eventData.participant) {
        logger.warn("Webhook received without participant data", { payload });
        res.status(400).send("Missing participant data");
        return;
      }

      // When first participant joins, update status from pending to active
      // This acts as a proxy for bot.in_call_recording since bot events aren't available in webhook config
      if (event === "participant_events.join" && sessionData.status === "pending") {
        const activeParticipantsCount = sessionData.activeParticipantsCount || 0;
        // Update to active when first participant (bot) joins
        if (activeParticipantsCount === 0) {
          await db.runTransaction(async (transaction) => {
            const sourceRef = db
              .collection("Projects")
              .doc(sessionData.projectId)
              .collection("Sources")
              .doc(sessionId);

            transaction.update(sessionDoc.ref, {
              status: "active",
              startedRecordingAt: FieldValue.serverTimestamp(),
            });

            const now = FieldValue.serverTimestamp();
            transaction.set(sourceRef, {
              type: "meeting",
              title: `Meeting - ${new Date().toISOString()}`,
              description: "",
              version_transcriptions: 2,
              status: "recording",
              privacy: "public",
              video: "",
              metadata: {
                createdBy: sessionData.userId,
                createdByOG: sessionData.userId,
                createdAt: now,
                updatedAt: now,
              },
            });
          });
          logger.info(`Session ${sessionId} is now active (first participant joined).`);
        }
      }

      const speakerRef = sessionDoc.ref
        .collection("Speakers")
        .doc(String(eventData.participant.id));

      // Create event object with event-specific data
      const speakerEvent: Record<string, any> = {
        type: event,
        timestamp: eventData.timestamp.absolute,
        relativeTimestamp: eventData.timestamp.relative,
      };

      // Add event-specific data for join/leave events
      speakerEvent.presenceStatus =
        event === "participant_events.join" ? "joined" : "left";

      // Use a transaction to safely update the speaker document
      await db.runTransaction(async (transaction) => {
        const speakerDoc = await transaction.get(speakerRef);

        if (speakerDoc.exists) {
          // If speaker exists, append the event to their events array
          transaction.update(speakerRef, {
            events: FieldValue.arrayUnion(speakerEvent),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          // If speaker does not exist, create a new document for them
          transaction.set(speakerRef, {
            id: eventData.participant.id,
            name: eventData.participant.name || "Unknown Speaker",
            is_host: eventData.participant.is_host || false,
            platform: eventData.participant.platform || null,
            extra_data: eventData.participant.extra_data || {},
            events: [speakerEvent],
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });

      // Update session document with latest event information and participant count
      const participantsCountField =
        event === "participant_events.join"
          ? "activeParticipantsCount"
          : "leftParticipantsCount";
      await sessionDoc.ref.update({
        lastEvent: {
          type: event,
          participantId: eventData.participant.id,
          participantName: eventData.participant.name || "Unknown",
          timestamp: FieldValue.serverTimestamp(),
        },
        [participantsCountField]: FieldValue.increment(1),
      });

      logger.info(
        `Processed event '${event}' for participant ${eventData.participant.id} in session ${sessionId}`
      );
      res.status(200).send("Webhook processed successfully");
    } catch (error) {
      logger.error("Error processing recall.ai webhook:", error, {
        body: req.body,
      });
      res.status(500).send("Internal Server Error");
    }
  }
);
