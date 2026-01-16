<template>
    <div
        class="tw-bg-background-primary tw-rounded-md tw-border tw-border-border-tertiary tw-shadow-lg tw-w-64 tw-overflow-hidden">
        <div ref="scrollContainerRef" class="tw-p-1 tw-max-h-96 tw-overflow-y-auto">
            <div v-if="!noResultsFound" class="tw-p-1 tw-space-y-1">
                <!-- Use groupedItems for rendering with headers -->
                <template v-for="group in groupedItems" :key="group.title">
                    <div v-if="group.items.length > 0">
                        <!-- Header (Users, Artifacts, etc.) -->
                        <div class="tw-px-2 tw-py-1">
                            <span class="tw-text-text-quaternary tw-text-xs tw-font-medium">{{ group.title }}</span>
                        </div>
                        
                        <!-- Items in the group -->
                        <div v-for="item in group.items" 
                             :key="`${item.tagType}-${item.id || item.name}`"
                             :ref="el => setItemRef(el, item)"
                             @click="selectItem(item, item.tagType)"
                             @mouseenter="setActive(item)"
                             :class="[
                                'tw-p-2 tw-rounded-lg tw-flex tw-items-center tw-gap-3 tw-cursor-pointer',
                                isActive(item) ? 'tw-bg-background-secondary' : 'hover:tw-bg-background-secondary'
                             ]">
                            <!-- User Template -->
                            <template v-if="item.tagType === 'user'">
                                <div
                                    class="tw-w-8 tw-h-8 tw-rounded-full tw-bg-background-tertiary tw-flex tw-items-center tw-justify-center tw-border tw-border-border-secondary">
                                    <span class="tw-text-text-quaternary tw-font-semibold">{{ getInitials(item.name) }}</span>
                                </div>
                                <div class="tw-flex-1 tw-flex tw-items-center tw-justify-between">
                                    <span class="tw-text-text-secondary tw-text-sm tw-font-medium">{{ item.name }}</span>
                                    <span
                                        class="tw-bg-blue-50 tw-text-blue-700 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-blue-200">User</span>
                                </div>
                            </template>
                            
                            <!-- Artifact Template -->
                            <template v-else-if="item.tagType === 'artifact'">
                                <div class="tw-bg-purple-500 tw-p-2 tw-rounded-lg tw-flex tw-items-center">
                                    <Icon name="file03-icon" color="white" size="16" />
                                </div>
                                <div class="tw-flex-1 tw-flex tw-items-center tw-justify-between">
                                    <span class="tw-text-text-secondary tw-text-sm tw-font-medium">{{ item.name }}</span>
                                    <span
                                        class="tw-bg-brand-50 tw-text-brand-700 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-brand-200">Artifact</span>
                                </div>
                            </template>

                            <!-- Source Template -->
                            <template v-else-if="item.tagType === 'source'">
                                <div
                                    class="tw-w-8 tw-h-8 tw-bg-background-tertiary tw-rounded-lg tw-flex tw-items-center tw-justify-center">
                                    <FileTypeIcon :type="item.type" />
                                </div>
                                <div class="tw-flex-1 tw-flex tw-items-center tw-justify-between">
                                    <span class="tw-text-text-secondary tw-text-sm tw-font-medium tw-break-all">{{ item.name }}</span>
                                    <span
                                        class="tw-bg-gray-200 tw-text-gray-700 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-gray-300">Source</span>
                                </div>
                            </template>
                            
                            <!-- Tag Template -->
                            <template v-else-if="item.tagType === 'tag'">
                                <div class="tw-flex-1 tw-flex tw-items-center tw-justify-between">
                                    <span class="tw-text-text-secondary tw-text-sm tw-font-medium">#{{ item.name }}</span>
                                    <span
                                        class="tw-bg-gray-200 tw-text-gray-700 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-gray-300">Tag</span>
                                </div>
                            </template>
                        </div>
                    </div>
                </template>
            </div>
            <!-- You can add a "No results" message here if you like -->
        </div>
    </div>
</template>

<script setup>
import Icon from 'src/components/icons/Icon.vue';
import { computed, watch, ref, onBeforeUpdate, nextTick } from 'vue';
import FileTypeIcon from 'src/components/icons/FileTypeIcon.vue';

const emit = defineEmits(['item-selected', 'no-results']);

const props = defineProps({
    query: { type: String, default: '' },
    users: { type: Array, default: () => [] },
    artifacts: { type: Array, default: () => [] },
    sources: { type: Array, default: () => [] },
    tags: { type: Array, default: () => [] },
});

const activeIndex = ref(0);
const scrollContainerRef = ref(null);
const itemRefs = ref(new Map());

// --- Filtering (Original) ---
const filteredUsers = computed(() => {
    if (!props.query) return props.users;
    return props.users.filter(user => user.name.toLowerCase().includes(props.query.toLowerCase()));
});
const filteredArtifacts = computed(() => {
    if (!props.query) return props.artifacts;
    return props.artifacts.filter(artifact => artifact.name.toLowerCase().includes(props.query.toLowerCase()));
});
const filteredSources = computed(() => {
    if (!props.query) return props.sources;
    return props.sources.filter(source => source.name.toLowerCase().includes(props.query.toLowerCase()));
});
const filteredTags = computed(() => {
    if (!props.query) return props.tags;
    return props.tags.filter(tag => tag.name.toLowerCase().includes(props.query.toLowerCase()));
});

// --- List Management (New) ---

// Create groups for rendering with headers
const groupedItems = computed(() => [
    { title: 'Users', items: filteredUsers.value.map(item => ({ ...item, tagType: 'user' })) },
    { title: 'Artifacts', items: filteredArtifacts.value.map(item => ({ ...item, tagType: 'artifact' })) },
    { title: 'Sources', items: filteredSources.value.map(item => ({ ...item, tagType: 'source' })) },
    { title: 'Tags', items: filteredTags.value.map(item => ({ ...item, tagType: 'tag' })) },
]);

// Create a single flat list for indexing
const allItems = computed(() => groupedItems.value.flatMap(group => group.items));

const noResultsFound = computed(() => {
    return props.query && allItems.value.length === 0;
});

// --- Active State (New) ---
const isActive = (item) => {
    if (allItems.value.length === 0) return false;
    const activeItem = allItems.value[activeIndex.value];
    if (!activeItem) return false;
    
    // Compare item by type and a unique key (id or name)
    const itemKey = item.id || item.name;
    const activeItemKey = activeItem.id || activeItem.name;
    return activeItem.tagType === item.tagType && activeItemKey === itemKey;
};

// Set active index by item (for mouseenter)
const setActive = (item) => {
    const itemKey = item.id || item.name;
    const index = allItems.value.findIndex(i => i.tagType === item.tagType && (i.id || i.name) === itemKey);
    if (index !== -1) {
        activeIndex.value = index;
    }
};

// --- Item Selection (Original) ---
const selectItem = (item, type) => {
    emit('item-selected', { ...item, type });
};

// --- Watchers ---
watch(noResultsFound, (hasNoResults) => {
    if (hasNoResults) emit('no-results');
});

// Reset index when query changes
watch(() => props.query, () => {
    activeIndex.value = 0;
});

// --- Ref and Scrolling Management (New) ---
onBeforeUpdate(() => {
    // Clear refs before each render to avoid memory leaks
    itemRefs.value.clear();
});

const setItemRef = (el, item) => {
    if (el) {
        const key = `${item.tagType}-${item.id || item.name}`;
        itemRefs.value.set(key, el);
    }
};

const scrollActiveItemIntoView = () => {
    if (allItems.value.length === 0) return;
    const item = allItems.value[activeIndex.value];
    if (!item) return;

    const key = `${item.tagType}-${item.id || item.name}`;
    const el = itemRefs.value.get(key);
    
    if (el && scrollContainerRef.value) {
        el.scrollIntoView({ block: 'nearest' });
    }
};

// --- Exposed Methods (New) ---
const navigateDown = () => {
    if (allItems.value.length === 0) return;
    activeIndex.value = (activeIndex.value + 1) % allItems.value.length;
    nextTick(scrollActiveItemIntoView);
};

const navigateUp = () => {
    if (allItems.value.length === 0) return;
    activeIndex.value = (activeIndex.value - 1 + allItems.value.length) % allItems.value.length;
    nextTick(scrollActiveItemIntoView);
};

const selectActiveItem = () => {
    if (allItems.value.length === 0 || !allItems.value[activeIndex.value]) return;
    const item = allItems.value[activeIndex.value];
    selectItem(item, item.tagType);
};

defineExpose({
    navigateDown,
    navigateUp,
    selectActiveItem,
    noResultsFound
});


// --- Utils (Original) ---
const getInitials = (name) => {
    if (!name) return '??';
    const nameParts = name.split(' ').filter(Boolean);
    if (nameParts.length === 0) return '?';
    const firstInitial = nameParts[0][0];
    const lastInitial = nameParts.length > 1 ? nameParts[nameParts.length - 1][0] : '';
    return `${firstInitial}${lastInitial}`.toUpperCase();
};
</script>
