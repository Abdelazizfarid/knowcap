<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
        <div
            class="tw-w-full tw-max-w-xl tw-bg-background-primary !tw-rounded-xl tw-shadow-lg tw-border tw-border-border-secondary-alt tw-flex tw-flex-col">

            <!-- Header -->
            <header class="tw-p-6 tw-border-b tw-border-border-secondary tw-flex tw-justify-between tw-items-start">
                <div>
                    <h2 class="tw-text-lg tw-font-semibold tw-text-text-primary">Scheduled Meetings</h2>
                    <p class="tw-text-sm tw-text-text-tertiary">View your upcoming synced meetings.</p>
                </div>
                <div class="tw-flex tw-items-center tw-gap-2">
                    <UIButton hierarchy="tertiary" size="sm" icon-only icon-left="refresh-cw01-icon"
                        @click="handleForceCalendarSync" :loading="syncing">
                        <q-tooltip>Force Calendar Sync</q-tooltip>
                    </UIButton>
                    <UIButton hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon"
                        @click="onDialogCancel" />
                </div>
            </header>

            <!-- Content -->
            <main class="tw-p-6 tw-flex-1 tw-overflow-y-auto tw-space-y-6">

                <!-- Scheduled Meetings -->
                <div class="tw-space-y-4">
                    <div v-if="loadingMeetings" class="tw-flex tw-justify-center tw-py-8">
                        <div
                            class="tw-w-6 tw-h-6 tw-border-2 tw-border-brand-500 tw-border-t-transparent tw-rounded-full tw-animate-spin">
                        </div>
                    </div>

                    <div v-else-if="meetings.length === 0"
                        class="tw-text-center tw-py-8 tw-text-text-tertiary tw-text-sm">
                        No scheduled meetings found.
                    </div>

                    <div v-else class="tw-space-y-3">
                        <div v-for="meeting in meetings" :key="meeting.id"
                            class="tw-p-4 tw-bg-background-secondary tw-rounded-xl tw-border tw-border-border-secondary">
                            <div class="tw-flex tw-items-start tw-justify-between tw-mb-4">
                                <div class="tw-flex tw-items-center tw-gap-4">
                                    <div
                                        class="tw-w-10 tw-h-10 tw-bg-white tw-rounded-lg tw-flex tw-items-center tw-justify-center tw-border tw-border-border-secondary">
                                        <!-- Google Calendar / Google Meet -->
                                        <svg v-if="meeting.provider === 'google' || meeting.meetingPlatform?.toLowerCase().includes('meet')" width="24"
                                            height="24" viewBox="0 0 24 24" fill="none"
                                            xmlns="http://www.w3.org/2000/svg">
                                            <path
                                                d="M23.766 12.2764C23.766 11.4607 23.6999 10.6406 23.5588 9.83807H12.24V14.4591H18.7217C18.4528 15.9494 17.5885 17.2678 16.323 18.1056V21.1039H20.19C22.4608 19.0139 23.766 15.9274 23.766 12.2764Z"
                                                fill="#4285F4" />
                                            <path
                                                d="M12.2401 24.0008C15.4766 24.0008 18.2059 22.9382 20.1945 21.1039L16.3276 18.1055C15.2517 18.8375 13.8627 19.252 12.2445 19.252C9.11388 19.252 6.45946 17.1399 5.50705 14.3003H1.5166V17.3912C3.55371 21.4434 7.7029 24.0008 12.2401 24.0008Z"
                                                fill="#34A853" />
                                            <path
                                                d="M5.50277 14.3003C5.00011 12.8099 5.00011 11.1961 5.50277 9.70575V6.61481H1.51674C-0.185266 10.0056 -0.185266 14.0005 1.51674 17.3912L5.50277 14.3003Z"
                                                fill="#FBBC05" />
                                            <path
                                                d="M12.2401 4.74966C13.9509 4.7232 15.6044 5.36697 16.8434 6.54867L20.2695 3.12262C18.1001 1.0855 15.2208 -0.034466 12.2401 0.000808666C7.7029 0.000808666 3.55371 2.55822 1.5166 6.61481L5.50264 9.70575C6.45064 6.86173 9.10947 4.74966 12.2401 4.74966Z"
                                                fill="#EA4335" />
                                        </svg>
                                        <!-- Microsoft Calendar / Teams -->
                                        <svg v-else-if="meeting.provider === 'microsoft' || meeting.meetingPlatform?.toLowerCase().includes('teams')"
                                            width="24" height="24" viewBox="0 0 24 24" fill="none"
                                            xmlns="http://www.w3.org/2000/svg">
                                            <path d="M11.4 11.4H0V0H11.4V11.4Z" fill="#F25022" />
                                            <path d="M24 11.4H12.6V0H24V11.4Z" fill="#7FBA00" />
                                            <path d="M11.4 24H0V12.6H11.4V24Z" fill="#00A4EF" />
                                            <path d="M24 24H12.6V12.6H24V24Z" fill="#FFB900" />
                                        </svg>
                                        <!-- Zoom -->
                                        <svg v-else-if="meeting.meetingPlatform?.toLowerCase().includes('zoom')"
                                            width="24" height="24" viewBox="0 0 24 24" fill="none"
                                            xmlns="http://www.w3.org/2000/svg">
                                            <path
                                                d="M14.4 5.4C14.4 4.07452 13.3255 3 12 3H2.4C1.07452 3 0 4.07452 0 5.4V12.6C0 13.9255 1.07452 15 2.4 15H12C13.3255 15 14.4 13.9255 14.4 12.6V5.4Z"
                                                fill="#2D8CFF" />
                                            <path d="M18 5.4L15.6 7.2V10.8L18 12.6V5.4Z" fill="#2D8CFF" />
                                        </svg>
                                        <!-- Default -->
                                        <span v-else>📅</span>
                                    </div>
                                    <div>
                                        <div class="tw-text-text-primary tw-font-medium">{{ meeting.title }}</div>
                                        <div class="tw-text-text-tertiary tw-text-sm">{{
                                            formatMeetingTime(meeting.startTime) }}</div>
                                    </div>
                                </div>
                                <div class="tw-px-2 tw-py-0.5 tw-rounded-full tw-text-xs tw-font-medium tw-capitalize"
                                    :class="getStatusClass(meeting.status)">
                                    {{ meeting.status }}
                                </div>
                            </div>

                            <div
                                class="tw-flex tw-items-center tw-justify-between tw-pt-4 tw-border-t tw-border-border-secondary-alt">
                                <div class="tw-flex tw-items-center tw-gap-4 tw-flex-1">
                                    <div class="tw-flex tw-items-center tw-gap-2">
                                        <div class="tw-relative">
                                        <UIToggle 
                                            :model-value="meeting.autoJoin ?? (autoJoinBot ?? true)" 
                                            size="sm"
                                            :disabled="!hasMeetingUrl(meeting) || !autoJoinBot || !isMeetingEditable(meeting.status)"
                                            @update:model-value="(val) => handleAutoJoinUpdate(meeting.id, val)" />
                                            <q-tooltip v-if="!hasMeetingUrl(meeting)">
                                                Auto-join is not available for meetings without a meeting link
                                            </q-tooltip>
                                        </div>
                                        <span 
                                            class="tw-text-sm"
                                            :class="hasMeetingUrl(meeting) ? 'tw-text-text-secondary' : 'tw-text-text-tertiary'">
                                            Auto-join
                                        </span>
                                    </div>
                                    <UIButton 
                                        v-if="hasMeetingUrl(meeting) && !['joined', 'cancelled', 'joining'].includes(meeting.status)"
                                        hierarchy="secondary" 
                                        size="sm"
                                        @click="handleJoinNow(meeting.id)"
                                        :loading="joiningMeetingId === meeting.id">
                                        Join now
                                    </UIButton>
                                </div>
                                <div class="tw-w-48">
                                    <UIDropdown label="Default Project" :model-value="meeting.projectId"
                                        :options="projects" placeholder="Select Project" size="sm"
                                        :disabled="!isMeetingEditable(meeting.status)"
                                        @update:model-value="(val) => handleProjectUpdate(meeting.id, val)" />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

            </main>

            <!-- Footer -->
            <footer class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton hierarchy="primary" @click="onDialogHide">Done</UIButton>
            </footer>
        </div>
    </q-dialog>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useDialogPluginComponent } from 'quasar';
import { useIntegrations } from 'src/composables/useIntegrations';
import UIButton from 'src/components/ui/UIButton.vue';
import UIToggle from 'src/components/ui/UIToggle.vue';
import UIDropdown from 'src/components/ui/UIDropdown.vue';

const { dialogRef, onDialogHide, onDialogCancel } = useDialogPluginComponent();
defineEmits([...useDialogPluginComponent.emits]);

const {
    meetings,
    loadingMeetings,
    initializeCalendarListeners,
    projects,
    fetchProjects,
    updateMeeting,
    joinMeetingNow,
    forceCalendarSync,
    autoJoinBot
} = useIntegrations();

const syncing = ref(false);
const joiningMeetingId = ref(null);

onMounted(() => {
    initializeCalendarListeners();
    fetchProjects();
});

const handleForceCalendarSync = async () => {
    syncing.value = true;
    try {
        await forceCalendarSync();
    } finally {
        syncing.value = false;
    }
};

const handleAutoJoinUpdate = async (meetingId, val) => {
    // Find the meeting to check if it has a meeting URL
    const meeting = meetings.value.find(m => m.id === meetingId);
    if (!meeting || !hasMeetingUrl(meeting)) {
        // Don't allow enabling auto-join for meetings without meeting URLs
        return;
    }
    await updateMeeting(meetingId, { autoJoin: val });
};

const handleProjectUpdate = async (meetingId, val) => {
    await updateMeeting(meetingId, { projectId: val });
};

const handleJoinNow = async (meetingId) => {
    if (!meetingId) {
        console.error('Meeting ID is missing');
        return;
    }
    joiningMeetingId.value = meetingId;
    try {
        await joinMeetingNow(meetingId);
    } catch (error) {
        console.error('Error joining meeting:', error);
    } finally {
        joiningMeetingId.value = null;
    }
};

const formatMeetingTime = (timestamp) => {
    if (!timestamp) return '';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        hour12: true
    }).format(date);
};



const hasMeetingUrl = (meeting) => {
    // Check if meeting has a valid meeting URL
    // Use hasMeetingUrl field if available, otherwise check meetingUrl directly
    return meeting.hasMeetingUrl !== false && !!meeting.meetingUrl;
};

// Check if meeting is editable (only scheduled/upcoming meetings can be edited)
const isMeetingEditable = (status) => {
    // Only allow editing for scheduled meetings
    // Disable for: joined, cancelled, failed, denied, joining, waiting
    return status === 'scheduled';
};

const getStatusClass = (status) => {
    switch (status) {
        case 'scheduled': return 'tw-bg-blue-50 tw-text-blue-700';
        case 'joining': return 'tw-bg-yellow-50 tw-text-yellow-700';
        case 'waiting': return 'tw-bg-orange-50 tw-text-orange-700';
        case 'joined': return 'tw-bg-green-50 tw-text-green-700';
        case 'denied': return 'tw-bg-red-50 tw-text-red-700';
        case 'cancelled': return 'tw-bg-gray-100 tw-text-gray-700';
        case 'failed': return 'tw-bg-red-50 tw-text-red-700';
        default: return 'tw-bg-gray-100 tw-text-gray-700';
    }
};
</script>