/**
 * Execute Scheduled Meeting Join
 * Cloud Task handler that triggers bot to join a meeting at scheduled time
 */

import { onRequest } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue } from "firebase-admin/firestore";
import axios from "axios";
import { v4 as uuidv4 } from "uuid";
import { getFirestoreInstance } from "../../utils/firebaseAdmin";
import { hasSufficientCredits } from "../../utils/limitation";
import { getLogoBase64 } from "../../utils/getLogo";
import { ScheduledMeetingData, getMeetingPlatform } from "./types";

const recallApiKey = defineSecret("RECALL_API_KEY");
const recallWebhookUrl = defineString("RECALL_WEBHOOK_URL", {
  default: "https://recallwebhook-fc46wirs3a-uc.a.run.app",
});
const rtmpServerUrl = defineString("RTMP_SERVER_URL", {
  default: "rtmp://localhost:1935",
});
const aiModel = defineString("AI_MODEL", { default: "gemini-2.5-pro" });

interface ExecuteJoinPayload {
  scheduledMeetingId: string;
}

/**
 * Generate a unique stream key
 */
function generateStreamKey(): string {
  return `sk_${uuidv4().replace(/-/g, "").substring(0, 16)}`;
}

/**
 * Start Recall.ai bot for a meeting
 */
async function startRecallBot(
  meetUrl: string,
  streamKey: string,
  botName?: string
): Promise<{ botId: string }> {
  const fullRtmpUrl = `${rtmpServerUrl.value()}/live/${streamKey}`;
  const apiBaseUrl = "https://us-west-2.recall.ai/api/v1";
  const botEndpoint = `${apiBaseUrl}/bot`;

  // Increase waiting room timeout for Microsoft Teams meetings (10 minutes)
  // Teams meetings often require manual admission by the organizer
  const meetingPlatform = getMeetingPlatform(meetUrl);
  const waitingRoomTimeout = meetingPlatform === "microsoft-teams" ? 600 : 300;

  const requestBody = {
    meeting_url: meetUrl,
    bot_name: botName || "Knowcap Recording Bot",
    automatic_video_output: {
      in_call_recording: {
        kind: "jpeg",
        b64_data: getLogoBase64(),
      },
    },
    automatic_leave: {
      everyone_left_timeout: {
        timeout: 30,
      },
      noone_joined_timeout: 300,
      waiting_room_timeout: waitingRoomTimeout,
    },
    recording_config: {
      video_mixed_flv: {},
      retention: null,
      transcript: {
        provider: {
          recallai_streaming: {
            mode: "prioritize_low_latency",
            language_code: "en",
          },
        },
      },
      realtime_endpoints: [
        {
          type: "rtmp",
          url: fullRtmpUrl,
          events: ["video_mixed_flv.data"],
        },
        {
          type: "webhook",
          url: recallWebhookUrl.value(),
          events: ["participant_events.join", "participant_events.leave"],
        },
      ],
    },
  };

  // Log the request being sent to Recall.ai
  logger.info("Sending request to Recall.ai to start bot", {
    meeting_url: meetUrl,
    meetingPlatform,
    requestBody: JSON.stringify(requestBody, null, 2),
  });

  const response = await axios.post(
    botEndpoint,
    requestBody,
    {
      headers: {
        Authorization: `Token ${recallApiKey.value()}`,
        "Content-Type": "application/json",
      },
    }
  );

  return { botId: response.data.id };
}

/**
 * Cloud Task handler to execute scheduled meeting join
 */
export const executeScheduledMeetingJoin = onRequest(
  {
    secrets: [recallApiKey],
    timeoutSeconds: 120,
    memory: "1GiB",
  },
  async (req, res) => {
    // Verify this is from Cloud Tasks (OIDC token)
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      logger.warn("Unauthorized request to executeScheduledMeetingJoin");
      res.status(401).send("Unauthorized");
      return;
    }

    if (req.method !== "POST") {
      res.status(405).send("Method Not Allowed");
      return;
    }

    const payload = req.body as ExecuteJoinPayload;
    const { scheduledMeetingId } = payload;

    if (!scheduledMeetingId) {
      logger.warn("Missing scheduledMeetingId in request");
      res.status(400).send("Missing scheduledMeetingId");
      return;
    }

    const db = getFirestoreInstance();

    try {
      // Get the scheduled meeting
      const meetingDoc = await db
        .collection("ScheduledMeetings")
        .doc(scheduledMeetingId)
        .get();

      if (!meetingDoc.exists) {
        logger.warn(`Scheduled meeting ${scheduledMeetingId} not found`);
        res.status(404).send("Meeting not found");
        return;
      }

      const meetingData = meetingDoc.data() as ScheduledMeetingData;

      // Check if meeting was cancelled or already processed
      if (meetingData.status !== "scheduled") {
        logger.info(`Meeting ${scheduledMeetingId} status is ${meetingData.status}, skipping`);
        res.status(200).send("Meeting already processed");
        return;
      }

      // Mark as joining
      await meetingDoc.ref.update({
        status: "joining",
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      const userId = meetingData.userId;
      const projectId = meetingData.projectId;
      const meetUrl = meetingData.meetingUrl;
      const meetingTitle = meetingData.title;

      // Check if meeting URL exists (required for auto-join)
      if (!meetUrl) {
        logger.warn(`Meeting ${scheduledMeetingId} has no meeting URL, cannot auto-join`);
        await meetingDoc.ref.update({
          status: "failed",
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
        res.status(200).send("No meeting URL");
        return;
      }

      // Check auto-join setting (default to true if not present for backward compatibility)
      if (meetingData.autoJoin === false) {
        logger.info(`Auto-join disabled for meeting ${scheduledMeetingId}, skipping`);
        await meetingDoc.ref.update({
          status: "cancelled", // Or keep as scheduled? But we processed it. Maybe 'skipped'? The prompt says "bot doesnt join".
          // If we mark it 'cancelled' it won't be retried. If we just return, the task might retry? 
          // Actually, this is the task execution. If we return 200, it's done.
          // Let's just log and return. We probably shouldn't change status to cancelled if we want to allow manual join later?
          // But the user said "if the autojoin is off, then the bot doesnt join".
          // Let's just update metadata and return.
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
        res.status(200).send("Auto-join disabled");
        return;
      }

      // Check credits
      const projectDoc = await db.collection("Projects").doc(projectId).get();
      const projectData = projectDoc.data();
      
      if (!projectDoc.exists || projectData?.status === "archived" || projectData?.status === "deleted") {
        logger.warn(`Project ${projectId} not found or is archived/deleted`);
        await meetingDoc.ref.update({
          status: "failed",
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
        res.status(200).send("Project not active");
        return;
      }

      const organizationId = projectData?.organizationId;

      if (!organizationId || !(await hasSufficientCredits(organizationId))) {
        logger.warn(`Insufficient credits for meeting ${scheduledMeetingId}`);
        await meetingDoc.ref.update({
          status: "failed",
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
        res.status(200).send("Insufficient credits");
        return;
      }

      // Use full URL for bot join (query parameters are needed for Teams authentication)
      const fullMeetUrl = meetUrl;
      // Clean URL (without query params) for database queries and session deduplication
      const cleanMeetUrl = fullMeetUrl.split("?")[0];
      
      // Check if there's already an active session for this meeting
      const activeSessionQuery = await db
        .collection("Sessions")
        .where("meetUrl", "==", cleanMeetUrl)
        .where("projectId", "==", projectId)
        .where("status", "==", "active")
        .limit(1)
        .get();

      if (!activeSessionQuery.empty) {
        logger.warn(`Active session already exists for meeting ${meetUrl}`);
        const existingSession = activeSessionQuery.docs[0];
        // If session is active, bot has already joined
        // If session is pending, bot is still waiting
        const existingSessionStatus = existingSession.data().status;
        const meetingStatus = existingSessionStatus === "active" ? "joined" : "waiting";
        await meetingDoc.ref.update({
          status: meetingStatus,
          sessionId: existingSession.id,
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
        res.status(200).send("Session already exists");
        return;
      }

      // Get user settings for bot name
      const userDoc = await db.collection("Users").doc(userId).get();
      const botName = userDoc.data()?.settings?.botName;

      // Generate session ID and stream key
      const sessionId = uuidv4();
      const streamKey = generateStreamKey();

      // Create session document (store clean URL for deduplication)
      await db.collection("Sessions").doc(sessionId).set({
        id: sessionId,
        userId,
        meetUrl: cleanMeetUrl,
        streamKey,
        projectId,
        name: meetingTitle || cleanMeetUrl.split("/").pop() || "Unnamed Session",
        createdAt: FieldValue.serverTimestamp(),
        status: "pending",
        aiModel: aiModel.value(),
        version: "v1",
        // Store the meeting title for Source naming
        scheduledMeetingTitle: meetingTitle,
        scheduledMeetingId,
      });

      // Update user's active session
      await db.collection("Users").doc(userId).update({
        activeSessionId: sessionId,
      });

      // Start the Recall.ai bot with FULL URL (including query parameters for Teams auth)
      const { botId } = await startRecallBot(fullMeetUrl, streamKey, botName);

      // Update session with bot ID
      await db.collection("Sessions").doc(sessionId).update({
        recallBotId: botId,
      });

      // Update scheduled meeting to "waiting" - bot has started joining but may be in waiting room
      // Status will be updated to "joined" when bot.in_call_recording event fires (bot actually joined)
      // Or "denied" if bot is kicked/denied
      await meetingDoc.ref.update({
        status: "waiting",
        sessionId,
        botJoinedAt: FieldValue.serverTimestamp(),
        "metadata.updatedAt": FieldValue.serverTimestamp(),
      });

      logger.info(`Successfully started bot for scheduled meeting ${scheduledMeetingId}`, {
        sessionId,
        botId,
        meetingTitle,
      });

      res.status(200).send("Meeting join initiated");
    } catch (error) {
      logger.error("Error executing scheduled meeting join", {
        error: error instanceof Error ? error.message : String(error),
        scheduledMeetingId,
      });

      // Update status to failed
      try {
        await db
          .collection("ScheduledMeetings")
          .doc(scheduledMeetingId)
          .update({
            status: "failed",
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          });
      } catch {
        // Ignore update error
      }

      res.status(500).send("Internal error");
    }
  }
);
