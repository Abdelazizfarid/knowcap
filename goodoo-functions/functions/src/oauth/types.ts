/**
 * OAuth types for Google and Microsoft integrations
 */

export type OAuthProvider = "google" | "microsoft";

/**
 * Stored OAuth token data in Firestore
 * Path: Users/{userId}/OAuthTokens/{provider}
 */
export interface OAuthToken {
  provider: OAuthProvider;
  accessToken: string;
  refreshToken: string;
  expiresAt: FirebaseFirestore.Timestamp;
  scope: string;
  metadata: {
    createdAt: FirebaseFirestore.Timestamp;
    updatedAt: FirebaseFirestore.Timestamp;
  };
}

/**
 * Calendar subscription data
 * Path: Users/{userId}/CalendarSubscriptions/{provider}
 */
export interface CalendarSubscription {
  provider: OAuthProvider;
  channelId: string; // Google: channel ID, Microsoft: subscription ID
  resourceId?: string; // Google only
  expiration: FirebaseFirestore.Timestamp;
  syncToken?: string; // For incremental sync
  metadata: {
    createdAt: FirebaseFirestore.Timestamp;
    updatedAt: FirebaseFirestore.Timestamp;
  };
}

/**
 * Scheduled meeting for auto-join
 * Path: ScheduledMeetings/{meetingId}
 */
export interface ScheduledMeeting {
  id: string;
  odtId: string; // Unique ID: calendarEventId_userId
  userId: string;
  projectId: string;
  calendarEventId: string;
  provider: OAuthProvider;
  title: string;
  meetingUrl: string;
  startTime: FirebaseFirestore.Timestamp;
  endTime: FirebaseFirestore.Timestamp;
  status: "scheduled" | "joining" | "waiting" | "joined" | "denied" | "cancelled" | "failed";
  cloudTaskName?: string;
  sessionId?: string;
  metadata: {
    createdAt: FirebaseFirestore.Timestamp;
    updatedAt: FirebaseFirestore.Timestamp;
  };
}

/**
 * User calendar settings
 */
export interface CalendarSettings {
  google?: {
    enabled: boolean;
    autoJoinEnabled: boolean;
    defaultProjectId?: string;
  };
  microsoft?: {
    enabled: boolean;
    autoJoinEnabled: boolean;
    defaultProjectId?: string;
  };
}

/**
 * Connected account status for frontend
 */
export interface ConnectedAccount {
  provider: OAuthProvider;
  connected: boolean;
  email?: string;
  calendarSyncEnabled?: boolean;
  autoJoinEnabled?: boolean;
}

/**
 * Google Calendar event (simplified)
 */
export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  start: {
    dateTime?: string;
    date?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
  };
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: Array<{
      entryPointType: string;
      uri: string;
    }>;
  };
}

/**
 * Microsoft Calendar event (simplified)
 */
export interface MicrosoftCalendarEvent {
  id: string;
  subject: string;
  start: {
    dateTime: string;
    timeZone: string;
  };
  end: {
    dateTime: string;
    timeZone: string;
  };
  onlineMeeting?: {
    joinUrl?: string;
  };
  isOnlineMeeting?: boolean;
}

/**
 * Unified meeting representation
 */
export interface UnifiedMeeting {
  id: string;
  title: string;
  startTime: Date;
  endTime: Date;
  meetingUrl: string;
  provider: OAuthProvider;
  calendarEventId: string;
}
