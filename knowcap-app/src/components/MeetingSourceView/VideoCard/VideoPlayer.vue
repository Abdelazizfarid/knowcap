<template>
    <div v-if="sourceStatus !== 'completed'" class="tw-flex tw-items-center tw-justify-center tw-h-full tw-w-full">
        <div class="tw-flex tw-flex-col tw-items-center tw-gap-4">
                <div class="tw-h-12 tw-w-12 tw-animate-spin tw-rounded-full tw-border-4 tw-border-gray-300 tw-border-t-red-500"></div>
                <div class="tw-flex tw-items-center tw-gap-2 tw-text-white">
                    <div class="tw-relative tw-flex tw-items-center">
                        <div class="tw-h-3 tw-w-3 tw-animate-pulse tw-rounded-full tw-bg-red-500"></div>
                        <div class="tw-absolute tw-h-3 tw-w-3 tw-animate-ping tw-rounded-full tw-bg-red-400"></div>
                    </div>
                    <span class="tw-text-lg tw-font-medium tw-text-text-primary">Recording in progress...</span>
                </div>
                <p class="tw-text-sm tw-text-text-tertiary">Please wait while the video is being processed</p>
            </div>

    </div>
    <video v-else ref="videoElement" class=" tw-h-full tw-max-h-full tw-object-cover" controls :src="videoUrl">
        Your browser does not support HTML video.
    </video>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue';



defineProps({
    videoUrl: {
        type: String,
        required: true,
    },
    sourceStatus: {
        type: String,
        required: true,
    },
});

const emit = defineEmits(['time-update']);

const videoElement = ref(null);

const seekToTime = (seconds) => {
    if (videoElement.value) {
        videoElement.value.currentTime = seconds;
        videoElement.value.play();
    }
};

const handleTimeUpdate = () => {
    if (videoElement.value) {
        emit('time-update', videoElement.value.currentTime);
    }
};

onMounted(() => {
    if (videoElement.value) {
        videoElement.value.addEventListener('timeupdate', handleTimeUpdate);

        // Auto-seek to the specified time if provided in route query
       
    }
});

onUnmounted(() => {
    if (videoElement.value) {
        videoElement.value.removeEventListener('timeupdate', handleTimeUpdate);
    }
});

defineExpose({
    seekToTime
});
</script>