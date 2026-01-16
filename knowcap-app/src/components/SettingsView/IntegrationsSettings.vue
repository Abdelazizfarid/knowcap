<template>
    <div>
        <div class="tw-pb-5 tw-border-b tw-border-border-secondary">
            <div class="tw-text-lg tw-font-semibold tw-text-text-primary">Integrations</div>
            <div class="tw-text-sm tw-text-text-tertiary">Connect your accounts to access calendar and drive features.
            </div>
        </div>

        <div class="tw-py-6 tw-space-y-6">
            <div v-if="loading" class="tw-flex tw-justify-center tw-py-8">
                <div class="tw-animate-spin tw-rounded-full tw-h-8 tw-w-8 tw-border-b-2 tw-border-primary"></div>
            </div>

            <div v-else class="tw-space-y-4">
                <!-- Google Integration -->
                <div
                    class="tw-flex tw-items-center tw-justify-between tw-p-4 tw-border tw-border-border-secondary tw-rounded-lg tw-bg-background-primary">
                    <div class="tw-flex tw-items-center tw-gap-4">
                        <div class="tw-p-2 tw-bg-white tw-rounded-md tw-border tw-border-border-secondary">
                            <!-- Google Icon -->
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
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
                        </div>
                        <div>
                            <h3 class="tw-text-sm tw-font-medium tw-text-text-primary">Google</h3>
                            <p class="tw-text-sm tw-text-text-tertiary">Connect your Google account for Calendar and
                                Drive access.</p>
                            <div v-if="googleAccount?.connected" class="tw-mt-2 tw-flex tw-items-center tw-gap-4">
                                <div class="tw-flex tw-items-center tw-gap-2">
                                    <UIToggle :model-value="googleEnabled" :disabled="loadingGoogle" size="sm"
                                        @update:model-value="handleGoogleToggle" />
                                    <span class="tw-text-sm tw-text-text-secondary">Calendar Sync</span>
                                </div>
                                <div v-if="loadingGoogle"
                                    class="tw-w-4 tw-h-4 tw-border-2 tw-border-brand-500 tw-border-t-transparent tw-rounded-full tw-animate-spin">
                                </div>
                            </div>
                        </div>
                    </div>
                    <UIButton :hierarchy="googleAccount?.connected ? 'secondary' : 'primary'"
                        :destructive="googleAccount?.connected" size="md"
                        @click="googleAccount?.connected ? handleDisconnectGoogle() : handleConnectGoogle()">
                        {{ googleAccount?.connected ? 'Disconnect' : 'Connect' }}
                    </UIButton>
                </div>

                <!-- Microsoft Integration -->
                <div
                    class="tw-flex tw-items-center tw-justify-between tw-p-4 tw-border tw-border-border-secondary tw-rounded-lg tw-bg-background-primary">
                    <div class="tw-flex tw-items-center tw-gap-4">
                        <div class="tw-p-2 tw-bg-white tw-rounded-md tw-border tw-border-border-secondary">
                            <!-- Microsoft Icon -->
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
                                xmlns="http://www.w3.org/2000/svg">
                                <path d="M11.4 11.4H0V0H11.4V11.4Z" fill="#F25022" />
                                <path d="M24 11.4H12.6V0H24V11.4Z" fill="#7FBA00" />
                                <path d="M11.4 24H0V12.6H11.4V24Z" fill="#00A4EF" />
                                <path d="M24 24H12.6V12.6H24V24Z" fill="#FFB900" />
                            </svg>
                        </div>
                        <div>
                            <h3 class="tw-text-sm tw-font-medium tw-text-text-primary">Microsoft Outlook</h3>
                            <p class="tw-text-sm tw-text-text-tertiary">Connect your Microsoft account for Calendar
                                access.</p>
                            <div v-if="microsoftAccount?.connected" class="tw-mt-2 tw-flex tw-items-center tw-gap-4">
                                <div class="tw-flex tw-items-center tw-gap-2">
                                    <UIToggle :model-value="microsoftEnabled" :disabled="loadingMicrosoft" size="sm"
                                        @update:model-value="handleMicrosoftToggle" />
                                    <span class="tw-text-sm tw-text-text-secondary">Calendar Sync</span>
                                </div>
                                <div v-if="loadingMicrosoft"
                                    class="tw-w-4 tw-h-4 tw-border-2 tw-border-brand-500 tw-border-t-transparent tw-rounded-full tw-animate-spin">
                                </div>
                            </div>
                        </div>
                    </div>
                    <UIButton :hierarchy="microsoftAccount?.connected ? 'secondary' : 'primary'"
                        :destructive="microsoftAccount?.connected" size="md"
                        @click="microsoftAccount?.connected ? handleDisconnectMicrosoft() : handleConnectMicrosoft()">
                        {{ microsoftAccount?.connected ? 'Disconnect' : 'Connect' }}
                    </UIButton>
                </div>

                <!-- Default Project Selection -->
                <div
                    class="tw-flex tw-items-center tw-justify-between tw-p-4 tw-border tw-border-border-secondary tw-rounded-lg tw-bg-background-primary">
                    <div class="tw-flex tw-items-center tw-gap-4">
                        <div class="tw-p-2 tw-bg-white tw-rounded-md tw-border tw-border-border-secondary">
                            <Icon name="folder-icon" size="24" class="tw-text-text-tertiary" />
                        </div>
                        <div>
                            <h3 class="tw-text-sm tw-font-medium tw-text-text-primary">Default Project</h3>
                            <p class="tw-text-sm tw-text-text-tertiary">Select the default project for synced meetings.
                            </p>
                            <div class="tw-mt-2 tw-flex tw-items-center tw-gap-2">
                                <UIToggle :model-value="autoJoinBot" size="sm"
                                    @update:model-value="handleAutoJoinToggle" />
                                <span class="tw-text-sm tw-text-text-secondary">Auto join meetings</span>
                            </div>
                        </div>
                    </div>
                    <div class="tw-w-64">
                        <UIDropdown :model-value="defaultProjectId" :options="projects" placeholder="Select Project"
                            @update:model-value="handleDefaultProjectChange" />
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { onMounted, computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import UIButton from 'src/components/ui/UIButton.vue';
import UIToggle from 'src/components/ui/UIToggle.vue';
import UIDropdown from 'src/components/ui/UIDropdown.vue';
import Icon from 'src/components/icons/Icon.vue';
import { useIntegrations } from 'src/composables/useIntegrations';

const $q = useQuasar();

const {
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
    toggleGoogleSync,
    toggleMicrosoftSync,
    checkGoogleConnection,
    checkMicrosoftConnection,
    initializeCalendarListeners,
    // Default Project
    projects,
    defaultProjectId,
    fetchProjects,
    fetchDefaultProject,
    updateDefaultProject,
    // Auto Join Bot
    autoJoinBot,
    fetchAutoJoinBot,
    updateAutoJoinBot
} = useIntegrations();

const googleAccount = computed(() => accounts.value.find(a => a.provider === 'google'));
const microsoftAccount = computed(() => accounts.value.find(a => a.provider === 'microsoft'));

const loadingGoogle = ref(false);
const loadingMicrosoft = ref(false);

const handleConnectGoogle = async () => {
    await initiateGoogleOAuth();
};

const handleDisconnectGoogle = async () => {
    await disconnectGoogleAccount();
};

const handleConnectMicrosoft = async () => {
    await initiateMicrosoftOAuth();
};

const handleDisconnectMicrosoft = async () => {
    await disconnectMicrosoftAccount();
};

const handleGoogleToggle = async (val) => {
    if (val) {
        const isConnected = await checkGoogleConnection();
        if (!isConnected) {
            $q.notify({
                type: 'warning',
                message: 'Please connect your Google account first.'
            });
            return;
        }
    }

    loadingGoogle.value = true;
    try {
        await toggleGoogleSync(val);
        $q.notify({
            type: 'positive',
            message: `Google Calendar sync ${val ? 'enabled' : 'disabled'} successfully`
        });
    } catch (error) {
        console.error(`Error ${val ? 'enabling' : 'disabling'} Google Calendar sync:`, error);
        $q.notify({
            type: 'negative',
            message: `Failed to ${val ? 'enable' : 'disable'} Google Calendar sync`
        });
    } finally {
        loadingGoogle.value = false;
    }
};

const handleMicrosoftToggle = async (val) => {
    if (val) {
        const isConnected = await checkMicrosoftConnection();
        if (!isConnected) {
            $q.notify({
                type: 'warning',
                message: 'Please connect your Microsoft account first.'
            });
            return;
        }
    }

    loadingMicrosoft.value = true;
    try {
        await toggleMicrosoftSync(val);
        $q.notify({
            type: 'positive',
            message: `Microsoft Calendar sync ${val ? 'enabled' : 'disabled'} successfully`
        });
    } catch (error) {
        console.error(`Error ${val ? 'enabling' : 'disabling'} Microsoft Calendar sync:`, error);
        $q.notify({
            type: 'negative',
            message: `Failed to ${val ? 'enable' : 'disable'} Microsoft Calendar sync`
        });
    } finally {
        loadingMicrosoft.value = false;
    }
};

const handleDefaultProjectChange = async (projectId) => {
    await updateDefaultProject(projectId);
};

const handleAutoJoinToggle = async (val) => {
    await updateAutoJoinBot(val);
};

onMounted(() => {
    fetchAccounts();
    initializeCalendarListeners();
    fetchProjects();
    fetchDefaultProject();
    fetchAutoJoinBot();
});
</script>
