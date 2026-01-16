<template>
    <div :class="cardClasses" @mouseenter="isHovered = true" @mouseleave="isHovered = false" ref="cardRef">
        <div class="tw-flex tw-items-start tw-gap-3 tw-flex-1 tw-cursor-pointer tw-min-w-0" @click="handleContentClick">
            <div class="tw-w-6 tw-h-6 tw-flex tw-items-center tw-justify-center tw-transition-all tw-flex-shrink-0">
               
                <FileTypeIcon v-if="!isHovered || displayMode === 'iconOnly'" :type="file.type" />
            
                <div v-else class="tw-p-1 tw-rounded-md" @click.stop="toggleMenu">
                    <Icon name="dots-vertical-icon" size="20" class="tw-text-text-secondary" />
                </div>
            </div>
            
            <template v-if="displayMode === 'full'">
                <div class="tw-flex-1 tw-flex tw-flex-col tw-gap-2 tw-min-w-0">
                    <div class="tw-min-w-0">
                        <div class="tw-flex tw-items-center tw-gap-2 tw-min-w-0">
                            <h3
                                class="tw-text-text-secondary tw-font-medium tw-text-sm tw-truncate tw-flex-1 tw-min-w-0">
                                {{ file.title }}</h3>
                            <span v-if="file.status === 'analyzing'"
                                class="tw-bg-amber-100 tw-text-amber-800 dark:tw-bg-amber-900/30 dark:tw-text-amber-300 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-amber-200 dark:tw-border-amber-800 tw-flex-shrink-0">
                                Analyzing
                            </span>
                        </div>
                        <div class="tw-flex tw-items-center tw-gap-3 tw-text-sm tw-text-text-tertiary tw-mt-1">
                            <span class="tw-whitespace-nowrap">{{ file.timestamp }}</span>
                            <div class="tw-h-3 tw-border-l tw-border-border-secondary tw-flex-shrink-0"></div>
                            <div
                                class="tw-w-5 tw-h-5 tw-rounded-full tw-bg-gray-100 dark:tw-bg-gray-700 tw-flex tw-items-center tw-justify-center tw-border tw-border-gray-200 dark:tw-border-gray-600 tw-flex-shrink-0">
                                <span class="tw-text-xs tw-font-semibold tw-text-gray-600 dark:tw-text-gray-300">{{
                                    authorInitials }}</span>
                                <q-tooltip ref="authorTooltip"
                                    class="tw-bg-background-secondary tw-text-text-primary tw-text-sm tw-px-3 tw-py-2 tw-rounded-md tw-shadow-lg">
                                    By: {{ author }}
                                </q-tooltip>
                            </div>
                            <template v-if="file.privacy === 'private'">
                                <div class="tw-h-3 tw-border-l tw-border-border-secondary tw-flex-shrink-0"></div>
                                <Icon name="lock01-icon" size="16" class="tw-flex-shrink-0" />
                            </template>
                        </div>
                    </div>
                    <div class="tw-flex-1 tw-flex tw-flex-col tw-gap-2 tw-min-w-0">
                        <div ref="tagsContainer"
                            class="tw-flex tw-items-center tw-gap-2 tw-flex-wrap tw-overflow-hidden">
                            <span v-for="(tag, index) in visibleTags" :key="index"
                                class="tw-bg-background-secondary tw-text-text-tertiary tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-border-secondary tw-whitespace-nowrap">
                                {{ tag }}
                            </span>
                            <span v-if="remainingTagsCount > 0"
                                class="tw-bg-background-secondary tw-text-text-tertiary tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-border-secondary tw-whitespace-nowrap tw-flex-shrink-0">
                                +{{ remainingTagsCount }}
                            </span>
                            <q-tooltip ref="tagsTooltip" v-if="remainingTagsCount > 0"
                                class="tw-bg-background-secondary tw-text-text-primary tw-text-sm tw-px-3 tw-py-2 tw-rounded-md tw-shadow-lg tw-max-w-xs">
                                {{ hiddenTagsTooltip }}
                            </q-tooltip>
                        </div>
                    </div>
                </div>
            </template>
        </div>

        <template v-if="displayMode === 'full'">
            <div class="tw-p-0.5 tw-flex-shrink-0" @click.stop>
                <UICheckbox :model-value="selected" @update:modelValue="handleCheckboxChange" />
            </div>
        </template>

        <SourceCardMenu v-if="isMenuOpen" @view="handleMenuAction('view')" @edit="handleMenuAction('edit')"
            @delete="handleMenuAction('delete')" class="tw-absolute tw-top-10 tw-left-4" :user-role="userRole" :owner="file.metadata.createdBy"/>
    </div>
</template>

<script setup>
import { computed, ref, onUnmounted, onMounted, watch, nextTick } from 'vue';
import FileTypeIcon from 'src/components/icons/FileTypeIcon.vue';
import UICheckbox from 'src/components/ui/UICheckbox.vue';
import Icon from 'src/components/icons/Icon.vue';
import SourceCardMenu from './SourceMenu.vue';
import { useEventBus } from 'src/utils/eventBus';

const props = defineProps({
    file: {
        type: Object,
        required: true
    },
    author: {
        type: String,
        default: ''
    },
    selected: {
        type: Boolean,
        default: false,
    },
    displayMode: {
        type: String,
        default: 'full',
    },
    userRole: {
        type: String,
        default: 'chat-only'
    },
    owner: {
        type: Object,
        default: () => ({})
    }
});

const emit = defineEmits(['update:selected', 'view', 'edit', 'delete']);
const { on, off, emit: eventBusEmit, EVENTS } = useEventBus();

const handleMenuAction = (action) => {
    emit(action);
    closeMenu();
};

const isHovered = ref(false);
const isMenuOpen = ref(false);
const cardRef = ref(null);
const tagsContainer = ref(null);
const visibleTagsCount = ref(0);
const authorTooltip = ref(null);
const tagsTooltip = ref(null);

let scrollParent = null;
let resizeHandler = null;
let resizeObserver = null;

const hideTooltips = () => {
    if (authorTooltip.value) {
        authorTooltip.value.hide();
    }
    if (tagsTooltip.value) {
        tagsTooltip.value.hide();
    }
};

// Handle content area clicks (everything except checkbox)
const handleContentClick = () => {
    if (props.displayMode === 'full') {
        emit('update:selected', !props.selected);
    }
};

// Handle checkbox changes
const handleCheckboxChange = (newValue) => {
    emit('update:selected', newValue);
};

const toggleMenu = () => {
    const newMenuState = !isMenuOpen.value;
    if (newMenuState) {
        // Announce that this menu is opening
        eventBusEmit(EVENTS.SOURCE_MENU_OPEN, props.file.id);
    }
    isMenuOpen.value = newMenuState;
};

const closeMenu = () => {
    isMenuOpen.value = false;
};

// Listen for other menus opening and close this one if it's not the active one
const handleMenuOpened = (openedId) => {
    if (props.file.id !== openedId) {
        closeMenu();
    }
};

const authorInitials = computed(() => {
    const firstname = props.author.split(' ')[0] || 'Unknown';
    const lastname = props.author.split(' ')[1] || 'User';
    return `${firstname?.charAt(0)}${lastname?.charAt(0)}`.toUpperCase();
});

const visibleTags = computed(() => {
    if (!props.file.tags) return [];
    return props.file.tags.slice(0, visibleTagsCount.value);
});

const remainingTagsCount = computed(() => {
    if (!props.file.tags) return 0;
    return Math.max(0, props.file.tags.length - visibleTagsCount.value);
});

const hiddenTags = computed(() => {
    if (!props.file.tags || !remainingTagsCount.value) return [];
    return props.file.tags.slice(visibleTagsCount.value);
});

const hiddenTagsTooltip = computed(() => {
    return hiddenTags.value.join(', ');
});

const cardClasses = computed(() => [
    'tw-relative',
    'tw-p-3',
    'tw-flex',
    'tw-items-start',
    'tw-gap-3',
    'tw-rounded-lg',
    'tw-transition-colors',
    'tw-border',
    'tw-min-w-0', // Important for truncation to work
    props.selected && props.displayMode === 'full'
        ? 'tw-border-border-brand'
        : 'tw-border-transparent hover:tw-bg-background-secondary',
]);

const calculateVisibleTags = () => {
    if (!tagsContainer.value || !props.file.tags || props.file.tags.length === 0) {
        visibleTagsCount.value = props.file.tags?.length || 0;
        return;
    }

    // Use a timeout to ensure the DOM is fully rendered
    setTimeout(() => {
        const container = tagsContainer.value;
        if (!container) return;

        const containerWidth = container.clientWidth;
        if (containerWidth === 0) {
            // Container not yet rendered, try again later
            setTimeout(calculateVisibleTags, 50);
            return;
        }

        let totalWidth = 0;
        let count = 0;
        const gap = 8; // 0.5rem * 16px
        const plusTagMinWidth = 50; // Minimum width for "+N" tag

        // Calculate the width of each tag
        for (let i = 0; i < props.file.tags.length; i++) {
            const tag = props.file.tags[i];

            // Create a temporary element to measure the exact width
            const temp = document.createElement('span');
            temp.className = 'tw-bg-background-secondary tw-text-text-tertiary tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-border-secondary tw-whitespace-nowrap';
            temp.style.visibility = 'hidden';
            temp.style.position = 'absolute';
            temp.style.zIndex = '-1';
            temp.textContent = tag;

            document.body.appendChild(temp);
            const tagWidth = temp.offsetWidth;
            document.body.removeChild(temp);

            const widthWithGap = totalWidth + tagWidth + (count > 0 ? gap : 0);

            // Check if we need space for the "+N" indicator
            const remainingTags = props.file.tags.length - (count + 1);
            if (remainingTags > 0) {
                const withPlusIndicator = widthWithGap + gap + plusTagMinWidth;
                if (withPlusIndicator > containerWidth) {
                    break;
                }
            }

            // Check if this tag alone would overflow
            if (widthWithGap > containerWidth) {
                break;
            }

            totalWidth = widthWithGap;
            count++;
        }

        // Ensure we show at least one tag if there are tags
        visibleTagsCount.value = Math.max(count, props.file.tags.length > 0 ? 1 : 0);
    }, 0);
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

watch(() => props.file.tags, () => {
    if (props.displayMode === 'full') {
        calculateVisibleTags();
    }
}, { immediate: true });

// Also watch for display mode changes
watch(() => props.displayMode, () => {
    if (props.displayMode === 'full') {
        nextTick(() => calculateVisibleTags());
    }
});

onMounted(() => {
    on(EVENTS.SOURCE_MENU_OPEN, handleMenuOpened);

    if (props.displayMode === 'full') {
        nextTick(() => calculateVisibleTags());
    }

    // Recalculate on window resize
    resizeHandler = () => {
        if (props.displayMode === 'full') {
            calculateVisibleTags();
        }
    };
    window.addEventListener('resize', resizeHandler);

    // Use ResizeObserver to detect container size changes (e.g., from splitpane resizing)
    nextTick(() => {
        if (tagsContainer.value && props.displayMode === 'full') {
            resizeObserver = new ResizeObserver(() => {
                calculateVisibleTags();
            });
            resizeObserver.observe(tagsContainer.value);
        }
    });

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
            scrollParent.addEventListener('scroll', hideTooltips, true);
        } else {
            window.addEventListener('scroll', hideTooltips, true);
        }
    });
});

onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
    off(EVENTS.SOURCE_MENU_OPEN, handleMenuOpened);
    if (resizeHandler) {
        window.removeEventListener('resize', resizeHandler);
    }

    // Clean up ResizeObserver
    if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
    }

    // Clean up scroll listener
    if (scrollParent) {
        scrollParent.removeEventListener('scroll', hideTooltips, true);
    } else {
        window.removeEventListener('scroll', hideTooltips, true);
    }
});

</script>