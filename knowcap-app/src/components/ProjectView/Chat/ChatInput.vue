<template>
    <div
        class="tw-relative tw-bg-[var(--colors-background-bg-primary-alt,#13161b)] tw-rounded-2xl tw-border tw-border-[var(--colors-border-border-primary,#373a41)] tw-p-3 tw-px-3.5 tw-flex tw-flex-col  tw-shadow-xs tw-w-full">

        <ChatTagging ref="chatTaggingRef" v-if="showTagging" :query="taggingQuery" @item-selected="handleTagSelected"
            class="tw-absolute tw-bottom-full tw-mb-2" :sources="taggableSources" :tags="tags" />
        <UIButton hierarchy="tertiary" :icon-left="isExpanded ? 'minimize01-icon' : 'expand01-icon'" icon-only
            @click="toggleExpand" class="tw-absolute tw-top-3 tw-right-3.5" size="sm" />
        <div class="tw-flex tw-items-start tw-gap-1">
            <div class="tw-rounded-md tw-px-1.5 tw-py-0.5 tw-flex tw-items-start tw-justify-center">
                <svg class="tw-w-4 tw-h-4 tw-flex-shrink-0" width="16" height="16" viewBox="0 0 16 16" fill="none"
                    xmlns="http://www.w3.org/2000/svg">
                    <g clip-path="url(#clip0_341_6239)">
                        <path
                            d="M3.00016 14.6667V11.3333M3.00016 4.66666V1.33333M1.3335 2.99999H4.66683M1.3335 13H4.66683M8.66683 1.99999L7.51071 5.0059C7.3227 5.49472 7.2287 5.73913 7.08252 5.94472C6.95296 6.12693 6.79376 6.28612 6.61155 6.41568C6.40597 6.56187 6.16156 6.65587 5.67274 6.84388L2.66683 8L5.67274 9.15611C6.16156 9.34412 6.40597 9.43813 6.61155 9.58431C6.79376 9.71387 6.95296 9.87306 7.08252 10.0553C7.2287 10.2609 7.3227 10.5053 7.51071 10.9941L8.66683 14L9.82295 10.9941C10.011 10.5053 10.105 10.2609 10.2511 10.0553C10.3807 9.87306 10.5399 9.71387 10.7221 9.58431C10.9277 9.43813 11.1721 9.34412 11.6609 9.15611L14.6668 8L11.6609 6.84388C11.1721 6.65587 10.9277 6.56186 10.7221 6.41568C10.5399 6.28612 10.3807 6.12693 10.2511 5.94472C10.105 5.73913 10.011 5.49472 9.82295 5.0059L8.66683 1.99999Z"
                            stroke="var(--colors-foreground-fg-quaternary-400, #61656c)" stroke-width="1.POST-AUTHORIZATION RULES"
                            stroke-linecap="round" stroke-linejoin="round" />
                    </g>
                    <defs>
                        <clipPath id="clip0_341_6239">
                            <rect width="16" height="16" fill="white" />
                        </clipPath>
                    </defs>
                </svg>
            </div>

            <textarea v-model="inputValue" :placeholder="placeholder"
                class="tw-flex-1 tw-bg-transparent tw-border-none tw-outline-none tw-text-text-primary tw-font-normal tw-text-base tw-leading-6 placeholder:tw-text-[var(--colors-text-text-placeholder)] tw-resize-none tw-overflow-y-auto tw-pr-10"
                :class="isExpanded ? 'tw-max-h-[150px]' : 'tw-max-h-10'" :rows="isExpanded ? 6 : 2"
                @keydown.enter="handleEnterKey" @input="adjustHeight" ref="textareaRef"
                @keydown.down.prevent="handleArrowDown" @keydown.up.prevent="handleArrowUp"
                @keydown.tab.prevent="handleTab"></textarea>

        </div>

        <div class="tw-flex tw-items-center tw-justify-end">
            <div class="tw-flex tw-items-center tw-gap-3">
                <UIButton hierarchy="tertiary" icon-left="send03-icon" icon-only @click="handleSubmit" />
            </div>
        </div>
    </div>
</template>

<script setup>
import UIButton from 'src/components/ui/UIButton.vue'
import ChatTagging from './ChatTagging.vue'
import { ref, nextTick, watch, computed } from 'vue'
import { useEventBus } from 'src/utils/eventBus'

const props = defineProps({
    modelValue: {
        type: String,
        default: ''
    },
    placeholder: {
        type: String,
        default: 'Ask about decisions, topics, tasks, or visual'
    },
    projectSources: {
        type: Array,
        default: () => []
    },
    selectedSources: {
        type: Array,
        default: () => []
    },
    tags: {
        type: Array,
        default: () => []
    },
    selectedTags: {
        type: Array,
        default: () => []
    }
})

const emit = defineEmits(['update:modelValue', 'submit', 'attachment', 'search', 'microphone'])

const inputValue = ref(props.modelValue)
const textareaRef = ref(null)
const isExpanded = ref(false)
const showTagging = ref(false)
const taggingQuery = ref('')
const chatTaggingRef = ref(null);

let justSelectedAnItem = false;

const { emit: emitEvent, EVENTS } = useEventBus()

const taggableSources = computed(() => {
    return props.projectSources.map(source => ({
        ...source,
        name: source.title
    }));
});

const handleSubmit = () => {
    emit('submit', inputValue.value)
    emit('update:modelValue', inputValue.value)
    inputValue.value = ""

    // Reset height after submit
    if (textareaRef.value) {
        textareaRef.value.style.height = ''
    }
}

const toggleExpand = () => {
    isExpanded.value = !isExpanded.value

    if (!isExpanded.value && textareaRef.value) {
        textareaRef.value.style.height = ''
    }

    // Focus the textarea when expanding
    if (isExpanded.value && textareaRef.value) {
        nextTick(() => {
            textareaRef.value.focus()
            // Adjust height after expanding if there's existing content
            if (inputValue.value) {
                adjustHeight()
            }
        })
    }
}

const handleArrowDown = () => {
    if (showTagging.value && chatTaggingRef.value) {
        chatTaggingRef.value.navigateDown();
    }
};

const handleArrowUp = () => {
    if (showTagging.value && chatTaggingRef.value) {
        chatTaggingRef.value.navigateUp();
    }
};

const handleTab = () => {
    if (showTagging.value && chatTaggingRef.value) {
        chatTaggingRef.value.selectActiveItem();
    }
};

const handleEnterKey = (event) => {
    // If shift+enter, allow new line
    if (event.shiftKey) {
        return
    }

    // Otherwise prevent default and submit
    event.preventDefault()
    handleSubmit()
}

const adjustHeight = async () => {
    // Only adjust height when expanded
    if (!isExpanded.value) return

    await nextTick()
    if (textareaRef.value) {
        textareaRef.value.style.height = 'auto'
        const scrollHeight = textareaRef.value.scrollHeight
        // Respect the max-height limit (150px)
        textareaRef.value.style.height = Math.min(scrollHeight, 150) + 'px'
    }
}

// Watch for prop changes
watch(() => props.modelValue, (newValue) => {
    inputValue.value = newValue
    // Adjust height if expanded and value changes
    if (isExpanded.value) {
        adjustHeight()
    }
})

// Watch for expanded state changes to ensure proper cleanup
watch(isExpanded, (newValue) => {
    if (!newValue && textareaRef.value) {
        // Ensure inline styles are cleared when collapsing
        textareaRef.value.style.height = ''
    }
})

watch(inputValue, async (newValue) => {
    if (justSelectedAnItem) {
        justSelectedAnItem = false;
        return;
    }

    const lastAt = newValue.lastIndexOf('@');
    if (lastAt !== -1) {
        const textAfterAt = newValue.substring(lastAt + 1);
        showTagging.value = true;
        taggingQuery.value = textAfterAt;

        await nextTick();

        if (chatTaggingRef.value && chatTaggingRef.value.noResultsFound) {
            if (taggingQuery.value.includes(' ')) {
                showTagging.value = false;
            }
        }
    } else {
        showTagging.value = false;
        taggingQuery.value = '';
    }
});

const handleTagSelected = (item) => {
    // Handle direct source selection
    if (item.type === 'source') {
        const newSelectedSources = [...new Set([...props.selectedSources, item.id])];
        emitEvent(EVENTS.SOURCES_SELECTION_CHANGED, {
            selectedSources: newSelectedSources,
            allSources: props.projectSources,
            selectedCount: newSelectedSources.length
        });
    }

    // NEW: Handle tag selection to select multiple sources
    if (item.type === 'tag') {
        const sourcesWithTag = props.projectSources
            .filter(source => source.tags && source.tags.includes(item.name))
            .map(source => source.id);
        
        const newSelectedSources = [...new Set([...props.selectedSources, ...sourcesWithTag])];

        emitEvent(EVENTS.SOURCES_SELECTION_CHANGED, {
            selectedSources: newSelectedSources,
            allSources: props.projectSources,
            selectedCount: newSelectedSources.length
        });
    }

    // Replace the query text with the selected item and close the popup
    const lastAt = inputValue.value.lastIndexOf('@');
    if (lastAt !== -1) {
        const textBeforeAt = inputValue.value.substring(0, lastAt);
        justSelectedAnItem = true;
        inputValue.value = textBeforeAt + '@' + item.name + ' ';
    }
    showTagging.value = false;
};
</script>
<style scoped>
textarea::-webkit-scrollbar {
    width: 6px;
}

textarea::-webkit-scrollbar-track {
    background: transparent;
}

textarea::-webkit-scrollbar-thumb {
    background: var(--colors-border-border-primary, #373a41);
    border-radius: 3px;
}

textarea::-webkit-scrollbar-thumb:hover {
    background: var(--colors-foreground-fg-quaternary-400, #61656c);
}

/* For Firefox */
textarea {
    scrollbar-width: thin;
    scrollbar-color: var(--colors-border-border-primary, #373a41) transparent;
}
</style>