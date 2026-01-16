<template>
    <q-page class="tw-bg-background-secondary tw-h-full tw-flex tw-flex-col tw-overflow-hidden">
        <div
            class="tw-mt-4 tw-block md:tw-hidden tw-border-b tw-border-border-secondary tw-flex tw-flex-col tw-gap-2 tw-items-start tw-justify-start tw-self-stretch tw-flex-shrink-0">
            <div class="tw-flex tw-flex-row tw-gap-3 tw-items-start tw-justify-start tw-self-stretch tw-flex-shrink-0">
                <button @click="activeTab = 'sources'" :class="[
                    'tw-px-1 tw-pb-3 tw-flex tw-flex-row tw-gap-2 tw-items-center tw-justify-center tw-flex-1 tw-h-8',
                    activeTab === 'sources'
                        ? 'tw-border-b-2 tw-border-utility-blue-dark-600'
                        : ''
                ]">
                    <div :class="[
                        'tw-text-left tw-font-semibold tw-text-sm tw-leading-5',
                        activeTab === 'sources'
                            ? 'tw-text-utility-blue-dark-600'
                            : 'tw-text-text-quaternary'
                    ]">
                        Sources
                    </div>
                </button>
                <button @click="activeTab = 'chat'" :class="[
                    'tw-px-1 tw-pb-3 tw-flex tw-flex-row tw-gap-2 tw-items-center tw-justify-center tw-flex-1 tw-h-8',
                    activeTab === 'chat'
                        ? 'tw-border-b-2 tw-border-utility-blue-dark-600'
                        : ''
                ]">
                    <div :class="[
                        'tw-text-left tw-font-semibold tw-text-sm tw-leading-5',
                        activeTab === 'chat'
                            ? 'tw-text-utility-blue-dark-600'
                            : 'tw-text-text-quaternary'
                    ]">
                        Chat
                    </div>
                </button>
                <button @click="activeTab = 'artifacts'" :class="[
                    'tw-px-1 tw-pb-3 tw-flex tw-flex-row tw-gap-2 tw-items-center tw-justify-center tw-flex-1 tw-h-8',
                    activeTab === 'artifacts'
                        ? 'tw-border-b-2 tw-border-utility-blue-dark-600'
                        : ''
                ]">
                    <div :class="[
                        'tw-text-left tw-font-semibold tw-text-sm tw-leading-5',
                        activeTab === 'artifacts'
                            ? 'tw-text-utility-blue-dark-600'
                            : 'tw-text-text-quaternary'
                    ]">
                        Studio
                    </div>
                </button>
            </div>
        </div>

        <!-- Desktop view - Fixed to preserve ChatView state and allow 3-column resizing -->
        <div class="tw-hidden md:tw-flex tw-pb-4 tw-px-4 tw-flex-1 tw-min-h-0">
            <splitpanes class="tw-flex-1" @resized="handleResized">
                <!-- Sources Pane -->
                <pane :size="sourcesPaneSize" :min-size="10">
                    <SourcesSidebar 
                        :project-sources="projectSources" 
                        :sources-loading="sourcesLoading"
                        :sources-error="sourcesError" 
                        :selected-sources="selectedSources" 
                        class="tw-w-full"
                        @retry-loading="handleSourcesRetryLoading" 
                        :tags="tags" 
                        :user-role="myRole" 
                    />
                </pane>

                <!-- Chat Pane -->
                <pane :size="chatPaneSize" :min-size="30" class="tw-mx-2">
                    <keep-alive>
                        <ChatView 
                            :key="'chat-view-desktop'"
                            :messages="messages" 
                            :selected-chat="selectedChat" 
                            :has-chat-selected="!!selectedChatId"
                            :messages-loading="messagesLoading" 
                            :has-processing-message="hasProcessingMessage" 
                            :project-sources="projectSources"
                            :selected-sources="selectedSources"
                            :tags="tags"
                            :selected-tags="selectedTags"
                        />
                    </keep-alive>
                </pane>

                <!-- Studio (Artifacts) Pane -->
                <pane :size="artifactsPaneSize" :min-size="15">
                    <ArtifactsSidebar 
                        :artifact="artifact" 
                        :artifacts="artifacts" 
                        :artifacts-loading="artifactsLoading"
                        :artifact-prompts="artifactPrompts" 
                        :user-role="myRole" 
                        class="tw-w-full"
                    />
                </pane>
            </splitpanes>
        </div>

        <!-- Mobile view - Already uses v-show which preserves state -->
        <div class="tw-block md:tw-hidden tw-flex-1 tw-min-h-0 tw-overflow-hidden">
            <div v-show="activeTab === 'sources'" class="tw-h-full tw-overflow-hidden">
                <SourcesSidebar 
                    :project-sources="projectSources" 
                    :sources-loading="sourcesLoading"
                    :sources-error="sourcesError" 
                    :selected-sources="selectedSources"
                    @retry-loading="handleSourcesRetryLoading" 
                    :tags="tags" 
                    :user-role="myRole" 
                />
            </div>
            <div v-show="activeTab === 'chat'" class="tw-h-full tw-overflow-hidden">
                <keep-alive>
                    <ChatView 
                        :key="'chat-view-mobile'"
                        :messages="messages" 
                        :selected-chat="selectedChat" 
                        :has-chat-selected="!!selectedChatId"
                        :messages-loading="messagesLoading" 
                        :has-processing-message="hasProcessingMessage" 
                        :project-sources="projectSources"
                        :selected-sources="selectedSources"
                        :tags="tags"
                        :selected-tags="selectedTags"
                    />
                </keep-alive>
            </div>
            <div v-show="activeTab === 'artifacts'" class="tw-h-full tw-overflow-hidden">
                <ArtifactsSidebar 
                    :artifact="artifact" 
                    :artifacts="artifacts" 
                    :artifacts-loading="artifactsLoading"
                    :artifact-prompts="artifactPrompts" 
                    :selected-sources="selectedSources" 
                    :user-role="myRole" 
                />
            </div>
        </div>
    </q-page>
</template>
<script setup>
import SourcesSidebar from 'src/components/ProjectView/Sources/SourcesSidebar.vue';
import ChatView from 'src/components/ProjectView/Chat/ChatView.vue';
import ArtifactsSidebar from 'src/components/ProjectView/Artifacts/ArtifactsSidebar.vue';
import { Splitpanes, Pane } from 'splitpanes';
import 'splitpanes/dist/splitpanes.css';
import { ref, onMounted, onUnmounted, computed, watch } from 'vue';
import { useEventBus } from 'src/utils/eventBus';
import { useChatSidebar } from 'src/composables/useChats';
import { useArtifactsCollection } from 'src/composables/useArtifacts';
import { useSourcesCollection } from 'src/composables/useSources';
import { useAuthStore } from 'src/stores/auth';
import { useRouteParams } from '@vueuse/router'
import { useProjectDetails } from 'src/composables/useProjectDetails';
import { storeToRefs } from 'pinia';
import { watchOnce } from '@vueuse/core';
const projectId = useRouteParams('projectId').value

// Composables for data fetching and logic
const {
    messages, messagesLoading, hasProcessingMessage, setupMessageListener,
    clearMessages, sendMessageWithChatCreation, cleanup: cleanupChats
} = useChatSidebar(projectId)
const {
    artifacts, loading: artifactsLoading, setupFirestoreListener,
    setupArtifactPromptsListener, cleanup: cleanupArtifacts, artifactPrompts
} = useArtifactsCollection()
const {
    projectSources, loading: sourcesLoading, error: sourcesError, tags,
    selectedSources, initializeSourcesListener: initializeSources,
    retryLoading: retrySourcesLoading, cleanup: cleanupSources
} = useSourcesCollection(projectId)

const selectedTags = ref([])

const selectedChatId = ref(null)
const selectedChat = ref(null)
const artifact = ref(null)
const { user } = storeToRefs(useAuthStore())
const { members, loadProjectDetails } = useProjectDetails(projectId)



const { emit, on, off, EVENTS } = useEventBus()
const authStore = useAuthStore()
const myRole = computed(() => {
    let _member = members.value.find(member => member.id === user.value?.uid)
    return _member?.role
})

const activeTab = ref('chat')

const sourcesPaneSize = ref(20)
const chatPaneSize = ref(55)
const artifactsPaneSize = ref(25)

const handleResized = (panes) => {
    sourcesPaneSize.value = panes[0].size
    chatPaneSize.value = panes[1].size
    if (panes[2]) {
        artifactsPaneSize.value = panes[2].size
    }
}

watch(artifact, (newArtifact, oldArtifact) => {
    if (newArtifact && !oldArtifact) {
        // Optionally adjust sizes when an artifact is opened
        if (chatPaneSize.value > 50) {
            chatPaneSize.value = 50
            artifactsPaneSize.value = 30
            sourcesPaneSize.value = 20
        }
    }
})


const handleChatSelected = (chat) => {
    clearMessages()
    selectedChatId.value = chat.id
    selectedChat.value = chat
    setupMessageListener(chat.id)
    activeTab.value = 'chat'
    emit(EVENTS.NOTIFICATION_SHOW, { type: 'success', message: `Opened chat: ${chat.title}`, duration: 2000 })
}

const handleSendMessage = async (messageText) => {
    const selectedSourcesData = projectSources.value.filter(source => selectedSources.value.includes(source.id))
    try {
        const result = await sendMessageWithChatCreation(
            messageText, selectedChatId.value, authStore.displayName,
            authStore.userId, selectedSourcesData, selectedTags.value
        )
        if (result.success) {
            if (result.newChat) {
                selectedChatId.value = result.newChat.id
                selectedChat.value = result.newChat
                setupMessageListener(result.newChat.id)
                activeTab.value = 'chat'
                emit(EVENTS.NOTIFICATION_SHOW, { type: 'success', message: 'New chat created', duration: 2000 })
            }
        } else {
            throw new Error(result.error || 'Failed to send message')
        }
    } catch (error) {
        console.error('Failed to send message:', error)
        emit(EVENTS.NOTIFICATION_SHOW, { type: 'error', message: 'Failed to send message. Please try again.', duration: 3000 })
    }
}

const handleChatError = (errorMessage) => {
    emit(EVENTS.NOTIFICATION_SHOW, { type: 'error', message: `Chat Error: ${errorMessage}`, duration: 5000 })
}

const handleArtifactSelected = (selectedArtifact) => {
    artifact.value = artifacts.value.find(artifact => artifact.id === selectedArtifact.id) || selectedArtifact
    activeTab.value = 'artifacts'
}

watch(artifacts, (newArtifacts) => {
    if (artifact.value && artifact.value.id) {
        const updatedArtifact = newArtifacts.find(a => a.id === artifact.value.id)
        if (updatedArtifact) {
            artifact.value = updatedArtifact
        } else {
            artifact.value = null // Artifact was deleted, clear the view
        }
    }
}, { deep: true })

const handleArtifactBack = () => {
    artifact.value = null
    // clearSelectedArtifact()
}

const handleArtifactsError = (errorMessage) => {
    emit(EVENTS.NOTIFICATION_SHOW, { type: 'error', message: `Artifacts Error: ${errorMessage}`, duration: 5000 })
}

const handleClearChat = () => {
    clearMessages()
    selectedChatId.value = null
    selectedChat.value = null
    emit(EVENTS.NOTIFICATION_SHOW, { type: 'info', message: 'Ready for new conversation', duration: 1500 })
}

const handleSourcesSelectionChanged = (data) => {
    selectedSources.value = data.selectedSources
    if (data.selectedCount > 0) {
        emit(EVENTS.NOTIFICATION_SHOW, { type: 'info', message: `${data.selectedCount} source${data.selectedCount === 1 ? '' : 's'} selected`, duration: 1500 })
    }
}

const handleTagsSelectionChanged = (data) => {
    selectedTags.value = data.selectedTags
}

const handleSourcesRetryLoading = () => { retrySourcesLoading() }
const handleSourcesAdd = () => { emit(EVENTS.NOTIFICATION_SHOW, { type: 'info', message: 'Add sources functionality coming soon!', duration: 2000 }) }

watchOnce(myRole, () => { initializeSources(myRole.value) })

onMounted(() => {
    loadProjectDetails()
    setupFirestoreListener()
    setupArtifactPromptsListener()
    
    on(EVENTS.CHAT_SELECTED, handleChatSelected)
    on(EVENTS.CHAT_CLEAR, handleClearChat)
    on(EVENTS.MESSAGE_SENT, handleSendMessage)
    on(EVENTS.CHAT_HISTORY_ERROR, handleChatError)
    on(EVENTS.CHAT_MESSAGES_ERROR, handleChatError)
    on(EVENTS.ARTIFACT_SELECTED, handleArtifactSelected)
    on(EVENTS.ARTIFACT_BACK, handleArtifactBack)
    on(EVENTS.ARTIFACTS_ERROR, handleArtifactsError)
    on(EVENTS.SOURCES_SELECTION_CHANGED, handleSourcesSelectionChanged)
    on('TAGS_SELECTION_CHANGED', handleTagsSelectionChanged)
    on(EVENTS.SOURCES_ADD, handleSourcesAdd)
})

onUnmounted(() => {
    off(EVENTS.CHAT_SELECTED, handleChatSelected)
    off(EVENTS.CHAT_CLEAR, handleClearChat)
    off(EVENTS.MESSAGE_SENT, handleSendMessage)
    off(EVENTS.CHAT_HISTORY_ERROR, handleChatError)
    off(EVENTS.CHAT_MESSAGES_ERROR, handleChatError)
    off(EVENTS.ARTIFACT_SELECTED, handleArtifactSelected)
    off(EVENTS.ARTIFACT_BACK, handleArtifactBack)
    off(EVENTS.ARTIFACTS_ERROR, handleArtifactsError)
    off(EVENTS.SOURCES_SELECTION_CHANGED, handleSourcesSelectionChanged)
    off('TAGS_SELECTION_CHANGED', handleTagsSelectionChanged)
    off(EVENTS.SOURCES_ADD, handleSourcesAdd)

    cleanupChats()
    cleanupArtifacts()
    cleanupSources()
})
</script>
<style scoped>
:deep(.splitpanes__splitter) {
    width: 6px;
    background-color: transparent;
    cursor: col-resize;
    position: relative;
    transition: background-color 0.2s ease;
    display: flex;
    justify-content: center;
    align-items: center;
}

:deep(.splitpanes__splitter::before) {
    content: '';
    position: absolute;
    left: 2px;
    height: 60px;
    width: 2px;
    background-color: var(--colors-border-border-secondary);
    border-radius: 4px;
    transition: background-color 0.2s ease, height 0.2s ease;
}

:deep(.splitpanes__splitter:hover::before) {
    background-color: var(--colors-border-border-primary);
    height: 100px;
}

:deep(.splitpanes__pane) {
    background-color: transparent;
    transition: none !important;
    cursor: default;
    overflow: hidden;
}

* {
    transition: none !important;
}
</style>