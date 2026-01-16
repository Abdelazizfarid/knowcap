import { onRequest } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { getFirestoreInstance } from "../utils/firebaseAdmin";
import { defineSecret } from "firebase-functions/params";
import { Webhook } from "svix";

// Define the secret for webhook signature verification
const recallWebhookSecret = defineSecret("RECALL_WEBHOOK_SECRET");

// Define the expected structure of the Recall.ai bot webhook payload
interface BotWebhookPayload {
  event: string;
  data: {
    bot: {
      id: string;
      metadata?: object;
    };
    data: {
      code: string;
      sub_code: string | null;
      updated_at: string;
    };
  };
}

async function completeSession(sessionId: string, botId: string): Promise<void> {
  const db = getFirestoreInstance();
  const sessionRef = db.collection("Sessions").doc(sessionId);

  try {
    const sessionDoc = await sessionRef.get();

    if (!sessionDoc.exists) {
      logger.warn(`completeSession: Session document not found for sessionId: ${sessionId} and botId: ${botId}`);
      return;
    }

    const currentStatus = sessionDoc.data()?.status;
    // Only transition from 'active' or 'pending' to 'uploading'
    if (currentStatus === "active" || currentStatus === "pending") {
      await sessionRef.update({
        status: "uploading",
        endedAt: FieldValue.serverTimestamp(),
      });
      logger.info(`Session ${sessionId} for bot ${botId} stopped by webhook, status set to 'uploading'.`);
    } else {
      logger.info(`completeSession: Session ${sessionId} for bot ${botId} has status '${currentStatus}', no action taken.`);
    }
  } catch (error) {
    logger.error(`completeSession: Error completing session ${sessionId} for bot ${botId}:`, error);
    // Re-throw the error to be caught by the main handler if necessary
    throw error;
  }
}

export const botWebhook = onRequest(
  {
    secrets: [recallWebhookSecret],
    timeoutSeconds: 60,
    region: "us-central1",
    memory: "1GiB" },
  async (req, res) => {
    logger.info("Recall.ai bot webhook triggered.");

    if (req.method !== "POST") {
      logger.warn("botWebhook: Method not allowed:", req.method);
      res.status(405).send("Method Not Allowed");
      return;
    }

    // Verify the webhook signature
    try {
      const wh = new Webhook(recallWebhookSecret.value());
      wh.verify(req.rawBody, req.headers as any);
      logger.info("Webhook signature verified successfully.");
    } catch (err) {
      logger.error("Webhook signature verification failed", {
        error: err,
        headers: req.headers,
      });
      res.status(400).send("Invalid signature");
      return;
    }

    try {
      const payload = req.body as BotWebhookPayload;
      const { event, data } = payload;
      logger.info("Received webhook payload:", { event, botId: data.bot?.id });

      if (!data.bot || !data.bot.id) {
        logger.warn("Webhook received without bot ID", { payload });
        res.status(400).send("Missing bot ID");
        return;
      }

      const botId = data.bot.id;
      const terminalEvents = ["bot.call_ended", "bot.done", "bot.fatal"];
      const db = getFirestoreInstance();
      const sessionsRef = db.collection("Sessions");
      const sessionQuery = await sessionsRef
        .where("recallBotId", "==", botId)
        .limit(1)
        .get();

      if (sessionQuery.empty) {
        logger.warn(`No session found for recallBotId: ${botId}. Acknowledging and ignoring.`);
        res.status(200).send("No session found, but acknowledged.");
        return;
      }

      const sessionDoc = sessionQuery.docs[0];
      const sessionId = sessionDoc.id;
      const sessionData = sessionDoc.data();
      logger.info(`Found session ${sessionId} for bot ${botId}.`);

      if (event === "bot.in_call_recording") {
        logger.info(`Received 'bot.in_call_recording' event for bot ${botId}, session ${sessionId}.`);
        if (sessionData.status === "pending") {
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
            // Use scheduled meeting title if available, otherwise use generic title
            const sourceTitle = sessionData.scheduledMeetingTitle ||
              `Meeting - ${new Date().toISOString()}`;
            transaction.set(sourceRef, {
              type: "meeting",
              title: sourceTitle,
              description: "",
              version_transcriptions: 2,
              status: "recording",
              privacy: "public",
              video: "",
              transcribing: true, // Transcription is in progress
              metadata: {
                createdBy: sessionData.userId,
                createdByOG: sessionData.userId,
                createdAt: now,
                updatedAt: now,
              },
            });
          });
          logger.info(`Session ${sessionId} is now active and source document created.`);
        } else {
          logger.info(`Session ${sessionId} status is '${sessionData.status}', not 'pending'. Ignoring 'bot.in_call_recording' event.`);
        }

        // Update ScheduledMeeting status to "joined" when bot actually starts recording
        if (sessionData.scheduledMeetingId) {
          try {
            const meetingRef = db.collection("ScheduledMeetings").doc(sessionData.scheduledMeetingId);
            const meetingDoc = await meetingRef.get();
            if (meetingDoc.exists) {
              const meetingData = meetingDoc.data();
              // Only update if status is "waiting" (bot was in waiting room, now actually joined)
              if (meetingData?.status === "waiting" || meetingData?.status === "joining") {
                await meetingRef.update({
                  status: "joined",
                  "metadata.updatedAt": FieldValue.serverTimestamp(),
                });
                logger.info(`Updated ScheduledMeeting ${sessionData.scheduledMeetingId} status to "joined"`);
              }
            }
          } catch (error) {
            logger.error(`Error updating ScheduledMeeting status for session ${sessionId}:`, error);
            // Don't fail the webhook if scheduled meeting update fails
          }
        }
      } else if (terminalEvents.includes(event)) {
        logger.info(`Received terminal event '${event}' for bot ${botId}, session ${sessionId}.`);
        
        // Check if bot was denied/kicked (bot ended while in waiting room, never actually joined)
        if (sessionData.scheduledMeetingId) {
          try {
            const meetingRef = db.collection("ScheduledMeetings").doc(sessionData.scheduledMeetingId);
            const meetingDoc = await meetingRef.get();
            if (meetingDoc.exists) {
              const meetingData = meetingDoc.data();
              const code = data.data?.code;
              const subCode = data.data?.sub_code;
              
              // Check if bot was denied/kicked (bot ended while in waiting room, never actually joined)
              // Only set to "denied" if there are explicit denial codes, not just because it timed out
              // If bot already joined (status is "joined"), terminal events indicate normal completion
              const isInWaitingState = meetingData?.status === "waiting" || meetingData?.status === "joining";
              
              // Only mark as "denied" if there are explicit denial codes
              // Don't mark as "denied" just because bot timed out waiting - that's a timeout, not a denial
              const hasDenialCodes = code === "denied" || 
                                     code === "kicked" ||
                                     subCode === "denied" ||
                                     subCode === "kicked";
              
              // For fatal errors, only mark as denied if bot was in waiting state (never actually joined)
              // Fatal errors after joining are different from fatal errors while waiting
              const isFatalWhileWaiting = event === "bot.fatal" && isInWaitingState;
              
              // Set to "denied" only if there are explicit denial codes or fatal error while waiting
              // Don't mark as denied if bot just timed out waiting (no explicit denial codes)
              if (hasDenialCodes || isFatalWhileWaiting) {
                if (meetingData?.status !== "joined" && meetingData?.status !== "denied") {
                  await meetingRef.update({
                    status: "denied",
                    "metadata.updatedAt": FieldValue.serverTimestamp(),
                  });
                  logger.info(`Updated ScheduledMeeting ${sessionData.scheduledMeetingId} status to "denied"`, {
                    event,
                    code,
                    subCode,
                    previousStatus: meetingData?.status,
                    reason: hasDenialCodes ? "explicit_denial" : "fatal_while_waiting"
                  });
                }
              } else if (isInWaitingState) {
                // Bot was waiting but ended without explicit denial codes - likely a timeout
                // Mark as "failed" instead of "denied" to indicate it didn't join but wasn't explicitly denied
                if (meetingData?.status !== "joined" && meetingData?.status !== "denied" && meetingData?.status !== "failed") {
                  await meetingRef.update({
                    status: "failed",
                    "metadata.updatedAt": FieldValue.serverTimestamp(),
                  });
                  logger.info(`Updated ScheduledMeeting ${sessionData.scheduledMeetingId} status to "failed" (timeout waiting)`, {
                    event,
                    code,
                    subCode,
                    previousStatus: meetingData?.status
                  });
                }
              }
            }
          } catch (error) {
            logger.error(`Error updating ScheduledMeeting status for session ${sessionId}:`, error);
            // Don't fail the webhook if scheduled meeting update fails
          }
        }
        
        await completeSession(sessionId, botId);
      } else {
        logger.info(
          `Received non-terminal event '${event}' for bot ${botId}, session ${sessionId}. Ignoring.`,
        );
      }

      res.status(200).send("Webhook processed successfully");
    } catch (error) {
      logger.error("Error processing bot webhook:", {
        error,
        body: req.body,
      });
      res.status(500).send("Internal Server Error");
    }
  },
);
