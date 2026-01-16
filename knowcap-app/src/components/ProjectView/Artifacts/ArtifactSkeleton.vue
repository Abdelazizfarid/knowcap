<template>
    <div
        class="tw-flex tw-items-center tw-p-2 tw-gap-3 tw-rounded-lg tw-bg-background-secondary tw-border tw-border-transparent">
        <div
            class="tw-flex-shrink-0 tw-w-[48px] tw-h-[48px] tw-rounded-[11px] tw-bg-background-tertiary tw-animate-pulse">
        </div>

        <div class="tw-flex-1 tw-space-y-2">
            <div class="tw-h-4 tw-w-3/4 tw-rounded tw-bg-background-tertiary tw-animate-pulse"></div>

            <Transition name="fade" mode="out-in">
                <div :key="currentMessage" class="tw-text-text-tertiary tw-text-sm">
                    {{ currentMessage }}
                </div>
            </Transition>
        </div>
    </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue';

const messages = [
    'Analyzing content...',
    'Identifying key points...',
    'Generating artifact...',
    'Finalizing details...'
];

const currentIndex = ref(0);
const currentMessage = ref(messages[0]);
let intervalId = null;

onMounted(() => {
    intervalId = setInterval(() => {
        currentIndex.value = (currentIndex.value + 1) % messages.length;
        currentMessage.value = messages[currentIndex.value];
    }, 4500);
});

onUnmounted(() => {
    clearInterval(intervalId);
});
</script>

<style scoped>
.fade-enter-active,
.fade-leave-active {
    transition: opacity 0.4s ease;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}
</style>