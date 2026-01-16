<script setup>

import VideoCard from 'src/components/MeetingSourceView/VideoCard/VideoCard.vue';
import TranscriptionCard from 'src/components/MeetingSourceView/TranscriptionCard/TranscriptionCard.vue';
import { onMounted, ref, watch } from 'vue';
import { useTranscribedSource } from 'src/composables/useTranscribedSource';
import { useProjectDetails } from 'src/composables/useProjectDetails';
import { useRouteParams, useRouteQuery } from '@vueuse/router'

const projectId = useRouteParams('projectId').value
const { project, loadProjectDetails } = useProjectDetails(projectId)
const { 
    source, 
    videoUrl, 
    loading, 
    error, 
    transcriptions, 
    loadingTranscriptions, 
    isSeekingAndLoading, 
    hasMoreTranscriptions, 
    loadMoreTranscriptions, 
    hasMorePreviousTranscriptions, 
    loadPreviousTranscriptions, 
    loadTranscriptionsUntil 
} = useTranscribedSource()
const videoCardRef = ref(null);
const currentVideoTime = ref(0);
const startTime = useRouteQuery('start')

const handleTimestampClick = async (seconds) => {
    if (videoCardRef.value) {
        await loadTranscriptionsUntil(seconds);
        videoCardRef.value.seekToTimestamp(seconds);
    }
};
watch([startTime, source, videoCardRef], ([time, sourceData, videoCardRefValue]) => {
    if (time && sourceData && videoCardRefValue) {
        const seconds = parseFloat(time);
        if (!isNaN(seconds) && seconds > 0) {
            loadTranscriptionsUntil(seconds);
            videoCardRef.value.seekToTimestamp(seconds);
        }
    }
})

const handleVideoTimeUpdate = (currentTime) => {
    // Ignore non-numeric or infinite values from the video player
    if (typeof currentTime !== 'number' || !isFinite(currentTime)) {
        return;
    }

    const jump = Math.abs(currentTime - currentVideoTime.value);
   
    // Heuristic to ignore an initial duration event from the player.
    // A large jump from t=0 is likely the duration, not a user seek.
    const isLikelyDurationEvent = currentVideoTime.value === 0 && jump > 30;

    if (jump > 5 && !isLikelyDurationEvent) {
        loadTranscriptionsUntil(currentTime);
    }
    
    currentVideoTime.value = currentTime;
};

onMounted(() => {
    loadProjectDetails()
});
</script>

<template>
    <q-page class="tw-bg-background-primary tw-h-screen tw-p-0 xl:tw-p-4 tw-flex tw-gap-2 ">
      
        <div v-if="loading" class="tw-w-full tw-flex tw-items-center tw-justify-center">
            <p class="tw-text-text-tertiary">Loading source...</p>
        </div>
        <div v-else-if="error" class="tw-w-full tw-flex tw-items-center tw-justify-center">
            <p class="tw-text-text-error-primary">{{ error }}</p>
        </div>
        
        <div v-else-if="source" class="tw-flex tw-flex-col xl:tw-flex-row tw-gap-2 tw-w-full tw-h-full">
         
            <VideoCard ref="videoCardRef" class="tw-flex-shrink-0 xl:tw-flex-[2]" :video-url="videoUrl"
                @time-update="handleVideoTimeUpdate" :project="project" :source="source" />
            <TranscriptionCard class="tw-flex-1 tw-min-h-0 xl:tw-flex-[1]" :transcriptions="transcriptions"
                :current-time="currentVideoTime" @timestamp-click="handleTimestampClick"
                :loading-transcriptions="loadingTranscriptions"
                :is-seeking="isSeekingAndLoading"
                :has-more-transcriptions="hasMoreTranscriptions"
                :load-more-transcriptions="loadMoreTranscriptions"
                :has-more-previous-transcriptions="hasMorePreviousTranscriptions"
                :load-previous-transcriptions="loadPreviousTranscriptions" />
        </div>
        <div v-else class="tw-w-full tw-flex tw-items-center tw-justify-center">
            <p class="tw-text-text-tertiary">Source not found.</p>
        </div>
    </q-page>
</template>