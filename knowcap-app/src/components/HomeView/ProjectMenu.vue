<template>
    <div
        class="tw-absolute tw-z-10 tw-mt-1 tw-w-[200px] tw-bg-background-primary tw-rounded-md tw-shadow-lg tw-border tw-border-border-secondary-alt tw-p-1">
        <div @click.stop="$emit('edit')"
            class="tw-px-2.5 tw-py-2 tw-rounded-md tw-cursor-pointer tw-flex tw-items-center tw-gap-2 hover:tw-bg-background-secondary">
            <Icon name="edit01-icon" size="16" class="tw-text-text-secondary" />
            <span class="tw-text-text-secondary tw-text-sm tw-font-semibold">Edit</span>
        </div>
        <div class="tw-my-1 tw-h-px tw-bg-border-secondary"></div>
        <div @click.stop="$emit('delete')"
            class="tw-px-2.5 tw-py-2 tw-rounded-md tw-cursor-pointer tw-flex tw-items-center tw-gap-2 hover:tw-bg-background-error-primary">
            <Icon name="trash03-icon" size="16" class="tw-text-text-error-primary" />
            <span class="tw-text-text-error-primary tw-text-sm tw-font-semibold">Delete Project</span>
        </div>
    </div>
</template>

<script setup>
import Icon from 'src/components/icons/Icon.vue';

defineEmits(['edit', 'delete']);

</script>