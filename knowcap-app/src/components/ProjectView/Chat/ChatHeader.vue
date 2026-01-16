<template>
    <header class="tw-p-6 tw-flex tw-items-center tw-justify-between tw-w-full tw-flex-shrink-0">
        <UIButton @click="openChatHistory" hierarchy="secondary" size="sm" icon-left="clock-rewind-icon"
            icon-right="chevron-selector-vertical-icon">
            {{ chatTitle || 'Chat history' }}
        </UIButton>

        <UIButton @click="clearCurrentChat" hierarchy="primary" size="sm" icon-left="plus-icon">
            New chat
        </UIButton>
    </header>
</template>

<script setup>
import { useQuasar } from 'quasar';
import ChatHistoryDialog from 'src/components/dialogs/chatHistoryDialog.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import { useEventBus } from 'src/utils/eventBus';

const { emit, EVENTS } = useEventBus()
const quasar = useQuasar()
defineProps({
    chatTitle: {
        type: String,
        default: ""
    }
})
const openChatHistory = () => {
    quasar.dialog({ component: ChatHistoryDialog })
}

const clearCurrentChat = () => {
    emit(EVENTS.CHAT_CLEAR)
}
</script>