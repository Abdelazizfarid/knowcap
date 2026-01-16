<template>
    <div class="tw-w-full tw-bg-background-tertiary tw-rounded-full tw-h-2">
        <div class="tw-bg-background-brand-solid tw-h-2 tw-rounded-full" :style="{ width: `${progressPercentage}%` }">
        </div>
    </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
    value: {
        type: Number,
        required: true,
        default: 0,
    },
    max: {
        type: Number,
        required: true,
        default: 100,
    },
});

const progressPercentage = computed(() => {
    if (props.max === 0) return 0;
    return (props.value / props.max) * 100;
});
</script>