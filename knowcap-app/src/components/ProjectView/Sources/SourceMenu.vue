<template>
    <div
        class="tw-absolute tw-z-10 tw-mt-1 tw-w-[200px] tw-bg-background-primary tw-rounded-md tw-shadow-lg tw-border tw-border-border-secondary-alt tw-p-1">
        <div @click.stop="$emit('view')" v-if="!hideView"
            class="tw-px-2.5 tw-py-2 tw-rounded-md tw-cursor-pointer tw-flex tw-items-center tw-gap-2 hover:tw-bg-background-secondary">
            <Icon name="eye-icon" size="16" class="tw-text-text-secondary" />
            <span class="tw-text-text-secondary tw-text-sm tw-font-semibold">View source</span>
        </div>
        <div @click.stop="$emit('edit')" v-if="owner === user.uid || userRole === 'owner'"
            class="tw-px-2.5 tw-py-2 tw-rounded-md tw-cursor-pointer tw-flex tw-items-center tw-gap-2 hover:tw-bg-background-secondary">
            <Icon name="edit01-icon" size="16" class="tw-text-text-secondary" />
            <span class="tw-text-text-secondary tw-text-sm tw-font-semibold">Edit</span>
        </div>
        <div class="tw-my-1 tw-h-px tw-bg-border-secondary" v-if="owner === user.uid || userRole === 'owner'"></div>
        <div @click.stop="$emit('delete')" v-if="owner === user.uid || userRole === 'owner'"
            class="tw-px-2.5 tw-py-2 tw-rounded-md tw-cursor-pointer tw-flex tw-items-center tw-gap-2 hover:tw-bg-background-error-primary">
            <Icon name="trash03-icon" size="16" class="tw-text-text-error-primary" />
            <span class="tw-text-text-error-primary tw-text-sm tw-font-semibold">Delete source</span>
        </div>
    </div>
</template>

<script setup>
import { storeToRefs } from 'pinia';
import Icon from 'src/components/icons/Icon.vue';
import { useAuthStore } from 'src/stores/auth';

defineEmits(['view', 'edit', 'delete']);
const {user} = storeToRefs(useAuthStore())
defineProps({
    hideView: {
        type: Boolean,
        default: false
    },
    userRole: {
        type: String,
        default: 'chat-only'
    },
    owner:{
        type:String,
        required:true
    }
})
</script>