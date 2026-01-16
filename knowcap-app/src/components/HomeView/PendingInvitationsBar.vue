<template>
    <div v-if="invitations.length > 0"
        class="tw-mx-4 sm:tw-mx-6 tw-mb-6 tw-bg-gradient-to-r tw-from-blue-500/10 tw-to-purple-500/10 tw-border tw-border-blue-500/20 tw-rounded-lg tw-p-3 sm:tw-p-4 xl:tw-mx-8 xl:tw-p-6 xl:tw-rounded-xl">
        <div
            class="tw-flex tw-flex-col sm:tw-flex-row tw-items-start sm:tw-items-center tw-justify-between tw-gap-3 sm:tw-gap-0">
            <div class="tw-flex tw-items-center tw-gap-3 tw-flex-1">
                <div class="tw-flex-shrink-0">
                    <div
                        class="tw-w-8 tw-h-8 sm:tw-w-10 sm:tw-h-10 tw-bg-blue-500/20 tw-rounded-full tw-flex tw-items-center tw-justify-center xl:tw-w-12 xl:tw-h-12">
                        <Icon name="users01-icon" size="16"
                            class="tw-text-blue-400 sm:tw-text-blue-400 xl:tw-text-blue-300" />
                    </div>
                </div>
                <div class="tw-flex-1 tw-min-w-0">
                    <h3 class="tw-text-text-primary tw-font-medium tw-text-xs sm:tw-text-sm xl:tw-text-base">
                        {{ invitations.length === 1 ? '1 pending invitation' : `${invitations.length} pending
                        invitations` }}
                    </h3>
                    <p class="tw-text-text-tertiary tw-text-xs xl:tw-text-sm tw-truncate sm:tw-whitespace-normal">
                        {{ invitations.length === 1
                            ? `You have been invited to join "${invitations[0].projectName || 'a project'}"`
                            : 'You have been invited to join multiple projects' }}
                    </p>
                </div>
            </div>
            <div class="tw-flex tw-items-center tw-gap-2 sm:tw-gap-3 tw-w-full sm:tw-w-auto tw-justify-end">
                <UIButton v-if="invitations.length === 1" @click="handleQuickAccept(invitations[0])"
                    :disabled="isAccepting === invitations[0].id" hierarchy="secondary" size="sm"
                    class="sm:tw-size-sm xl:tw-size-base"
                    :icon-left="isAccepting === invitations[0].id ? null : 'check-icon'">
                    <div v-if="isAccepting === invitations[0].id"
                        class="tw-w-3 tw-h-3 tw-border-2 tw-border-white/30 tw-border-t-white tw-rounded-full tw-animate-spin tw-mr-1 sm:tw-mr-2">
                    </div>
                    Accept
                </UIButton>
                <UIButton @click="$emit('view-invitations')" hierarchy="primary" size="sm"
                    class="sm:tw-size-sm xl:tw-size-base">
                    {{ invitations.length === 1 ? 'View' : 'View All' }}
                </UIButton>

            </div>
        </div>
    </div>
</template>

<script setup>
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';

defineProps({
    invitations: {
        type: Array,
        default: () => []
    },
    isAccepting: {
        type: String,
        default: null
    }
});

const emit = defineEmits(['view-invitations', 'dismiss', 'quick-accept']);

const handleQuickAccept = (invitation) => {
    emit('quick-accept', invitation);
};
</script>