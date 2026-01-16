/**
 * Calendar integration types
 */

import { OAuthProvider } from "../../oauth/types";

/**
 * Scheduled meeting for auto-join
 * Firestore path: ScheduledMeetings/{meetingId}
 */
export interface ScheduledMeetingData {
  id: string;
  odtId: string; // Unique ID: {calendarEventId}_{userId}
  userId: string;
  projectId: string;
  calendarEventId: string;
  provider: OAuthProvider;
  title: string;
  meetingUrl?: string; // Optional - events without meeting URLs won't have this
  startTime: FirebaseFirestore.Timestamp;
  endTime: FirebaseFirestore.Timestamp;
  status: ScheduledMeetingStatus;
  autoJoin: boolean;
  meetingPlatform?: string;
  cloudTaskName?: string;
  sessionId?: string;
  hasMeetingUrl?: boolean; // Flag to indicate if this event has a joinable meeting URL
  location?: string; // Calendar event location
  description?: string; // Calendar event description
  botJoinedAt?: FirebaseFirestore.Timestamp; // Track if bot has joined this meeting before
  metadata: {
    createdAt: FirebaseFirestore.Timestamp;
    updatedAt: FirebaseFirestore.Timestamp;
  };
}

export type ScheduledMeetingStatus =
  | "scheduled"
  | "joining"
  | "waiting"
  | "joined"
  | "denied"
  | "cancelled"
  | "failed";

/**
 * Calendar subscription data for webhook management
 * Firestore path: Users/{userId}/CalendarSubscriptions/{provider}
 */
export interface CalendarSubscriptionData {
  provider: OAuthProvider;
  channelId: string;
  resourceId?: string; // Google only
  expiration: FirebaseFirestore.Timestamp;
  syncToken?: string;
  metadata: {
    createdAt: FirebaseFirestore.Timestamp;
    updatedAt: FirebaseFirestore.Timestamp;
  };
}

/**
 * Extract meeting URL from event data
 */
export function extractMeetingUrl(event: {
  hangoutLink?: string | null;
  conferenceData?: {
    entryPoints?: Array<{
      entryPointType: string;
      uri: string;
    }> | null;
  } | null;
  onlineMeeting?: {
    joinUrl?: string | null;
  } | null;
  location?: string | null;
}): string | null {
  // Google Meet link
  if (event.hangoutLink) {
    return event.hangoutLink;
  }

  // Google Calendar conference data (Zoom, Teams, etc.)
  if (event.conferenceData?.entryPoints) {
    const videoEntry = event.conferenceData.entryPoints.find(
      (e) => e.entryPointType === "video"
    );
    if (videoEntry?.uri) {
      return videoEntry.uri;
    }
  }

  // Microsoft Teams meeting
  if (event.onlineMeeting?.joinUrl) {
    return event.onlineMeeting.joinUrl;
  }

  // Try to extract from location field (sometimes meeting links are there)
  if (event.location) {
    const urlMatch = event.location.match(
      /https?:\/\/[^\s]+(?:zoom|teams|meet|webex)[^\s]*/i
    );
    if (urlMatch) {
      return urlMatch[0];
    }
  }

  return null;
}

/**
 * Check if a URL is a supported meeting platform
 */
export function isSupportedMeetingUrl(url: string): boolean {
  const supportedPatterns = [
    /zoom\.us\//i,
    /meet\.google\.com\//i,
    /teams\.microsoft\.com\//i,
    /teams\.live\.com\//i,
    /webex\.com\//i,
  ];

  return supportedPatterns.some((pattern) => pattern.test(url));
}

/**
 * Get the meeting platform from the URL
 */
export function getMeetingPlatform(url: string): string {
  if (/zoom\.us\//i.test(url)) return "zoom";
  if (/meet\.google\.com\//i.test(url)) return "google-meet";
  if (/teams\.microsoft\.com\//i.test(url) || /teams\.live\.com\//i.test(url)) return "microsoft-teams";
  if (/webex\.com\//i.test(url)) return "webex";
  return "unknown";
}

/**
 * Generate a unique ODT ID for a scheduled meeting
 */
export function generateOdtId(calendarEventId: string, userId: string): string {
  return `${calendarEventId}_${userId}`;
}

/**
 * Operation to perform on a meeting document
 */
export interface EventUpdateOp {
  type: "set" | "update";
  ref: FirebaseFirestore.DocumentReference;
  data: any;
  cloudTaskName?: string; // Cloud task to cancel if needed
  logInfo?: { eventId: string; userId: string; title: string };
}

