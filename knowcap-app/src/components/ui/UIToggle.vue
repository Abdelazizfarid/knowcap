<template>
    <label :class="containerClasses">
        <!-- The hidden checkbox that holds the state -->
        <input type="checkbox" :checked="modelValue" @change="$emit('update:modelValue', $event.target.checked)"
            :disabled="disabled" class="tw-sr-only" />

        <!-- The visual toggle switch -->
        <div :class="toggleWrapperClasses">
            <div v-if="slim" class="tw-absolute tw-inset-0 tw-rounded-full" :class="slimBorderClass"></div>
            <div :class="toggleButtonClasses"></div>
        </div>

        <!-- Optional Text and Subtext -->
        <div v-if="text || subtext" class="tw-flex-1">
            <p v-if="text" class="tw-text-text-secondary tw-text-sm tw-font-medium">
                {{ text }}
            </p>
            <p v-if="subtext" class="tw-text-text-tertiary tw-text-sm">
                {{ subtext }}
            </p>
        </div>
    </label>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
    modelValue: {
        type: Boolean,
        default: false,
    },
    size: {
        type: String,
        default: 'sm',
        validator: (value) => ['sm', 'md'].includes(value),
    },
    slim: {
        type: Boolean,
        default: false,
    },
    disabled: {
        type: Boolean,
        default: false,
    },
    text: {
        type: String,
        default: null,
    },
    subtext: {
        type: String,
        default: null,
    },
});

defineEmits(['update:modelValue']);

const containerClasses = computed(() => [
    'tw-inline-flex',
    'tw-items-start',
    'tw-gap-2',
    props.disabled ? 'tw-cursor-not-allowed' : 'tw-cursor-pointer',
]);

const sizeClasses = computed(() => {
    if (props.slim) {
        return { // Slim variant is only defined for sm size in the spec
            wrapper: 'tw-w-8 tw-h-4', // 32px x 16px
            button: 'tw-w-4 tw-h-4',   // 16px x 16px
            translate: 'tw-translate-x-4', // Translate 16px
        };
    }
    if (props.size === 'md') {
        return {
            wrapper: 'tw-w-11 tw-h-6',
            button: 'tw-w-5 tw-h-5',
            translate: 'tw-translate-x-5',
        };
    }
    // sm is default
    return {
        wrapper: 'tw-w-9 tw-h-5',
        button: 'tw-w-4 tw-h-4',
        translate: 'tw-translate-x-4',
    };
});

const toggleWrapperClasses = computed(() => [
    'tw-relative',
    'tw-inline-flex',
    'tw-flex-shrink-0',
    'tw-items-center',
    'tw-rounded-full',
    'tw-transition-colors',
    'tw-duration-200',
    'tw-ease-in-out',
    'focus-within:tw-shadow-focus-ring',
    sizeClasses.value.wrapper,
    props.slim ? '' : 'tw-p-0.5', // No padding for slim variant
    props.disabled && !props.modelValue
        ? 'tw-bg-background-disabled'
        : props.modelValue
            ? 'tw-bg-[var(--colors-background-bg-brand-solid)] hover:tw-bg-[var(--colors-background-bg-brand-solid-hover)]'
            : 'tw-bg-background-tertiary',
]);

const slimBorderClass = computed(() => {
    if (!props.slim) return '';
    return props.modelValue ? '' : 'tw-border tw-border-border-secondary';
});

const toggleButtonClasses = computed(() => {
    const classes = [
        'tw-bg-white',
        'tw-rounded-full',
        'tw-transform',
        'tw-transition-transform',
        'tw-duration-200',
        'tw-ease-in-out',
        sizeClasses.value.button,
    ];

    if (props.modelValue) {
        classes.push(sizeClasses.value.translate);
    } else {
        classes.push('tw-translate-x-0');
    }

    if (props.slim) {
        classes.push('tw-border', 'tw-border-[var(--component-colors-components-toggles-toggle-border)]', 'tw-shadow-xs');
    } else {
        classes.push('tw-shadow-sm');
    }

    if (props.disabled) {
        classes.push('tw-bg-gray-200');
    }

    return classes;
});

</script>
