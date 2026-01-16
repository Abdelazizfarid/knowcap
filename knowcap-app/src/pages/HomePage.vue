<template>
    <div class="tw-h-full tw-bg-background-secondary tw-flex tw-flex-col">
        <PendingInvitationsBar :invitations="invitations" @view-invitations="viewInvitations"
            @quick-accept="(val) => initiateProjectAccept(val.id)" />
        <div class="tw-flex-shrink-0 tw-p-8 tw-pb-0">
            <div class="tw-flex tw-items-center tw-justify-start tw-gap-2 tw-mb-8">
                <UIDropdown 
                    v-model="selectedOrg" 
                    :options="organizations" 
                    class="tw-min-w-[240px]"
                    placeholder="Select an Organization"
                    :disabled="orgLoading.organizations"
                />
                <UIButton
                    v-if="selectedOrganizationId"
                    hierarchy="secondary"
                    icon-only
                    icon-left="settings01-icon"
                    @click="openOrganizationSettings"
                />
                <UIButton
                    hierarchy="secondary"
                    icon-only
                    icon-left="calendar-icon"
                    @click="openCalendarSync"
                />
            </div>
            <div class="tw-flex tw-flex-col lg:tw-flex-row tw-gap-2 tw-items-center tw-justify-between tw-mb-8">
                <div
                    class="tw-flex tw-items-center tw-p-1 tw-bg-background-primary tw-border tw-border-border-secondary tw-rounded-lg">
                    <UIButton v-for="tab in tabs" :key="tab.id" @click="activeTab = tab.id"
                        :hierarchy="activeTab === tab.id ? 'primary' : 'tertiary'" size="sm">
                        {{ tab.label }}
                    </UIButton>
                </div>
                <div class="tw-flex tw-items-center tw-gap-4">
                    <!-- View Toggle -->
                  <UISelector v-model="projectDisplay" class="tw-hidden lg:tw-flex" />
                    
                    <UIDropdown v-model="selectedSort" :options="sortOptions" class="tw-min-w-[100px]"
                        @update:model-value="changeSort" />
                    <UIToggle v-model="showArchived" text="Show archived projects" />
                    <UIButton hierarchy="primary" size="md" icon-left="plus-icon" @click="initiateProjectWizard">
                        Create Project
                    </UIButton>
                </div>
            </div>

            <!-- Fixed Section Title -->
            <div class="tw-flex tw-items-center tw-justify-between tw-mb-6">
                <div class="tw-text-display-xs tw-font-semibold tw-text-text-primary">
                    {{ activeTab === 'all' ? 'Projects' : 'My Projects' }}
                    <span class="tw-text-text-secondary tw-font-normal tw-text-lg">({{ filteredAndSortedProjects.length }})</span>
                </div>
            </div>
        </div>

        <div class="tw-flex-1 tw-px-8 tw-pb-8 tw-overflow-auto">
            <!-- Grid View -->
            <ProjectsGridView 
                v-show="projectDisplay === 'grid'" 
                :projects="filteredAndSortedProjects"
                @create-project="initiateProjectWizard"
                @project-click="(project) => $router.push('/project/' + project.id)"
                @edit-project="editProject"
                @delete-project="initiateProjectDeletion"
                @view-project="(project) => $router.push('/project/' + project.id)"
                @duplicate-project="duplicateProject"
                @share-project="shareProject"
                @archive-project="initiateProjectArchive"
                @unarchive-project="initiateProjectUnarchive" />

            <!-- List View -->
            <div v-show="projectDisplay === 'list'" class=" tw-rounded-lg tw-overflow-hidden">
                <ProjectListView 
                    :projects="filteredAndSortedProjects"
                    @click="(project) => $router.push('/project/' + project.id)"
                    @edit="editProject"
                    @delete="initiateProjectDeletion"
                    @pin="pinProject" />
            </div>
        </div>
    </div>
</template>

<script setup>
import { onMounted, ref, computed, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';

import { useAuthStore } from 'src/stores/auth';
import { useOrganizationStore } from 'src/stores/organization';
import { useProjects } from 'src/composables/useProjects';
import { useInvitations } from 'src/composables/useInvitations';

import UIButton from 'src/components/ui/UIButton.vue';
import UIDropdown from 'src/components/ui/UIDropdown.vue';
import UISelector from 'src/components/ui/UISelector.vue';
import UIToggle from 'src/components/ui/UIToggle.vue';
import ProjectsGridView from 'src/components/HomeView/ProjectsGridView.vue';
import ProjectListView from 'src/components/HomeView/ProjectListView.vue';
import PendingInvitationsBar from 'src/components/HomeView/PendingInvitationsBar.vue';
import ProjectWizard from 'src/components/dialogs/projectWizard.vue';
import ConfirmationDialog from 'src/components/dialogs/confirmationDialog.vue';
import PendingInvitationsDialog from 'src/components/dialogs/PendingInvitationsDialog.vue';
import OrganizationSettingsDialog from 'src/components/dialogs/organizationSettingsDialog.vue';
import CalendarSyncDialog from 'src/components/dialogs/CalendarSyncDialog.vue';

const { user } = storeToRefs(useAuthStore());
const quasar = useQuasar();

// Organization Store
const organizationStore = useOrganizationStore();
const { 
    organizations,
    selectedOrganizationId, 
    selectedOrganization,
    loading: orgLoading 
} = storeToRefs(organizationStore);

const selectedOrg = computed({
    get: () => selectedOrganizationId.value,
    set: (id) => organizationStore.setSelectedOrganization(id)
});

// Projects Composables
const {
    projects,
    loadProjects,
    updateProject,
    deleteProject,
    createProject,
    archiveProject,
    unarchiveProject
} = useProjects();

// Invitations Composables
const { invitations, acceptInvitation } = useInvitations();

const activeTab = ref('all');
const selectedSort = ref('recent');
const projectDisplay = ref('grid');
const showArchived = ref(false);

// Load initial data
onMounted(() => {
    organizationStore.fetchOrganizations();
});

// Watch for organization changes to reload projects
watch([selectedOrganizationId, showArchived], ([newOrgId, showArchivedValue]) => {
    const statuses = showArchivedValue ? ['active', 'archived'] : ['active'];
    loadProjects(newOrgId, statuses);
}, { immediate: true });

const openOrganizationSettings = () => {
    if (!selectedOrganization.value) return;
    quasar.dialog({
        component: OrganizationSettingsDialog,
        componentProps: {
            organization: selectedOrganization.value
        }
    });
};

const openCalendarSync = () => {
    quasar.dialog({
        component: CalendarSyncDialog
    });
};

const tabs = [
    { id: 'all', label: 'All Projects' },
    { id: 'my_projects', label: 'My Projects' },
];

const sortOptions = [
    { id: 'recent', name: 'Recent' },
    { id: 'alphabetical', name: 'Alphabetical' },
];

const filteredAndSortedProjects = computed(() => {
    if (!projects.value || !Array.isArray(projects.value)) {
        return [];
    }
    let filtered = [...projects.value];
    if (activeTab.value === 'my_projects') {
        filtered = filtered.filter(p => p.ownedBy === user.value?.uid);
    }
    switch (selectedSort.value) {
        case 'alphabetical':
            return filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        case 'recent':
        default:
            return filtered.sort((a, b) => (b.metadata?.createdAt?.seconds || 0) - (a.metadata?.createdAt?.seconds || 0));
    }
});

const initiateProjectWizard = async () => {
    // Ensure we have an organization ID - use selected or fallback to user's default
    let orgId = selectedOrganizationId.value;
    
    if (!orgId) {
        // Try to get from user profile
        const authStore = useAuthStore();
        orgId = authStore.userProfile?.defaultOrganizationId;
        
        // If still no org, try refetching organizations
        if (!orgId) {
            await organizationStore.fetchOrganizations();
            orgId = selectedOrganizationId.value;
        }
    }
    
    if (!orgId) {
        quasar.notify({ type: 'negative', message: 'No organization found. Please refresh the page.' });
        return;
    }
    
    quasar.dialog({ component: ProjectWizard })
        .onOk(async (data) => {
            try {
                quasar.loading.show();
                await createProject(data, orgId);
            } catch  {
                quasar.notify({ type: 'negative', message: 'Failed to create project.' });
            } finally {
                quasar.loading.hide();
            }
        });
};

const editProject = (project) => {
    quasar.dialog({ component: ProjectWizard, componentProps: { title: project.name } })
        .onOk((data) => updateProject(project.id, data));
};

const initiateProjectArchive = (project) => {
    quasar.dialog({
        component: ConfirmationDialog,
        componentProps: {
            title: 'Archive Project',
            message: 'Are you sure you want to archive this project?',
            destructive: false
        }
    }).onOk(() => archiveProject(project.id));
};

const initiateProjectUnarchive = (project) => {
    quasar.dialog({
        component: ConfirmationDialog,
        componentProps: {
            title: 'Unarchive Project',
            message: 'Are you sure you want to unarchive this project?',
            destructive: false
        }
    }).onOk(() => unarchiveProject(project.id));
};

const initiateProjectDeletion = (project) => {
    quasar.dialog({
        component: ConfirmationDialog,
        componentProps: {
            title: 'Delete Project',
            message: 'Are you sure you want to delete this project?',
            destructive: true
        }
    }).onOk(() => deleteProject(project.id));
};

const viewInvitations = () => {
    quasar.dialog({
        component: PendingInvitationsDialog,
        componentProps: { invitations: invitations.value }
    });
};

const initiateProjectAccept = async (invitationId) => {
    try {
        quasar.loading.show();
        await acceptInvitation(invitationId);
    } catch {
        quasar.notify({ type: 'negative', message: 'Failed to accept invitation.' });
    } finally {
        quasar.loading.hide();
    }
};

// Placeholder functions
const pinProject = (project) => console.log('Pinning project:', project);
const duplicateProject = (project) => console.log('Duplicating project:', project);
const shareProject = (project) => console.log('Sharing project:', project);
const changeSort = (val) => selectedSort.value = val;

</script>
