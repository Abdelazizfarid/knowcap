<template>
    <div v-if="selectedSourcesData.length > 0" ref="containerRef"
        class="tw-flex tw-items-center tw-gap-3 tw-w-full tw-max-w-[630px] tw-overflow-hidden">
        <div v-for="(source) in visibleSources" :key="source.id"
            class="file-item tw-bg-[var(--colors-background-bg-primary-hover,#22262f)] tw-rounded-lg tw-p-2 tw-flex tw-items-center tw-gap-3 tw-w-[155px] tw-flex-shrink-0">
            <div class="tw-flex tw-items-start tw-gap-2 tw-flex-1 tw-overflow-hidden">
                <div class="tw-relative tw-w-5 tw-h-5">
                    <div class="tw-flex tw-items-center tw-justify-center tw-w-full tw-h-full">
                        <FileTypeIcon :type="source.type" />
                    </div>
                    <div v-if="source.hasError"
                        class="tw-absolute tw-inset-0 tw-flex tw-items-center tw-justify-center">
                        <svg class="tw-w-2 tw-h-2" viewBox="0 0 8 8" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path
                                d="M6.53726 4.59738C6.03822 4.59738 5.41368 4.68443 5.20937 4.71506C4.36372 3.83196 4.12312 3.33 4.06901 3.19617C4.14235 3.00773 4.39752 2.29188 4.43378 1.3725C4.45166 0.912194 4.35443 0.568246 4.1447 0.350207C3.93533 0.13253 3.68191 0.115601 3.60924 0.115601C3.35443 0.115601 2.92697 0.244452 2.92697 1.10732C2.92697 1.85599 3.27603 2.65041 3.37252 2.85568C2.86415 4.33588 2.31837 5.34917 2.20248 5.55756C0.159742 6.32667 0 7.07031 0 7.28107C0 7.65981 0.269729 7.88592 0.721523 7.88592C1.8192 7.88592 2.8209 6.04303 2.98653 5.72303C3.76614 5.4124 4.8096 5.21999 5.07486 5.17408C5.83574 5.89888 6.71572 6.09227 7.08114 6.09227C7.35608 6.09227 7.99997 6.09227 7.99997 5.43026C8 4.8155 7.21205 4.59738 6.53726 4.59738ZM6.48436 5.03199C7.07726 5.03199 7.23396 5.22806 7.23396 5.33173C7.23396 5.39679 7.20926 5.60905 6.89146 5.60905C6.60648 5.60905 6.11445 5.44435 5.63035 5.08698C5.83223 5.06045 6.13097 5.03199 6.48436 5.03199ZM3.57812 0.536865C3.63218 0.536865 3.66777 0.554233 3.69711 0.59493C3.86764 0.831549 3.73014 1.60471 3.56279 2.20974C3.40124 1.69096 3.28 0.89493 3.45058 0.614878C3.48392 0.56022 3.52204 0.536865 3.57812 0.536865ZM3.29017 5.16791C3.50483 4.73426 3.74542 4.10226 3.87646 3.74481C4.13871 4.18376 4.49143 4.59129 4.69543 4.81225C4.06026 4.94616 3.57969 5.07994 3.29017 5.16791ZM0.4264 7.33893C0.412258 7.32215 0.410168 7.2868 0.420826 7.24435C0.443174 7.15539 0.613961 6.71444 1.84924 6.16187C1.67236 6.44048 1.39585 6.83857 1.09208 7.13596C0.878245 7.33612 0.711742 7.43761 0.597187 7.43761C0.556206 7.43761 0.499742 7.42644 0.4264 7.33893Z"
                                fill="var(--colors-foreground-fg-white, #ffffff)" />
                        </svg>
                    </div>
                </div>

                <div class="tw-flex tw-flex-col tw-gap-1 tw-flex-1 tw-overflow-hidden">
                    <span
                        class="tw-text-[var(--colors-text-text-secondary-700,#cecfd2)] tw-text-sm tw-font-medium tw-truncate">
                        {{ source.title }}
                    </span>
                </div>
            </div>

            <button @click="removeSource(source.id)"
                class="tw-w-5 tw-h-5 tw-flex tw-items-center tw-justify-center tw-flex-shrink-0 tw-transition-opacity hover:tw-opacity-80">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M15 5L5 15M5 5L15 15" stroke="var(--colors-foreground-fg-tertiary-600, #94979c)"
                        stroke-width="1.66667" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
            </button>
        </div>

        <div v-if="remainingCount > 0"
            class="more-indicator tw-bg-[var(--colors-background-bg-primary-hover,#22262f)] tw-rounded-lg tw-p-2 tw-flex tw-items-center tw-gap-3 tw-flex-shrink-0">
            <div class="tw-flex tw-flex-col tw-gap-1">
                <span class="tw-text-[var(--colors-text-text-secondary-700,#cecfd2)] tw-text-sm tw-font-medium">
                    +{{ remainingCount }}
                </span>
            </div>
        </div>

        <button @click="clearAll"
            class="clear-button tw-bg-[var(--colors-background-bg-primary-alt,#13161b)] tw-rounded-full tw-px-3 tw-py-2 tw-flex tw-items-center tw-gap-3 tw-flex-shrink-0 tw-transition-opacity hover:tw-opacity-80">
            <span class="tw-text-[var(--colors-text-text-primary-900,#f7f7f7)] tw-text-sm tw-font-medium">
                Clear all
            </span>
        </button>
    </div>
</template>

<script setup>
import { ref, computed, onMounted, nextTick, watch, onUnmounted } from 'vue'
import FileTypeIcon from 'src/components/icons/FileTypeIcon.vue'
import { useEventBus } from 'src/utils/eventBus'

const { on, off, emit, EVENTS } = useEventBus()

const containerRef = ref(null)
const maxVisibleSources = ref(15)
const selectedSourcesData = ref([])
const allProjectSources = ref([])

const calculateMaxSources = async () => {
    await nextTick()
    await nextTick()

    if (!containerRef.value || selectedSourcesData.value.length === 0) return

    const containerWidth = containerRef.value.offsetWidth

    const sourceElements = containerRef.value.querySelectorAll('.file-item')
    const clearButton = containerRef.value.querySelector('.clear-button')
    const moreIndicator = containerRef.value.querySelector('.more-indicator')

    let sourceItemWidth = 167
    let clearButtonWidth = 87
    let moreIndicatorWidth = 52

    if (sourceElements.length > 0) {
        const firstSourceRect = sourceElements[0].getBoundingClientRect()
        sourceItemWidth = Math.ceil(firstSourceRect.width) + 12
    }

    if (clearButton) {
        const clearRect = clearButton.getBoundingClientRect()
        clearButtonWidth = Math.ceil(clearRect.width) + 12
    }

    if (moreIndicator) {
        const moreRect = moreIndicator.getBoundingClientRect()
        moreIndicatorWidth = Math.ceil(moreRect.width) + 12
    }

    let availableWidth = containerWidth - clearButtonWidth
    let maxSources = Math.floor(availableWidth / sourceItemWidth)

    if (selectedSourcesData.value.length > maxSources && maxSources > 0) {
        availableWidth -= moreIndicatorWidth
        maxSources = Math.floor(availableWidth / sourceItemWidth)
    }

    const finalMaxSources = Math.max(1, Math.min(maxSources, selectedSourcesData.value.length))
    maxVisibleSources.value = finalMaxSources
}

const visibleSources = computed(() => {
    return selectedSourcesData.value.slice(0, maxVisibleSources.value)
})

const remainingCount = computed(() => {
    return Math.max(0, selectedSourcesData.value.length - maxVisibleSources.value)
})

const removeSource = (sourceId) => {
    emit(EVENTS.SOURCES_REMOVE, { sourceId })
}

const clearAll = () => {
    emit(EVENTS.SOURCES_CLEAR_ALL)
}

const handleSourcesSelectionChanged = (data) => {
    allProjectSources.value = data.allSources || []

    const selectedIds = data.selectedSources || []
    selectedSourcesData.value = allProjectSources.value.filter(source =>
        selectedIds.includes(source.id)
    )

    setTimeout(calculateMaxSources, 50)
}

const handleSourcesLoaded = (sources) => {
    allProjectSources.value = sources
}

let resizeTimeout
const handleResize = () => {
    clearTimeout(resizeTimeout)
    resizeTimeout = setTimeout(calculateMaxSources, 100)
}

watch(() => selectedSourcesData.value.length, () => {
    setTimeout(calculateMaxSources, 50)
}, { immediate: true })

onMounted(() => {
    setTimeout(calculateMaxSources, 100)
    window.addEventListener('resize', handleResize)

    on(EVENTS.SOURCES_SELECTION_CHANGED, handleSourcesSelectionChanged)
    on(EVENTS.SOURCES_LOADED, handleSourcesLoaded)
})

onUnmounted(() => {
    window.removeEventListener('resize', handleResize)
    clearTimeout(resizeTimeout)

    off(EVENTS.SOURCES_SELECTION_CHANGED, handleSourcesSelectionChanged)
    off(EVENTS.SOURCES_LOADED, handleSourcesLoaded)
})
</script>