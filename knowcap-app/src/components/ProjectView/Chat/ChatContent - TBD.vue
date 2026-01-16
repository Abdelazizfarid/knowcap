<template>
    <div class="tw-flex-1 tw-flex tw-flex-col tw-relative tw-overflow-hidden">
        <!-- Empty State -->
        <div v-if="messages.length === 0"
            class="tw-flex-1 tw-flex tw-flex-col tw-items-center tw-justify-center tw-relative tw-p-6">
            <!-- Main Content -->
            <div class="tw-flex-1 tw-flex tw-flex-col tw-items-center tw-justify-center tw-relative">
                <div class="tw-flex tw-flex-col tw-items-center tw-gap-3">
                    <div
                        class="tw-w-16 tw-h-16 tw-rounded-lg tw-bg-gray-900 tw-flex tw-items-center tw-justify-center tw-shadow-lg">
                        <img src="/logos/logo.jpg" alt="Company Logo" class="tw-rounded-md" />
                    </div>
                    <div class="tw-text-display-xs tw-font-medium tw-text-center">
                        <span class="tw-text-gray-500">Ask anything about the </span>
                        <span class="tw-text-text-primary">conversation, screen shares, or decisions.</span>
                    </div>
                </div>
                <!-- Suggested Prompts -->
                <div class="tw-mt-6 tw-flex tw-flex-wrap tw-justify-center tw-gap-3 tw-max-w-2xl">
                    <UIButton v-for="prompt in suggestedPrompts" :key="prompt.text" hierarchy="secondary" size="sm"
                        :icon-left="prompt.icon" @click="sendSuggestedPrompt(prompt.text)">
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <span>{{ prompt.text }}</span>
                        </div>
                    </UIButton>
                </div>
            </div>
        </div>

        <!-- Chat Messages -->
        <div v-else class="tw-flex-1 tw-flex tw-flex-col tw-px-6 tw-pb-6 tw-overflow-hidden">
            <!-- Messages Container -->
            <div class="tw-flex-1 tw-flex tw-flex-col tw-gap-6 tw-overflow-y-auto tw-py-6" ref="messagesContainer">
                <div v-for="(message, index) in messages" :key="index" class="tw-w-full">
                    <!-- User Message -->
                    <div v-if="message.sender === 'user'" class="tw-flex tw-flex-col tw-gap-2.5 tw-items-end tw-w-full">
                        <!-- Message Content -->
                        <div
                            class="tw-bg-[var(--colors-background-bg-secondary-hover,#22262f)] tw-rounded-2xl tw-px-4 tw-py-2 tw-max-w-[600px]">
                            <p class="tw-text-[var(--colors-text-text-primary-900,#f7f7f7)] tw-text-base tw-leading-6">
                                {{ message.content }}
                            </p>
                        </div>
                    </div>

                    <!-- AI Message -->
                    <div v-else-if="message.sender === 'ai'"
                        class="tw-flex tw-flex-col tw-gap-2.5 tw-items-start tw-w-full">
                        <!-- Message Content -->
                        <div class="tw-flex tw-flex-col tw-gap-2.5 tw-w-full">
                            <p
                                class="tw-text-[var(--colors-text-text-primary-900,#f7f7f7)] tw-text-base tw-leading-6 tw-w-full">
                                {{ message.content }}
                            </p>

                            <!-- Message Actions -->
                            <div class="tw-flex tw-items-center tw-gap-1">
                                <button class="tw-p-2 tw-transition-opacity hover:tw-opacity-80"
                                    @click="copyMessage(message.content)">
                                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"
                                        xmlns="http://www.w3.org/2000/svg">
                                        <g clip-path="url(#clip0_340_53420)">
                                            <path
                                                d="M6.99968 1.33518C6.54964 1.34128 6.27947 1.36733 6.06102 1.47864C5.81014 1.60647 5.60616 1.81044 5.47833 2.06133C5.36703 2.27978 5.34097 2.54995 5.33487 2.99998M12.9997 1.33518C13.4497 1.34128 13.7199 1.36733 13.9383 1.47864C14.1892 1.60647 14.3932 1.81044 14.521 2.06133C14.6323 2.27978 14.6584 2.54994 14.6645 2.99997M14.6645 8.99997C14.6584 9.45001 14.6323 9.72018 14.521 9.93863C14.3932 10.1895 14.1892 10.3935 13.9383 10.5213C13.7199 10.6326 13.4497 10.6587 12.9997 10.6648M14.6663 5.33331V6.66664M9.33304 1.33331H10.6663M3.46634 14.6666H8.53301C9.27975 14.6666 9.65311 14.6666 9.93833 14.5213C10.1892 14.3935 10.3932 14.1895 10.521 13.9386C10.6663 13.6534 10.6663 13.2801 10.6663 12.5333V7.46665C10.6663 6.71991 10.6663 6.34654 10.521 6.06133C10.3932 5.81044 10.1892 5.60647 9.93833 5.47864C9.65311 5.33331 9.27975 5.33331 8.53301 5.33331H3.46634C2.7196 5.33331 2.34624 5.33331 2.06102 5.47864C1.81014 5.60647 1.60616 5.81044 1.47833 6.06133C1.33301 6.34654 1.33301 6.71991 1.33301 7.46665V12.5333C1.33301 13.2801 1.33301 13.6534 1.47833 13.9386C1.60616 14.1895 1.81014 14.3935 2.06102 14.5213C2.34624 14.6666 2.7196 14.6666 3.46634 14.6666Z"
                                                stroke="var(--colors-foreground-fg-secondary-700, #cecfd2)"
                                                stroke-width="1.33333" stroke-linecap="round" stroke-linejoin="round" />
                                        </g>
                                        <defs>
                                            <clipPath id="clip0_340_53420">
                                                <rect width="16" height="16" fill="white" />
                                            </clipPath>
                                        </defs>
                                    </svg>
                                </button>

                                <button class="tw-p-2 tw-transition-opacity hover:tw-opacity-80"
                                    @click="speakMessage(message.content)">
                                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"
                                        xmlns="http://www.w3.org/2000/svg">
                                        <path
                                            d="M13.1649 3.33333C14.1098 4.64682 14.6663 6.25841 14.6663 7.99999C14.6663 9.74157 14.1098 11.3532 13.1649 12.6667M10.4965 5.33333C11.0238 6.08921 11.333 7.00849 11.333 7.99999C11.333 8.99149 11.0238 9.91077 10.4965 10.6667M6.42255 3.57711L4.31209 5.68757C4.19679 5.80287 4.13914 5.86052 4.07186 5.90175C4.01222 5.9383 3.94719 5.96524 3.87916 5.98157C3.80244 5.99999 3.72091 5.99999 3.55785 5.99999H2.39967C2.02631 5.99999 1.83962 5.99999 1.69701 6.07265C1.57157 6.13657 1.46959 6.23856 1.40567 6.364C1.33301 6.50661 1.33301 6.69329 1.33301 7.06666V8.93333C1.33301 9.30669 1.33301 9.49338 1.40567 9.63599C1.46959 9.76143 1.57157 9.86341 1.69701 9.92733C1.83962 9.99999 2.02631 9.99999 2.39967 9.99999H3.55785C3.72091 9.99999 3.80244 9.99999 3.87916 10.0184C3.94719 10.0347 4.01222 10.0617 4.07186 10.0982C4.13914 10.1395 4.19679 10.1971 4.31209 10.3124L6.42255 12.4229C6.70814 12.7085 6.85093 12.8512 6.97352 12.8609C7.07989 12.8693 7.18385 12.8262 7.25314 12.7451C7.33301 12.6516 7.33301 12.4496 7.33301 12.0457V3.95424C7.33301 3.55036 7.33301 3.34842 7.25314 3.25491C7.18385 3.17378 7.07989 3.13072 6.97352 3.13909C6.85093 3.14874 6.70814 3.29153 6.42255 3.57711Z"
                                            stroke="var(--colors-foreground-fg-secondary-700, #cecfd2)"
                                            stroke-width="1.33333" stroke-linecap="round" stroke-linejoin="round" />
                                    </svg>
                                </button>

                                <button class="tw-p-2 tw-transition-opacity hover:tw-opacity-80"
                                    @click="regenerateMessage(index)">
                                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"
                                        xmlns="http://www.w3.org/2000/svg">
                                        <path
                                            d="M7.99967 13.6666C11.1293 13.6666 13.6663 11.1296 13.6663 7.99998C13.6663 6.11629 12.7472 4.44727 11.333 3.41692M8.66634 14.9333L7.33301 13.6L8.66634 12.2666M7.99967 2.33332C4.87006 2.33332 2.33301 4.87037 2.33301 7.99998C2.33301 9.88367 3.25212 11.5527 4.66634 12.5831M7.33301 3.73332L8.66634 2.39998L7.33301 1.06665"
                                            stroke="var(--colors-foreground-fg-secondary-700, #cecfd2)"
                                            stroke-width="1.33333" stroke-linecap="round" stroke-linejoin="round" />
                                    </svg>
                                </button>
                            </div>

                            <!-- Sources (if any)
                            <div v-if="message.sources && message.sources.length > 0" class="tw-mt-2">
                                <ChatSelectedSources :files="message.sources" />
                            </div> -->

                            <div v-if="message.artifact"
                                class="tw-mt-4 tw-bg-utility-blue-50 tw-rounded-lg tw-px-3.5 tw-py-3 tw-flex tw-items-center tw-justify-between tw-max-w-[460px]">
                                <div class="tw-flex tw-flex-1 tw-items-center tw-gap-1">
                                    <span
                                        class="tw-text-[var(--component-colors-utility-blue-dark-utility-blue-dark-600,#528bff)] tw-text-base tw-leading-6 tw-flex-1">
                                        {{ message.artifact.title }}
                                    </span>
                                </div>
                                <svg class="tw-w-5 tw-h-5 tw-flex-shrink-0" viewBox="0 0 21 20" fill="none"
                                    xmlns="http://www.w3.org/2000/svg">
                                    <path d="M8 15L13 10L8 5"
                                        stroke="var(--component-colors-utility-blue-dark-utility-blue-dark-600, #528bff)"
                                        stroke-width="1.66667" stroke-linecap="round" stroke-linejoin="round" />
                                </svg>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <div
                class="tw-absolute tw-bottom-0 tw-left-0 tw-right-0 tw-h-15 tw-bg-gradient-to-t tw-from-[var(--colors-background-bg-primary,#0c0e12)] tw-to-transparent tw-pointer-events-none">
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, nextTick, watch } from 'vue'
import UIButton from 'src/components/ui/UIButton.vue'

const props = defineProps({
    messages: {
        type: Array,
        default: () => []
    }
})

const emit = defineEmits(['send-message', 'regenerate-message'])

const messagesContainer = ref(null)

const suggestedPrompts = ref([
    { text: 'Summarize meeting', icon: 'star06-icon' },
    { text: 'List all actions', icon: 'list-icon' },
    { text: 'Highlight risks discussed', icon: 'bar-chart04-icon' },
])


const sendSuggestedPrompt = (promptText) => {
    emit('send-message', promptText)
}

const copyMessage = async (content) => {
    try {
        await navigator.clipboard.writeText(content)
        // You could add a toast notification here
    } catch (err) {
        console.error('Failed to copy text: ', err)
    }
}

const speakMessage = (content) => {
    if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(content)
        speechSynthesis.speak(utterance)
    }
}

const regenerateMessage = (messageIndex) => {
    emit('regenerate-message', messageIndex)
}

// Auto-scroll to bottom when new messages are added
watch(() => props.messages.length, async () => {
    await nextTick()
    if (messagesContainer.value) {
        messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
    }
}, { flush: 'post' })
</script>

<style scoped>
/* Custom scrollbar for messages container */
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