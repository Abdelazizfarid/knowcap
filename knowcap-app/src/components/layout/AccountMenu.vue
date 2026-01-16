<template>
    <div
        class="tw-bg-background-primary tw-rounded-lg tw-shadow-lg tw-border tw-border-border-secondary-alt tw-min-w-[200px] tw-overflow-hidden tw-z-[90]">
        <!-- Header with User Info -->
        <div class="tw-p-3 tw-border-b tw-border-border-secondary">
            <div class="tw-flex tw-items-center tw-gap-2">
                <div class="tw-relative tw-flex-shrink-0">
                    <div
                        class="tw-w-10 tw-h-10 tw-rounded-full tw-bg-background-tertiary tw-flex tw-items-center tw-justify-center tw-border tw-border-border-secondary">
                        <span class="tw-text-text-quaternary tw-font-semibold">{{ initials }}</span>
                    </div>
                    <div
                        class="tw-absolute tw-bottom-0 tw-right-0 tw-w-2.5 tw-h-2.5 tw-bg-green-500 tw-rounded-full tw-border-2 tw-border-white">
                    </div>
                </div>
                <div class="tw-flex-1">
                    <p class="tw-text-text-primary tw-font-semibold tw-text-sm">{{ user?.firstName || 'User' }}</p>
                    <p class="tw-text-text-tertiary tw-text-sm">{{ user?.email || '' }}</p>
                </div>
            </div>
        </div>

        <!-- Menu Items -->
        <div class="tw-p-1">
            <div v-for="item in menuItems" :key="item.label" class="tw-p-1">
                <button :class="itemClasses(item)" @click="handleMenuItemClick(item)">
                    <div class="tw-flex tw-items-center tw-gap-2 tw-flex-1">
                        <Icon :name="item.icon" size="16" />
                        <span>{{ item.label }}</span>
                    </div>
                    <div v-if="item.shortcut"
                        class="tw-border tw-border-border-secondary tw-rounded-md tw-px-1.5 tw-py-0.5">
                        <span class="tw-text-text-quaternary tw-text-xs tw-font-medium">{{ item.shortcut }}</span>
                    </div>
                </button>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';

import Icon from 'src/components/icons/Icon.vue';

import { useAuthStore } from 'src/stores/auth';
import { useRouter } from 'vue-router';

const router = useRouter()
const authStore = useAuthStore();

const props = defineProps({
    user: {
        type: Object,
        default: null
    },
});

const menuItems = ref([
    { label: 'Manage account', icon: 'user03-icon', action: 'manage' },
    { label: 'Sign out', icon: 'log-out01-icon', action: 'signout' },
]);

const initials = computed(() => {
    if (!props.user || !props.user.firstName || !props.user.lastName) {
        return 'U'; // Default fallback
    }
    
    const firstInitial = props.user.firstName[0];
    const lastInitial = props.user.lastName[0];
    return `${firstInitial}${lastInitial}`.toUpperCase();
});

const itemClasses = (item) => [
    'tw-w-full',
    'tw-p-2',
    'tw-rounded-md',
    'tw-flex',
    'tw-items-center',
    'tw-gap-3',
    'tw-text-sm',
    'tw-font-semibold',
    'tw-transition-colors',
    item.action === 'signout'
        ? 'tw-text-text-error-primary hover:tw-bg-background-error-primary'
        : 'tw-text-text-secondary hover:tw-bg-background-secondary',
];

const handleMenuItemClick = (item) => {
    if (item.action === 'manage') {
        router.push('/settings')
    } else if (item.action === 'signout') {
        authStore.logout()
    }
}
</script>