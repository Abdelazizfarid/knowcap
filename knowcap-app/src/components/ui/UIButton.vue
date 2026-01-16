<template>
    <button :class="buttonClasses" :disabled="disabled || loading" v-bind="$attrs">
        <template v-if="loading">
            <div class="tw-relative tw-w-5 tw-h-5">
                <div class="tw-w-full tw-h-full tw-rounded-full tw-border-2 tw-opacity-30" :class="loadingSpinnerColor">
                </div>
                <div class="tw-absolute tw-top-0 tw-left-0 tw-w-full tw-h-full tw-rounded-full tw-border-t-2 tw-border-l-2 tw-animate-spin"
                    :class="loadingSpinnerColor"></div>
            </div>
            <span v-if="!iconOnly" :class="textClasses">
                Submitting...
            </span>
        </template>
        <template v-else>
            <Icon v-if="iconLeft || iconOnly" :name="iconLeft || 'placeholder-icon'" :size="iconSize" />
            <span v-if="hasSlotContent && !iconOnly" :class="textClasses">
                <slot></slot>
            </span>
            <Icon v-if="iconRight && !iconOnly" :name="iconRight" :size="iconSize" />
        </template>
    </button>
</template>

<script setup>
import { computed, useSlots } from 'vue';
import Icon from 'src/components/icons/Icon.vue';

const props = defineProps({
    dense: {
        type: Boolean,
        default: false
    },
    hierarchy: {
        type: String,
        default: 'primary',
        validator: (value) => ['primary', 'secondary', 'tertiary', 'link', 'link-gray', 'monochrome'].includes(value),
    },
    size: {
        type: String,
        default: 'md',
        validator: (value) => ['sm', 'md', 'lg', 'xl'].includes(value),
    },
    destructive: {
        type: Boolean,
        default: false,
    },
    disabled: {
        type: Boolean,
        default: false,
    },
    loading: {
        type: Boolean,
        default: false,
    },
    iconLeft: {
        type: String,
        default: null,
    },
    iconRight: {
        type: String,
        default: null,
    },
    iconOnly: {
        type: Boolean,
        default: false,
    },
});

const slots = useSlots();
const hasSlotContent = computed(() => !!slots.default);

const baseClasses = [
    'tw-inline-flex',
    'tw-items-center',
    'tw-justify-center',
    'tw-font-semibold',
    'tw-transition-all',
    'tw-duration-200',
    'tw-ease-in-out',
];

const sizeClasses = computed(() => {
    switch (props.size) {
        case 'sm':
            return {
                button: props.iconOnly ? 'tw-p-2' : props.dense ? 'tw-p-0' : 'tw-py-2 tw-px-3.5',
                text: 'tw-text-sm',
                icon: 20,
                gap: 'tw-gap-1'
            };
        case 'lg':
            return {
                button: props.iconOnly ? 'tw-p-2.5' : 'tw-py-2.5 tw-px-4',
                text: 'tw-text-md',
                icon: 20,
                gap: 'tw-gap-1.5'
            };
        case 'xl':
            return {
                button: props.iconOnly ? 'tw-p-3' : 'tw-py-3 tw-px-[18px]',
                text: 'tw-text-md',
                icon: 20,
                gap: 'tw-gap-1.5'
            };
        default: // md
            return {
                button: props.iconOnly ? 'tw-p-2.5' : 'tw-py-2.5 tw-px-3.5',
                text: 'tw-text-sm',
                icon: 20,
                gap: 'tw-gap-1'
            };
    }
});

const hierarchyClasses = computed(() => {
    const styles = {
        // SWAPPED: Now contains the original 'primary' styles
        monochrome: {
            loading: ['tw-bg-background-brand-solid-hover', 'tw-text-text-white', 'tw-shadow-xs-skeuomorphic', 'tw-cursor-wait'],
            disabled: ['tw-bg-background-disabled', 'tw-text-text-disabled', 'tw-shadow-xs', 'tw-border', 'tw-border-[var(--colors-border-border-disabledsubtle)]', 'tw-cursor-not-allowed'],
            default: ['tw-bg-background-brand-solid', 'tw-text-text-white', 'tw-shadow-xs-skeuomorphic', 'hover:tw-bg-background-brand-solid-hover', 'focus:tw-shadow-focus-ring-shadow-xs-skeuomorphic', 'focus:tw-outline-none'],
            destructive: {
                loading: ['tw-bg-background-error-solid', 'tw-text-text-white', 'tw-shadow-xs', 'tw-cursor-wait'],
                default: ['tw-bg-background-error-solid', 'tw-text-text-white', 'tw-shadow-xs', 'hover:tw-bg-background-error-solid-hover', 'focus:tw-shadow-focus-ring-error', 'focus:tw-outline-none'],
            }
        },
        primary: {
            loading: ['tw-bg-background-brand-solid-hover', 'tw-text-text-white', 'tw-shadow-xs-skeuomorphic', 'tw-cursor-wait'],
            disabled: ['tw-bg-background-disabled', 'tw-text-text-disabled', 'tw-shadow-xs', 'tw-border', 'tw-border-[var(--colors-border-border-disabledsubtle)]', 'tw-cursor-not-allowed'],
            default: ['tw-bg-[var(--colors-foreground-fg-primary-900)]', 'tw-text-background-primary', 'tw-shadow-xs-skeuomorphic', 'hover:tw-bg-[var(--colors-foreground-fg-secondary-hover)]', 'hover:tw-text-background-primary', 'focus:tw-outline-none', 'tw-z-[99]'],
            destructive: {
                loading: ['tw-bg-background-error-solid', 'tw-text-text-white', 'tw-shadow-xs', 'tw-cursor-wait'],
                default: ['tw-bg-background-error-solid', 'tw-text-text-white', 'tw-shadow-xs', 'hover:tw-bg-background-error-solid-hover', 'focus:tw-shadow-focus-ring-error', 'focus:tw-outline-none'],
            }
        },
        secondary: {
            loading: ['tw-bg-background-primary-hover', 'tw-border', 'tw-border-border-primary', 'tw-text-text-secondary', 'tw-shadow-xs-skeuomorphic', 'tw-cursor-wait'],
            disabled: ['tw-bg-background-primary', 'tw-border', 'tw-border-[var(--colors-border-border-disabledsubtle)]', 'tw-text-text-disabled', 'tw-shadow-xs', 'tw-cursor-not-allowed'],
            default: ['tw-bg-background-primary', 'tw-border', 'tw-border-border-primary', 'tw-text-text-secondary', 'tw-shadow-xs-skeuomorphic', 'hover:tw-bg-background-primary-hover', 'hover:tw-text-text-secondary-hover', 'focus:tw-outline-none'],
            destructive: {
                loading: ['tw-bg-background-error-primary', 'tw-border', 'tw-border-[var(--colors-border-border-errorsubtle)]', 'tw-text-text-error-primary', 'tw-shadow-xs', 'tw-cursor-wait'],
                default: ['tw-bg-background-primary', 'tw-border', 'tw-border-[var(--colors-border-border-errorsubtle)]', 'tw-text-text-error-primary', 'tw-shadow-xs', 'hover:tw-bg-background-error-primary', 'hover:tw-text-text-error-primary-hover', 'focus:tw-shadow-focus-ring-error', 'focus:tw-outline-none'],
            }
        },
        tertiary: {
            loading: ['tw-bg-background-primary-hover', 'tw-text-text-tertiary', 'tw-cursor-wait'],
            disabled: ['tw-text-text-disabled', 'tw-cursor-not-allowed', 'tw-bg-transparent'],
            default: ['tw-bg-transparent', 'tw-text-text-tertiary', 'hover:tw-bg-background-primary-hover', 'hover:tw-text-text-tertiary-hover', 'focus:tw-bg-background-primary', 'focus:tw-shadow-focus-ring', 'focus:tw-outline-none'],
            destructive: {
                loading: ['tw-bg-background-error-primary', 'tw-text-text-error-primary', 'tw-cursor-wait'],
                default: ['tw-bg-transparent', 'tw-text-text-error-primary', 'hover:tw-bg-background-error-primary', 'hover:tw-text-text-error-primary-hover', 'focus:tw-bg-background-primary', 'focus:tw-shadow-focus-ring-error', 'focus:tw-outline-none'],
            }
        },
        link: {
            loading: ['tw-text-text-brand-secondary', 'tw-cursor-wait'],
            disabled: ['tw-text-text-disabled', 'tw-cursor-not-allowed'],
            default: ['tw-text-text-brand-secondary', 'hover:tw-text-text-brand-secondary-hover', 'hover:tw-underline', 'focus:tw-rounded-xs', 'focus:tw-shadow-focus-ring', 'focus:tw-outline-none'],
            destructive: {
                loading: ['tw-text-text-error-primary', 'tw-cursor-wait'],
                default: ['tw-text-text-error-primary', 'hover:tw-text-text-error-primary-hover', 'hover:tw-underline', 'focus:tw-rounded-xs', 'focus:tw-shadow-focus-ring-error', 'focus:tw-outline-none'],
            }
        },
        'link-gray': {
            loading: ['tw-text-text-tertiary', 'tw-cursor-wait'],
            disabled: ['tw-text-text-disabled', 'tw-cursor-not-allowed'],
            default: ['tw-text-text-tertiary', 'hover:tw-text-text-tertiary-hover', 'hover:tw-underline', 'focus:tw-rounded-xs', 'focus:tw-shadow-focus-ring', 'focus:tw-outline-none'],
        }
    };

    const hierarchyStyle = styles[props.hierarchy];
    const isDestructive = props.destructive && hierarchyStyle.destructive;

    if (props.loading) {
        return isDestructive ? hierarchyStyle.destructive.loading : hierarchyStyle.loading;
    }
    if (props.disabled) {
        return hierarchyStyle.disabled;
    }
    return isDestructive ? hierarchyStyle.destructive.default : hierarchyStyle.default;
});

const loadingSpinnerColor = computed(() => {
    if (props.destructive) {
        if (props.hierarchy === 'primary') return 'tw-border-error-300';
        if (['secondary', 'tertiary', 'link'].includes(props.hierarchy)) return 'tw-border-error-500';
    }
    if (props.hierarchy === 'primary') return 'tw-border-brand-300';
    if (props.hierarchy === 'link') return 'tw-border-brand-500';
    return 'tw-border-text-quaternary';
});

const buttonClasses = computed(() => [
    ...baseClasses,
    sizeClasses.value.button,
    sizeClasses.value.gap,
    ...hierarchyClasses.value,
    props.hierarchy.includes('link') ? '' : 'tw-rounded-lg',
]);

const textClasses = computed(() => [
    sizeClasses.value.text,
]);

const iconSize = computed(() => sizeClasses.value.icon);

</script>