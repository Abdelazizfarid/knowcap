<template>
    <div class="tw-flex-1 tw-flex tw-flex-col tw-relative tw-overflow-hidden">
        <ChatEmptyState v-if="!hasChatSelected" @send-prompt="handleSendPrompt" />

        <div v-else-if="messagesLoading" class="tw-flex-1 tw-flex tw-items-center tw-justify-center">
            <div class="tw-text-text-secondary">Loading messages...</div>
        </div>

        <div v-else class="tw-flex-1 tw-flex tw-flex-col tw-px-4 tw-pb-6 tw-overflow-hidden">

            <div class="tw-flex-1 tw-flex tw-flex-col tw-gap-6 tw-overflow-y-auto tw-py-6 tw-px-2"
                ref="messagesContainer">
                <ChatMessage v-for="message in messages" :key="message.id" :message="message"
                    @regenerate="handleRegenerate" />
                <div v-if="hasProcessingMessage" class="tw-flex tw-items-start tw-gap-3">
                    <div
                        class="tw-w-8 tw-h-8 tw-rounded-full tw-bg-utility-blue-100 tw-flex tw-items-center tw-justify-center tw-flex-shrink-0">
                        <div class="tw-w-2 tw-h-2 tw-bg-utility-blue-600 tw-rounded-full tw-animate-pulse"></div>
                    </div>
                    <div class="tw-flex tw-flex-col tw-gap-2 tw-flex-1">
                        <div class="tw-text-text-secondary tw-text-sm">AI is thinking...</div>
                        <div class="tw-flex tw-gap-1">
                            <div class="tw-w-2 tw-h-2 tw-bg-text-tertiary tw-rounded-full tw-animate-bounce"
                                style="animation-delay: 0ms"></div>
                            <div class="tw-w-2 tw-h-2 tw-bg-text-tertiary tw-rounded-full tw-animate-bounce"
                                style="animation-delay: 150ms"></div>
                            <div class="tw-w-2 tw-h-2 tw-bg-text-tertiary tw-rounded-full tw-animate-bounce"
                                style="animation-delay: 300ms"></div>
                        </div>
                    </div>
                </div>
            </div>
            <div
                class="tw-absolute tw-bottom-0 tw-left-0 tw-right-0 tw-h-15 tw-bg-gradient-to-t tw-from-background-primary tw-to-transparent tw-pointer-events-none">
            </div>
        </div>
    </div>
</template>

<script setup>
/*eslint-disable*/
import { ref, nextTick, watch } from 'vue'
import ChatEmptyState from './ChatEmptyState.vue'
import ChatMessage from './ChatMessage.vue'
import { useEventBus } from 'src/utils/eventBus'

const props = defineProps({
    messages: {
        type: Array,
        default: () => []
    },
    messagesLoading: {
        type: Boolean,
        default: false
    },
    hasProcessingMessage: {
        type: Boolean,
        default: false
    },
    hasChatSelected: {
        type: Boolean,
        default: false
    }
})

const { emit, EVENTS } = useEventBus()
const messagesContainer = ref(null)

const handleSendPrompt = (promptText) => {
    emit(EVENTS.MESSAGE_SENT, promptText)
}

const handleRegenerate = (messageToRegenerate) => {
    const messageIndex = props.messages.findIndex(m => m.id === messageToRegenerate.id);
    if (messageIndex !== -1) {
        emit(EVENTS.MESSAGE_REGENERATE, { messageIndex, message: messageToRegenerate })
    }
}

watch(() => props.messages.length, async () => {
    await nextTick()
    if (messagesContainer.value) {
        messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
    }
}, { flush: 'post' })

watch(() => props.hasProcessingMessage, async (isProcessing) => {
    if (isProcessing) {
        await nextTick()
        if (messagesContainer.value) {
            messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
        }
    }
}, { flush: 'post' })
</script>

<style scoped>
.tw-overflow-y-auto::-webkit-scrollbar {
    width: 6px;
}

.tw-overflow-y-auto::-webkit-scrollbar-track {
    background: transparent;
}

.tw-overflow-y-auto::-webkit-scrollbar-thumb {
    background: var(--colors-border-border-secondary, #22262f);
    border-radius: 3px;
}

.tw-overflow-y-auto::-webkit-scrollbar-thumb:hover {
    background: var(--colors-border-border-primary, #373a41);
}
</style>