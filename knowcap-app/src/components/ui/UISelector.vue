<template>
    <div
        class="tw-flex tw-rounded-lg tw-border tw-border-border-primary tw-shadow-xs-skeuomorphic tw-overflow-hidden">
        <button @click="setView('grid')" :class="buttonClasses('grid')"
            class="tw-border-r tw-border-border-primary">
            <Icon name="grid01-icon" size="20" color="var(--colors-text-text-primary-900)"/>
        </button>
        <button @click="setView('list')" :class="buttonClasses('list')">
            <Icon name="list-icon" size="20" color="var(--colors-text-text-primary-900)"/>
        </button>
    </div>
</template>

<script setup>
import { computed } from 'vue';
import Icon from 'src/components/icons/Icon.vue';

const props = defineProps({
    modelValue: {
        type: String,
        default: 'grid',
        validator: (value) => ['grid', 'list'].includes(value),
    },
});

const emit = defineEmits(['update:modelValue']);

const setView = (view) => {
    emit('update:modelValue', view);
};

const buttonClasses = computed(() => (view) => [
    'tw-p-2 tw-px-3 tw-flex tw-items-center tw-justify-center tw-min-h-[40px] tw-transition-colors',
    props.modelValue === view
        ? 'tw-bg-background-active'
        : 'tw-bg-background-primary hover:tw-bg-background-secondary',
]);
</script>
