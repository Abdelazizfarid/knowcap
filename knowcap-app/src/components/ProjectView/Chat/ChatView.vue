<template>
    <div
        class="tw-relative tw-bg-background-primary tw-h-full tw-w-full tw-border tw-border-border-secondary tw-shadow-lg tw-rounded-xl tw-flex tw-flex-col">
        <ChatBackground v-if="!hasChatSelected" />

        <ChatHeader :chatTitle="selectedChat?.title" />
        <ChatInterface class="tw-flex-1" :messages="messages" :messages-loading="messagesLoading"
            :has-processing-message="hasProcessingMessage" :has-chat-selected="hasChatSelected" />
        <ChatFooter :project-sources="projectSources" :selected-sources="selectedSources" :tags="tags" :selected-tags="selectedTags" />
    </div>
</template>

<script setup>
import ChatHeader from './ChatHeader.vue';
import ChatBackground from './ChatBackground.vue';
import ChatFooter from './ChatFooter.vue';
import ChatInterface from './ChatInterface.vue';

defineProps({
    messages: {
        type: Array,
        default: () => []
    },
    selectedChat: {
        type: Object,
        default: null
    },
    hasChatSelected: {
        type: Boolean,
        default: false
    },
    messagesLoading: {
        type: Boolean,
        default: false
    },
    hasProcessingMessage: {
        type: Boolean,
        default: false
    },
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
</script>