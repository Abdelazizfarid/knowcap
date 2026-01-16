<template>
    <aside :class="sidebarClasses">
        <template v-if="artifact">

            <ArtifactView :artifact="artifact" />
        </template>

        <template v-else>
            <template v-if="!isCollapsed">
                <div :class="[
                    'tw-w-full tw-h-full tw-flex tw-flex-col tw-bg-background-primary',
                    'md:tw-border md:tw-border-border-secondary md:tw-shadow-lg md:tw-rounded-xl',
                    'tw-border-0 tw-shadow-none tw-rounded-none md:tw-border md:tw-shadow-lg md:tw-rounded-xl'
                ]">

                    <div
                        class="tw-hidden md:tw-flex tw-p-4 tw-border-b tw-border-border-secondary tw-items-center tw-justify-between tw-flex-shrink-0">
                        <h2 class="tw-text-text-primary tw-text-lg tw-font-medium">Studio</h2>
                        <UIButton @click="toggleCollapse" hierarchy="secondary" size="sm" icon-only
                            icon-left="layout-right-icon" />
                    </div>



                    <div class="tw-p-4 tw-grid tw-grid-cols-2 tw-gap-4 tw-border-b tw-border-border-secondary"
                        v-if="artifactPrompts.length > 0">
                        <div v-for="artifactPrompt in sortedArtifactPrompts" :key="artifactPrompt.id"
                            class="tw-relative">
                            <q-tooltip anchor="top middle" self="bottom middle"
                                class="tw-bg-background-secondary tw-text-text-primary tw-text-sm tw-px-3 tw-py-2 tw-rounded-md tw-shadow-lg tw-max-w-xs">
                                <div class="tw-space-y-1">
                                    <p class="tw-font-medium">This artifact requires:</p>
                                    <p class="tw-text-text-secondary">{{
                                        formatAcceptedTypes(artifactPrompt.acceptedSourceTypes) }}</p>
                                    <div class="tw-text-text-tertiary tw-text-xs tw-mt-2">
                                        <p v-if="selectedSources.length === 0">
                                            Select sources to continue
                                        </p>
                                        <p
                                            v-else-if="artifactPrompt.maxSources && selectedSources.length > artifactPrompt.maxSources">
                                            This artifact accepts a maximum of {{ artifactPrompt.maxSources }} source{{
                                                artifactPrompt.maxSources > 1 ? 's' : ''
                                            }}. You have selected {{ selectedSources.length }}.
                                        </p>
                                        <p v-else>
                                            Your selected sources don't match the requirements
                                        </p>
                                    </div>
                                </div>
                            </q-tooltip>

                            <ArtifactSuggestion :title="artifactPrompt.title" :subtitle="artifactPrompt.subtitle"
                                :icon="artifactPrompt.icon" :bg-color="artifactPrompt.color"
                                :icon-color="artifactPrompt.color"
                                :class="isArtifactPromptEnabled(artifactPrompt) ? 'tw-opacity-100 tw-cursor-pointer' : 'tw-opacity-50 tw-cursor-not-allowed'"
                                @click="isArtifactPromptEnabled(artifactPrompt) && initiateArtifactCreation(artifactPrompt.id)" />
                        </div>
                    </div>
                    <div class="tw-p-4 tw-flex tw-gap-4 tw-flex-shrink-0">
                        <div class="tw-relative tw-flex-1">
                            <UIInput v-model="searchQuery" placeholder="Search Artifacts" icon-left="search-md-icon"
                                size="md" />

                        </div>
                    </div>
                    <div class="tw-flex-1 tw-overflow-y-auto tw-p-3 tw-pt-0 tw-space-y-3">
                        <div v-if="artifactsLoading" class="tw-flex tw-items-center tw-justify-center tw-py-10">
                            <div class="tw-text-text-secondary">Loading artifacts...</div>
                        </div>

                        <div v-else-if="artifactsError"
                            class="tw-flex tw-flex-col tw-items-center tw-justify-center tw-py-10 tw-gap-2">
                            <p class="tw-text-text-secondary tw-font-medium">Failed to load artifacts</p>
                            <p class="tw-text-text-tertiary tw-text-sm">{{ artifactsError }}</p>
                            <UIButton @click="retryLoading" hierarchy="secondary" size="sm">
                                Retry
                            </UIButton>
                        </div>

                        <div v-else-if="artifacts.length === 0 && pendingArtifacts.length === 0"
                            class="tw-flex tw-flex-col tw-items-center tw-justify-center tw-py-10">
                            <p class="tw-text-text-secondary tw-font-medium">No artifacts yet</p>
                            <p class="tw-text-text-tertiary tw-text-sm">Create your first artifact from a chat
                                conversation.</p>
                        </div>

                        <div v-else class="tw-space-y-3">
                            <template v-for="pendingArtifact in pendingArtifacts" :key="`pending-${pendingArtifact.id}`">
                                <FailedArtifactCard
                                    v-if="pendingArtifact.status === 'failed'"
                                    :artifact="pendingArtifact"
                                    @dismiss="handleDismissFailedArtifact"
                                />
                                <ArtifactSkeleton v-else />
                            </template>
                            <div v-for="artifactItem in filteredArtifacts" :key="artifactItem.id">

                                <ArtifactCard :user-role="userRole" :color="artifactItem.color" :icon="artifactItem.icon" :id="artifactItem.id"
                                    :title="artifactItem.name" :timestamp="artifactItem.timestamp"
                                    :owner="artifactItem.metadata.createdBy" :type="getArtifactType(artifactItem.type)"
                                    :selected="currentSelectedId === artifactItem.id"
                                    @click="selectArtifact(artifactItem)" @edit="handleEditArtifact(artifactItem)"
                                    @delete="handleDeleteArtifact(artifactItem)"
                                    @moveToSources="handleMoveToSources(artifactItem)"
                                    @shareArtifact="handleShareArtifact(artifactItem)" />
                            </div>
                        </div>
                    </div>
                </div>
            </template>

            <template v-else>
                <div
                    class="tw-bg-background-primary tw-rounded-xl tw-border tw-border-border-secondary tw-p-3 tw-flex tw-flex-col tw-gap-4 tw-items-center tw-h-full tw-shadow-xs">
                    <div
                        class="tw-border-b tw-border-border-secondary tw-pb-3 tw-flex tw-items-center tw-justify-center tw-w-full">
                        <button @click="toggleCollapse"
                            class="tw-bg-background-primary tw-rounded-lg tw-border tw-border-border-primary tw-p-2 tw-flex tw-items-center tw-justify-center tw-shadow-[var(--shadows-shadow-xs-skeuomorphic-box-shadow,0px_1px_2px_0px_rgba(255,255,255,0.00),inset_0px_-2px_0px_0px_rgba(12,14,18,0.05),inset_0px_0px_0px_1px_rgba(12,14,18,0.18))] tw-transition-all hover:tw-opacity-80">
                            <svg class="tw-w-5 tw-h-5" viewBox="0 0 20 20" fill="none"
                                xmlns="http://www.w3.org/2000/svg">
                                <path
                                    d="M7.5 2.5V17.5M6.5 2.5H13.5C14.9001 2.5 15.6002 2.5 16.135 2.77248C16.6054 3.01217 16.9878 3.39462 17.2275 3.86502C17.5 4.3998 17.5 5.09987 17.5 6.5V13.5C17.5 14.9001 17.5 15.6002 17.2275 16.135C16.9878 16.6054 16.6054 16.9878 16.135 17.2275C15.6002 17.5 14.9001 17.5 13.5 17.5H6.5C5.09987 17.5 4.3998 17.5 3.86502 17.2275C3.39462 16.9878 3.01217 16.6054 2.77248 16.135C2.5 15.6002 2.5 14.9001 2.5 13.5V6.5C2.5 5.09987 2.5 4.3998 2.77248 3.86502C3.01217 3.39462 3.39462 3.01217 3.86502 2.77248C4.3998 2.5 5.09987 2.5 6.5 2.5Z"
                                    :stroke="'var(--colors-foreground-fg-quaternary-400, #61656c)'"
                                    :stroke-width="'1.66667'" :stroke-linecap="'round'" :stroke-linejoin="'round'" />
                            </svg>
                        </button>
                    </div>

                    <div class="tw-space-y-4 tw-flex tw-flex-col">
                        <ArtifactCard v-for="artifactItem in artifacts.slice(0, 4)" :key="artifactItem.id" :color="artifactItem.color" :icon="artifactItem.icon"
                            :type="getArtifactType(artifactItem.type)" :title="artifactItem.name"
                            :timestamp="artifactItem.timestamp" :selected="currentSelectedId === artifactItem.id"
                            :collapsed="true" @click="selectArtifact(artifactItem)" />
                    </div>
                </div>
            </template>
        </template>
    </aside>
</template>

<script setup>
/*eslint-disable*/
import { ref, computed, onMounted, onUnmounted } from 'vue';
import UIButton from 'src/components/ui/UIButton.vue';
import ArtifactCard from './ArtifactCard.vue';
import ArtifactSuggestion from './ArtifactSuggestion.vue';
import ArtifactView from './ArtifactView.vue';
import { useEventBus } from 'src/utils/eventBus';
import UIInput from 'src/components/ui/UIInput.vue';
import { useQuasar } from 'quasar';
import EditArtifactDialog from 'src/components/dialogs/editArtifactDialog.vue';
import { useArtifactsCollection } from 'src/composables/useArtifacts';
import ConfirmationDialog from 'src/components/dialogs/confirmationDialog.vue';
import ShareArtifactDialog from 'src/components/dialogs/ShareArtifactDialog.vue';
import ArtifactSkeleton from './ArtifactSkeleton.vue';
import FailedArtifactCard from './FailedArtifactCard.vue';

const { transformArtifactToSource, deleteArtifact, deletePendingArtifact, createArtifactFromPrompt, setupPendingArtifacts, pendingArtifacts } = useArtifactsCollection()
const quasar = useQuasar()

const props = defineProps({
    artifact: {
        type: Object,
        default: null
    },
    artifacts: {
        type: Array,
        default: () => []
    },
    artifactsLoading: {
        type: Boolean,
        default: false
    },
    artifactsError: {
        type: String,
        default: null
    },
    artifactPrompts: {
        type: Array,
        default: () => []
    },
    userRole: {
        type: String,
        default: 'member'
    }
});

const searchQuery = ref('');
const { emit, on, off, EVENTS } = useEventBus()

const isCollapsed = ref(false);
const currentSelectedId = ref(null)
const selectedSources = ref([])
const allSources = ref([])

const toggleCollapse = () => {
    isCollapsed.value = !isCollapsed.value;
    emit(EVENTS.SIDEBAR_TOGGLE, { collapsed: isCollapsed.value })
};

const selectArtifact = (artifactItem) => {
    currentSelectedId.value = artifactItem.id
    emit(EVENTS.ARTIFACT_SELECTED, artifactItem)
}

const initiateArtifactCreation = async (promptId) => {
    try {
        quasar.loading.show()
        await createArtifactFromPrompt(promptId, selectedSources.value)
    } catch (error) {
        console.error(error)
    } finally {
        quasar.loading.hide()
    }
}

const handleDismissFailedArtifact = async (pendingArtifactId) => {
    try {
        await deletePendingArtifact(pendingArtifactId);
    } catch (error) {
        console.error('Failed to dismiss failed artifact:', error);
        quasar.notify({
            type: 'negative',
            message: 'Failed to dismiss the failed artifact notification.',
        });
    }
};

const handleDeleteArtifact = async (artifactItem) => {
    quasar.dialog({
        component: ConfirmationDialog, componentProps: {
            title: 'Are you sure you want to delete this artifact?',
            message: 'This action cannot be undone.',
            confirmText: 'Delete',
            destructive: true
        }
    }).onOk(async () => {
        try {
            quasar.loading.show()
            await deleteArtifact(artifactItem.id)
        } catch (error) {
            console.error(error)
        } finally {
            quasar.loading.hide()
        }
    })
}

const retryLoading = () => {
    emit(EVENTS.ARTIFACTS_RETRY)
}

const handleArtifactBack = () => {
    currentSelectedId.value = null
}

const handleSidebarCollapse = () => {
    isCollapsed.value = true
}

const handleSidebarExpand = () => {
    isCollapsed.value = false
}

const handleShareArtifact = (artifactItem) => {
    quasar.dialog({ component: ShareArtifactDialog, componentProps: { artifact: artifactItem } })
}

const handleMoveToSources = async (artifactItem) => {
    try {
        quasar.loading.show()
        await transformArtifactToSource(artifactItem.id)
    } catch (error) {
        console.error(error)
        quasar.notify({
            type: 'negative',
            message: 'Failed to move artifact to sources',
        })
    } finally {
        quasar.loading.hide()
    }
}

const filteredArtifacts = computed(() => {
    if (!searchQuery.value) {
        return props.artifacts;
    }
    return props.artifacts.filter(artifact =>
        artifact.name.toLowerCase().includes(searchQuery.value.toLowerCase())
    );
});

const handleEditArtifact = (artifactItem) => {
    quasar.dialog({ component: EditArtifactDialog, componentProps: { artifact: artifactItem } })
}

const getArtifactType = (type) => {
    const typeMap = {
        'summary': 'summary',
        'report': 'report',
        'analysis': 'report',
        'document': 'report',
        'artifact': 'summary'
    }
    return typeMap[type] || 'summary'
}

const handleSourcesSelectionChanged = (data) => {
    selectedSources.value = data.selectedSources || []
    allSources.value = data.allSources || []
}

const isArtifactPromptEnabled = (artifactPrompt) => {
    if (!selectedSources.value || selectedSources.value.length === 0) {
        return false
    }

    if (artifactPrompt.maxSources && selectedSources.value.length > artifactPrompt.maxSources) {
        return false
    }

    const acceptedTypes = artifactPrompt.acceptedSourceTypes || []

    if (acceptedTypes.length === 0) {
        return true
    }

    const selectedSourceObjects = allSources.value.filter(source =>
        selectedSources.value.includes(source.id)
    )

    return selectedSourceObjects.every(source =>
        acceptedTypes.includes(source.type)
    )
}

const sortedArtifactPrompts = computed(() => {
    return [...props.artifactPrompts].sort((a, b) => {
        const isEnabledA = isArtifactPromptEnabled(a);
        const isEnabledB = isArtifactPromptEnabled(b);
        return Number(isEnabledB) - Number(isEnabledA);
    });
});

const formatAcceptedTypes = (types) => {
    if (!types || types.length === 0) return 'Any source type'

    const typeLabels = {
        'meeting': 'Meetings',
        'recording': 'Recordings',
        'audio': 'Audio files',
        'video': 'Video files',
        'text': 'Text documents',
        'pdf': 'PDF documents',
        'url': 'Web pages',
        'youtube': 'YouTube videos',
        'image': 'Images',
        'code': 'Code files',
        'artifact': 'Artifacts'
    }

    const formatted = types.map(type => typeLabels[type] || type).join(', ')
    return formatted
}

onMounted(() => {
    setupPendingArtifacts()
    on(EVENTS.ARTIFACT_BACK, handleArtifactBack)
    on(EVENTS.SIDEBAR_COLLAPSE, handleSidebarCollapse)
    on(EVENTS.SIDEBAR_EXPAND, handleSidebarExpand)
    on(EVENTS.SOURCES_SELECTION_CHANGED, handleSourcesSelectionChanged)
})

onUnmounted(() => {
    off(EVENTS.ARTIFACT_BACK, handleArtifactBack)
    off(EVENTS.SIDEBAR_COLLAPSE, handleSidebarCollapse)
    off(EVENTS.SIDEBAR_EXPAND, handleSidebarExpand)
    off(EVENTS.SOURCES_SELECTION_CHANGED, handleSourcesSelectionChanged)
})

const sidebarClasses = computed(() => [
    props.artifact
        ? 'tw-w-[100%]'
        : (isCollapsed.value ? 'tw-w-auto' : 'tw-w-full'),
    'tw-h-full'
]);
</script>