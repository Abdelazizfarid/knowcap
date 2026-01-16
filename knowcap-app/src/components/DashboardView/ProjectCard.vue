<template>
    <div class="tw-group tw-bg-background-primary tw-border tw-border-border-secondary tw-rounded-xl tw-p-6 tw-cursor-pointer tw-transition-all hover:tw-shadow-lg hover:tw-border-border-primary"
        @click="$emit('click')">
        <div class="tw-flex tw-flex-col tw-gap-4">
            <div class="tw-flex tw-items-start tw-justify-between">
                <div class="tw-flex tw-items-center tw-gap-3">
                    <div
                        class="tw-w-10 tw-h-10 tw-bg-gradient-to-br tw-from-blue-500 tw-to-purple-600 tw-rounded-lg tw-flex tw-items-center tw-justify-center">
                        <Icon name="folder-icon" size="20" color="white" />
                    </div>
                    <div class="tw-flex tw-flex-col">
                        <h3
                            class="tw-text-text-primary tw-font-medium tw-text-base tw-leading-6 tw-group-hover:tw-text-brand-600 tw-transition-colors">
                            {{ project.name || 'Untitled Project' }}
                        </h3>
                        <p class="tw-text-text-tertiary tw-text-sm">
                            {{ isOwner ? 'Owner' : 'Member' }}
                        </p>
                    </div>
                </div>

                <div class="tw-opacity-0 group-hover:tw-opacity-100 tw-transition-opacity">
                    <button class="tw-p-1 tw-rounded-md tw-hover:tw-bg-background-secondary tw-transition-colors">
                        <Icon name="dots-vertical-icon" size="16" class="tw-text-text-tertiary" />
                    </button>
                </div>
            </div>

            <div class="tw-flex tw-flex-col tw-gap-3">
                <p class="tw-text-text-secondary tw-text-sm tw-leading-5 tw-line-clamp-2">
                    {{ project.description || 'No description available' }}
                </p>

                <div class="tw-flex tw-items-center tw-justify-between tw-text-sm tw-text-text-tertiary">
                    <span>{{ formatDate(project.metadata?.createdAt) }}</span>
                    <div class="tw-flex tw-items-center tw-gap-1">
                        <Icon name="users01-icon" size="14" />
                        <span>{{ project.members?.length || 0 }} member{{ (project.members?.length || 0) === 1 ? '' :
                            's' }}</span>
                    </div>
                </div>
            </div>

            <div class="tw-flex tw-items-center tw-gap-2 tw-pt-2 tw-border-t tw-border-border-secondary">
                <div class="tw-flex tw-items-center tw-gap-2 tw-flex-1">
                    <div class="tw-w-2 tw-h-2 tw-bg-green-500 tw-rounded-full"></div>
                    <span class="tw-text-text-tertiary tw-text-xs">Active</span>
                </div>

                <div
                    class="tw-flex tw-items-center tw-gap-1 tw-opacity-0 group-hover:tw-opacity-100 tw-transition-opacity">
                    <Icon name="arrow-up-right-icon" size="16" class="tw-text-text-tertiary" />
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import Icon from 'src/components/icons/Icon.vue'

defineProps({
    project: {
        type: Object,
        required: true
    },
    isOwner: {
        type: Boolean,
        default: false
    }
})

defineEmits(['click'])

const formatDate = (timestamp) => {
    if (!timestamp) return 'Unknown date'

    const date = timestamp.seconds ? new Date(timestamp.seconds * 1000) : new Date(timestamp)
    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    })
}
</script>

<style scoped>
.tw-line-clamp-2 {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}
</style>