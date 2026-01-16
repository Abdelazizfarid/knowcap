<template>
    <!-- Modal Overlay -->
    <q-dialog ref="dialogRef" @hide="onDialogHide">

        <!-- Modal Container -->
        <div class="tw-bg-background-primary tw-rounded-2xl tw-flex tw-flex-col tw-max-w-xl tw-w-full tw-mx-4 tw-shadow-xl tw-overflow-hidden"
            @click.stop>
            <!-- Modal Header -->
            <div class="tw-flex tw-flex-col tw-w-full">
                <!-- Content -->
                <div class="tw-p-4 tw-flex tw-flex-col tw-gap-4 tw-relative">
                    <!-- Featured Icon and Text -->
                    <div class="tw-flex tw-items-start tw-gap-4">
                        <div
                            class="tw-bg-background-primary tw-rounded-lg tw-border tw-border-border-primary tw-w-12 tw-h-12 tw-flex tw-items-center tw-justify-center tw-shadow-xs">
                            <Icon name="clock-rewind-icon" color="var(--colors-foreground-fg-secondary-700)"
                                size="24" />
                        </div>
                        <div class="tw-flex tw-flex-col tw-gap-0.5 tw-flex-1">
                            <h2 class="tw-text-text-primary tw-font-semibold tw-text-base tw-leading-6">
                                Chat history
                            </h2>
                            <p class="tw-text-text-tertiary tw-text-sm tw-leading-5">
                                Browse and search through your previous conversations.
                            </p>
                        </div>
                    </div>
                    <!-- Close Button -->
                    <button v-close-popup
                        class="tw-absolute tw-top-3 tw-right-3 tw-rounded-md tw-p-2 tw-w-11 tw-h-11 tw-flex tw-items-center tw-justify-center tw-transition-colors hover:tw-bg-background-secondary">
                        <Icon name="x-close-icon" color="var(--colors-foreground-fg-secondary-700)" size="24" />
                    </button>
                </div>

                <!-- Padding Bottom -->
                <div class="tw-h-5"></div>
            </div>

            <!-- Modal Content -->
            <div class="tw-px-4.5 tw-flex tw-flex-col tw-gap-5 tw-flex-1">
                <!-- Search Form -->
                <div class="tw-flex tw-flex-col tw-gap-4 tw-px-4 tw-pb-2">
                    <!-- Search Input -->
                    <div class="tw-relative tw-flex-1">
                        <UIInput v-model="searchQuery" placeholder="Search chats" icon-left="search-md-icon"
                            size="md" />
                       
                    </div>

                    <!-- Chat History List -->
                    <div class="tw-relative tw-h-72">
                        <div class="tw-flex tw-justify-between tw-w-full tw-h-full">
                            <!-- Loading State -->
                            <div v-if="loading" class="tw-flex tw-items-center tw-justify-center tw-w-full tw-h-full">
                                <div class="tw-text-text-secondary">Loading chats...</div>
                            </div>

                            <!-- Error State -->
                            <div v-else-if="error"
                                class="tw-flex tw-flex-col tw-items-center tw-justify-center tw-w-full tw-h-full tw-gap-2">
                                <p class="tw-text-text-secondary tw-font-medium">Failed to load chats</p>
                                <p class="tw-text-text-tertiary tw-text-sm">{{ error }}</p>
                                <button @click="retryLoading"
                                    class="tw-px-3 tw-py-1 tw-bg-brand-500 tw-text-white tw-rounded tw-text-sm">
                                    Retry
                                </button>
                            </div>

                            <!-- Chat List -->
                            <div v-else
                                class="tw-flex tw-flex-col tw-gap-1 tw-w-full tw-flex-1 tw-overflow-y-auto tw-pr-2">
                                <div v-if="filteredChats.length > 0" class="tw-space-y-2">
                                    <div v-for="chat in filteredChats" :key="chat.id"
                                        class="tw-rounded-lg tw-p-1 tw-flex tw-items-center tw-gap-2 tw-cursor-pointer tw-transition-colors hover:tw-bg-background-secondary"
                                        @click="selectChat(chat)">
                                        <div
                                            class="tw-bg-utility-blue-50 tw-rounded-lg tw-p-2 tw-flex tw-items-center tw-justify-center">
                                            <Icon name="clock-rewind-icon"
                                                color="var(--component-colors-utility-blue-dark-utility-blue-dark-600)"
                                                size="20" />
                                        </div>
                                        <div class="tw-flex tw-flex-col tw-gap-1 tw-flex-1">
                                            <div class="tw-text-text-primary tw-text-sm tw-leading-5">
                                                {{ chat.title }}
                                            </div>
                                            <div class="tw-text-text-tertiary tw-text-sm tw-leading-5 tw-h-5">
                                                {{ chat.timeAgo }}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <div v-else class="tw-text-center tw-py-10">
                                    <p class="tw-text-text-secondary tw-font-medium">No results found</p>
                                    <p class="tw-text-text-tertiary tw-text-sm">Try adjusting your search.</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import Icon from 'src/components/icons/Icon.vue'
import UIInput from 'src/components/ui/UIInput.vue'
import { useEventBus } from 'src/utils/eventBus'
import { useChatSidebar } from 'src/composables/useChats'
import { useRoute } from 'vue-router'
import { useDialogPluginComponent } from 'quasar'

const { emit, EVENTS } = useEventBus()
const route = useRoute()
const { dialogRef, onDialogHide } = useDialogPluginComponent()
const isOpen = ref(false)
const searchQuery = ref('')
defineEmits([...useDialogPluginComponent.emits])
const projectId = ref(route.params.projectId);
watch(
    () => route.params.projectId,
    (newProjectId) => {
        if (newProjectId) {
            projectId.value = newProjectId;
        }
    },
    { immediate: true }
);
const {
    projectChats,
    loading,
    error,
    initializeChatsListener,
    retryLoading,
    cleanup
} = useChatSidebar(projectId.value)

// Filtered chats based on search query
const filteredChats = computed(() => {
    if (!searchQuery.value) {
        return projectChats.value
    }
    return projectChats.value.filter(chat =>
        chat.title.toLowerCase().includes(searchQuery.value.toLowerCase()) ||
        (chat.lastMessage && chat.lastMessage.toLowerCase().includes(searchQuery.value.toLowerCase()))
    )
})



const selectChat = (chat) => {
    emit(EVENTS.CHAT_SELECTED, chat)
    onDialogHide()
}

// Watch for projectId changes and reinitialize
watch(projectId, (newProjectId) => {
    if (newProjectId && isOpen.value) {
        cleanup()
        initializeChatsListener()
    }
})

// Listen to events
onMounted(() => {
    initializeChatsListener()

})


</script>

<style scoped>
/* Custom scrollbar styling */
.tw-overflow-y-auto::-webkit-scrollbar {
    width: 6px;
}

.tw-overflow-y-auto::-webkit-scrollbar-track {
    background: transparent;
}

.tw-overflow-y-auto::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.2);
    border-radius: 3px;
}

.tw-overflow-y-auto::-webkit-scrollbar-thumb:hover {
    background: rgba(255, 255, 255, 0.3);
}
</style>