<template>
    <div class="tw-relative tw-h-full tw-overflow-hidden">
        <aside :class="sidebarClasses">
            <template v-if="!isCollapsed || isMobileView">
                <div :class="[
                    'tw-w-full tw-h-full tw-flex tw-flex-col tw-bg-background-primary',
                    // Desktop styling
                    'md:tw-border md:tw-border-border-secondary md:tw-shadow-lg md:tw-rounded-xl',
                    // Mobile styling - no borders, full width
                    'tw-border-0 tw-shadow-none tw-rounded-none md:tw-border md:tw-shadow-lg md:tw-rounded-xl'
                ]">
                    <!-- Header - Hidden on mobile, shown on desktop -->
                    <div
                        class="tw-hidden md:tw-flex tw-p-4 tw-border-b tw-border-border-secondary tw-items-center tw-justify-between tw-flex-shrink-0">
                        <h2 class="tw-text-text-primary tw-text-lg tw-font-medium">Sources</h2>
                        <UIButton @click="toggleCollapse" hierarchy="secondary" size="sm" icon-only
                            icon-left="layout-left-icon" />
                    </div>

                    <!-- Action Buttons -->
                    <div class="tw-p-4 tw-flex tw-gap-4 tw-flex-shrink-0">
                        <UIButton hierarchy="secondary" size="md" icon-left="plus-icon" class="tw-w-full"
                            @click="handleAddSources">
                            Add
                        </UIButton>
                        <UIButton hierarchy="secondary" size="md" icon-left="plus-icon" class="tw-w-full" disabled>
                            Discover
                            <span
                                class="tw-ml-2 tw-bg-brand-100 tw-text-brand-700 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-brand-200">Soon</span>
                        </UIButton>
                    </div>

                    <!-- Search and Filter -->
                    <div class="tw-px-4 tw-pb-4 tw-flex tw-gap-4 tw-flex-shrink-0">
                        <div class="tw-relative tw-flex-1">
                            <UIInput v-model="searchQuery" placeholder="Search sources" icon-left="search-md-icon"
                                size="md" />

                        </div>
                        <div class="tw-relative">
                            <UIButton @click="isFilterMenuOpen = true" hierarchy="secondary" size="md" icon-only
                                icon-left="filter-funnel01-icon" />
                            <!-- Active filter indicator -->
                            <div v-if="activeFilterCount > 0"
                                class="tw-absolute -tw-top-1 -tw-right-1 tw-bg-brand-600 tw-text-white tw-text-xs tw-rounded-full tw-w-5 tw-h-5 tw-flex tw-items-center tw-justify-center tw-font-medium">
                                {{ activeFilterCount }}
                            </div>
                        </div>
                    </div>

                    <!-- Active Filters Display -->
                    <div v-if="hasActiveFilters" class="tw-px-4 tw-pb-4 tw-flex-shrink-0">
                        <div class="tw-flex tw-flex-wrap tw-gap-2 tw-items-center">
                            <span class="tw-text-text-tertiary tw-text-xs tw-font-medium">Filters:</span>

                            <!-- Type filters -->
                            <div v-for="type in activeFilters.types" :key="`type-${type}`"
                                class="tw-bg-blue-50 tw-text-blue-700 tw-px-2 tw-py-1 tw-rounded-md tw-text-xs tw-flex tw-items-center tw-gap-1">
                                <span>{{ getTypeLabel(type) }}</span>
                                <button @click="removeFilter('types', type)"
                                    class="tw-text-blue-500 hover:tw-text-blue-700">
                                    <span class="tw-text-xs">×</span>
                                </button>
                            </div>

                            <!-- Creator filters -->
                            <div v-for="creatorId in activeFilters.creators" :key="`creator-${creatorId}`"
                                class="tw-bg-green-50 tw-text-green-700 tw-px-2 tw-py-1 tw-rounded-md tw-text-xs tw-flex tw-items-center tw-gap-1">
                                <span>{{ getCreatorName(creatorId) }}</span>
                                <button @click="removeFilter('creators', creatorId)"
                                    class="tw-text-green-500 hover:tw-text-green-700">
                                    <span class="tw-text-xs">×</span>
                                </button>
                            </div>

                            <!-- Tag filters -->
                            <div v-for="tag in activeFilters.tags" :key="`tag-${tag}`"
                                class="tw-bg-purple-50 tw-text-purple-700 tw-px-2 tw-py-1 tw-rounded-md tw-text-xs tw-flex tw-items-center tw-gap-1">
                                <span>{{ tag }}</span>
                                <button @click="removeFilter('tags', tag)"
                                    class="tw-text-purple-500 hover:tw-text-purple-700">
                                    <span class="tw-text-xs">×</span>
                                </button>
                            </div>

                            <!-- Speaker filters -->
                            <div v-for="speaker in activeFilters.speakers" :key="`speaker-${speaker}`"
                                class="tw-bg-yellow-50 tw-text-yellow-700 tw-px-2 tw-py-1 tw-rounded-md tw-text-xs tw-flex tw-items-center tw-gap-1">
                                <span>{{ speaker }}</span>
                                <button @click="removeFilter('speakers', speaker)"
                                    class="tw-text-yellow-500 hover:tw-text-yellow-700">
                                    <span class="tw-text-xs">×</span>
                                </button>
                            </div>

                            <!-- Clear all button -->
                            <button @click="clearAllFilters"
                                class="tw-text-text-tertiary hover:tw-text-text-primary tw-text-xs tw-underline">
                                Clear all
                            </button>
                        </div>
                    </div>

                    <!-- Sources List -->
                    <div class="tw-flex-1 tw-overflow-y-auto tw-px-4 tw-relative">
                        <div v-if="sourcesLoading" class="tw-flex tw-items-center tw-justify-center tw-py-10">
                            <div class="tw-text-text-secondary">Loading sources...</div>
                        </div>

                        <div v-else-if="sourcesError"
                            class="tw-flex tw-flex-col tw-items-center tw-justify-center tw-py-10 tw-gap-2">
                            <p class="tw-text-text-secondary tw-font-medium">Failed to load sources</p>
                            <p class="tw-text-text-tertiary tw-text-sm">{{ sourcesError }}</p>
                            <UIButton @click="$emit('retry-loading')" hierarchy="secondary" size="sm">
                                Retry
                            </UIButton>
                        </div>

                        <div v-else>
                            <div
                                class="tw-bg-background-primary tw-p-3 tw-flex tw-items-center tw-justify-between tw-rounded-lg">
                                <span class="tw-text-text-secondary tw-font-medium tw-text-sm">
                                    {{ getResultsText() }}
                                    <span v-if="selectedSources.length > 0" class="tw-text-text-tertiary">
                                        ({{ selectedSources.length }} selected)
                                    </span>
                                </span>
                                <UICheckbox v-model="selectAll" />
                            </div>
                            <div class="tw-my-2 tw-border-b tw-border-border-secondary"></div>

                            <div v-if="filteredSources.length > 0" class="tw-space-y-2">
                                <div v-for="source in filteredSources" :key="source.id">
                                    <SourceCard :file="source" :author="getCreatorName(source.metadata.createdBy)"
                                        :selected="selectedSources.includes(source.id)"
                                        :owner="projectUsers.find(user => user.userId === source.created_by)"
                                        @update:selected="handleSourceSelection(source.id)"
                                        @view="handleViewSource(source)" @edit="handleEditSource(source)"
                                        @delete="handleRemoveSource(source)" :user-role="userRole" />
                                </div>
                            </div>

                            <div v-else-if="!sourcesLoading && projectSources.length === 0"
                                class="tw-text-center tw-py-10">
                                <p class="tw-text-text-secondary tw-font-medium">No sources yet</p>
                                <p class="tw-text-text-tertiary tw-text-sm">Upload your first source to get started.
                                </p>
                                <UIButton @click="handleAddSources" hierarchy="primary" size="sm" class="tw-mt-4"
                                    icon-left="plus-icon">
                                    Add Source
                                </UIButton>
                            </div>

                            <div v-else-if="filteredSources.length === 0 && (hasActiveFilters || searchQuery)"
                                class="tw-text-center tw-py-10">
                                <p class="tw-text-text-secondary tw-font-medium">No results found</p>
                                <p class="tw-text-text-tertiary tw-text-sm">
                                    {{ hasActiveFilters ? 'Try adjusting your filters or search.' : `Try adjusting your
                                    search.` }}
                                </p>
                                <UIButton v-if="hasActiveFilters" @click="clearAllFilters" hierarchy="secondary"
                                    size="sm" class="tw-mt-2">
                                    Clear Filters
                                </UIButton>
                            </div>
                        </div>
                    </div>
                </div>
            </template>

            <!-- Collapsed State (Desktop only) -->
            <template v-else-if="!isMobileView">
                <div
                    class="tw-w-auto tw-h-full tw-flex tw-flex-col tw-items-center tw-p-3 tw-border tw-border-border-secondary tw-shadow-lg tw-rounded-xl tw-bg-background-primary">
                    <div class="tw-pb-3 tw-border-b tw-border-border-secondary tw-flex">
                        <UIButton @click="toggleCollapse" hierarchy="secondary" size="sm" icon-only
                            icon-left="layout-right-icon" />
                    </div>

                    <div class="tw-mt-4 tw-space-y-4">
                        <div class="tw-flex tw-justify-center tw-relative">
                            <UIButton hierarchy="secondary" size="md" icon-only icon-left="plus-icon"
                                @click="handleAddSources" />
                        </div>

                        <div v-if="!sourcesLoading && projectSources.length > 0" class="tw-space-y-2">
                            <SourceCard v-for="source in projectSources.slice(0, 6)" :key="source.id" :file="source"
                                display-mode="iconOnly" />

                            <div v-if="projectSources.length > 6"
                                class="tw-flex tw-justify-center tw-text-text-tertiary tw-text-xs tw-text-center">
                                +{{ projectSources.length - 6 }} more
                            </div>
                        </div>
                    </div>
                </div>
            </template>
        </aside>

        <!-- Filter Menu (Slide-out Panel) -->
        <transition name="slide">
            <div v-if="isFilterMenuOpen" 
                 class="tw-absolute tw-top-0 tw-right-0 tw-bottom-0 tw-w-full tw-max-w-sm tw-z-40">
                <!-- Add a backdrop to prevent interaction with sidebar -->
                <div class="tw-absolute tw-inset-0" @click="isFilterMenuOpen = false"></div>
                <FilterMenu 
                    :project-sources="projectSources" 
                    :current-filters="activeFilters"
                    @close="isFilterMenuOpen = false" 
                    @apply-filters="handleApplyFilters"
                    class="tw-relative tw-h-full"
                    :project-users="projectUsers" />
            </div>
        </transition>
    </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import UICheckbox from 'src/components/ui/UICheckbox.vue';
import SourceCard from './SourceCard.vue';
import FilterMenu from './FilterMenu.vue';
import { useEventBus } from 'src/utils/eventBus';
import EditSourceDialog from 'src/components/dialogs/EditSourceDialog.vue';
import { useQuasar } from 'quasar';
import { useSourcesCollection } from 'src/composables/useSources';
import ConfirmationDialog from 'src/components/dialogs/confirmationDialog.vue';
import SourceViewDialog from 'src/components/dialogs/SourceViewDialog.vue';
import { useProjects } from 'src/composables/useProjects';
import { useRouteParams } from '@vueuse/router';
const { deleteSource } = useSourcesCollection()
const projectId = useRouteParams('projectId').value

const props = defineProps({
    projectSources: {
        type: Array,
        default: () => []
    },
    sourcesLoading: {
        type: Boolean,
        default: false
    },
    sourcesError: {
        type: String,
        default: null
    },
    selectedSources: {
        type: Array,
        default: () => []
    },
    tags: {
        type: Array,
        default: () => []
    },
    userRole: {
        type: String,
        default: 'chat-only'
    }
});

defineEmits(['retry-loading']);

const { emit: emitEvent, on, off, EVENTS } = useEventBus();
const quasar = useQuasar()
const { getProjectUsers } = useProjects()
const isCollapsed = ref(false);
const projectUsers = ref([])
const isFilterMenuOpen = ref(false);
const searchQuery = ref('');

// Mobile detection
const isMobileView = ref(false);

const checkMobileView = () => {
    isMobileView.value = window.innerWidth < 768; // md breakpoint in Tailwind
};

// Filter state
const activeFilters = ref({
    types: [],
    creators: [],
    tags: [],
    speakers: []
});
const getCreatorName = (id) => {
    // Check both userId and id fields for matching
    const user = projectUsers.value.find(user => user.userId === id || user.id === id)
    if (user) {
        const firstName = user.firstName || '';
        const lastName = user.lastName || '';
        if (firstName || lastName) return `${firstName} ${lastName}`.trim();
        if (user.email) {
            // Extract name from email if no first/last name
            const emailUsername = user.email.split('@')[0];
            const nameParts = emailUsername.split(/[._-]/);
            if (nameParts.length >= 2) {
                return nameParts.map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()).join(' ');
            }
            return emailUsername.charAt(0).toUpperCase() + emailUsername.slice(1).toLowerCase();
        }
    }
    return 'Unknown User'
}
// Type mapping for better labels
const typeLabels = {
    'PDF': 'PDF',
    'APPLICATION/PDF': 'PDF',
    'URL': 'Website',
    'IMAGE': 'Image',
    'VIDEO': 'Video',
    'RECORDING': 'Recording',
    'MEETING': 'Meeting',
    'CODE': 'Code',
    'FILE': 'File',
    'DOCUMENT': 'Document'
};

// Get type label helper
const getTypeLabel = (type) => typeLabels[type] || type;

// Computed for filtered sources with enhanced logic
const filteredSources = computed(() => {
    let sources = [...props.projectSources];

    // Apply search filter
    if (searchQuery.value) {
        const query = searchQuery.value.toLowerCase();
        sources = sources.filter(source =>
            source.title.toLowerCase().includes(query) ||
            (source.tags && source.tags.some(tag => tag.toLowerCase().includes(query))) ||
            source.author?.name?.toLowerCase().includes(query) ||
            source.description?.toLowerCase().includes(query)
        );
    }

    // Apply type filter
    if (activeFilters.value.types.length > 0) {
        sources = sources.filter(source => activeFilters.value.types.includes(source.type));
    }

    // Apply creator filter
    if (activeFilters.value.creators.length > 0) {
        sources = sources.filter(source => activeFilters.value.creators.includes(source.metadata?.createdBy));
    }

    // Apply tag filter
    if (activeFilters.value.tags.length > 0) {
        sources = sources.filter(source =>
            source.tags && source.tags.some(tag => activeFilters.value.tags.includes(tag))
        );
    }

    // Apply speaker filter
    if (activeFilters.value.speakers.length > 0) {
        sources = sources.filter(source =>
            source.type === 'meeting' &&
            source.speakers &&
            source.speakers.some(speaker => activeFilters.value.speakers.includes(speaker.name))
        );
    }

    return sources;
});

const selectAll = computed({
    get() {
        return filteredSources.value.length > 0 &&
            filteredSources.value.every(source => props.selectedSources.includes(source.id));
    },
    set(value) {
        if (value) {
            const allFilteredIds = filteredSources.value.map(s => s.id);
            const newSelections = [...new Set([...props.selectedSources, ...allFilteredIds])];
            emitEventBusUpdate(newSelections);
        } else {
            const filteredIds = new Set(filteredSources.value.map(s => s.id));
            const newSelections = props.selectedSources.filter(id => !filteredIds.has(id));
            emitEventBusUpdate(newSelections);
        }
    }
});

// Updated sidebarClasses for responsive width and mobile collapse prevention
const sidebarClasses = computed(() => [
    // Never collapsed on mobile, responsive width
    (isCollapsed.value && !isMobileView.value) ? 'tw-w-auto' : 'tw-w-full',
    'tw-h-full'
]);

// Filter-related computed properties
const hasActiveFilters = computed(() => {
    return activeFilters.value.types.length > 0 ||
        activeFilters.value.creators.length > 0 ||
        activeFilters.value.tags.length > 0 ||
        activeFilters.value.speakers.length > 0;
});

const activeFilterCount = computed(() => {
    return activeFilters.value.types.length +
        activeFilters.value.creators.length +
        activeFilters.value.tags.length +
        activeFilters.value.speakers.length;
});

// Results text helper
const getResultsText = () => {
    const total = props.projectSources.length;
    const filtered = filteredSources.value.length;

    if (hasActiveFilters.value || searchQuery.value) {
        return `${filtered} of ${total} sources`;
    }

    return `Select all resources (${total})`;
};

// Filter management functions
const handleApplyFilters = (filters) => {
    activeFilters.value = filters;
};

const removeFilter = (filterType, value) => {
    const index = activeFilters.value[filterType].indexOf(value);
    if (index > -1) {
        activeFilters.value[filterType].splice(index, 1);
    }
};

const clearAllFilters = () => {
    activeFilters.value = {
        types: [],
        creators: [],
        tags: [],
        speakers: []
    };
    searchQuery.value = '';
};

// Source management functions
const handleRemoveSource = async (source) => {
    quasar.dialog({
        component: ConfirmationDialog,
        componentProps: {
            title: 'Are you sure you want to delete this source?',
            message: 'This action cannot be undone.',
            confirmText: 'Delete',
            destructive: true
        }
    }).onOk(async () => {
        try {
            quasar.loading.show()
            await deleteSource(source.id, source.projectId)
        } catch (error) {
            console.error(error)
        } finally {
            quasar.loading.hide()
        }
    })
}

// Modified to prevent collapse on mobile
const toggleCollapse = () => {
    // Only allow collapse/expand on desktop
    if (!isMobileView.value) {
        isCollapsed.value = !isCollapsed.value;
    }
};

const handleViewSource = (source) => {
    if (source.type === 'meeting') {
        window.open(`/project/${source.projectId}/meeting/${source.id}`, '_blank');
    } else if (source.type === 'recording' || source.type === 'video' || source.type === 'audio') {
        window.open(`/project/${source.projectId}/recording/${source.id}`, '_blank');
    } else {
        quasar.dialog({ component: SourceViewDialog, componentProps: { source,creator:getCreatorName(source.metadata?.createdBy) } })
    }
};

const handleEditSource = (source) => {
    quasar.dialog({ component: EditSourceDialog, componentProps: { source } })
}

const handleSourceSelection = (sourceId) => {
    const currentSelections = [...props.selectedSources];
    const index = currentSelections.indexOf(sourceId);

    if (index > -1) {
        currentSelections.splice(index, 1);
    } else {
        currentSelections.push(sourceId);
    }

    emitEventBusUpdate(currentSelections);
};

const handleAddSources = () => {
    emitEvent(EVENTS.ADD_RESOURCE_OPEN);
};

const emitEventBusUpdate = (selectedIds) => {
    emitEvent(EVENTS.SOURCES_SELECTION_CHANGED, {
        selectedSources: selectedIds,
        selectedCount: selectedIds.length,
        allSources: props.projectSources
    });
};

const handleSourcesRemove = (data) => {
    const currentSelections = [...props.selectedSources];
    const index = currentSelections.indexOf(data.sourceId);
    if (index > -1) {
        currentSelections.splice(index, 1);
        emitEventBusUpdate(currentSelections);
    }
};

const handleSourcesClearAll = () => {
    emitEventBusUpdate([]);
};

// Modified to only collapse on desktop
const handleArtifactSelected = () => {
    // Only collapse on desktop when artifact is selected
    if (!isMobileView.value) {
        isCollapsed.value = true;
    }
    isFilterMenuOpen.value = false;
};

onMounted(async () => {

    projectUsers.value = await getProjectUsers(projectId)
    checkMobileView();
    window.addEventListener('resize', checkMobileView);

    // Event listeners
    on(EVENTS.ARTIFACT_SELECTED, handleArtifactSelected);
    on(EVENTS.SOURCES_REMOVE, handleSourcesRemove);
    on(EVENTS.SOURCES_CLEAR_ALL, handleSourcesClearAll);
});

onUnmounted(() => {
    // Clean up resize listener
    window.removeEventListener('resize', checkMobileView);

    // Clean up event listeners
    off(EVENTS.ARTIFACT_SELECTED, handleArtifactSelected);
    off(EVENTS.SOURCES_REMOVE, handleSourcesRemove);
    off(EVENTS.SOURCES_CLEAR_ALL, handleSourcesClearAll);
});
</script>

<style scoped>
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

.slide-enter-active,
.slide-leave-active {
    transition: transform 0.3s ease;
}

.slide-enter-from,
.slide-leave-to {
    transform: translateX(100%);
}
</style>
