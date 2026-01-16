<template>
    <div
        class="tw-bg-background-primary-alt tw-border tw-border-border-secondary tw-rounded-[9px] tw-px-2 tw-py-1 tw-flex tw-items-center tw-pr-4">
        <!-- Icon Wrapper -->
        <div class="tw-p-1.5 tw-rounded-full tw-border tw-border-background-primary-alt tw-flex tw-items-center tw-justify-center"
            :class="iconBgColor">
            <Icon :name="icon" size="12" :class="iconColor" />
        </div>

        <!-- Text Content -->
        <span class="tw-text-text-secondary tw-font-medium tw-text-md tw-leading-6">
            {{ text }}
        </span>

        <!-- Clear Button -->
        <button v-if="clearable" @click="$emit('deleteTag')"
            class="tw-ml-2 tw-p-0.5 tw-rounded-full hover:tw-bg-background-secondary tw-transition-colors tw-flex tw-items-center tw-justify-center"
            type="button">
            <Icon name="x-close-icon" size="12" class="tw-text-text-tertiary hover:tw-text-text-secondary" />
        </button>
    </div>
</template>

<script setup>
import Icon from 'src/components/icons/Icon.vue';

defineProps({
    text: {
        type: String,
        required: true,
    },
    icon: {
        type: String,
        required: true,
    },
    iconBgColor: {
        type: String,
        default: 'tw-bg-transparent', // Default from the "Summarize meeting" example
    },
    iconColor: {
        type: String,
        default: 'tw-text-purple-700', // Default from the "Summarize meeting" example
    },
    clearable: {
        type: Boolean,
        default: false,
    },
});

defineEmits(['deleteTag']);
</script>