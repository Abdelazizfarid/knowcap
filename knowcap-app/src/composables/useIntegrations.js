import { ref, onUnmounted } from 'vue';
import { httpsCallable } from 'firebase/functions';
import { functions, db } from 'src/boot/firebase';
import { Loading, Notify } from 'quasar';
import { doc, onSnapshot, collection, query, where, orderBy, getDoc, getDocs, updateDoc, writeBatch } from 'firebase/firestore';
import { useAuthStore } from 'src/stores/auth';

export function useIntegrations() {
    const accounts = ref([]);
    const loading = ref(false);

    // Calendar Sync State
    const googleEnabled = ref(false);
    const microsoftEnabled = ref(false);
    const meetings = ref([]);
    const loadingMeetings = ref(false);

    let userSettingsUnsubscribe = null;
    let meetingsUnsubscribe = null;

    const authStore = useAuthStore();

    const fetchAccounts = async () => {
        loading.value = true;
        try {
            const getConnectedAccounts = httpsCallable(functions, 'getConnectedAccounts');
            const { data } = await getConnectedAccounts({});
            accounts.value = data.accounts || [];
        } catch (error) {
            console.error('Error fetching connected accounts:', error);
            Notify.create({
                type: 'negative',
                message: 'Failed to load connected accounts.'
            });
        } finally {
            loading.value = false;
        }
    };

    const initiateGoogleOAuth = async () => {
        Loading.show();
        try {
            const fn = httpsCallable(functions, 'initiateGoogleOAuth');
            const { data } = await fn({});
            if (data.success && data.authUrl) {
                window.location.href = data.authUrl;
            } else {
                throw new Error('Failed to get auth URL');
            }
        } catch (error) {
            console.error('Error initiating Google OAuth:', error);
            Notify.create({
                type: 'negative',
                message: 'Failed to initiate Google connection.'
            });
        } finally {
            Loading.hide();
        }
    };

    const disconnectGoogleAccount = async () => {
        Loading.show();
        try {
            const fn = httpsCallable(functions, 'disconnectGoogleAccount');
            await fn({});
            await fetchAccounts();
            Notify.create({
                type: 'positive',
                message: 'Google account disconnected successfully.'
            });
        } catch (error) {
            console.error('Error disconnecting Google account:', error);
            Notify.create({
                type: 'negative',
                message: 'Failed to disconnect Google account.'
            });
        } finally {
            Loading.hide();
        }
    };

    const initiateMicrosoftOAuth = async () => {
        Loading.show();
        try {
            const fn = httpsCallable(functions, 'initiateMicrosoftOAuth');
            const { data } = await fn({});
            if (data.success && data.authUrl) {
                window.location.href = data.authUrl;
            } else {
                throw new Error('Failed to get auth URL');
            }
        } catch (error) {
            console.error('Error initiating Microsoft OAuth:', error);
            Notify.create({
                type: 'negative',
                message: 'Failed to initiate Microsoft connection.'
            });
        } finally {
            Loading.hide();
        }
    };

    const disconnectMicrosoftAccount = async () => {
        Loading.show();
        try {
            const fn = httpsCallable(functions, 'disconnectMicrosoftAccount');
            await fn({});
            await fetchAccounts();
            Notify.create({
                type: 'positive',
                message: 'Microsoft account disconnected successfully.'
            });
        } catch (error) {
            console.error('Error disconnecting Microsoft account:', error);
            Notify.create({
                type: 'negative',
                message: 'Failed to disconnect Microsoft account.'
            });
        } finally {
            Loading.hide();
        }
    };

    // Calendar Sync Logic
    const initializeCalendarListeners = () => {
        if (!authStore.user?.uid) return;

        // User Settings Listener
        const userRef = doc(db, 'Users', authStore.user.uid);
        userSettingsUnsubscribe = onSnapshot(userRef, (doc) => {
            if (doc.exists()) {
                const data = doc.data();
                googleEnabled.value = data.settings?.calendarSettings?.google?.enabled || false;
                microsoftEnabled.value = data.settings?.calendarSettings?.microsoft?.enabled || false;
            }
        });

        // Scheduled Meetings Listener
        loadingMeetings.value = true;
        const meetingsRef = collection(db, 'ScheduledMeetings');
        const q = query(
            meetingsRef,
            where('userId', '==', authStore.user.uid),
            orderBy('startTime', 'desc')
        );

        meetingsUnsubscribe = onSnapshot(q, (snapshot) => {
            console.log(`[ScheduledMeetings] Received ${snapshot.docs.length} meetings for user ${authStore.user.uid}`);
            meetings.value = snapshot.docs.map(doc => {
                const data = doc.data();
                console.log(`[ScheduledMeetings] Meeting ${doc.id}:`, {
                    title: data.title,
                    userId: data.userId,
                    startTime: data.startTime?.toDate?.() || data.startTime,
                    status: data.status
                });
                return {
                    id: doc.id,
                    ...data
                };
            });
            loadingMeetings.value = false;
        }, (error) => {
            console.error('[ScheduledMeetings] Error fetching meetings:', {
                code: error.code,
                message: error.message,
                userId: authStore.user.uid
            });

            // Check if it's a missing index error
            if (error.code === 'failed-precondition' && error.message?.includes('index')) {
                console.error('[ScheduledMeetings] Missing Firestore index. Please create the composite index for ScheduledMeetings (userId, startTime desc)');
                Notify.create({
                    type: 'warning',
                    message: 'Index required. Check console for link to create index.',
                    timeout: 10000
                });
            }

            loadingMeetings.value = false;
        });
    };

    const toggleGoogleSync = async (enable) => {
        const functionName = enable ? 'enableGoogleCalendarSync' : 'disableGoogleCalendarSync';
        const fn = httpsCallable(functions, functionName);
        await fn();
    };

    const toggleMicrosoftSync = async (enable) => {
        const functionName = enable ? 'enableMicrosoftCalendarSync' : 'disableMicrosoftCalendarSync';
        const fn = httpsCallable(functions, functionName);
        await fn();
    };

    const cleanup = () => {
        if (userSettingsUnsubscribe) userSettingsUnsubscribe();
        if (meetingsUnsubscribe) meetingsUnsubscribe();
    };

    onUnmounted(() => {
        cleanup();
    });

    const checkGoogleConnection = async () => {
        if (!authStore.user?.uid) return false;

        // If accounts are already loaded, use them
        const googleAcc = accounts.value.find(a => a.provider === 'google');
        if (googleAcc) return googleAcc.connected;

        // If not loaded, fetch them first
        try {
            await fetchAccounts();
            const retryAcc = accounts.value.find(a => a.provider === 'google');
            return retryAcc?.connected || false;
        } catch (error) {
            console.error('Error checking Google connection:', error);
            return false;
        }
    };

    const checkMicrosoftConnection = async () => {
        if (!authStore.user?.uid) return false;

        // If accounts are already loaded, use them
        const microsoftAcc = accounts.value.find(a => a.provider === 'microsoft');
        if (microsoftAcc) return microsoftAcc.connected;

        // If not loaded, fetch them first
        try {
            await fetchAccounts();
            const retryAcc = accounts.value.find(a => a.provider === 'microsoft');
            return retryAcc?.connected || false;
        } catch (error) {
            console.error('Error checking Microsoft connection:', error);
            return false;
        }
    };

    const forceGoogleSync = async () => {
        const fn = httpsCallable(functions, 'forceGoogleCalendarSync');
        await fn();
    };

    const forceMicrosoftSync = async () => {
        const fn = httpsCallable(functions, 'forceMicrosoftCalendarSync');
        await fn();
    };

    const forceCalendarSync = async () => {
        Loading.show();
        try {
            // Only sync calendars that are enabled
            const syncPromises = [];
            const syncProviders = [];

            if (googleEnabled.value) {
                syncPromises.push(forceGoogleSync());
                syncProviders.push('Google');
            }

            if (microsoftEnabled.value) {
                syncPromises.push(forceMicrosoftSync());
                syncProviders.push('Microsoft');
            }

            if (syncPromises.length === 0) {
                Notify.create({
                    type: 'warning',
                    message: 'No calendar sync enabled. Please enable Google or Microsoft calendar sync in settings.',
                    timeout: 5000
                });
                Loading.hide();
                return;
            }

            console.log(`[Calendar Sync] Syncing enabled calendars: ${syncProviders.join(', ')}`);

            const results = await Promise.allSettled(syncPromises);

            const errors = [];
            results.forEach((result, index) => {
                if (result.status === 'rejected') {
                    const provider = syncProviders[index];
                    const error = result.reason;
                    // Extract error message from Firebase callable function error
                    const errorMessage = error?.message || error?.code || 'Unknown error';
                    errors.push(`${provider}: ${errorMessage}`);
                }
            });

            if (errors.length > 0) {
                Notify.create({
                    type: 'negative',
                    message: errors.length === syncPromises.length
                        ? 'Failed to sync calendars. Please check your settings and ensure a default project is configured.'
                        : `Calendar sync partially failed: ${errors.join(', ')}`,
                    timeout: 5000
                });
            } else {
                Notify.create({
                    type: 'positive',
                    message: `Calendar sync initiated successfully${syncProviders.length > 1 ? ` for ${syncProviders.join(' and ')}` : ` for ${syncProviders[0]}`}`
                });
            }
        } catch (error) {
            console.error('Error forcing calendar sync:', error);
            const errorMessage = error?.message || error?.code || 'Failed to initiate calendar sync';
            Notify.create({
                type: 'negative',
                message: errorMessage,
                timeout: 5000
            });
        } finally {
            Loading.hide();
        }
    };

    // Default Project Logic
    const projects = ref([]);
    const defaultProjectId = ref(null);

    const fetchProjects = async () => {
        if (!authStore.user?.uid) return;
        try {
            const q = query(
                collection(db, "Projects"),
                where("members", "array-contains", authStore.user.uid)
            );
            const snapshot = await getDocs(q);
            projects.value = snapshot.docs.map(doc => ({
                id: doc.id,
                name: doc.data().name, // Assuming project has a name field
                ...doc.data()
            }));
        } catch (error) {
            console.error('Error fetching projects:', error);
        }
    };

    const fetchDefaultProject = async () => {
        if (!authStore.user?.uid) return;
        try {
            const userDoc = await getDoc(doc(db, 'Users', authStore.user.uid));
            if (userDoc.exists()) {
                defaultProjectId.value = userDoc.data().settings?.defaultProjectId || null;
            }
        } catch (error) {
            console.error('Error fetching default project:', error);
        }
    };

    const updateDefaultProject = async (projectId) => {
        if (!authStore.user?.uid) return;
        try {
            await updateDoc(doc(db, 'Users', authStore.user.uid), {
                'settings.defaultProjectId': projectId
            });
            defaultProjectId.value = projectId;
            Notify.create({
                type: 'positive',
                message: 'Default project updated successfully'
            });
        } catch (error) {
            console.error('Error updating default project:', error);
            Notify.create({
                type: 'negative',
                message: 'Failed to update default project'
            });
        }
    };

    // Auto Join Bot Logic
    const autoJoinBot = ref(false);

    const fetchAutoJoinBot = async () => {
        if (!authStore.user?.uid) return;
        try {
            const userDoc = await getDoc(doc(db, 'Users', authStore.user.uid));
            if (userDoc.exists()) {
                autoJoinBot.value = userDoc.data().settings?.autoJoinBot || false;
            }
        } catch (error) {
            console.error('Error fetching auto join bot setting:', error);
        }
    };

    const updateAutoJoinBot = async (value) => {
        if (!authStore.user?.uid) return;
        Loading.show();
        try {
            // Update user setting
            await updateDoc(doc(db, 'Users', authStore.user.uid), {
                'settings.autoJoinBot': value
            });
            autoJoinBot.value = value;

            // Update all meetings for this user
            const meetingsRef = collection(db, 'ScheduledMeetings');
            const q = query(meetingsRef, where('userId', '==', authStore.user.uid));
            const snapshot = await getDocs(q);

            if (!snapshot.empty) {
                const batch = writeBatch(db);
                snapshot.docs.forEach((meetingDoc) => {
                    const meetingData = meetingDoc.data();
                    // Only update meetings that have meeting URLs
                    if (meetingData.hasMeetingUrl !== false && meetingData.meetingUrl) {
                        batch.update(meetingDoc.ref, { autoJoin: value });
                    }
                });
                await batch.commit();
            }

            Notify.create({
                type: 'positive',
                message: `Auto join meetings ${value ? 'enabled' : 'disabled'} successfully`
            });
        } catch (error) {
            console.error('Error updating auto join bot setting:', error);
            Notify.create({
                type: 'negative',
                message: 'Failed to update auto join bot setting'
            });
            // Revert on error
            autoJoinBot.value = !value;
        } finally {
            Loading.hide();
        }
    };

    const updateMeeting = async (meetingId, updates) => {
        Loading.show();
        try {
            const meetingRef = doc(db, 'ScheduledMeetings', meetingId);
            await updateDoc(meetingRef, updates);
            Notify.create({
                type: 'positive',
                message: 'Meeting updated successfully'
            });
        } catch (error) {
            console.error('Error updating meeting:', error);
            Notify.create({
                type: 'negative',
                message: 'Failed to update meeting'
            });
            throw error;
        } finally {
            Loading.hide();
        }
    };

    const joinMeetingNow = async (meetingId) => {
        if (!meetingId) {
            Notify.create({
                type: 'negative',
                message: 'Meeting ID is required'
            });
            return;
        }

        // Find the meeting to log its details
        const meeting = meetings.value.find(m => m.id === meetingId);
        if (meeting) {
            console.log('=== Joining Meeting ===');
            console.log('Meeting ID:', meetingId);
            console.log('Meeting Title:', meeting.title);
            console.log('Meeting URL:', meeting.meetingUrl);
            console.log('Meeting Platform:', meeting.meetingPlatform);
            console.log('Meeting Provider:', meeting.provider);
            console.log('Meeting Status:', meeting.status);
            console.log('Request being sent to joinScheduledMeeting:', { meetingId });
            console.log('======================');
        } else {
            console.log('Joining meeting with ID:', meetingId);
        }

        Loading.show();
        try {
            const fn = httpsCallable(functions, 'joinScheduledMeeting');
            await fn({ meetingId });
            Notify.create({
                type: 'positive',
                message: 'Joining meeting...'
            });
        } catch (error) {
            console.error('Error joining meeting:', error);
            Notify.create({
                type: 'negative',
                message: error?.message || 'Failed to join meeting'
            });
            throw error;
        } finally {
            Loading.hide();
        }
    };

    return {
        accounts,
        loading,
        fetchAccounts,
        initiateGoogleOAuth,
        disconnectGoogleAccount,
        initiateMicrosoftOAuth,
        disconnectMicrosoftAccount,
        // Calendar Sync
        googleEnabled,
        microsoftEnabled,
        meetings,
        loadingMeetings,
        initializeCalendarListeners,
        toggleGoogleSync,
        toggleMicrosoftSync,
        cleanup,
        // Connection Status
        checkGoogleConnection,
        checkMicrosoftConnection,
        forceGoogleSync,
        forceMicrosoftSync,
        forceCalendarSync,
        // Default Project
        projects,
        defaultProjectId,
        fetchProjects,
        fetchDefaultProject,
        updateDefaultProject,
        // Auto Join Bot
        autoJoinBot,
        fetchAutoJoinBot,
        updateAutoJoinBot,
        // Meetings
        updateMeeting,
        joinMeetingNow
    };
}
