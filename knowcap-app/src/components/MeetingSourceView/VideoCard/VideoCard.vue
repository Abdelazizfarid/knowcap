<template>
    <div
        class="tw-w-full  tw-flex tw-flex-col xl:tw-border xl:tw-border-border-secondary xl:tw-shadow-lg xl:tw-rounded-xl tw-bg-background-primary tw-overflow-hidden">
        <!-- Desktop Header: Hidden on mobile screens -->
        <Header class="tw-hidden xl:tw-block" :project="project" :source="source" />
      
        <!-- Main Content Area -->
        <div class="tw-flex tw-flex-col tw-flex-1 tw-min-h-0">
            <!-- Video Player: Padding is adjusted for different screen sizes -->
            <VideoPlayer ref="videoPlayerRef" class="tw-flex-1 tw-min-h-0 xl:tw-m-6 xl:tw-mb-0" :video-url="videoUrl"
                @time-update="handleTimeUpdate" :source-status="source.status"/>

            <!-- Desktop Description: Hidden on mobile -->
            <div class="tw-text-text-secondary tw-text-md tw-leading-6 tw-px-6 tw-pb-6 tw-hidden xl:tw-block">
                {{ source.description }}
            </div>


            <div class="tw-block xl:tw-hidden tw-p-4 tw-flex tw-flex-col tw-gap-2">
                <div class="tw-text-text-primary tw-font-semibold tw-text-base">{{ source.title }}</div>
                <div
                    class="tw-flex tw-flex-wrap tw-items-center tw-gap-x-3 tw-gap-y-2 tw-text-text-tertiary tw-text-sm">
                    <!-- Date & Time -->
                    <div class="tw-flex tw-items-center tw-gap-2">
                        <Icon name="calendar-icon" size="20" />
                        <span>{{ new Date(source.metadata?.createdAt?.seconds * 1000).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric'
                        }) }}</span>
                    </div>
                    <div class="tw-w-1 tw-h-1 tw-bg-gray-300 tw-rounded-full"></div>
                    <span>{{ new Date(source.metadata?.createdAt?.seconds * 1000).toLocaleTimeString('en-US', {
                        hour: 'numeric',
                        minute: 'numeric'
                    }) }}</span>

                    <div class="tw-h-3 tw-border-l tw-border-border-secondary"></div>

                    <!-- Speakers -->
                    <div class="tw-flex tw-items-center tw-gap-2" v-if="displaySpeakers.length > 0">
                        <div class="tw-flex -tw-space-x-2">
                            <div v-for="(speaker, index) in displaySpeakers" :key="speaker.id || index"
                                class="tw-w-6 tw-h-6 tw-rounded-full tw-border-2 tw-border-white dark:tw-border-gray-900 tw-flex tw-items-center tw-justify-center tw-text-xs tw-font-semibold"
                                :class="getAvatarColor(index)" :title="speaker.name">
                                {{ getInitials(speaker.name) }}
                            </div>
                        </div>
                        <span class="tw-text-text-secondary">{{ speakersText }}</span>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
/*eslint-disable*/
import { ref, computed } from 'vue';
import Header from './VideoHeader.vue';
import VideoPlayer from './VideoPlayer.vue';
import Icon from 'src/components/icons/Icon.vue';

const props = defineProps({
    videoUrl: {
        type: String,
        required: false,
    },
    project: {
        type: Object,
        required: true,
    },
    source: {
        type: Object,
        required: true,
    },
});

const emit = defineEmits(['time-update']);

const videoPlayerRef = ref(null);

const seekToTimestamp = (seconds) => {
    if (videoPlayerRef.value) {
        videoPlayerRef.value.seekToTime(seconds);
    }
};

const handleTimeUpdate = (currentTime) => {
    emit('time-update', currentTime);
};

// --- Logic moved from VideoHeader.vue for mobile display ---

const displaySpeakers = computed(() => {
    if (!props.source.speakers || !Array.isArray(props.source.speakers)) {
        return [];
    }
    return props.source.speakers.slice(0, 3);
});

const speakersText = computed(() => {
    if (!props.source.speakers || !Array.isArray(props.source.speakers)) {
        return 'No speakers';
    }

    const speakers = props.source.speakers;
    const totalCount = speakers.length;

    if (totalCount === 0) {
        return 'No speakers';
    } else if (totalCount === 1) {
        return speakers[0].name;
    } else if (totalCount === 2) {
        return `${speakers[0].name}, ${speakers[1].name}`;
    } else if (totalCount === 3) {
        return `${speakers[0].name}, ${speakers[1].name}, ${speakers[2].name}`;
    } else {
        return `${speakers[0].name}, ${speakers[1].name}, +${totalCount - 2}`;
    }
});

const getInitials = (name) => {
    if (!name) return '?';
    const nameParts = name.split(' ').filter(Boolean);
    if (nameParts.length === 0) return '?';
    return nameParts[0].charAt(0).toUpperCase();
};

const getAvatarColor = (index) => {
    const colors = [
        'tw-bg-blue-100 tw-text-blue-800',
        'tw-bg-green-100 tw-text-green-800',
        'tw-bg-purple-100 tw-text-purple-800',
        'tw-bg-yellow-100 tw-text-yellow-800',
        'tw-bg-red-100 tw-text-red-800',
        'tw-bg-indigo-100 tw-text-indigo-800',
    ];
    return colors[index % colors.length];
};

defineExpose({
    seekToTimestamp
});
</script>
