<template>
    <div class="tw-flex-1 tw-flex tw-flex-col tw-items-center tw-justify-center tw-relative tw-p-6">
        <div class="tw-flex tw-flex-col tw-items-center tw-gap-3">
            <div
                class="tw-w-16 tw-h-16 tw-rounded-lg tw-bg-gray-900 tw-flex tw-items-center tw-justify-center tw-shadow-lg">
                <img :src="logo" alt="Company Logo" class="tw-rounded-md" />
            </div>
            <div class="tw-text-display-xs tw-font-medium tw-text-center">
                <span class="tw-text-gray-500">Ask anything about the </span>
                <span class="tw-text-text-primary">conversation, screen shares, or decisions.</span>
            </div>
        </div>

        <div class="tw-mt-6 tw-flex tw-flex-wrap tw-justify-center tw-gap-3 tw-max-w-2xl">
            <UIButton v-for="prompt in suggestedPrompts" :key="prompt.text" hierarchy="secondary" size="sm"
                :icon-left="prompt.icon" @click="emit('send-prompt', prompt.text)">
                <div class="tw-flex tw-items-center tw-gap-2">
                    <span>{{ prompt.text }}</span>
                </div>
            </UIButton>
        </div>
    </div>
</template>

<script setup>
import { ref } from 'vue'
import UIButton from 'src/components/ui/UIButton.vue'
import logo from 'src/assets/logo.jpg'
const emit = defineEmits(['send-prompt'])

const suggestedPrompts = ref([
    { text: 'Summarize meeting', icon: 'star06-icon' },
    { text: 'List all actions', icon: 'list-icon' },
    { text: 'Highlight risks discussed', icon: 'bar-chart04-icon' },
])
</script>