<template>
    <div
        class="tw-bg-background-primary tw-rounded-xl tw-border tw-border-border-secondary tw-shadow-xl tw-w-full tw-max-w-sm tw-h-full tw-flex tw-flex-col tw-isolate">
        <header class="tw-p-6 tw-flex tw-items-start tw-justify-between tw-border-b tw-border-border-secondary">
            <div>
                <div class="tw-text-text-primary tw-font-semibold tw-text-lg">Filters</div>
                <div class="tw-text-text-tertiary tw-text-sm">Apply filters to sources data.</div>
            </div>
            <UIButton hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" @click="$emit('close')" />
        </header>

        <div class="tw-flex-1 tw-min-h-0 tw-relative"> <!-- Add tw-min-h-0 and tw-relative -->
            <div class="tw-absolute tw-inset-0 tw-p-6 tw-space-y-6 tw-overflow-y-auto tw-overscroll-contain"> <!-- Use absolute positioning for scroll container -->
          

            <div class="tw-space-y-4">
                <div class="tw-text-text-primary tw-font-semibold tw-text-sm">Source type</div>
                <div class="tw-pl-2 tw-space-y-3">
                    <div v-for="type in displayedSourceTypes" :key="type.id" class="tw-flex tw-items-center tw-gap-2">
                        <UICheckbox :model-value="type.checked" @update:modelValue="updateTypeFilter(type.id, $event)" />
                        <FileTypeIcon :type="type.id" />
                        <span class="tw-text-text-secondary tw-font-medium tw-text-sm">{{ type.label }}</span>
                        <span class="tw-text-text-tertiary tw-text-xs">({{ type.count }})</span>
                    </div>
                    <UIButton v-if="availableSourceTypes.length > displayLimits.types" hierarchy="link" size="sm"
                        @click="toggleShowAllTypes">
                        {{ showAllTypes ? 'Show less' : `${availableSourceTypes.length - displayLimits.types}+ more` }}
                    </UIButton>
                </div>
            </div>

            <div class="tw-space-y-4">
                <div class="tw-text-text-primary tw-font-semibold tw-text-sm">Creator</div>
                <UIInput v-model="creatorSearchQuery" placeholder="Search" icon-left="search-lg-icon" />
                <div class="tw-pl-2 tw-space-y-3">
                    <div v-for="creator in filteredCreators" :key="creator.id"
                        class="tw-flex tw-items-center tw-gap-2">
                        <UICheckbox :model-value="creator.checked"
                            @update:modelValue="updateCreatorFilter(creator.id, $event)" />
                        <div
                            class="tw-w-6 tw-h-6 tw-rounded-full tw-bg-gray-200 tw-flex tw-items-center tw-justify-center tw-text-xs tw-font-medium tw-text-gray-700">
                            {{ getInitials(creator.name) }}
                        </div>
                        <span class="tw-text-text-secondary tw-font-medium tw-text-sm">{{ creator.name }}</span>
                        <span class="tw-text-text-tertiary tw-text-xs">({{ creator.count }})</span>
                    </div>
                    <UIButton v-if="availableCreators.length > displayLimits.creators && !creatorSearchQuery"
                        hierarchy="link" size="sm" @click="toggleShowAllCreators">
                        {{ showAllCreators ? 'Show less' : `${availableCreators.length - displayLimits.creators}+ more`
                        }}
                    </UIButton>
                </div>
            </div>

            <div v-if="availableSpeakers.length > 0" class="tw-space-y-4">
                <div class="tw-text-text-primary tw-font-semibold tw-text-sm">Speakers</div>
                <UIInput v-model="speakerSearchQuery" placeholder="Search" icon-left="search-lg-icon" />
                <div class="tw-pl-2 tw-space-y-3">
                    <div v-for="speaker in filteredSpeakers" :key="speaker.name"
                        class="tw-flex tw-items-center tw-gap-2">
                        <UICheckbox :model-value="speaker.checked"
                            @update:modelValue="updateSpeakerFilter(speaker.name, $event)" />
                        <div
                            class="tw-w-6 tw-h-6 tw-rounded-full tw-bg-gray-200 tw-flex tw-items-center tw-justify-center tw-text-xs tw-font-medium tw-text-gray-700">
                            {{ getInitials(speaker.name) }}
                        </div>
                        <span class="tw-text-text-secondary tw-font-medium tw-text-sm">{{ speaker.name }}</span>
                        <span class="tw-text-text-tertiary tw-text-xs">({{ speaker.count }})</span>
                    </div>
                    <UIButton v-if="availableSpeakers.length > displayLimits.speakers && !speakerSearchQuery"
                        hierarchy="link" size="sm" @click="toggleShowAllSpeakers">
                        {{ showAllSpeakers ? 'Show less' : `${availableSpeakers.length - displayLimits.speakers}+ more`
                        }}
                    </UIButton>
                </div>
            </div>

            <div class="tw-space-y-4">
                <div class="tw-text-text-primary tw-font-semibold tw-text-sm">Tags</div>
                <UIInput v-model="tagSearchQuery" placeholder="Search tags" icon-left="search-lg-icon" />
                <div class="tw-pl-2 tw-space-y-3">
                    <div v-for="tag in filteredTags" :key="tag.name" class="tw-flex tw-items-center tw-gap-2">
                        <UICheckbox :model-value="tag.checked" @update:modelValue="updateTagFilter(tag.name, $event)" />
                        <UITag :text="tag.name" icon="tag01-icon" />
                        <span class="tw-text-text-tertiary tw-text-xs">({{ tag.count }})</span>
                    </div>
                    <UIButton v-if="availableTags.length > displayLimits.tags && !tagSearchQuery" hierarchy="link"
                        size="sm" @click="toggleShowAllTags">
                        {{ showAllTags ? 'Show less' : `${availableTags.length - displayLimits.tags}+ more` }}
                    </UIButton>
                </div>
            </div>
        </div>
        </div>

        <footer class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-between tw-items-center">
            <UIButton hierarchy="secondary" size="md" @click="clearAllFilters">Clear all</UIButton>
            <div class="tw-flex tw-gap-3">
                <UIButton hierarchy="secondary" size="md" @click="$emit('close')">Cancel</UIButton>
                <UIButton hierarchy="primary" size="md" @click="applyFilters">Apply</UIButton>
            </div>
        </footer>
    </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import UICheckbox from 'src/components/ui/UICheckbox.vue';
import UITag from 'src/components/ui/UITag.vue';
import FileTypeIcon from 'src/components/icons/FileTypeIcon.vue';

const props = defineProps({
    projectSources: {
        type: Array,
        default: () => []
    },
    projectUsers: {
        type: Array,
        default: () => []
    },
    currentFilters: {
        type: Object,
        default: () => ({
            types: [],
            creators: [],
            tags: [],
            speakers: []
        })
    }
});

const emit = defineEmits(['close', 'apply-filters']);

const creatorSearchQuery = ref('');
const tagSearchQuery = ref('');
const speakerSearchQuery = ref('');


const showAllTypes = ref(false);
const showAllCreators = ref(false);
const showAllTags = ref(false);
const showAllSpeakers = ref(false);

const displayLimits = {
    types: 5,
    creators: 4,
    tags: 6,
    speakers: 4
};

const selectedTypes = ref(new Set(props.currentFilters.types));
const selectedCreators = ref(new Set(props.currentFilters.creators));
const selectedTags = ref(new Set(props.currentFilters.tags));
const selectedSpeakers = ref(new Set(props.currentFilters.speakers));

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

const tagColors = [
    { iconBgColor: 'tw-bg-brand-50', iconColor: 'tw-text-brand-700' },
    { iconBgColor: 'tw-bg-blue-50', iconColor: 'tw-text-blue-700' },
    { iconBgColor: 'tw-bg-indigo-50', iconColor: 'tw-text-indigo-700' },
    { iconBgColor: 'tw-bg-pink-50', iconColor: 'tw-text-pink-700' },
    { iconBgColor: 'tw-bg-success-50', iconColor: 'tw-text-success-700' },
    { iconBgColor: 'tw-bg-gray-blue-50', iconColor: 'tw-text-gray-blue-700' },
    { iconBgColor: 'tw-bg-purple-50', iconColor: 'tw-text-purple-700' }
];

const getInitials = (name) => {
    if (!name || name === 'Unknown') return 'U';
    return name.split(' ')
        .map(part => part.charAt(0).toUpperCase())
        .join('')
        .substring(0, 2);
};

const availableSourceTypes = computed(() => {
    const typeCounts = {};
    props.projectSources.forEach(source => {
        const type = source.type;
        typeCounts[type] = (typeCounts[type] || 0) + 1;
    });
    const allTypes = Object.entries(typeCounts).map(([type, count]) => ({
        id: type,
        label: typeLabels[type] || type,
        count,
        checked: selectedTypes.value.has(type)
    })).sort((a, b) => b.count - a.count);

    return allTypes;
});

const availableCreators = computed(() => {
    const userMap = new Map(props.projectUsers.map(user => [user.userId, user]));
    const creatorCounts = {};

    props.projectSources.forEach(source => {
        const createdBy = source.metadata?.createdBy;
        let creatorId = 'unknown';
        let creatorName = 'Unknown';

        if (createdBy && userMap.has(createdBy)) {
            const user = userMap.get(createdBy);
            creatorId = user.userId;
            creatorName = `${user.firstName} ${user.lastName}`;
        }

        if (!creatorCounts[creatorId]) {
            creatorCounts[creatorId] = {
                id: creatorId,
                name: creatorName,
                count: 0
            };
        }
        creatorCounts[creatorId].count++;
    });

    return Object.values(creatorCounts).map(creator => ({
        ...creator,
        checked: selectedCreators.value.has(creator.id)
    })).sort((a, b) => b.count - a.count);
});

const availableSpeakers = computed(() => {
    const speakerCounts = {};
    props.projectSources.forEach(source => {
        if (source.type === 'meeting' && source.speakers) {
            const sourceSpeakers = new Set(source.speakers.map(s => s.name).filter(Boolean));
            sourceSpeakers.forEach(speakerName => {
                if (!speakerCounts[speakerName]) {
                    speakerCounts[speakerName] = {
                        name: speakerName,
                        count: 0
                    };
                }
                speakerCounts[speakerName].count++;
            });
        }
    });

    return Object.values(speakerCounts).map(speaker => ({
        ...speaker,
        checked: selectedSpeakers.value.has(speaker.name)
    })).sort((a, b) => b.count - a.count);
});

const displayedSourceTypes = computed(() => {
    return showAllTypes.value ? availableSourceTypes.value : availableSourceTypes.value.slice(0, displayLimits.types);
});

const displayedCreators = computed(() => {
    return showAllCreators.value ? availableCreators.value : availableCreators.value.slice(0, displayLimits.creators);
});

const displayedTags = computed(() => {
    return showAllTags.value ? availableTags.value : availableTags.value.slice(0, displayLimits.tags);
});

const displayedSpeakers = computed(() => {
    return showAllSpeakers.value ? availableSpeakers.value : availableSpeakers.value.slice(0, displayLimits.speakers);
});

const filteredCreators = computed(() => {
    if (!creatorSearchQuery.value) return displayedCreators.value;
    return availableCreators.value.filter(creator =>
        creator.name.toLowerCase().includes(creatorSearchQuery.value.toLowerCase())
    );
});

const filteredTags = computed(() => {
    if (!tagSearchQuery.value) return displayedTags.value;
    return availableTags.value.filter(tag =>
        tag.name.toLowerCase().includes(tagSearchQuery.value.toLowerCase())
    );
});

const filteredSpeakers = computed(() => {
    if (!speakerSearchQuery.value) return displayedSpeakers.value;
    return availableSpeakers.value.filter(speaker =>
        speaker.name.toLowerCase().includes(speakerSearchQuery.value.toLowerCase())
    );
});

const availableTags = computed(() => {
    const tagCounts = {};
    props.projectSources.forEach(source => {
        if (source.tags && Array.isArray(source.tags)) {
            source.tags.forEach(tag => {
                tagCounts[tag] = (tagCounts[tag] || 0) + 1;
            });
        }
    });

    const allTags = Object.entries(tagCounts).map(([name, count], index) => {
        const colorIndex = index % tagColors.length;
        return {
            name,
            count,
            icon: 'star-06-icon',
            ...tagColors[colorIndex],
            checked: selectedTags.value.has(name)
        };
    }).sort((a, b) => b.count - a.count);

    return allTags;
});

const toggleShowAllTypes = () => {
    showAllTypes.value = !showAllTypes.value;
};

const toggleShowAllCreators = () => {
    showAllCreators.value = !showAllCreators.value;
};

const toggleShowAllTags = () => {
    showAllTags.value = !showAllTags.value;
};

const toggleShowAllSpeakers = () => {
    showAllSpeakers.value = !showAllSpeakers.value;
};

const updateTypeFilter = (type, checked) => {
    if (checked) {
        selectedTypes.value.add(type);
    } else {
        selectedTypes.value.delete(type);
    }
};

const updateCreatorFilter = (creatorId, checked) => {
    if (checked) {
        selectedCreators.value.add(creatorId);
    } else {
        selectedCreators.value.delete(creatorId);
    }
};

const updateTagFilter = (tag, checked) => {
    if (checked) {
        selectedTags.value.add(tag);
    } else {
        selectedTags.value.delete(tag);
    }
};

const updateSpeakerFilter = (speakerName, checked) => {
    if (checked) {
        selectedSpeakers.value.add(speakerName);
    } else {
        selectedSpeakers.value.delete(speakerName);
    }
};

const clearAllFilters = () => {
    selectedTypes.value.clear();
    selectedCreators.value.clear();
    selectedTags.value.clear();
    selectedSpeakers.value.clear();
    creatorSearchQuery.value = '';
    tagSearchQuery.value = '';
    speakerSearchQuery.value = '';
};

const applyFilters = () => {
    const filters = {
        types: Array.from(selectedTypes.value),
        creators: Array.from(selectedCreators.value),
        tags: Array.from(selectedTags.value),
        speakers: Array.from(selectedSpeakers.value)
    };

    emit('apply-filters', filters);
    emit('close');
};
</script>
