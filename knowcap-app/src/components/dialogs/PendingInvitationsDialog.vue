<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
        <!-- Modal Container -->
        <div class="tw-bg-background-primary tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-max-w-2xl tw-max-h-[80vh] tw-flex tw-flex-col"
            @click.stop>
            <!-- Header -->
            <div class="tw-p-4 tw-flex tw-items-start tw-gap-4 tw-border-b tw-border-border-secondary">
                <div
                    class="tw-bg-background-primary tw-rounded-lg tw-border tw-border-border-primary tw-w-12 tw-h-12 tw-flex tw-items-center tw-justify-center tw-shadow-xs tw-flex-shrink-0">
                    <Icon name="users01-icon" size="24" class="tw-text-text-secondary" />
                </div>
                <div class="tw-flex-1">
                    <div class="tw-text-text-primary tw-font-semibold tw-text-md">Pending Invitations</div>
                    <div class="tw-text-text-tertiary tw-text-sm">
                        {{ invitations.length === 1
                            ? '1 invitation waiting for your response'
                            : `${invitations.length} invitations waiting for your response` }}
                    </div>
                </div>
                <UIButton v-close-popup hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" />
            </div>

            <!-- Content -->
            <div class="tw-flex-1 tw-overflow-auto tw-px-6 tw-py-5">
                <!-- Error Message -->
                <div v-if="error" class="tw-mb-4 tw-p-3 tw-bg-error-50 tw-border tw-border-error-200 tw-rounded-lg">
                    <p class="tw-text-sm tw-text-error-700">{{ error }}</p>
                </div>

                <!-- Loading State -->
                <div v-if="loading" class="tw-flex tw-items-center tw-justify-center tw-py-12">
                    <div class="tw-flex tw-items-center tw-gap-2">
                        <div
                            class="tw-w-4 tw-h-4 tw-border-2 tw-border-border-secondary tw-border-t-brand-600 tw-rounded-full tw-animate-spin">
                        </div>
                        <span class="tw-text-text-tertiary tw-text-sm">Loading invitations...</span>
                    </div>
                </div>

                <!-- Empty State -->
                <div v-else-if="invitations.length === 0" class="tw-text-center tw-py-12">
                    <div
                        class="tw-w-16 tw-h-16 tw-bg-background-secondary tw-rounded-full tw-flex tw-items-center tw-justify-center tw-mx-auto tw-mb-4 tw-border tw-border-border-secondary">
                        <Icon name="check-circle-icon" size="32" class="tw-text-success-500" />
                    </div>
                    <h4 class="tw-text-text-primary tw-font-medium tw-text-sm tw-mb-2">All caught up!</h4>
                    <p class="tw-text-text-tertiary tw-text-xs">You have no pending invitations at the moment.</p>
                </div>

                <!-- Invitations List -->
                <div v-else class="tw-space-y-4">
                    <div v-for="invitation in invitations" :key="invitation.id"
                        class="tw-bg-background-secondary tw-border tw-border-border-secondary tw-rounded-lg tw-p-4 hover:tw-bg-background-tertiary tw-transition-colors">
                        <div class="tw-flex tw-items-start tw-justify-between">
                            <!-- Invitation Info -->
                            <div class="tw-flex-1">
                                <div class="tw-flex tw-items-center tw-gap-3 tw-mb-3">
                                    <!-- Project Avatar -->
                                    <div
                                        class="tw-w-10 tw-h-10 tw-bg-gradient-to-br tw-from-blue-500 tw-to-purple-600 tw-rounded-lg tw-flex tw-items-center tw-justify-center tw-text-white tw-font-medium tw-text-sm tw-flex-shrink-0">
                                        {{ getProjectInitials(invitation.projectName || invitation.projectId) }}
                                    </div>
                                    <div class="tw-flex-1 tw-min-w-0">
                                        <h4 class="tw-text-text-primary tw-font-medium tw-text-sm tw-truncate">
                                            {{ invitation.projectName || 'Loading project...' }}
                                        </h4>

                                    </div>
                                </div>

                                <!-- Role and Details -->
                                <div class="tw-space-y-2">
                                    <div class="tw-flex tw-items-center tw-gap-2">
                                        <span class="tw-text-text-secondary tw-text-xs">Role:</span>
                                        <span
                                            class="tw-inline-flex tw-items-center tw-px-2 tw-rounded-full tw-text-xs tw-font-medium tw-border tw-capitalize"
                                            :class="getRoleClass(invitation.role)">
                                            {{ invitation.role }}
                                        </span>
                                    </div>
                                    <div class="tw-flex tw-items-center tw-gap-2">
                                        <span class="tw-text-text-secondary tw-text-xs">Invited:</span>
                                        <span class="tw-text-text-tertiary tw-text-xs">
                                            {{ formatDate(invitation.metadata.createdAt) }}
                                        </span>

                                    </div>
                                    <div class="tw-text-text-tertiary tw-text-xs">
                                        <span class="tw-block">{{ getRoleDescription(invitation.role) }}</span>
                                    </div>
                                </div>
                            </div>

                            <!-- Actions -->
                            <div class="tw-flex tw-items-center tw-gap-2 tw-ml-4 tw-flex-shrink-0">
                                <!-- Accept Button -->
                                <UIButton @click="handleAccept(invitation)" :disabled="isAccepting === invitation.id"
                                    hierarchy="secondary" size="sm" icon-left="check-icon">
                                    Accept
                                </UIButton>

                                <!-- Decline Button -->
                                <UIButton @click="handleDecline(invitation)" :disabled="isDeclining === invitation.id"
                                    hierarchy="secondary" destructive size="sm" icon-left="x-close-icon">
                                    Decline
                                </UIButton>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Footer -->
            <div v-if="invitations.length > 0"
                class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-between tw-items-center">
                <p class="tw-text-text-tertiary tw-text-xs">
                    {{ invitations.length }} {{ invitations.length === 1 ? 'invitation' : 'invitations' }} pending
                </p>
                <UIButton v-close-popup hierarchy="secondary" size="md">Close</UIButton>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { ref } from 'vue';
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import { useDialogPluginComponent, useQuasar } from 'quasar';
import { useInvitations } from 'src/composables/useInvitations';

const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
const { acceptInvitation, declineInvitation } = useInvitations();
const quasar = useQuasar();

defineEmits([
    ...useDialogPluginComponent.emits
]);

defineProps({
    invitations: {
        type: Array,
        default: () => []
    },
    loading: {
        type: Boolean,
        default: false
    },
    error: {
        type: String,
        default: null
    }
});

const isAccepting = ref(null);
const isDeclining = ref(null);

const handleAccept = async (invitation) => {
    try {
        isAccepting.value = invitation.id;
        quasar.loading.show();
        await acceptInvitation(invitation.id);
        onDialogOK({ action: 'accepted', invitation });
    } catch (error) {
        console.error('Failed to accept invitation:', error);
        quasar.notify({
            type: 'negative',
            message: 'Failed to accept invitation. Please try again.',
            position: 'top'
        });
    } finally {
        isAccepting.value = null;
        quasar.loading.hide();
    }
};

const handleDecline = async (invitation) => {
    try {
        isDeclining.value = invitation.id;
        quasar.loading.show();
        await declineInvitation(invitation.id);
        onDialogOK({ action: 'declined', invitation });
    } catch (error) {
        console.error('Failed to decline invitation:', error);
        quasar.notify({
            type: 'negative',
            message: 'Failed to decline invitation. Please try again.',
            position: 'top'
        });
    } finally {
        isDeclining.value = null;
        quasar.loading.hide();
    }
};

const getProjectInitials = (projectName) => {
    if (!projectName) return 'PR';

    // Split by spaces and take first letter of each word
    const words = projectName.split(' ').filter(word => word.length > 0);
    if (words.length >= 2) {
        return (words[0][0] + words[1][0]).toUpperCase();
    } else if (words.length === 1) {
        // Take first two characters if only one word
        return words[0].substring(0, 2).toUpperCase();
    }

    return 'PR';
};

const getRoleClass = (role) => {
    const classes = {
        owner: 'tw-bg-purple-50 tw-text-purple-700 tw-border-purple-200',
        admin: 'tw-bg-blue-50 tw-text-blue-700 tw-border-blue-200',
        member: 'tw-bg-success-50 tw-text-success-700 tw-border-success-200',
        chatonly: 'tw-bg-background-tertiary tw-text-text-tertiary tw-border-border-secondary'
    };
    return classes[role] || classes.member;
};

const getRoleDescription = (role) => {
    const descriptions = {
        owner: 'Full access to all project features, settings, and member management.',
        admin: 'Can manage members, view all content, and modify project settings.',
        member: 'Can view and contribute to all project content and discussions.',
        chatonly: 'Limited to chat functionality only.'
    };
    return descriptions[role] || descriptions.member;
};

const formatDate = (timestamp) => {
    if (!timestamp) return '';
    try {
        const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
        const now = new Date();
        const diff = now.getTime() - date.getTime();
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor(diff / (1000 * 60));
        if (days > 0) {
            return `${days} day${days > 1 ? 's' : ''} ago`;
        } else if (hours > 0) {
            return `${hours} hour${hours > 1 ? 's' : ''} ago`;
        } else if (minutes > 0) {
            return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
        } else {
            return 'Just now';
        }
    } catch {
        return 'Unknown';
    }
};
</script>