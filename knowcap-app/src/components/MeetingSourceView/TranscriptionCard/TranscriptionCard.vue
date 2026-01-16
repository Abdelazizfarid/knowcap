<template>
    <div
        class="tw-w-full tw-h-full tw-flex tw-flex-col xl:tw-border xl:tw-border-border-secondary xl:tw-shadow-lg xl:tw-rounded-xl tw-bg-background-primary">
        <Header @filter-changed="handleFilterChange" />
        <div ref="scrollContainer" class="tw-overflow-y-auto" @scroll="handleScroll">
            <div v-for="group in groupedTranscriptions" :key="group.timestamp"
                class="tw-flex tw-items-start tw-gap-3 tw-p-6 tw-cursor-pointer transition-colors"
                :class="isActiveTimestamp(group.timestamp) ? 'tw-bg-background-active' : 'hover:tw-bg-background-secondary'"
                @click="handleTimestampClick(group.timestamp)">
                <div
                    class="tw-bg-utility-blue-50 tw-rounded-md tw-px-2 tw-py-1 tw-flex-shrink-0 hover:tw-bg-utility-blue-100">
                    <span class="tw-text-utility-blue-dark-600 tw-text-sm font-medium">{{ group.timestamp.split(".")[0] }}</span>
                </div>
                <div class="tw-flex-1 tw-space-y-4">
                    <TranscriptionEntry v-for="(entry, index) in group.entries" :key="index" :speaker="entry.speaker"
                        :text="entry.content" :mediaType="entry.type" />
                </div>
            </div>
            <div v-if="loadingTranscriptions" class="tw-flex tw-justify-center tw-py-4">
                <span class="tw-text-text-secondary">Loading...</span>
            </div>
        </div>
    </div>
</template>
<script setup>
import { ref, computed, watch, nextTick } from 'vue';
import Header from './TranscriptionHeader.vue';
import TranscriptionEntry from './TranscriptionEntry.vue';

const props = defineProps({
    transcriptions: {
        type: Array,
        default: () => []
    },
    currentTime: {
        type: Number,
        default: 0
    },
    loadingTranscriptions: {
        type: Boolean,
        default: false
    },
    hasMoreTranscriptions: {
        type: Boolean,
        default: false
    },
    loadMoreTranscriptions: {
        type: Function,
        default: () => {}
    },
    hasMorePreviousTranscriptions: {
        type: Boolean,
        default: false
    },
    loadPreviousTranscriptions: {
        type: Function,
        default: () => {}
    },
    isSeeking: {
        type: Boolean,
        default: false
    }
});

const emit = defineEmits(['timestamp-click']);

const currentFilter = ref('all');
const scrollContainer = ref(null);

const handleScroll = async () => {
    const container = scrollContainer.value;
    if (!container || props.loadingTranscriptions) return;

    const { scrollTop, scrollHeight, clientHeight } = container;

    // Load previous transcriptions when scrolling up
    if (scrollTop < 100 && props.hasMorePreviousTranscriptions) {
        const oldScrollHeight = container.scrollHeight;
        await props.loadPreviousTranscriptions();
        nextTick(() => {
            container.scrollTop += (container.scrollHeight - oldScrollHeight);
        });
    }

    // Load more transcriptions when scrolling down
    if (scrollHeight > clientHeight && scrollTop + clientHeight >= scrollHeight - 100 && props.hasMoreTranscriptions) {
        props.loadMoreTranscriptions();
    }
};

const handleFilterChange = (filter) => {
    currentFilter.value = filter;
};

const filteredTranscriptions = computed(() => {
    if (!props.transcriptions) return [];
    if (currentFilter.value === 'all') {
        return props.transcriptions;
    }
    return props.transcriptions.filter(t => t.type === currentFilter.value);
});

const groupedTranscriptions = computed(() => {
    const groups = {};
    filteredTranscriptions.value.forEach(entry => {
        if (!groups[entry.timestamp]) {
            groups[entry.timestamp] = {
                timestamp: entry.timestamp,
                entries: []
            };
        }
        groups[entry.timestamp].entries.push(entry);
    });
    return Object.values(groups).sort((a, b) => parseTimestamp(a.timestamp) - parseTimestamp(b.timestamp));
});

const parseTimestamp = (timestamp) => {
    if (!timestamp) return 0;
    const timePart = timestamp.split('.')[0];
    const parts = timePart.split(':').map(Number);
    let seconds = 0;
    if (parts.length === 3) { // HH:MM:SS
        seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) { // MM:SS
        seconds = parts[0] * 60 + parts[1];
    } else if (parts.length === 1) { // SS
        seconds = parts[0];
    }
    return seconds;
};

const isActiveTimestamp = (timestamp) => {
    const timestampSeconds = parseTimestamp(timestamp);
    const sortedGroups = groupedTranscriptions.value
        .map(group => parseTimestamp(group.timestamp))
        .sort((a, b) => a - b);

    const currentIndex = sortedGroups.findIndex(ts => ts > props.currentTime);
    const activeTimestamp = currentIndex === -1
        ? sortedGroups[sortedGroups.length - 1]
        : currentIndex === 0
            ? sortedGroups[0]
            : sortedGroups[currentIndex - 1];

    return timestampSeconds === activeTimestamp;
};

const scrollToActiveTimestamp = () => {
    nextTick(() => {
        const activeElement = scrollContainer.value?.querySelector('.tw-bg-background-active');
        if (activeElement && scrollContainer.value) {
            activeElement.scrollIntoView({
                behavior: 'smooth',
                block: 'center'
            });
        }
    });
};

watch(() => props.currentTime, () => {
    if (!props.isSeeking) {
        scrollToActiveTimestamp();
    }
}, { flush: 'post' });

const handleTimestampClick = (timestamp) => {
    const seconds = parseTimestamp(timestamp);
    emit('timestamp-click', seconds);
};
</script>
