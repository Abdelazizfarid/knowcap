/**
 * Google Calendar Webhook Handler
 * Receives push notifications when calendar events change
 */

import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions/v2";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { google, calendar_v3 } from "googleapis";
import { getFirestoreInstance } from "../../../utils/firebaseAdmin";
import { getAuthenticatedGoogleClient } from "../../../oauth/google/client";
import {
  extractMeetingUrl,
  isSupportedMeetingUrl,
  generateOdtId,
  getMeetingPlatform,
  EventUpdateOp,
} from "../types";
import { scheduleJoinMeetingTask, cancelScheduledTask } from "../cloudTasks";

const googleClientId = defineSecret("GOOGLE_CLIENT_ID");
const googleClientSecret = defineSecret("GOOGLE_CLIENT_SECRET");

/**
 * Fetch calendar events from Google API
 */
export async function fetchGoogleCalendarEvents(
  userId: string,
  clientId: string,
  clientSecret: string,
  syncToken?: string,
  isRetry: boolean = false
): Promise<{ events: calendar_v3.Schema$Event[]; nextSyncToken?: string; }> {
  logger.info(`[Calendar Fetch] Starting fetch for user ${userId}`, {
    userId,
    syncToken: syncToken ? "present" : "none",
    isRetry
  });

  const oauth2Client = await getAuthenticatedGoogleClient(userId, clientId, clientSecret);
  if (!oauth2Client) {
    logger.warn(`[Calendar Fetch] No valid OAuth client for user ${userId}`);
    return { events: [] };
  }

  logger.info(`[Calendar Fetch] OAuth client authenticated for user ${userId}`);

  const calendar = google.calendar({ version: "v3", auth: oauth2Client });

  // Get upcoming events (next 24 hours)
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  logger.info(`[Calendar Fetch] Fetching events from ${now.toISOString()} to ${tomorrow.toISOString()}`);

  let pageToken: string | undefined;
  let newSyncToken: string | undefined;
  const allEvents: calendar_v3.Schema$Event[] = [];
  const processedEventIds = new Set<string>();
  let pageCount = 0;

  do {
    pageCount++;
    const params: calendar_v3.Params$Resource$Events$List = {
      calendarId: "primary",
      timeMin: now.toISOString(),
      timeMax: tomorrow.toISOString(),
      singleEvents: true,
      orderBy: "startTime",
      maxResults: 100,
      pageToken,
    };

    // Use sync token for incremental updates if available
    if (syncToken && !pageToken) {
      params.syncToken = syncToken;
      delete params.timeMin;
      delete params.timeMax;
      logger.info(`[Calendar Fetch] Using sync token for incremental sync`);
    }

    try {
      logger.info(`[Calendar Fetch] Requesting page ${pageCount}${pageToken ? ` (pageToken: ${pageToken.substring(0, 20)}...)` : ""}`);
      const response = await calendar.events.list(params);
      const events = response.data.items || [];
      newSyncToken = response.data.nextSyncToken ?? undefined;
      pageToken = response.data.nextPageToken ?? undefined;

      logger.info(`[Calendar Fetch] Page ${pageCount} returned ${events.length} events`, {
        pageCount,
        eventsInPage: events.length,
        hasNextPage: !!pageToken,
        hasSyncToken: !!newSyncToken
      });

      for (const event of events) {
        if (!event.id || processedEventIds.has(event.id)) {
          if (!event.id) {
            logger.warn(`[Calendar Fetch] Event without ID skipped`, { summary: event.summary });
          } else {
            logger.debug(`[Calendar Fetch] Duplicate event ${event.id} skipped`);
          }
          continue;
        }
        processedEventIds.add(event.id);
        allEvents.push(event);
        
        // Log each event with key details
        const startDateTime = event.start?.dateTime || event.start?.date;
        logger.info(`[Calendar Fetch] Event found: ${event.summary || "Untitled"}`, {
          eventId: event.id,
          summary: event.summary,
          start: startDateTime,
          status: event.status,
          hasHangoutLink: !!event.hangoutLink,
          hasConferenceData: !!event.conferenceData,
          location: event.location?.substring(0, 50) || "none"
        });
      }
    } catch (error: unknown) {
      // If sync token is invalid, do a full sync (but only once to prevent infinite recursion)
      const googleError = error as { code?: number; message?: string };
      if (googleError.code === 410 && !isRetry) {
        logger.info(`[Calendar Fetch] Sync token expired for user ${userId}, doing full sync`);
        return fetchGoogleCalendarEvents(userId, clientId, clientSecret, undefined, true);
      }
      logger.error(`[Calendar Fetch] Error fetching Google Calendar events for user ${userId}`, {
        error: googleError.message || String(error),
        code: googleError.code,
        syncToken: syncToken ? "present" : "none",
        pageCount
      });
      throw error;
    }
  } while (pageToken);

  logger.info(`[Calendar Fetch] Completed fetch for user ${userId}`, {
    totalEvents: allEvents.length,
    pagesFetched: pageCount,
    hasNextSyncToken: !!newSyncToken
  });

  return { events: allEvents, nextSyncToken: newSyncToken };
}



/**
 * Get the necessary Firestore updates for Google events
 * Performs ALL reads in the transaction
 */
export async function getGoogleEventUpdates(
  events: calendar_v3.Schema$Event[],
  userId: string,
  projectId: string,
  t?: FirebaseFirestore.Transaction,
  autoJoinBot?: boolean
): Promise<EventUpdateOp[]> {
  const db = getFirestoreInstance();
  const validEvents = events.filter(e => e.id);
  if (validEvents.length === 0) return [];

  const meetingRefs = validEvents.map(event => {
    const odtId = generateOdtId(event.id!, userId);
    return db.collection("ScheduledMeetings").doc(odtId);
  });

  let snapshots: FirebaseFirestore.DocumentSnapshot[];
  if (t) {
    snapshots = await t.getAll(...meetingRefs);
  } else {
    snapshots = await db.getAll(...meetingRefs);
  }

  const ops: EventUpdateOp[] = [];

  let eventsWithMeetingUrl = 0;
  let eventsInPast = 0;
  let eventsCancelled = 0;
  let eventsCreated = 0;
  let eventsUpdated = 0;

  logger.info(`[Calendar Sync] Processing ${validEvents.length} valid events for user ${userId}`, {
    userId,
    projectId,
    validEventsCount: validEvents.length
  });

  for (let i = 0; i < validEvents.length; i++) {
    const event = validEvents[i];
    const meetingRef = meetingRefs[i];
    const existingDoc = snapshots[i];
    const existingData = existingDoc.exists ? existingDoc.data() : undefined;
    const odtId = meetingRef.id;

    logger.info(`[Calendar Sync] Processing event ${i + 1}/${validEvents.length}: ${event.summary || "Untitled"}`, {
      eventId: event.id,
      summary: event.summary,
      status: event.status,
      existingMeeting: existingData ? "yes" : "no",
      odtId
    });

    // Check cancellation
    if (event.status === "cancelled") {
      eventsCancelled++;
      logger.info(`[Calendar Sync] Event ${event.id} is cancelled`, { eventId: event.id, summary: event.summary });
      if (existingData) {
        ops.push({
          type: "update",
          ref: meetingRef,
          data: {
            status: "cancelled",
            "metadata.updatedAt": FieldValue.serverTimestamp(),
          },
          cloudTaskName: existingData.cloudTaskName,
          logInfo: { eventId: event.id!, userId, title: "Cancelled" }
        });
      }
      continue;
    }

    const meetingUrl = extractMeetingUrl(event as Parameters<typeof extractMeetingUrl>[0]);
    const hasValidMeetingUrl = meetingUrl && isSupportedMeetingUrl(meetingUrl);
    
    logger.info(`[Calendar Sync] Event ${event.id} meeting URL extraction`, {
      eventId: event.id,
      summary: event.summary,
      hasHangoutLink: !!event.hangoutLink,
      hangoutLink: event.hangoutLink || null,
      hasConferenceData: !!event.conferenceData,
      conferenceData: event.conferenceData ? {
        entryPoints: event.conferenceData.entryPoints?.map(ep => ({
          type: ep.entryPointType,
          uri: ep.uri
        })) || []
      } : null,
      hasOnlineMeeting: !!(event as any).onlineMeeting,
      location: event.location || null,
      description: event.description?.substring(0, 200) || null,
      extractedMeetingUrl: meetingUrl || null,
      isSupported: meetingUrl ? isSupportedMeetingUrl(meetingUrl) : false,
      hasValidMeetingUrl
    });

    if (hasValidMeetingUrl) {
      eventsWithMeetingUrl++;
      logger.info(`[Calendar Sync] Event ${event.id} has valid meeting URL: ${meetingUrl}`, {
        eventId: event.id,
        summary: event.summary,
        meetingUrl
      });
    } else {
      logger.info(`[Calendar Sync] Event ${event.id} has no meeting URL but will still be synced`, {
        eventId: event.id,
        summary: event.summary || "Untitled",
        location: event.location || null
      });
    }

    const startDateTime = event.start?.dateTime || event.start?.date;
    const endDateTime = event.end?.dateTime || event.end?.date;

    if (!startDateTime || !endDateTime) {
      logger.warn(`Event ${event.id} missing start/end time`);
      continue;
    }

    const startTime = new Date(startDateTime);
    const endTime = new Date(endDateTime);
    const now = new Date();

    logger.info(`[Calendar Sync] Event ${event.id} time check`, {
      eventId: event.id,
      summary: event.summary,
      startTime: startTime.toISOString(),
      endTime: endTime.toISOString(),
      now: now.toISOString(),
      isPast: startTime <= now,
      timeUntilStart: startTime.getTime() - now.getTime()
    });

    if (startTime <= now) {
      eventsInPast++;
      logger.warn(`[Calendar Sync] Event ${event.id} skipped: start time is in the past`, {
        eventId: event.id,
        summary: event.summary,
        startTime: startTime.toISOString(),
        now: now.toISOString(),
        minutesPast: Math.round((now.getTime() - startTime.getTime()) / 60000)
      });
      continue;
    }

    const title = event.summary || "Untitled Meeting";

    if (existingData) {
      // Update
      const existingStart = existingData.startTime?.toDate?.();
      const startTimeChanged = existingStart?.getTime() !== startTime.getTime();
      const titleChanged = existingData.title !== title;
      const urlChanged = existingData.meetingUrl !== meetingUrl;
      const hasMeetingUrlChanged = existingData.hasMeetingUrl !== hasValidMeetingUrl;

      if (startTimeChanged || titleChanged || urlChanged || hasMeetingUrlChanged) {
        let cloudTaskName = existingData.cloudTaskName;
        let taskToCancel: string | undefined;

        // Check if bot has already joined this meeting before
        const botHasJoinedBefore = !!existingData.botJoinedAt;
        
        // Only schedule cloud task if:
        // 1. User has autoJoinBot enabled (default to true if not provided for backward compatibility)
        // 2. There's a valid meeting URL
        // 3. Bot hasn't joined this meeting before
        const shouldScheduleTask = (autoJoinBot !== false) && hasValidMeetingUrl && !botHasJoinedBefore;

        // Only schedule cloud task if there's a valid meeting URL and start time changed
        if (startTimeChanged && cloudTaskName && shouldScheduleTask) {
           taskToCancel = cloudTaskName;
           cloudTaskName = await scheduleJoinMeetingTask(odtId, startTime);
        } else if (startTimeChanged && shouldScheduleTask && !cloudTaskName) {
          // New meeting URL added, schedule task
          cloudTaskName = await scheduleJoinMeetingTask(odtId, startTime);
        } else if ((!hasValidMeetingUrl || !shouldScheduleTask) && cloudTaskName) {
          // Meeting URL removed or autoJoin disabled or bot joined before, cancel existing task
          taskToCancel = cloudTaskName;
          cloudTaskName = undefined;
        }

        const updateData: any = {
           title,
           startTime: Timestamp.fromDate(startTime),
           endTime: Timestamp.fromDate(endTime),
           hasMeetingUrl: hasValidMeetingUrl,
           "metadata.updatedAt": FieldValue.serverTimestamp(),
        };

        // Only update meetingUrl and related fields if there's a valid URL
        if (hasValidMeetingUrl) {
          updateData.meetingUrl = meetingUrl;
          // Set autoJoin based on user's global setting and whether bot has joined before
          updateData.autoJoin = shouldScheduleTask;
          if (cloudTaskName) {
            updateData.cloudTaskName = cloudTaskName;
          }
          if (urlChanged) {
            updateData.meetingPlatform = getMeetingPlatform(meetingUrl!);
          }
        } else {
          // Remove meeting URL related fields if no longer valid
          updateData.autoJoin = false;
          if (urlChanged) {
            updateData.meetingUrl = FieldValue.delete();
            updateData.meetingPlatform = FieldValue.delete();
          }
          if (cloudTaskName) {
            updateData.cloudTaskName = FieldValue.delete();
          }
        }

        // Add location and description if available
        if (event.location) {
          updateData.location = event.location;
        }
        if (event.description) {
          updateData.description = event.description.substring(0, 1000); // Limit length
        }

        ops.push({
          type: "update",
          ref: meetingRef,
          data: updateData,
          cloudTaskName: taskToCancel,
          logInfo: { eventId: event.id!, userId, title }
        });
        eventsUpdated++;
        logger.info(`[Calendar Sync] Will UPDATE meeting for event ${event.id}`, {
          eventId: event.id,
          summary: title,
          odtId,
          hasMeetingUrl: hasValidMeetingUrl,
          changes: {
            startTimeChanged,
            titleChanged,
            urlChanged,
            hasMeetingUrlChanged
          }
        });
      } else {
        logger.info(`[Calendar Sync] No changes needed for existing meeting ${event.id}`, {
          eventId: event.id,
          summary: title,
          odtId
        });
      }
    } else {
      // Create
      let cloudTaskName: string | undefined;
      let meetingPlatform: string | undefined;
      
      // Only schedule cloud task if:
      // 1. User has autoJoinBot enabled (default to true if not provided for backward compatibility)
      // 2. There's a valid meeting URL
      // Note: For new meetings, botJoinedAt won't exist yet, so we don't check it
      const shouldScheduleTask = (autoJoinBot !== false) && hasValidMeetingUrl;
      
      if (shouldScheduleTask) {
        cloudTaskName = await scheduleJoinMeetingTask(odtId, startTime);
        meetingPlatform = getMeetingPlatform(meetingUrl!);
      }
      
      const newData: any = {
        id: odtId,
        odtId,
        userId,
        projectId,
        calendarEventId: event.id!,
        provider: "google",
        title,
        startTime: Timestamp.fromDate(startTime),
        endTime: Timestamp.fromDate(endTime),
        status: "scheduled",
        autoJoin: shouldScheduleTask, // Set based on user's global setting
        hasMeetingUrl: hasValidMeetingUrl,
        metadata: {
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
      };

      // Only add meeting URL related fields if there's a valid URL
      if (hasValidMeetingUrl) {
        newData.meetingUrl = meetingUrl;
        // Only include meetingPlatform if it has a value (not undefined)
        if (meetingPlatform !== undefined && meetingPlatform !== null) {
          newData.meetingPlatform = meetingPlatform;
        }
        if (cloudTaskName) {
          newData.cloudTaskName = cloudTaskName;
        }
      }

      // Add location and description if available
      if (event.location) {
        newData.location = event.location;
      }
      if (event.description) {
        newData.description = event.description.substring(0, 1000); // Limit length
      }

      ops.push({
        type: "set",
        ref: meetingRef,
        data: newData,
        logInfo: { eventId: event.id!, userId, title }
      });
      eventsCreated++;
      logger.info(`[Calendar Sync] Will CREATE meeting for event ${event.id}`, {
        eventId: event.id,
        summary: title,
        odtId,
        startTime: startTime.toISOString(),
        hasMeetingUrl: hasValidMeetingUrl,
        meetingUrl: meetingUrl || null,
        cloudTaskName: cloudTaskName || null
      });
    }
  }

  logger.info(`[Calendar Sync] Processing summary for user ${userId}:`, {
    userId,
    projectId,
    totalEvents: validEvents.length,
    eventsWithMeetingUrl,
    eventsInPast,
    eventsCancelled,
    eventsCreated,
    eventsUpdated,
    totalOps: ops.length
  });

  return ops;
}

/**
 * Apply event updates to Firestore
 * Performs ALL writes
 */
export async function applyEventUpdates(
  ops: EventUpdateOp[],
  t?: FirebaseFirestore.Transaction
): Promise<void> {
  logger.info(`[Calendar Sync] applyEventUpdates starting`, {
    operationCount: ops.length,
    hasTransaction: !!t
  });

  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    logger.info(`[Calendar Sync] Applying operation ${i + 1}/${ops.length}`, {
      type: op.type,
      eventId: op.logInfo?.eventId,
      title: op.logInfo?.title,
      documentPath: op.ref.path
    });

    // Handle cloud task cancellation side-effect
    if (op.cloudTaskName) {
      logger.info(`[Calendar Sync] Cancelling cloud task ${op.cloudTaskName}`, {
        eventId: op.logInfo?.eventId
      });
      await cancelScheduledTask(op.cloudTaskName);
    }

    if (op.type === "set") {
      logger.info(`[Calendar Sync] SET operation on ${op.ref.path}`, {
        eventId: op.logInfo?.eventId,
        data: {
          odtId: op.data.odtId,
          title: op.data.title,
          startTime: op.data.startTime?.toDate?.()?.toISOString() || op.data.startTime,
          meetingUrl: op.data.meetingUrl,
          status: op.data.status
        }
      });
      if (t) t.set(op.ref, op.data);
      else await op.ref.set(op.data);
    } else {
      logger.info(`[Calendar Sync] UPDATE operation on ${op.ref.path}`, {
        eventId: op.logInfo?.eventId,
        updateFields: Object.keys(op.data)
      });
      if (t) t.update(op.ref, op.data);
      else await op.ref.update(op.data);
    }

    if (op.logInfo) {
      if (op.logInfo.title === "Cancelled") {
         logger.info(`[Calendar Sync] ✅ Cancelled scheduled meeting for event ${op.logInfo.eventId}`, {
           eventId: op.logInfo.eventId,
           documentPath: op.ref.path
         });
      } else if (op.type === "set") {
         logger.info(`[Calendar Sync] ✅ Created scheduled meeting for event ${op.logInfo.eventId}`, {
           userId: op.logInfo.userId,
           title: op.logInfo.title,
           eventId: op.logInfo.eventId,
           documentPath: op.ref.path
         });
      } else {
         logger.info(`[Calendar Sync] ✅ Updated scheduled meeting for event ${op.logInfo.eventId}`, {
           userId: op.logInfo.userId,
           title: op.logInfo.title,
           eventId: op.logInfo.eventId,
           documentPath: op.ref.path
         });
      }
    }
  }

  logger.info(`[Calendar Sync] applyEventUpdates completed`, {
    operationsApplied: ops.length
  });
}

/**
 * Sync Google calendar events to Firestore
 * Performs all reads first, then all writes
 */
export async function syncGoogleEventsToDb(
  events: calendar_v3.Schema$Event[],
  userId: string,
  projectId: string,
  t?: FirebaseFirestore.Transaction,
  autoJoinBot?: boolean
): Promise<void> {
  logger.info(`[Calendar Sync] syncGoogleEventsToDb called`, {
    userId,
    projectId,
    eventCount: events.length,
    hasTransaction: !!t,
    autoJoinBot: autoJoinBot !== false
  });

  const ops = await getGoogleEventUpdates(events, userId, projectId, t, autoJoinBot);
  
  logger.info(`[Calendar Sync] getGoogleEventUpdates returned ${ops.length} operations`, {
    userId,
    projectId,
    operationCount: ops.length,
    operations: ops.map(op => ({
      type: op.type,
      eventId: op.logInfo?.eventId,
      title: op.logInfo?.title
    }))
  });

  await applyEventUpdates(ops, t);
  
  logger.info(`[Calendar Sync] applyEventUpdates completed`, {
    userId,
    projectId,
    operationsApplied: ops.length
  });
}

/**
 * Process calendar events and schedule/update meeting joins
 * Legacy wrapper for backward compatibility
 */
export async function processGoogleCalendarEvents(
  userId: string,
  projectId: string,
  clientId: string,
  clientSecret: string,
  syncToken?: string
): Promise<string | undefined> {
  logger.info(`[Calendar Sync] Starting processGoogleCalendarEvents`, {
    userId,
    projectId,
    syncToken: syncToken ? "present" : "none"
  });

  // Get user's autoJoinBot setting
  const db = getFirestoreInstance();
  const userDoc = await db.collection("Users").doc(userId).get();
  const userData = userDoc.data();
  const autoJoinBot = userData?.settings?.autoJoinBot !== false; // Default to true for backward compatibility

  logger.info(`[Calendar Sync] User autoJoinBot setting: ${autoJoinBot}`, { userId });

  const { events, nextSyncToken } = await fetchGoogleCalendarEvents(userId, clientId, clientSecret, syncToken);
  
  logger.info(`[Calendar Sync] Fetched ${events.length} events from Google Calendar for user ${userId}`, {
    userId,
    projectId,
    eventCount: events.length
  });
  
  if (events.length > 0) {
    // Log ALL events with full details
    logger.info(`[Calendar Sync] All ${events.length} events with full details:`, {
      events: events.map(e => {
        const meetingUrl = extractMeetingUrl(e as Parameters<typeof extractMeetingUrl>[0]);
        const startDateTime = e.start?.dateTime || e.start?.date;
        const startTime = startDateTime ? new Date(startDateTime) : null;
        const now = new Date();
        const isPast = startTime && startTime <= now;
        
        return {
          id: e.id,
          summary: e.summary || "Untitled",
          start: startDateTime,
          startTime: startTime?.toISOString() || null,
          isPast: isPast,
          status: e.status,
          hasMeetingUrl: !!meetingUrl,
          meetingUrl: meetingUrl || null,
          hangoutLink: e.hangoutLink || null,
          hasConferenceData: !!e.conferenceData,
          conferenceData: e.conferenceData ? {
            entryPoints: e.conferenceData.entryPoints?.map(ep => ({
              type: ep.entryPointType,
              uri: ep.uri
            })) || []
          } : null,
          location: e.location || null,
          description: e.description?.substring(0, 200) || null,
          willBeSynced: !!(meetingUrl && isSupportedMeetingUrl(meetingUrl) && !isPast && e.status !== "cancelled")
        };
      })
    });

    // Separate events by category
    const eventsWithMeetingUrl = events.filter(e => {
      const url = extractMeetingUrl(e as Parameters<typeof extractMeetingUrl>[0]);
      return url && isSupportedMeetingUrl(url);
    });
    
    const eventsWithoutMeetingUrl = events.filter(e => {
      const url = extractMeetingUrl(e as Parameters<typeof extractMeetingUrl>[0]);
      return !url || !isSupportedMeetingUrl(url);
    });

    const pastEvents = events.filter(e => {
      const startDateTime = e.start?.dateTime || e.start?.date;
      const startTime = startDateTime ? new Date(startDateTime) : null;
      return startTime && startTime <= new Date();
    });

    const cancelledEvents = events.filter(e => e.status === "cancelled");

    logger.info(`[Calendar Sync] Event breakdown:`, {
      total: events.length,
      withMeetingUrl: eventsWithMeetingUrl.length,
      withoutMeetingUrl: eventsWithoutMeetingUrl.length,
      pastEvents: pastEvents.length,
      cancelledEvents: cancelledEvents.length,
      eventsWithoutMeetingUrl: eventsWithoutMeetingUrl.map(e => ({
        id: e.id,
        summary: e.summary || "Untitled",
        start: e.start?.dateTime || e.start?.date,
        hangoutLink: e.hangoutLink || null,
        hasConferenceData: !!e.conferenceData,
        location: e.location || null,
        description: e.description?.substring(0, 100) || null
      }))
    });
  } else {
    logger.warn(`[Calendar Sync] No events fetched for user ${userId}`, {
      userId,
      projectId,
      syncToken: syncToken ? "present" : "none"
    });
  }
  
  logger.info(`[Calendar Sync] Starting syncGoogleEventsToDb for ${events.length} events`);
  await syncGoogleEventsToDb(events, userId, projectId, undefined, autoJoinBot);
  logger.info(`[Calendar Sync] Completed syncGoogleEventsToDb`);
  
  return nextSyncToken;
}

/**
 * Google Calendar webhook endpoint
 * Receives push notifications from Google Calendar
 */
export const googleCalendarWebhook = onRequest(
  {
    secrets: [googleClientId, googleClientSecret],
    timeoutSeconds: 60,
    memory: "1GiB",
  },
  async (req, res) => {
    // Google sends a sync message first, acknowledge it
    const channelId = req.headers["x-goog-channel-id"];
    const resourceState = req.headers["x-goog-resource-state"];
    const resourceId = req.headers["x-goog-resource-id"];
    const channelToken = req.headers["x-goog-channel-token"]; // This is the userId

    logger.info("Received Google Calendar webhook", {
      channelId,
      resourceState,
      resourceId,
      channelToken,
    });

    // Always respond 200 to acknowledge receipt
    res.status(200).send("OK");

    // If this is just a sync message, we're done
    if (resourceState === "sync") {
      return;
    }

    // The channel token is the userId we set when creating the watch
    const userId = channelToken as string;
    if (!userId) {
      logger.warn("No userId in channel token");
      return;
    }

    try {
      const db = getFirestoreInstance();

      // Get user's calendar settings
      const userDoc = await db.collection("Users").doc(userId).get();
      const userData = userDoc.data();

      if (!userData?.settings?.calendarSettings?.google?.enabled) {
        logger.info(`Google Calendar sync not enabled for user ${userId}`);
        return;
      }

      const projectId = userData.settings?.defaultProjectId || userData.settings?.calendarSettings?.google?.defaultProjectId;
      if (!projectId) {
        logger.warn(`No default project ID for user ${userId}`);
        return;
      }

      // Get the subscription to update sync token
      const subscriptionRef = db
        .collection("Users")
        .doc(userId)
        .collection("CalendarSubscriptions")
        .doc("google");
      const subscriptionDoc = await subscriptionRef.get();
      const syncToken = subscriptionDoc.data()?.syncToken;

      // Process calendar events
      const newSyncToken = await processGoogleCalendarEvents(
        userId,
        projectId,
        googleClientId.value(),
        googleClientSecret.value(),
        syncToken
      );

      // Update sync token if we got a new one
      if (newSyncToken && newSyncToken !== syncToken) {
        await subscriptionRef.update({
          syncToken: newSyncToken,
          "metadata.updatedAt": FieldValue.serverTimestamp(),
        });
      }

      logger.info(`Processed Google Calendar webhook for user ${userId}`);
    } catch (error) {
      logger.error("Error processing Google Calendar webhook", {
        error: error instanceof Error ? error.message : String(error),
        userId,
      });
    }
  }
);
