<template>
    <div class="tw-flex tw-items-start tw-gap-3 tw-w-full ">
        <div class="tw-flex-1 tw-flex tw-flex-col tw-gap-1">
            <div class="tw-flex tw-items-center tw-gap-1" v-if="speaker">
                <div
                    class="tw-w-6 tw-h-6 tw-rounded-full tw-bg-background-tertiary tw-flex tw-items-center tw-justify-center tw-border tw-border-border-secondary">
                    <span class="tw-text-text-quaternary tw-text-xs tw-font-semibold">{{ getInitials(speaker)
                    }}</span>
                </div>
                <span class="tw-text-text-secondary tw-font-medium tw-text-sm">{{ speaker }}</span>
            </div>
            <p class="tw-text-text-tertiary tw-text-sm tw-leading-5" style="word-break: break-word;">
                {{ text }}
            </p>
        </div>
        <div class="tw-flex-shrink-0">
            <div class="tw-p-1 tw-rounded-full tw-flex tw-items-center tw-justify-center"
                :class="mediaType === 'audio' ? 'tw-bg-utility-green-50' : 'tw-bg-utility-blue-light-50'">
                <Icon :name="mediaType === 'audio' ? 'microphone01-icon' : 'video-recorder-icon'" size="20"
                    :class="mediaType === 'audio' ? 'tw-text-utility-green-700' : 'tw-text-utility-blue-dark-600'" />
            </div>
        </div>
    </div>
</template>

<script setup>
import Icon from 'src/components/icons/Icon.vue';

defineProps({
    speaker: {
        type: String,
        default: null,
    },
    text: {
        type: String,
        required: true,
    },
    mediaType: {
        type: String,
        default: 'audio',
        validator: (value) => ['audio', 'visual','mixed'].includes(value),
    },
});

const getInitials = (name) => {
    if (!name) return '??';
    const nameParts = name.split(' ').filter(Boolean);
    if (nameParts.length === 0) return '';
    const firstInitial = nameParts[0][0];
    return `${firstInitial}`.toUpperCase();
};
</script>
