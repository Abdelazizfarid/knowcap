<template>
    <div class=" tw-px-6 tw-py-4 tw-flex tw-items-center tw-justify-between tw-bg-background-secondary" >
        <div class="tw-flex tw-items-center tw-gap-2">
            <div class="tw-bg-transparent tw-px-1 tw-rounded-xl">
                <img :src="logo" alt="Company Logo" class="tw-rounded-lg tw-h-[36px] tw-w-[36px]" />
            </div>
            <template v-if="isInProject">
                <div class="tw-h-5 tw-border-l tw-border-border-secondary tw-mx-2"></div>
                <div class="tw-flex tw-items-center tw-gap-2">
                    <button @click="$router.push('/')"
                        class="tw-px-1 tw-rounded-lg hover:tw-bg-background-secondary tw-flex tw-items-center tw-justify-center">
                        <Icon name="arrow-left-icon" size="16" class="tw-text-text-tertiary" />
                    </button>
                    <div class="tw-text-text-secondary tw-font-medium tw-text-md">{{ project?.name || 'Loading...' }}
                    </div>
                </div>
            </template>
        </div>

        <div class="tw-flex tw-items-center tw-gap-4">
            <template v-if="isInProject">
                <div class="tw-flex tw-items-center">
                    <div class="tw-flex -tw-space-x-4">
                        <div v-for="(member, index) in displayMembers" :key="member.id" :class="[
                            'tw-w-8 tw-h-8 tw-rounded-full tw-border-2 tw-border-white dark:tw-border-gray-900',
                            'tw-flex tw-items-center tw-justify-center tw-text-xs tw-font-semibold tw-text-white',
                            getAvatarBgColor(index)
                        ]" :title="member.email">
                            {{ getInitials(member) }}
                        </div>
                        <div v-if="remainingMembersCount > 0"
                            class="tw-w-8 tw-h-8 tw-rounded-full tw-border-2 tw-border-white dark:tw-border-gray-900 tw-bg-gray-500 tw-flex tw-items-center tw-justify-center tw-text-xs tw-font-semibold tw-text-white"
                            :title="`+${remainingMembersCount} more members`">
                            +{{ remainingMembersCount }}
                        </div>
                    </div>
                    <button @click="showMembersDialog"
                        class="tw-ml-[-16px] tw-z-10 tw-bg-background-primary-alt tw-px-3 tw-rounded-full hover:tw-bg-background-secondary">
                        <span class="tw-text-sm tw-font-medium tw-text-gray-500 dark:tw-text-gray-400">Share</span>
                    </button>
                </div>

                <div class="tw-h-4 tw-border-l tw-border-border-secondary"></div>
            </template>

            <div class="tw-flex tw-items-center tw-gap-1">
                <div class="tw-relative" ref="settingsMenuWrapper">
                    <button @click="toggleSettingsMenu" class="tw-px-2 tw-rounded-lg hover:tw-bg-background-secondary">
                        <Icon name="settings01-icon" size="20" class="tw-text-text-quaternary" />
                    </button>
                    <SettingsMenu v-if="isSettingsMenuOpen" class="tw-absolute tw-top-full tw-right-0 tw-mt-2"
                        @close="isSettingsMenuOpen = false" />
                </div>
                <div class="tw-relative" ref="accountMenuWrapper">
                    <button @click="toggleAccountMenu" class="tw-relative">
                        <div
                            class="tw-w-10 tw-h-10 tw-rounded-full tw-bg-brand-500 tw-flex tw-items-center tw-justify-center">
                            <span class="tw-text-white tw-font-semibold">{{ userInitials }}</span>
                        </div>
                        <div
                            class="tw-absolute tw-bottom-0 tw-right-0 tw-w-3 tw-h-3 tw-bg-green-500 tw-rounded-full tw-border-2 tw-border-white">
                        </div>
                    </button>
                    <AccountMenu v-if="isAccountMenuOpen" :user="userProfile"
                        class="tw-absolute tw-top-full tw-right-0 tw-mt-2" />
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { onMounted, ref, computed, watch, onUnmounted } from 'vue';
import Icon from './icons/Icon.vue';
import AccountMenu from 'src/components/layout/AccountMenu.vue';
import SettingsMenu from 'src/components/layout/SettingsMenu.vue';
import { useProjectDetails } from 'src/composables/useProjectDetails';
import { useRoute } from 'vue-router';
import { useAuthStore } from 'src/stores/auth';
import { storeToRefs } from 'pinia';
import ProjectMembersdialog from './dialogs/projectMembersDialog.vue';
import { useQuasar } from 'quasar';
import logo from 'src/assets/logo.jpg'
const route = useRoute()

// Computed property to check if we're currently in a project
const isInProject = computed(() => {
    return route.params.projectId && route.params.projectId.trim() !== '';
});

// Only initialize project details if we're in a project
const projectDetails = computed(() => {
    if (isInProject.value) {
        return useProjectDetails(route.params.projectId);
    }
    return {
        project: ref(null),
        members: ref([]),
        loadProjectDetails: () => { }
    };
});

// Destructure with fallbacks for when not in a project
const project = computed(() => projectDetails.value.project?.value || null);
const members = computed(() => projectDetails.value.members?.value || []);


const quasar = useQuasar()
const authStore = useAuthStore();
const { userProfile } = storeToRefs(authStore)
const isAccountMenuOpen = ref(false);
const isSettingsMenuOpen = ref(false);
const accountMenuWrapper = ref(null);
const settingsMenuWrapper = ref(null);

const userInitials = computed(() => getInitials(userProfile.value));

const showMembersDialog = () => {
    if (isInProject.value) {
        quasar.dialog({ component: ProjectMembersdialog })
    }
}

const avatarColors = [
    'tw-bg-blue-500',
    'tw-bg-purple-500',
    'tw-bg-green-500',
    'tw-bg-orange-500',
    'tw-bg-pink-500',
    'tw-bg-indigo-500',
    'tw-bg-red-500',
    'tw-bg-yellow-500',
    'tw-bg-teal-500',
    'tw-bg-cyan-500'
];

const maxDisplayMembers = 4;

const displayMembers = computed(() => {
    return members.value.slice(0, maxDisplayMembers);
});

const remainingMembersCount = computed(() => {
    return Math.max(0, members.value.length - maxDisplayMembers);
});

const getInitials = (user) => {
    if (!user) return '??';
    const { firstName, lastName, email } = user;
    if (firstName && lastName) return `${firstName[0]}${lastName[0]}`.toUpperCase();
    if (firstName) return firstName[0].toUpperCase();
    if (lastName) return lastName[0].toUpperCase();
    if (email) return email.substring(0, 2).toUpperCase();
    return '??';
};

const getAvatarBgColor = (index) => {
    return avatarColors[index % avatarColors.length];
};

const toggleAccountMenu = () => {
    isAccountMenuOpen.value = !isAccountMenuOpen.value;
    if (isAccountMenuOpen.value) isSettingsMenuOpen.value = false;
};

const toggleSettingsMenu = () => {
    isSettingsMenuOpen.value = !isSettingsMenuOpen.value;
    if (isSettingsMenuOpen.value) isAccountMenuOpen.value = false;
};

const handleClickOutside = (event) => {
    if (accountMenuWrapper.value && !accountMenuWrapper.value.contains(event.target)) {
        isAccountMenuOpen.value = false;
    }
    if (settingsMenuWrapper.value && !settingsMenuWrapper.value.contains(event.target)) {
        isSettingsMenuOpen.value = false;
    }
};

watch([isAccountMenuOpen, isSettingsMenuOpen], ([isAccountOpen, isSettingsOpen]) => {
    if (isAccountOpen || isSettingsOpen) {
        document.addEventListener('click', handleClickOutside, true);
    } else {
        document.removeEventListener('click', handleClickOutside, true);
    }
});

// Watch for route changes to load project details when needed
watch(() => route.params.projectId, (newProjectId) => {
    if (newProjectId && newProjectId.trim() !== '') {
        projectDetails.value.loadProjectDetails();
    }
}, { immediate: true });

onMounted(() => {
    // Only load project details if we're in a project
    if (isInProject.value) {
        projectDetails.value.loadProjectDetails();
    }
});

onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
});
</script>