<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
        <div
            class="tw-w-full tw-max-w-2xl tw-bg-background-primary !tw-rounded-xl tw-shadow-lg tw-border tw-border-border-secondary-alt tw-flex tw-flex-col">

            <!-- Header -->
            <header class="tw-p-6 tw-border-b tw-border-border-secondary">
                <h2 class="tw-text-lg tw-font-semibold tw-text-text-primary">Organization Settings</h2>
                <p class="tw-text-sm tw-text-text-tertiary">Manage your organization's details and members.</p>
            </header>

            <!-- Tabs -->
            <div class="tw-px-6 tw-border-b tw-border-border-secondary">
                <div class="tw-flex tw-items-center tw-gap-4">
                    <button @click="activeTab = 'general'"
                        :class="['tw-py-3 tw-font-semibold tw-text-sm', activeTab === 'general' ? 'tw-text-text-brand-tertiary-alt tw-border-b-2 tw-border-border-brand' : 'tw-text-text-tertiary']">
                        General
                    </button>
                    <button @click="activeTab = 'members'"
                        :class="['tw-py-3 tw-font-semibold tw-text-sm', activeTab === 'members' ? 'tw-text-text-brand-tertiary-alt tw-border-b-2 tw-border-border-brand' : 'tw-text-text-tertiary']">
                        Members
                    </button>
                </div>
            </div>

            <!-- Content -->
            <main class="tw-p-6 tw-flex-1 tw-overflow-y-auto">
                <!-- General Tab -->
                <div v-if="activeTab === 'general'" class="tw-space-y-5">
                    <UIInput v-model="form.name" label="Organization Name" placeholder="Enter organization name" />
                    <UIInput v-model="form.description" label="Description"
                        placeholder="A brief description of your organization" />
                </div>

                <!-- Members Tab -->
                <div v-if="activeTab === 'members'" class="tw-space-y-6">
                    <!-- Invite Section -->
                    <div>
                        <div class="tw-text-text-secondary tw-text-sm tw-font-medium tw-mb-2">Add People</div>
                        <div class="tw-flex tw-items-center tw-gap-3">
                            <UIInput v-model="inviteEmail" placeholder="you@email.com" class="tw-flex-1" />
                            <UIDropdown :options="roleOptions" v-model="inviteRole" />
                            <UIButton hierarchy="primary" size="md" @click="handleInvite" :disabled="!inviteEmail.trim()"
                                :loading="loading.action">
                                Invite
                            </UIButton>
                        </div>
                    </div>

                    <!-- Pending Invitations -->
                    <div v-if="invitations.length > 0" class="tw-space-y-3">
                        <div class="tw-text-text-secondary tw-text-sm tw-font-medium">Pending Invitations</div>
                        <div class="tw-space-y-2">
                            <div v-for="invitation in invitations" :key="invitation.id"
                                class="tw-flex tw-items-center tw-justify-between tw-p-2 tw-bg-background-secondary tw-rounded-lg">
                                <div class="tw-flex tw-items-center tw-gap-2">
                                    <div>
                                        <p class="tw-text-text-primary tw-font-medium tw-text-sm">{{ invitation.email }}</p>
                                        <p class="tw-text-text-tertiary tw-text-xs tw-capitalize">{{ invitation.role }} • Pending</p>
                                    </div>
                                </div>
                                <UIButton hierarchy="secondary" size="sm" @click="revokeInvitation(invitation.id)"
                                    :disabled="!canRevokeInvitation()" :loading="loading.action">
                                    Cancel
                                </UIButton>
                            </div>
                        </div>
                    </div>

                    <!-- Members List -->
                    <div class="tw-space-y-3">
                        <div class="tw-text-text-secondary tw-text-sm tw-font-medium">Organization Members</div>
                        <div v-for="member in members" :key="member.userId"
                            class="tw-flex tw-items-center tw-justify-between">
                            <div class="tw-flex tw-items-center tw-gap-2">
                                <div>
                                    <div class="tw-flex tw-items-center tw-gap-2">
                                        <p class="tw-text-text-primary tw-font-semibold tw-text-sm">{{ member.firstName }} {{ member.lastName }}</p>
                                        <div v-if="member.role !== 'owner' && member.membershipType" 
                                             class="tw-px-2 tw-py-0.5 tw-rounded-full tw-text-[10px] tw-font-medium"
                                             :class="member.membershipType === 'internal' ? 'tw-bg-green-50 tw-text-green-700' : 'tw-bg-gray-100 tw-text-gray-700'">
                                            {{ member.membershipType === 'internal' ? 'Internal' : 'External' }}
                                        </div>
                                        <div v-if="member.activityStatus === 'inactive'" 
                                             class="tw-px-2 tw-py-0.5 tw-rounded-full tw-text-[10px] tw-font-medium tw-bg-red-50 tw-text-red-700">
                                            Inactive
                                        </div>
                                    </div>
                                    <p class="tw-text-text-tertiary tw-text-sm">{{ member.email }}</p>
                                </div>
                            </div>
                            <div class="tw-flex tw-items-center tw-gap-2">
                                <UIDropdown 
                                    :options="memberRoleOptions" 
                                    v-model="member.role"
                                    :disabled="!canChangeRole(member)"
                                    @update:modelValue="changeMemberRole(member.userId, $event)"
                                    dense
                                />
                                <UIButton v-if="canRemoveMember(member)" hierarchy="secondary" size="sm" icon-only
                                    icon-left="x-close-icon" @click="handleRemoveMember(member)" :loading="loading.action" />
                            </div>
                        </div>
                    </div>
                </div>
            </main>

            <!-- Footer -->
            <footer class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton hierarchy="secondary" @click="onDialogCancel">Cancel</UIButton>
                <UIButton hierarchy="primary" @click="handleSave" :loading="loading.action || organizationStore.loading.action" :disabled="!isFormDirty">Save</UIButton>
            </footer>
        </div>
    </q-dialog>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useDialogPluginComponent, useQuasar } from 'quasar';
import { useOrganizationStore } from 'src/stores/organization';
import { useOrganization } from 'src/composables/useOrganization';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import UIDropdown from 'src/components/ui/UIDropdown.vue';
import ConfirmationDialog from './confirmationDialog.vue';

const props = defineProps({
    organization: {
        type: Object,
        required: true
    }
});

const { dialogRef, onDialogHide, onDialogCancel } = useDialogPluginComponent();
defineEmits([...useDialogPluginComponent.emits]);

const quasar = useQuasar();
const organizationStore = useOrganizationStore();
const activeTab = ref('general');

const form = ref({
    name: props.organization.name,
    description: props.organization.description
});

const isFormDirty = computed(() => {
    return form.value.name !== props.organization.name || form.value.description !== props.organization.description;
});

const {
    members,
    invitations,
    loading,
    inviteUser,
    revokeInvitation,
    removeMember,
    canRevokeInvitation,
    canRemoveMember,
    canChangeRole,
    changeMemberRole
} = useOrganization(props.organization.id);

const inviteEmail = ref('');
const inviteRole = ref('member');
const roleOptions = ref([
    { id: 'member', name: 'Member' },
    { id: 'admin', name: 'Admin' },
]);

const memberRoleOptions = ref([
    { id: 'member', name: 'Member' },
    { id: 'admin', name: 'Admin' },
    { id: 'owner', name: 'Owner', hide: true },
]);

const handleInvite = () => {
    if (!inviteEmail.value.trim()) return;
    inviteUser(inviteEmail.value, inviteRole.value);
    inviteEmail.value = '';
};

const handleRemoveMember = (member) => {
    quasar.dialog({
        component: ConfirmationDialog,
        componentProps: {
            title: 'Remove Member',
            message: `Are you sure you want to remove ${member.firstName} ${member.lastName} from the organization?`,
            confirmText: 'Remove',
            destructive: true
        }
    }).onOk(() => {
        removeMember(member.userId);
    });
};

const handleSave = async () => {
    if (!isFormDirty.value) {
        onDialogHide();
        return;
    }
    
    const success = await organizationStore.updateDetails(
        props.organization.id, 
        form.value.name, 
        form.value.description
    );

    if (success) {
        onDialogHide();
    }
};
</script>