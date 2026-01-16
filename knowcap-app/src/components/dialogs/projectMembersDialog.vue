<template>
    <q-dialog ref="dialogRef" @hide="onDialogHide">

        <div class="tw-bg-background-primary-alt !tw-rounded-lg tw-shadow-lg tw-w-full tw-max-w-md tw-m-4 tw-p-2"
            @click.stop>
            <div class="tw-p-4">
                <div class="tw-text-text-primary tw-font-semibold tw-text-md">Invite collaborators</div>
                <div class="tw-text-text-tertiary tw-text-sm">Your new project has been created. Invite colleagues to
                    collaborate on this project.</div>
            </div>
            <div class="tw-p-3 tw-space-y-5">
                <div>
                    <div class="tw-text-text-secondary tw-text-sm tw-font-medium tw-mb-2">Add People</div>
                    <div class="tw-flex tw-items-center tw-gap-3">
                        <div class="tw-relative tw-flex-1">
                            <UIInput v-model="email" placeholder="you@email.com" class="tw-w-full" 
                                @update:modelValue="onEmailInput" @focus="showSuggestions = true" @blur="hideSuggestionsDelayed" />
                            <!-- Suggestions dropdown -->
                            <div v-if="showSuggestions && filteredSuggestions.length > 0" 
                                class="tw-absolute tw-top-full tw-left-0 tw-right-0 tw-mt-1 tw-bg-background-primary tw-border tw-border-border-secondary tw-rounded-lg tw-shadow-lg tw-max-h-48 tw-overflow-y-auto tw-z-50">
                                <div v-for="suggestion in filteredSuggestions" :key="suggestion.userId"
                                    class="tw-px-3 tw-py-2 tw-cursor-pointer hover:tw-bg-background-secondary tw-flex tw-items-center tw-gap-2"
                                    @mousedown.prevent="selectSuggestion(suggestion)">
                                    <div class="tw-w-8 tw-h-8 tw-rounded-full tw-bg-background-tertiary tw-flex tw-items-center tw-justify-center tw-border tw-border-border-secondary">
                                        <span class="tw-text-text-quaternary tw-font-semibold tw-text-xs">{{ getSuggestionInitials(suggestion) }}</span>
                                    </div>
                                    <div>
                                        <p class="tw-text-text-primary tw-text-sm tw-font-medium">{{ suggestion.firstName }} {{ suggestion.lastName }}</p>
                                        <p class="tw-text-text-tertiary tw-text-xs">{{ suggestion.email }}</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <UIDropdown :options="roleOptions" v-model="selectedRole" />
                        <UIButton hierarchy="primary" size="md" @click="handleInvite" :disabled="!email.trim() || isInviting" :loading="isInviting">
                            Invite
                        </UIButton>
                    </div>
                </div>



                <div class="tw-space-y-3">
                    <div class="tw-text-text-secondary tw-text-sm tw-font-medium">Project Members</div>
                    <div v-for="member in combinedMembers" :key="member.uniqueId"
                        class="tw-flex tw-items-center tw-justify-between">
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <div v-if="member.avatar" class="tw-w-10 tw-h-10 tw-rounded-full tw-overflow-hidden">
                                <img :src="member.avatar" :alt="getDisplayName(member)"
                                    class="tw-w-full tw-h-full tw-object-cover" />
                            </div>
                            <div v-else
                                :class="[
                                    'tw-w-10 tw-h-10 tw-rounded-full tw-flex tw-items-center tw-justify-center tw-border tw-border-border-secondary',
                                    member.status === 'pending' ? 'tw-bg-utility-warning-50' : 'tw-bg-background-tertiary'
                                ]">
                                <span :class="[
                                    'tw-font-semibold',
                                    member.status === 'pending' ? 'tw-text-utility-warning-600' : 'tw-text-text-quaternary'
                                ]">{{ getInitials(member) }}</span>
                            </div>
                            <div>
                                <div class="tw-flex tw-items-center tw-gap-2">
                                    <p class="tw-text-text-primary tw-font-semibold tw-text-sm">{{ getDisplayName(member) }}</p>
                                    <span v-if="member.status === 'pending'" 
                                        class="tw-px-1.5 tw-py-0.5 tw-text-[10px] tw-font-medium tw-bg-white tw-text-black tw-rounded-md tw-border tw-border-gray-300">
                                        Pending
                                    </span>
                                </div>
                                <p class="tw-text-text-tertiary tw-text-sm">{{ member.email }}</p>
                            </div>
                        </div>
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <UIDropdown
                                :disabled="member.role === 'owner' || (myRole !== 'admin' && myRole !== 'owner') || member.status === 'pending'"
                                v-model="member.role" class="tw-w-full" :options="roleOptions"
                                @update:modelValue="changeMemberRole(member.userId || member.id, $event)" />

                            <!-- Remove/Revoke user button -->
                            <UIButton v-if="canRemoveOrRevoke(member)" hierarchy="secondary" size="sm" icon-only
                                icon-left="x-close-icon" @click="handleRemoveOrRevoke(member)" dense />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
/*eslint-disable*/
import { ref, onMounted, computed } from 'vue';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import RoleDropdown from 'src/components/layout/RoleDropdown.vue';

import { useProjectDetails } from 'src/composables/useProjectDetails';
import { useRoute } from 'vue-router';
import { useMembers } from 'src/composables/useMembers';
import { storeToRefs } from 'pinia';
import { useAuthStore } from 'src/stores/auth';
import { useDialogPluginComponent, useQuasar } from 'quasar';
import UIDropdown from '../ui/UIDropdown.vue';
import ConfirmationDialog from './confirmationDialog.vue';
import { useOrganizationStore } from 'src/stores/organization';
const route = useRoute()
const { dialogRef, onDialogHide } = useDialogPluginComponent()
const { user } = storeToRefs(useAuthStore())
const organizationStore = useOrganizationStore()
const { members: orgMembers } = storeToRefs(organizationStore)
defineEmits([
    ...useDialogPluginComponent.emits
])
const { members, project, loadProjectDetails } = useProjectDetails(route.params.projectId)
const myRole = computed(() => {
    let _member = members.value.find(member => member.id === user.value?.uid)
    return _member?.role
})

// Combined list of active members and pending invitations
const combinedMembers = computed(() => {
    const list = [];
    
    // Add active members
    members.value.forEach(m => {
        list.push({
            ...m,
            uniqueId: m.id || m.userId,
            status: 'active'
        });
    });
    
    // Add pending invitations
    invitations.value.forEach(i => {
        list.push({
            ...i,
            uniqueId: i.id,
            status: 'pending'
        });
    });
    
    return list;
});

// Check if current user can remove a specific member or revoke invitation
const canRemoveOrRevoke = (member) => {
    if (member.status === 'pending') {
        return canRevokeInvitation();
    }
    
    // Can't remove if you're not admin or owner
    if (myRole.value !== 'admin' && myRole.value !== 'owner') {
        return false;
    }

    // Can't remove owners
    if (member.role === 'owner') {
        return false;
    }

    // Can't remove yourself
    if (member.id === user.value?.uid) {
        return false;
    }

    return true;
}

const quasar = useQuasar()

const roleOptions = ref([
    { id: 'member', name: 'Member' },
    { id: 'chatonly', name: 'Chat Only' },
    { id: 'admin', name: 'Admin' },
    { id: 'owner', name: 'Owner', hide: true },
])

const selectedRole = ref('member')

const {
    invitations,
    setupInvitationsListener,
    inviteUser,
    revokeInvitation,
    canRevokeInvitation,
    changeMemberRole,
    removeUser
} = useMembers(route.params.projectId, myRole)

const email = ref('');
const activeDropdown = ref(null);
const isInviting = ref(false);
const showSuggestions = ref(false);

// Filter organization members for autocomplete suggestions
const filteredSuggestions = computed(() => {
    if (!email.value.trim()) return [];
    const query = email.value.toLowerCase();
    // Get IDs of current project members
    const memberIds = new Set(members.value.map(m => m.id || m.userId));
    // Filter org members who are not already project members and match the query
    return (orgMembers.value || []).filter(orgMember => {
        const orgUserId = orgMember.userId || orgMember.id;
        if (memberIds.has(orgUserId)) return false; // Already a project member
        const matchEmail = orgMember.email?.toLowerCase().includes(query);
        const matchName = `${orgMember.firstName || ''} ${orgMember.lastName || ''}`.toLowerCase().includes(query);
        return matchEmail || matchName;
    }).map(m => ({ ...m, userId: m.userId || m.id, name: m.name || `${m.firstName || ''} ${m.lastName || ''}`.trim() }))
      .slice(0, 5); // Limit to 5 suggestions
});

const onEmailInput = () => {
    showSuggestions.value = true;
};

const hideSuggestionsDelayed = () => {
    setTimeout(() => {
        showSuggestions.value = false;
    }, 200);
};

const selectSuggestion = (suggestion) => {
    email.value = suggestion.email;
    showSuggestions.value = false;
};

const getSuggestionInitials = (suggestion) => {
    const first = suggestion.firstName?.charAt(0) || '';
    const last = suggestion.lastName?.charAt(0) || '';
    if (first || last) return `${first}${last}`.toUpperCase();
    if (suggestion.email) return suggestion.email.substring(0, 2).toUpperCase();
    return '??';
};

const getInitials = (member) => {
    if (member.firstName && member.lastName) {
        return `${member.firstName.charAt(0)}${member.lastName.charAt(0)}`.toUpperCase();
    }
    if (member.firstName) {
        return member.firstName.charAt(0).toUpperCase();
    }
    if (member.lastName) {
        return member.lastName.charAt(0).toUpperCase();
    }
    if (member.email) {
        const emailParts = member.email.split('@')[0];
        const nameParts = emailParts.split(/[._-]/);
        if (nameParts.length >= 2) {
            return `${nameParts[0].charAt(0)}${nameParts[1].charAt(0)}`.toUpperCase();
        }
        return emailParts.substring(0, 2).toUpperCase();
    }
    return '??';
};

const getInvitationInitials = (email) => {
    const emailParts = email.split('@')[0];
    const nameParts = emailParts.split(/[._-]/);
    if (nameParts.length >= 2) {
        return `${nameParts[0].charAt(0)}${nameParts[1].charAt(0)}`.toUpperCase();
    }
    return emailParts.substring(0, 2).toUpperCase();
};

const getDisplayName = (member) => {
    if (member.firstName && member.lastName) {
        return `${member.firstName} ${member.lastName}`;
    }
    if (member.firstName) {
        return member.firstName;
    }
    if (member.lastName) {
        return member.lastName;
    }
    if (member.email) {
        const emailUsername = member.email.split('@')[0];
        const nameParts = emailUsername.split(/[._-]/);
        if (nameParts.length >= 2) {
            return nameParts.map(part =>
                part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
            ).join(' ');
        }
        return emailUsername.charAt(0).toUpperCase() + emailUsername.slice(1).toLowerCase();
    }
    return 'Unknown User';
};

const handleInvite = async () => {
    if (!email.value.trim()) return;

    console.log('handleInvite triggered for:', email.value);
    isInviting.value = true;
    try {
        quasar.loading.show()
        const result = await inviteUser(email.value, selectedRole.value);
        console.log('inviteUser result:', result);
        if (result.success) {
            email.value = '';
            quasar.notify({
                type: result.emailSent ? 'positive' : 'warning',
                message: result.message || 'Invitation sent successfully',
                duration: 3000
            });
        } else {
            quasar.notify({
                type: 'negative',
                message: result.message || 'Failed to send invitation',
                duration: 5000
            });
        }
    } catch (error) {
        quasar.notify({
            type: 'negative',
            message: error.message || 'Failed to send invitation',
            duration: 5000
        });
    } finally {
        quasar.loading.hide()
        isInviting.value = false;
    }
};

const handleRevokeInvitation = async (invitationId) => {
    try {
        quasar.loading.show()
        await revokeInvitation(invitationId);
    } catch {
        quasar.notify({
            type: 'negative',
            message: 'Failed to revoke invitation',
            duration: 3000
        });
    } finally {
        quasar.loading.hide()
    }
};

const handleRemoveOrRevoke = async (member) => {
    if (member.status === 'pending') {
        return handleRevokeInvitation(member.id);
    }

    // Show confirmation dialog
    quasar.dialog({
        component: ConfirmationDialog,
        componentProps: {
            title: 'Remove Member',
            message: `Are you sure you want to remove ${getDisplayName(member)} from this project?`,
            confirmText: 'Remove',
            destructive: true
        }
    }).onOk(async () => {
        try {
            quasar.loading.show()
            const userId = member.userId || member.id;
            const success = await removeUser(userId);

            if (!success) {
                quasar.notify({
                    type: 'negative',
                    message: 'Failed to remove user',
                    duration: 3000
                });
            }
        } catch (error) {
            console.error('Error removing user:', error);
            quasar.notify({
                type: 'negative',
                message: 'Failed to remove user',
                duration: 3000
            });
        } finally {
            quasar.loading.hide()
        }
    });
};

const toggleDropdown = (email) => {
    activeDropdown.value = activeDropdown.value === email ? null : email;
};

const updateRole = (member, newRole) => {
    const memberToUpdate = members.value.find(m => m.email === member.email);
    if (memberToUpdate) {
        memberToUpdate.role = newRole;
    }
    activeDropdown.value = null;
};

const revokeAccess = (member) => {
    members.value = members.value.filter(m => m.email !== member.email);
    activeDropdown.value = null;
};

onMounted(() => {
    loadProjectDetails()
    setupInvitationsListener()
});

import { watch } from 'vue'
watch(() => project.value?.organizationId, (orgId) => {
    if (orgId) {
        organizationStore.fetchMembers(orgId)
    }
}, { immediate: true })

</script>