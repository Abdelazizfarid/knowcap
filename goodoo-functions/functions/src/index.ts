/**
 * Import function triggers from their respective submodules:
 *
 * import {onCall} from "firebase-functions/v2/https";
 * import {onDocumentWritten} from "firebase-functions/v2/firestore";
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

import { setGlobalOptions } from "firebase-functions";

// Export all functions from their respective modules
export * from "./auth/beforeUserCreated";
export * from "./auth/onUserCreated";
export * from "./auth/onUserUpdated";
export * from "./auth/createCustomToken";
export * from "./session/startSession";
export * from "./session/stopSession";
export * from "./session/pauseSession";
export * from "./session/resumeSession";
export * from "./session/recallWebhook";
export * from "./session/botWebhook";
export * from "./session/onSessionCompleted";
export * from "./session/transcodeSessionChunk";
export * from "./session/analyzeSessionChunk";
export * from "./session/onSessionReadyForConcat";
export * from "./session/concatenateSessionPubSub";
export * from "./sources/onSourceCompleted";
export * from "./sources/onFileUploaded";
export * from "./sources/onSourceDeleted";
export * from "./sources/convertWordToPDF";
export * from "./sources/moveSource";
export * from "./sources/processMoveAction";
export * from "./sources/generateSignedUrl";
export * from "./sources/exportTranscriptionsAsWord";
export * from "./sources/exportProjectTranscriptions";
export { generatePublicUrl as generateSourcePublicUrl } from "./sources/generatePublicUrl";

export * from "./sources/createSourceFromUrl";
export * from "./sources/createSourceFromText";
export * from "./sources/onSourceCreated";
export * from "./chunks/processOrderedChunk"; // New ordered processor
export * from "./chunks/transcodeOrderedChunk"; // New transcoding step
export * from "./project/inviteUser";
export * from "./project/revokeInvitation";
export * from "./project/createProject";
export * from "./project/onProjectCreated";
export * from "./project/lifecycle"; // New lifecycle functions
export * from "./project/scheduledCleanup"; // New scheduled cleanup
export * from "./chat/onMessageWritten";
export { generatePublicUrl as generateArtifactPublicUrl } from "./artifacts/generatePublicUrl";
export * from "./artifacts/getPublicArtifact";
export * from "./artifacts/convertArtifactToSource";
export * from "./artifacts/onArtifactVersionCreated";
export * from "./artifacts/onArtifactQueued";
export * from "./artifacts/generateArtifactFromPrompt";
export * from "./artifacts/onArtifactParentDeleted";
export * from "./artifacts/generateArtifactPdf";
export * from "./prompts/promptManager";
export * from "./organization/createOrganization";
export * from "./organization/inviteUserToOrganization";
export * from "./organization/acceptOrganizationInvitation";
export * from "./organization/declineOrganizationInvitation";
export * from "./organization/revokeOrganizationInvitation";
export * from "./organization/removeUserFromOrganization";
export * from "./organization/getOrganizationMembers";
export * from "./organization/getUserOrganizations";
export * from "./organization/changeOrganizationMemberRole";
// Domain verification disabled
// export * from "./organization/verifyOrganizationDomain";
export * from "./project/addUserToProject";
export * from "./recording/startManualRecording";
export * from "./recording/stopManualRecording";
export * from "./recording/uploadRecordingChunk";
export * from "./recording/pingRecording";
export * from "./recording/checkForStalledRecordings";
export * from "./recording/onRecordingReadyForConcat";

export * from "./recording/cleanupProcessedChunks";
export * from "./recording/concatenateRecording";
export * from "./rag/indexSourceForRag";
export * from "./sources/analyzeSource";
// export * from "./chunks/analyzeRecordingChunk"; // This is now replaced by processOrderedChunk
export * from "./project/removeUser";
export * from "./project/getProjectUsers";
export * from "./forms/formSubmissionAlpha";
export * from "./stripe/createCheckoutSession";
export * from "./stripe/createPortalSession";
export * from "./stripe/getInvoicePdfUrl";
export * from "./stripe/webhook";
export * from "./stripe/getInvoicesAsZip";
export * from "./users/refillFreeCredits";
export * from "./users/flagInactiveUsers";
export * from "./users/onUserActivityUpdated";
export * from "./utils/checkCredits";
export * from "./usage/exportUsage";
export * from "./usage/getUsage";

// OAuth - Google
export * from "./oauth/google/initiateOAuth";
export * from "./oauth/google/callback";
export * from "./oauth/google/disconnect";

// OAuth - Microsoft
export * from "./oauth/microsoft/initiateOAuth";
export * from "./oauth/microsoft/callback";
export * from "./oauth/microsoft/disconnect";

// OAuth - Common
export * from "./oauth/getConnectedAccounts";

// Integrations - Google Drive
export * from "./integrations/google-drive/importFile";

// Calendar Integrations
export {
  enableGoogleCalendarSync,
  disableGoogleCalendarSync,
} from "./integrations/calendar/google/enableSync";
export { googleCalendarWebhook } from "./integrations/calendar/google/webhook";
export { renewGoogleCalendarSubscriptions } from "./integrations/calendar/google/renewSubscriptions";
export { forceGoogleCalendarSync } from "./integrations/calendar/google/forceSync";

export {
  enableMicrosoftCalendarSync,
  disableMicrosoftCalendarSync,
} from "./integrations/calendar/microsoft/enableSync";
export { microsoftCalendarWebhook } from "./integrations/calendar/microsoft/webhook";
export { forceMicrosoftCalendarSync } from "./integrations/calendar/microsoft/forceSync";
export * from "./integrations/calendar/microsoft/renewSubscriptions";

// Integrations - Calendar Common
export * from "./integrations/calendar/executeScheduledJoin";
export { joinScheduledMeeting } from "./integrations/calendar/manualJoin";
export { forceCalendarSync } from "./integrations/calendar/forceSync";


// Start writing functions
// https://firebase.google.com/docs/functions/typescript

// For cost control, you can set the maximum number of containers that can be
// running at the same time. This helps mitigate the impact of unexpected
// traffic spikes by instead downgrading performance. This limit is a
// per-function limit. You can override the limit for each function using the
// `maxInstances` option in the function's options, e.g.
// `onRequest({ maxInstances: 5 }, (req, res) => { ... })`.
// NOTE: setGlobalOptions does not apply to functions using the v1 API. V1
// functions should each use functions.runWith({ maxInstances: 10 }) instead.
// In the v1 API, each function can only serve one request per container, so
// this will be the maximum concurrent request count.
setGlobalOptions({ maxInstances: 10 });

// export const helloWorld = onRequest((request, response) => {
//   logger.info("Hello logs!", {structuredData: true});
//   response.send("Hello from Firebase!");
// });