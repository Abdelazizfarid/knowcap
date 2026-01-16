<template>
    <div :class="cardClasses" class="tw-relative" ref="cardRef">
        <div class="tw-flex-shrink-0 tw-justify-center tw-items-center tw-flex tw-p-3 tw-rounded-[11px]"
            :class="props.failed ? 'tw-bg-utility-error-100' : (props.color ? '' : 'tw-bg-utility-green-700')"
            :style="props.color && !props.failed ? { backgroundColor: props.color } : {}">

            <Icon :name="iconName" size="24" :class="iconClasses" />
        </div>
        <div v-if="!collapsed" class="tw-flex-1">

            <div class="tw-flex tw-items-center tw-justify-between">
                <div class="tw-text-text-secondary tw-font-medium tw-text-sm">{{ title }}</div>
                <Icon v-if="!failed" name="dots-vertical-icon" size="20" class="tw-text-text-secondary"
                    @click.stop="toggleMenu" />
            </div>
            <div class="tw-text-sm" :class="failed ? 'tw-text-text-error-primary' : 'tw-text-text-tertiary'">
                {{ failed ? 'Failed to generate' : formattedTimestamp }}
            </div>
        </div>
        <ArtifactMenu v-if="isMenuOpen && !failed" class="tw-absolute tw-top-10 tw-right-4"
            @edit="handleMenuAction('edit')" @delete="handleMenuAction('delete')"
            @moveToSources="handleMenuAction('moveToSources')" @shareArtifact="handleMenuAction('shareArtifact')"
            :user-role="userRole" :owner="owner" />
    </div>
</template>

<script setup>
import { computed, ref, onUnmounted, onMounted, watch } from 'vue';
import Icon from 'src/components/icons/Icon.vue';
import ArtifactMenu from './ArtifactMenu.vue';
import { useEventBus } from 'src/utils/eventBus';


const { on, off, emit: eventBusEmit, EVENTS } = useEventBus();

const isMenuOpen = ref(false);
const cardRef = ref(null);

const emit = defineEmits(['edit', 'delete', 'moveToSources', 'shareArtifact']);
const props = defineProps({
    id: {
        type: [String, Number],
        required: true
    },
    title: {
        type: String,
        default: 'Untitled Artifact'
    },
    timestamp: {
        type: Date,
        default: () => new Date(),
    },
    color: {
        type: String,

    },
    icon: {
        type: String,
        default: "star06-icon"
    },
    type: {
        type: String,
        default: "summary",
        validator: (value) => ['summary', 'report'].includes(value),
    },
    selected: {
        type: Boolean,
        default: false,
    },
    collapsed: {
        type: Boolean,
        default: false,
    },
    userRole: {
        type: String,
        required: true
    },
    owner: {
        type: String,
        required: true
    },
    failed: {
        type: Boolean,
        default: false
    }
});

const handleMenuAction = (action) => {
    emit(action);
    closeMenu();
};
const toggleMenu = () => {
    const newMenuState = !isMenuOpen.value;
    if (newMenuState) {
        eventBusEmit(EVENTS.ARTIFACT_MENU_OPEN || 'ARTIFACT_MENU_OPEN', props.id);
    }
    isMenuOpen.value = newMenuState;
};

const closeMenu = () => {
    isMenuOpen.value = false;
};

// Listen for other artifact menus opening and close this one if it's not the active one
const handleMenuOpened = (openedId) => {
    if (props.id !== openedId) {
        closeMenu();
    }
};

const formatTimeAgo = (date) => {
    const now = new Date();
    const seconds = Math.floor((now - date) / 1000);
    let interval = seconds / 31536000;
    if (interval > 1) {
        const years = Math.floor(interval);
        return `${years} year${years > 1 ? 's' : ''} ago`;
    }
    interval = seconds / 2592000;
    if (interval > 1) {
        const months = Math.floor(interval);
        return `${months} month${months > 1 ? 's' : ''} ago`;
    }
    interval = seconds / 86400;
    if (interval > 1) {
        const days = Math.floor(interval);
        return `${days} day${days > 1 ? 's' : ''} ago`;
    }
    interval = seconds / 3600;
    if (interval > 1) {
        const hours = Math.floor(interval);
        return `${hours} hour${hours > 1 ? 's' : ''} ago`;
    }
    interval = seconds / 60;
    if (interval > 1) {
        const minutes = Math.floor(interval);
        return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
    }
    return `${Math.floor(seconds)} second${seconds > 1 ? 's' : ''} ago`;
};

const formattedTimestamp = computed(() => {
    return formatTimeAgo(props.timestamp);
});


const iconName = computed(() => {
    if (props.failed) {
        return 'alert-triangle-icon';
    }
    return props.icon;
});

const iconClasses = computed(() => {
    if (props.failed) {
        return 'tw-text-text-secondary';
    }
    return 'tw-text-white';
});

const cardClasses = computed(() => [
    'tw-flex',
    'tw-items-center',
    'tw-rounded-lg',
    'tw-transition-colors',
    'tw-border',
    // Adjust layout based on collapsed state
    props.collapsed ? 'tw-p-0' : 'tw-p-2 tw-gap-3',
    // Failed state or normal states
    props.failed
        ? 'tw-border-border-error-subtle tw-cursor-not-allowed'
        : 'tw-bg-transparent tw-border-transparent hover:tw-bg-background-secondary tw-cursor-pointer',
]);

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

onMounted(() => {
    on(EVENTS.ARTIFACT_MENU_OPEN || 'ARTIFACT_MENU_OPEN', handleMenuOpened);
});

onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
    off(EVENTS.ARTIFACT_MENU_OPEN || 'ARTIFACT_MENU_OPEN', handleMenuOpened);
});
</script>