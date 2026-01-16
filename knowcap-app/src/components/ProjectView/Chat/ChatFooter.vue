<template>
    <div class="tw-p-4 tw-mt-auto tw-flex tw-flex-col tw-gap-4">
        <ChatSelectedSources />
        <ChatInput @submit="handleSubmit" :project-sources="projectSources" :selected-sources="selectedSources" :tags="tags" :selected-tags="selectedTags" />
    </div>
</template>

<script setup>
import ChatSelectedSources from './ChatSelectedSources.vue';
import ChatInput from './ChatInput.vue';
import { useEventBus } from 'src/utils/eventBus';

defineProps({
    projectSources: {
        type: Array,
        default: () => []
    },
    selectedSources: {
        type: Array,
        default: () => []
    },
    tags: {
        type: Array,
        default: () => []
    },
    selectedTags: {
        type: Array,
        default: () => []
    }
})

const { emit, EVENTS } = useEventBus()

const handleSubmit = (messageText) => {
    if (messageText && messageText.trim()) {
        emit(EVENTS.MESSAGE_SENT, messageText.trim())
    }
}
</script>