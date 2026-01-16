<template>
    <div class="tw-bg-background-primary tw-border tw-border-border-secondary hover:tw-border-border-brand tw-rounded-2xl tw-p-6 tw-flex tw-flex-col tw-justify-between tw-w-full tw-h-56 tw-cursor-pointer tw-relative"
        ref="cardRef" @mouseenter="isHovered = true" @mouseleave="isHovered = false">
        <div class="tw-flex tw-justify-between tw-items-start">
            <div class="tw-w-16 tw-h-16 tw-bg-white tw-rounded-lg tw-flex tw-items-center tw-justify-center">
                <Icon name="folder-icon" size="32" />
            </div>
            
            <div class="tw-flex tw-items-center tw-gap-1" v-if="project.ownedBy === user?.uid">
                <div class="tw-w-8 tw-h-8 tw-flex tw-items-center tw-justify-center">
                    <UIButton v-if="!isHovered" hierarchy="tertiary" size="sm" icon-only icon-left="dots-vertical-icon"
                        class="tw-opacity-0" />
                    <div v-else class="tw-p-1 tw-rounded-md tw-cursor-pointer hover:tw-bg-background-secondary"
                        @click.stop="toggleMenu">
                        <Icon name="dots-vertical-icon" size="20" class="tw-text-text-secondary" />
                    </div>
                </div>
            </div>
        </div>

        <!-- Card Footer -->
        <div>
            <h3 class="tw-text-text-primary tw-font-medium tw-text-xl tw-truncate">{{ project.name || 'Untitled Project'
            }}</h3>
            <div class="tw-flex tw-items-center tw-gap-2 tw-text-sm tw-text-text-tertiary tw-mt-2">
                <div
                    class="tw-w-5 tw-h-5 tw-rounded-full tw-bg-gray-100 dark:tw-bg-gray-700 tw-flex tw-items-center tw-justify-center tw-border tw-border-gray-200 dark:tw-border-gray-600">
                    <q-spinner-dots v-if="authorLoading" size="12px" color="gray" />
                    <span v-else class="tw-text-xs tw-font-semibold tw-text-gray-600 dark:tw-text-gray-300">{{
                        getInitials(author) }}</span>
                    <q-tooltip ref="authorTooltip" class="tw-bg-background-secondary tw-text-text-primary tw-text-sm tw-px-3 tw-py-2 tw-rounded-md tw-shadow-lg">
                        By: {{ author || 'Unknown' }}
                    </q-tooltip>
                </div>
                <span class="tw-text-text-tertiary">{{ formatDate(project.metadata.createdAt) || 'No date' }}</span>
                <div class="tw-h-3 tw-border-l tw-border-border-primary"></div>
                <span class="tw-text-text-tertiary">{{ sourcesCount || 0 }} sources</span>
            </div>
        </div>

        <!-- Project Menu -->
        <ProjectMenu v-if="isMenuOpen" :project-status="project.status" @view="handleMenuAction('view')" @edit="handleMenuAction('edit')"
            @delete="handleMenuAction('delete')" @duplicate="handleMenuAction('duplicate')"
            @share="handleMenuAction('share')" @archive="handleMenuAction('archive-project')" @unarchive="handleMenuAction('unarchive-project')" class="tw-absolute tw-top-16 tw-right-4 tw-z-10" />
    </div>
</template>

<script setup>
/*eslint-disable*/
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import ProjectMenu from 'src/components/HomeView/ProjectMenu.vue'; // Adjust path as needed
import { useProjects } from 'src/composables/useProjects';
import { onMounted, ref, watch, onUnmounted, nextTick } from 'vue';
import { useEventBus } from 'src/utils/eventBus';
import { storeToRefs } from 'pinia';
import { useAuthStore } from 'src/stores/auth';
import { useOrganizationStore } from 'src/stores/organization';

const props = defineProps({
    project: {
        type: Object,
        required: true,
    },
});

const emit = defineEmits(['view', 'edit', 'delete', 'duplicate', 'share', 'archive-project', 'unarchive-project']);

const {  getSourcesCount, getProjectUsers } = useProjects();
const { on, off, emit: eventBusEmit, EVENTS } = useEventBus();
const { members } = storeToRefs(useOrganizationStore());
const author = ref(null);
const authorLoading = ref(true);
const sourcesCount = ref(0);
const isHovered = ref(false);
const isMenuOpen = ref(false);
const cardRef = ref(null);
const authorTooltip = ref(null);
let scrollParent = null;
const {user} = storeToRefs(useAuthStore())
const hideTooltip = () => {
    if (authorTooltip.value) {
        authorTooltip.value.hide();
    }
};

const toggleMenu = () => {
    const newMenuState = !isMenuOpen.value;
    if (newMenuState) {
        // Announce that this menu is opening
        eventBusEmit(EVENTS.PROJECT_MENU_OPEN, props.project.id);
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

// Listen for other menus opening and close this one if it's not the active one
const handleMenuOpened = (openedId) => {
    if (props.project.id !== openedId) {
        closeMenu();
    }
};

const handleClickOutside = (event) => {
    if (cardRef.value && !cardRef.value.contains(event.target)) {
        closeMenu();
    }
};

watch(isMenuOpen, (isOpen) => {
    if (isOpen) {
        document.addEventListener('click', handleClickOutside, true);
    } else {
        document.removeEventListener('click', handleClickOutside, true);
    }
});

onMounted(async () => {
    try {
       

        if (props.project.ownedBy) {
            let projectUsers = [];
            if (props.project.organizationId) {
                projectUsers = members.value;
            } else {
                projectUsers = await getProjectUsers(props.project.id);
            }
            
            const ownerData = projectUsers.find(user => (user.id === props.project.ownedBy) || (user.userId === props.project.ownedBy));
            const userRole = projectUsers.find(member => (member.id === user.value?.uid) || (member.userId === user.value?.uid))?.role;
           const _count = await getSourcesCount(props.project.id,userRole);
        sourcesCount.value = _count;
            if (ownerData) {
                const firstName = ownerData.firstName || '';
                const lastName = ownerData.lastName || '';
                if (firstName && lastName) {
                    author.value = `${firstName} ${lastName[0]}.`;
                } else if (firstName) {
                    author.value = firstName;
                } else if (lastName) {
                    author.value = lastName;
                } else if (ownerData.email) {
                    // Extract name from email
                    const emailUsername = ownerData.email.split('@')[0];
                    const nameParts = emailUsername.split(/[._-]/);
                    if (nameParts.length >= 2) {
                        author.value = nameParts.map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join(' ');
                    } else {
                        author.value = emailUsername.charAt(0).toUpperCase() + emailUsername.slice(1).toLowerCase();
                    }
                } else {
                    author.value = 'Unknown User';
                }
            } else {
                author.value = 'Unknown User';
            }
        } else {
            console.warn("No ownedBy property found in project");
            author.value = 'Unknown';
        }
    } catch (error) {
        console.error("Error fetching user:", error);
        author.value = 'Unknown User';
    } finally {
        authorLoading.value = false;
    }

    // Listen for project menu events
    on(EVENTS.PROJECT_MENU_OPEN, handleMenuOpened);

    // Hide tooltips on scroll
    nextTick(() => {
        let el = cardRef.value;
        while (el && el.parentElement) {
            const style = window.getComputedStyle(el.parentElement);
            if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
                scrollParent = el.parentElement;
                break;
            }
            el = el.parentElement;
        }

        if (scrollParent) {
            scrollParent.addEventListener('scroll', hideTooltip, true);
        } else {
            window.addEventListener('scroll', hideTooltip, true);
        }
    });
});

onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
    off(EVENTS.PROJECT_MENU_OPEN, handleMenuOpened);

    // Clean up scroll listener
    if (scrollParent) {
        scrollParent.removeEventListener('scroll', hideTooltip, true);
    } else {
        window.removeEventListener('scroll', hideTooltip, true);
    }
});

const getInitials = (name) => {
    if (!name || name === 'undefined' || name === 'null') return '??';
    const nameParts = name.split(' ').filter(part => part && part.trim());
    if (nameParts.length === 0) return '??';

    const firstInitial = nameParts[0]?.[0] || '';
    const lastInitial = nameParts.length > 1 ? (nameParts[nameParts.length - 1]?.[0] || '') : '';
    const initials = `${firstInitial}${lastInitial}`.toUpperCase();
    return initials || '??';
};

const formatDate = (timestamp) => {
    if (!timestamp) return 'Unknown';
    try {
        const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
        return new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        }).format(date);
    } catch {
        return 'Unknown';
    }
};
</script>
