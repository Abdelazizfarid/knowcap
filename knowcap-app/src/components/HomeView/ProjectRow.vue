<template>
    <tr ref="rowRef" class="tw-border-b tw-border-border-secondary hover:tw-bg-background-primary-hover tw-transition-colors tw-cursor-pointer"
        @click="$emit('click', project)" 
        @mouseenter="isHovered = true" 
        @mouseleave="isHovered = false">
        
        <!-- File Name -->
        <td class="tw-px-6 tw-py-4">
            <div class="tw-flex tw-items-center tw-gap-3 tw-min-w-0">
                <div class="tw-w-10 tw-h-10 tw-bg-background-secondary tw-rounded-lg tw-flex tw-items-center tw-justify-center tw-flex-shrink-0">
                    <Icon :name="project.icon || 'folder-icon'" size="24" color="var(--colors-text-text-tertiary-600)" />
                </div>
                <span class="tw-font-medium tw-text-text-primary tw-truncate tw-min-w-0">{{ project.name || 'Untitled Project' }}</span>
            </div>
        </td>

        <!-- Resources -->
        <td class="tw-px-6 tw-py-4">
            <span class="tw-text-text-tertiary">{{ resourcesCount }} {{ resourcesCount === 1 ? 'source' : 'sources' }}</span>
        </td>

        <!-- Created -->
        <td class="tw-px-6 tw-py-4">
            <div class="tw-flex tw-items-center tw-gap-2 tw-min-w-0">
                <div class="tw-w-6 tw-h-6 tw-rounded-full tw-bg-gray-100 tw-flex tw-items-center tw-justify-center tw-border tw-border-white tw-flex-shrink-0">
                    <q-spinner-dots v-if="authorLoading" size="12px" color="gray" />
                    <span v-else class="tw-text-xs tw-font-semibold tw-text-gray-600">{{ getInitials(authorName) }}</span>
                </div>
                <span class="tw-text-text-tertiary tw-truncate tw-min-w-0">{{ formattedDate }}</span>
            </div>
        </td>

        <!-- Role -->
        <td class="tw-px-6 tw-py-4">
            <span class="tw-text-text-tertiary">{{ userRole }}</span>
        </td>

        <!-- Actions -->
        <td class="tw-px-6 tw-py-4" @click.stop v-if="project.ownedBy === user?.uid">
            <div class="tw-flex tw-items-center tw-justify-end tw-gap-1">
                <!-- <Icon name="pin02-icon" class="fill-black" size="20" hover-color="var(--colors-background-bg-primary-hover)" padding="8px" rounded color="var(--colors-text-text-tertiary-600)" @click="$emit('pin', project)"  /> -->
                <!-- <UIButton 
                    hierarchy="tertiary" 
                    size="sm" 
                    icon-only 
                    icon-left="pin02-icon" 
                   
                     /> -->
                <div class="tw-w-8 tw-h-8 tw-flex tw-items-center tw-justify-center">
                 
                    <UIButton v-if="!isHovered" hierarchy="tertiary" size="sm" icon-only icon-left="dots-vertical-icon"
                        class="tw-opacity-0" />
                        
                    <div v-else ref="menuTriggerRef" class="tw-p-1 tw-rounded-md tw-cursor-pointer hover:tw-bg-background-secondary"
                        @click.stop="toggleMenu">
                        <Icon name="dots-vertical-icon" size="20" class="tw-text-text-secondary" />
                    </div>
                </div>
            </div>
        </td>

        <!-- Empty cell for non-owners to maintain alignment -->
        <td class="tw-px-6 tw-py-4" v-else></td>
     
        <!-- Project Menu -->
        <Teleport to="body">
            <ProjectMenu 
                v-if="isMenuOpen" 
                @view="handleMenuAction('view')" 
                @edit="handleMenuAction('edit')"
                @delete="handleMenuAction('delete')" 
                @duplicate="handleMenuAction('duplicate')"
                @share="handleMenuAction('share')" 
                :style="menuStyle"
                class="tw-z-[99999999]" />
        </Teleport>
    </tr>
</template>


<script setup>
import { ref, computed, onMounted, watch, onUnmounted } from 'vue';
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import ProjectMenu from 'src/components/HomeView/ProjectMenu.vue';
import { useProjects } from 'src/composables/useProjects';
import { storeToRefs } from 'pinia';
import { useAuthStore } from 'src/stores/auth';
import { useOrganizationStore } from 'src/stores/organization';
import { emitProjectMenuEvent, onProjectMenuEvent, offProjectMenuEvent } from 'src/utils/projectMenuEventBus';

const props = defineProps({
    project: {
        type: Object,
        required: true
    }
});

const emit = defineEmits(['click', 'pin', 'edit', 'delete', 'view', 'duplicate', 'share']);

// Composables
const { getSourcesCount, getProjectUsers } = useProjects();
const { user } = storeToRefs(useAuthStore());
const { members } = storeToRefs(useOrganizationStore());

// Reactive state
const isMenuOpen = ref(false);
const isHovered = ref(false);
const authorName = ref(null);
const authorLoading = ref(true);
const resourcesCount = ref(0);
const rowRef = ref(null);
const menuTriggerRef = ref(null);
const menuStyle = ref({});

// Computed properties
const formattedDate = computed(() => {
    if (!props.project.metadata?.createdAt) return 'Unknown';
    try {
        const date = props.project.metadata.createdAt.toDate ? 
            props.project.metadata.createdAt.toDate() : 
            new Date(props.project.metadata.createdAt);
        
        const now = new Date();
        const diffTime = Math.abs(now - date);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        if (diffDays === 1) return '1d ago';
        if (diffDays < 7) return `${diffDays}d ago`;
        if (diffDays < 30) return `${Math.ceil(diffDays / 7)}w ago`;
        if (diffDays < 365) return `${Math.ceil(diffDays / 30)}m ago`;
        return `${Math.ceil(diffDays / 365)}y ago`;
    } catch {
        return 'Unknown';
    }
});

const userRole = computed(() => {
    if (props.project.ownedBy === user.value?.uid) {
        return 'Owner';
    }
    return 'Member';
});

// Methods
const toggleMenu = () => {
    const newMenuState = !isMenuOpen.value;
    if (newMenuState) {
        emitProjectMenuEvent('PROJECT_MENU_OPEN', props.project.id);
        if (menuTriggerRef.value) {
            const rect = menuTriggerRef.value.getBoundingClientRect();
            menuStyle.value = {
                position: 'fixed',
                top: `${rect.bottom}px`,
                right: `${window.innerWidth - rect.right}px`,
            };
        }
    }
    isMenuOpen.value = newMenuState;
};

const closeMenu = () => {
    isMenuOpen.value = false;
};

const handleMenuAction = (action) => {
    emit(action, props.project);
    closeMenu();
};

const handleMenuOpened = (openedId) => {
    if (props.project.id !== openedId) {
        closeMenu();
    }
};

const handleClickOutside = (event) => {
    if (rowRef.value && !rowRef.value.contains(event.target)) {
        closeMenu();
    }
};

const getInitials = (name) => {
    if (!name || name === 'undefined' || name === 'null') return '??';
    const nameParts = name.split(' ').filter(part => part && part.trim());
    if (nameParts.length === 0) return '??';
    const firstInitial = nameParts[0]?.[0] || '';
    const lastInitial = nameParts.length > 1 ? (nameParts[nameParts.length - 1]?.[0] || '') : '';
    const initials = `${firstInitial}${lastInitial}`.toUpperCase();
    return initials || '??';
};

// Watchers
watch(isMenuOpen, (isOpen) => {
    if (isOpen) {
        document.addEventListener('click', handleClickOutside, false);
    } else {
        document.removeEventListener('click', handleClickOutside, false);
    }
});

// Lifecycle
onMounted(async () => {
    try {
        const count = await getSourcesCount(props.project.id);
        resourcesCount.value = count || 0;

        if (props.project.ownedBy) {
            let projectUsers = [];
            if (props.project.organizationId) {
                projectUsers = members.value;
            } else {
                projectUsers = await getProjectUsers(props.project.id);
            }
            
            const ownerData = projectUsers.find(user => (user.id === props.project.ownedBy) || (user.userId === props.project.ownedBy));
            if (ownerData) {
                const firstName = ownerData.firstName || '';
                const lastName = ownerData.lastName || '';
                if (firstName || lastName) {
                    authorName.value = `${firstName} ${lastName}`.trim();
                } else if (ownerData.email) {
                    // Extract name from email if no first/last name
                    const emailUsername = ownerData.email.split('@')[0];
                    const nameParts = emailUsername.split(/[._-]/);
                    if (nameParts.length >= 2) {
                        authorName.value = nameParts.map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join(' ');
                    } else {
                        authorName.value = emailUsername.charAt(0).toUpperCase() + emailUsername.slice(1).toLowerCase();
                    }
                } else {
                    authorName.value = 'Unknown User';
                }
            } else {
                authorName.value = 'Unknown User';
            }
        } else {
            authorName.value = 'Unknown';
        }
    } catch (error) {
        console.error("Error fetching project data:", error);
        authorName.value = 'Unknown User';
        resourcesCount.value = 0;
    } finally {
        authorLoading.value = false;
    }

    onProjectMenuEvent('PROJECT_MENU_OPEN', handleMenuOpened);
});

onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
    offProjectMenuEvent('PROJECT_MENU_OPEN', handleMenuOpened);
});
</script>
<style scoped>
.fill-black:deep(path) {
    fill: black!important;
}
</style>