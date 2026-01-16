<template>
    <header class="tw-px-6 tw-py-4 tw-flex tw-items-center tw-justify-between tw-w-full">
        <div class="tw-relative" ref="filterWrapper">
            <button @click="toggleDropdown"
                class="tw-bg-background-primary tw-border tw-border-border-secondary tw-rounded-[9px] tw-p-1.5 tw-flex tw-items-center tw-gap-4 hover:tw-bg-background-secondary tw-transition-colors">
                <div class="tw-relative tw-w-[38.4px] tw-h-8">
                    <div
                        class="tw-absolute tw-top-0 tw-left-1.5 tw-w-6 h-6 tw-bg-utility-green-50 tw-rounded-full tw-p-1 tw-border tw-border-background-primary-hover tw-flex tw-items-center tw-justify-center">
                        <Icon name="microphone01-icon" size="16" class="tw-text-utility-green-700" />
                    </div>
                    <div
                        class="tw-absolute tw-top-1 tw-left-[20px] tw-w-6 h-6 tw-bg-utility-blue-light-50 tw-rounded-full tw-p-1 tw-border tw-border-background-primary-hover tw-flex tw-items-center tw-justify-center">
                        <Icon name="video-recorder-icon" size="16" class="tw-text-utility-blue-dark-600" />
                    </div>
                </div>
                <span class="tw-text-text-secondary tw-text-md">{{ selectedFilterLabel }}</span>
                <Icon :name="isDropdownOpen ? 'arrow-up-icon' : 'arrow-down-icon'" size="20"
                    class="tw-text-text-tertiary" />
            </button>
            <FilterDropdown v-if="isDropdownOpen" :selected-option="selectedFilter" @select="handleFilterSelect"
                class="tw-left-0" />
        </div>

        <!-- Right: Export Button -->
        <UIButton hierarchy="secondary" size="sm" icon-left="share01-icon" @click="initiateExport">
            Export transcripts
        </UIButton>
    </header>
</template>

<script setup>
import { ref, computed, onUnmounted, watch } from 'vue';
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import FilterDropdown from './FilterDropdown.vue';
import { useTranscribedSource } from 'src/composables/useTranscribedSource';
import { useQuasar } from 'quasar';

const emit = defineEmits(['filter-changed']);
const {exportTranscriptions} = useTranscribedSource()
const isDropdownOpen = ref(false);
const selectedFilter = ref('all');
const filterWrapper = ref(null);
const quasar = useQuasar()
const filterOptions = {
    all: 'All',
    audio: 'Voice only',
    visual: 'Visual only',
};

const selectedFilterLabel = computed(() => filterOptions[selectedFilter.value]);

const toggleDropdown = () => {
    isDropdownOpen.value = !isDropdownOpen.value;
};
const initiateExport = async () => {
    quasar.loading.show()
    await exportTranscriptions();
    quasar.loading.hide()
};
const handleFilterSelect = (optionId) => {
    selectedFilter.value = optionId;
    emit('filter-changed', optionId);
    isDropdownOpen.value = false;
};

const handleClickOutside = (event) => {
    if (filterWrapper.value && !filterWrapper.value.contains(event.target)) {
        isDropdownOpen.value = false;
    }
};

watch(isDropdownOpen, (isOpen) => {
    if (isOpen) {
        document.addEventListener('click', handleClickOutside, true);
    } else {
        document.removeEventListener('click', handleClickOutside, true);
    }
});

onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
});
</script>
