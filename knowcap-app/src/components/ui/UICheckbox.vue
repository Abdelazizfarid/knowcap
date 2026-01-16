<template>
    <label :class="containerClasses">
        <input type="checkbox" :checked="modelValue" @change="$emit('update:modelValue', $event.target.checked)"
            :disabled="disabled" class="tw-sr-only" />
        <div :class="checkboxClasses">
            <svg class="tw-w-3/4 tw-h-3/4 tw-transition-opacity"
                :class="{ 'tw-opacity-0': !modelValue, 'tw-opacity-100': modelValue }" viewBox="0 0 12 12" fill="none"
                xmlns="http://www.w3.org/2000/svg">
                <path d="M10 3L4.5 8.5L2 6" :stroke="checkmarkColor" stroke-width="1.6666" stroke-linecap="round"
                    stroke-linejoin="round" />
            </svg>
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
    disabled: {
        type: Boolean,
        default: false,
    },
});

defineEmits(['update:modelValue']);

const containerClasses = computed(() => [
    'tw-inline-flex',
    'tw-items-center',
    props.disabled ? 'tw-cursor-not-allowed' : 'tw-cursor-pointer',
]);

const sizeClasses = computed(() => {
    if (props.size === 'md') {
        return 'tw-w-5 tw-h-5'; // Placeholder for md size
    }
    // sm is default
    return 'tw-w-4 tw-h-4'; // 16px x 16px
});

const checkboxClasses = computed(() => {
    const base = [
        'tw-flex',
        'tw-items-center',
        'tw-justify-center',
        'tw-rounded-[0.25rem]',
        'tw-transition-colors',
        'tw-border',
    ];

    if (props.disabled) {
        return [
            ...base,
            sizeClasses.value,
            'tw-bg-background-disabled-subtle',
            'tw-border-border-disabled',
        ];
    }

    const stateStyles = props.modelValue
        ? [
            'tw-bg-background-brand-solid',
            'tw-border-background-brand-solid',
        ]
        : [
            'tw-bg-transparent',
            'tw-border-border-primary',
        ];

    return [
        ...base,
        sizeClasses.value,
        ...stateStyles,
    ];
});

const checkmarkColor = computed(() => {
    if (props.disabled && props.modelValue) {
        return '#D5D7DA'; // Corresponds to --colors-foreground-fg-disabledsubtle
    }
    return 'white';
});
</script>