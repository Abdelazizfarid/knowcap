<template>
    <q-dialog ref="dialogRef" @hide="onDialogHide" transition-show="slide" transition-hide="slide">
        <div :class="[
            'tw-bg-background-primary !tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-h-[90vh]',
            'md:tw-max-w-6xl md:tw-min-w-[95vw] md:tw-grid md:tw-grid-cols-3',
            'tw-max-w-[95vw] tw-min-w-[95vw] tw-flex tw-flex-col'
        ]" @click.stop>
            <div :class="[
                'tw-border-border-secondary tw-flex tw-flex-col',
                'md:tw-col-span-1 md:tw-border-r',
                'tw-border-b md:tw-border-b-0'
            ]">
                <div
                    class="tw-p-4 tw-flex tw-items-center tw-justify-between tw-border-b tw-border-border-secondary tw-shrink-0">
                    <UIButton hierarchy="tertiary" size="sm" icon-left="arrow-left-icon" @click="onDialogHide">
                        <span class="tw-hidden md:tw-inline">Source details</span>
                        <span class="tw-inline md:tw-hidden">Back</span>
                    </UIButton>
                    <div class="tw-flex tw-items-center tw-gap-3">
                        <UIButton hierarchy="secondary" size="sm" icon-only icon-left="edit01-icon"
                            @click="handleEditSource" />
                        <UIButton hierarchy="secondary" size="sm" icon-only icon-left="share07-icon"
                            @click="handleShareSource" />
                        <UIButton hierarchy="secondary" size="sm" icon-only icon-left="trash03-icon" destructive
                            @click="handleDeleteSource" />
                    </div>
                </div>
                <div :class="[
                    'tw-p-6 tw-space-y-6 tw-flex-1 tw-overflow-y-auto tw-custom-scrollbar',
                    'md:tw-block',
                    'tw-hidden'
                ]">
                    <div class="tw-space-y-3">
                        <div class="tw-flex tw-justify-between tw-items-center">
                            <FileTypeIcon :type="source.type" />
                            <UIDropdown :options="privacyOptions" v-model="sourceData.privacy"
                                @update:model-value="handlePrivacyChange(sourceData.id, $event)"
                                :disabled="sourceData.metadata?.createdBy !== user.uid" />
                        </div>
                        <div>
                            <div class="tw-text-text-secondary tw-font-semibold tw-text-md">{{
                                sourceData.title }}</div>
                            <div class="tw-text-text-tertiary tw-text-sm"
                                v-if="sourceData.size || sourceData.metadata?.size">{{
                                    formatFileSize(sourceData.size || sourceData.metadata?.size) }}</div>
                        </div>
                        <div class="tw-flex tw-flex-wrap tw-gap-2">
                            <UITag v-for="tag in sourceData.tags" :key="tag" :text="tag" icon="star06-icon" />

                            <div v-if="highlightLanguage"
                                class="tw-flex tw-items-center tw-gap-1 tw-px-2 tw-py-1 tw-bg-blue-500/20 tw-border tw-border-blue-500/30 tw-rounded-md">
                                <div class="tw-w-2 tw-h-2 tw-bg-green-400 tw-rounded-full"></div>
                                <span class="tw-text-xs tw-text-green-300">{{ highlightLanguage }}</span>
                            </div>
                        </div>
                    </div>

                    <div class="tw-space-y-2">
                        <h4 class="tw-text-text-tertiary tw-font-medium tw-text-md">Description</h4>
                        <p class="tw-text-text-primary tw-font-medium tw-text-md tw-leading-relaxed">{{
                            sourceData.description }}</p>
                    </div>

                    <div class="tw-flex tw-gap-3">
                        <div class="tw-flex-1 tw-space-y-2">
                            <div class="tw-flex tw-items-center tw-gap-2">
                                <Icon name="user01-icon" size="20" class="tw-text-text-tertiary" />
                                <span class="tw-text-text-tertiary tw-font-medium tw-text-md">Shared by</span>
                            </div>
                            <div class="tw-flex tw-items-center tw-gap-2">
                                <div
                                    class="tw-w-6 tw-h-6 tw-rounded-full tw-bg-background-tertiary tw-flex tw-items-center tw-justify-center tw-border tw-border-border-secondary">
                                    <span class="tw-text-text-quaternary tw-text-xs tw-font-semibold">{{
                                        getInitials(creator || 'Unknown')
                                    }}</span>
                                </div>
                                <span class="tw-text-text-primary tw-font-medium tw-text-md">{{ creator || 'Unknown'
                                    }}</span>
                            </div>
                        </div>
                        <div class="tw-flex-1 tw-space-y-2">
                            <div class="tw-flex tw-items-center tw-gap-2">
                                <Icon name="calendar-icon" size="20" class="tw-text-text-tertiary" />
                                <span class="tw-text-text-tertiary tw-font-medium tw-text-md">Date</span>
                            </div>
                            <p class="tw-text-text-primary tw-font-medium tw-text-md">{{
                                formatDate(sourceData.metadata?.createdAt?.seconds * 1000 ||
                                    sourceData.metadata?.uploadedAt) }}
                            </p>
                        </div>
                    </div>
                </div>

                <div :class="[
                    'tw-p-4 tw-space-y-4 tw-flex-1 tw-overflow-y-auto tw-custom-scrollbar',
                    'md:tw-hidden',
                    'tw-block'
                ]">
                    <div class="tw-flex tw-items-center tw-gap-3">
                        <FileTypeIcon :type="source.type" />
                        <div class="tw-flex-1">
                            <div class="tw-text-text-secondary tw-font-semibold tw-text-sm tw-truncate">{{
                                sourceData.title }}</div>
                            <div class="tw-text-text-tertiary tw-text-xs"
                                v-if="sourceData.size || sourceData.metadata?.size">{{
                                    formatFileSize(sourceData.size || sourceData.metadata?.size) }}</div>
                        </div>
                    </div>

                    <div v-if="sourceData.tags && sourceData.tags.length > 0" class="tw-flex tw-flex-wrap tw-gap-1">
                        <div class="tw-flex tw-flex-wrap tw-gap-2">
                            <UITag v-for="tag in sourceData.tags" :key="tag" :text="tag" icon="star06-icon" />
                            <div v-if="highlightLanguage"
                                class="tw-flex tw-items-center tw-gap-1 tw-px-2 tw-py-1 tw-bg-blue-500/20 tw-border tw-border-blue-500/30 tw-rounded-md">
                                <div class="tw-w-2 tw-h-2 tw-bg-green-400 tw-rounded-full"></div>
                                <span class="tw-text-xs tw-text-green-300">{{ highlightLanguage }}</span>
                            </div>
                        </div>
                    </div>

                    <div v-if="sourceData.description" class="tw-space-y-1">
                        <h4 class="tw-text-text-tertiary tw-font-medium tw-text-sm">Description</h4>
                        <p class="tw-text-text-primary tw-text-sm tw-leading-relaxed tw-line-clamp-3">{{
                            sourceData.description }}</p>
                    </div>
                </div>
            </div>

            <div :class="[
                'tw-overflow-hidden tw-flex tw-flex-col tw-bg-background-primary',
                'md:tw-col-span-2',
                'tw-flex-1'
            ]">
                <div v-if="loading" class="tw-flex tw-justify-center tw-items-center tw-h-full">
                    <div class="tw-animate-spin tw-rounded-full tw-h-12 tw-w-12 tw-border-b-2 tw-border-blue-500">
                    </div>
                </div>
                <div v-else-if="error" class="tw-p-8 tw-text-center tw-text-red-400">
                    <p>Error loading file: {{ error }}</p>
                </div>
                <div v-else-if="source" class="tw-flex-1 tw-w-full tw-h-full tw-overflow-auto">
                    <div v-if="source.type.toLowerCase() === 'youtube' && youtubeVideoId"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center tw-items-center tw-p-4">
                        <div
                            class="tw-aspect-video tw-w-full tw-max-w-4xl tw-bg-black tw-rounded-lg tw-overflow-hidden tw-shadow-2xl">
                            <iframe :src="`https://www.youtube.com/embed/${youtubeVideoId}`" frameborder="0"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowfullscreen class="tw-w-full tw-h-full"></iframe>
                        </div>
                    </div>

                    <div v-if="source.type.toLowerCase() === 'image' && fileUrl"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center tw-items-center tw-p-4">
                        <img :src="fileUrl" :alt="source.title || source.name"
                            class="tw-max-w-full tw-max-h-full tw-object-contain tw-rounded-lg tw-shadow-2xl" />
                    </div>

                    <div v-else-if="(source.type.toLowerCase() === 'pdf' || source.type.toLowerCase() === 'application/pdf') && fileUrl"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center">
                        <div class="tw-max-w-4xl tw-w-full tw-h-full">
                            <vue-pdf-embed :source="fileUrl" class="tw-w-full tw-h-full" />
                        </div>
                    </div>

                    <div v-else-if="source.type.toLowerCase() === 'word' && wordContent"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center tw-p-4">
                        <div
                            class="tw-max-w-5xl tw-w-full tw-h-full tw-bg-white tw-rounded-lg tw-overflow-hidden tw-shadow-2xl tw-border tw-border-gray-200">
                            <div class="tw-bg-background-primary tw-px-6 tw-py-3 tw-border-b tw-border-gray-200">
                                <div class="tw-flex tw-items-center tw-justify-between">
                                    <div class="tw-flex tw-items-center tw-gap-3">
                                        <FileTypeIcon :type="source.type" />
                                        <span
                                            class="tw-text-text-primary tw-font-medium tw-text-sm md:tw-text-base tw-truncate">{{
                                                source.title ||
                                                source.name
                                            }}</span>
                                    </div>
                                    <div class="tw-flex tw-items-center tw-gap-2">
                                        <UIButton hierarchy="secondary" size="sm" icon-left="copy01-icon"
                                            @click="copyWordContent" title="Copy content"
                                            :class="'tw-hidden md:tw-flex'">
                                            Copy
                                        </UIButton>
                                        <UIButton hierarchy="secondary" size="sm" icon-only icon-left="copy01-icon"
                                            @click="copyWordContent" title="Copy content"
                                            :class="'tw-flex md:tw-hidden'" />
                                        <UIButton hierarchy="secondary" size="sm" icon-left="download01-icon"
                                            @click="downloadFile" title="Download file" :class="'tw-hidden md:tw-flex'">
                                            Download
                                        </UIButton>
                                        <UIButton hierarchy="secondary" size="sm" icon-only icon-left="download01-icon"
                                            @click="downloadFile" title="Download file"
                                            :class="'tw-flex md:tw-hidden'" />
                                    </div>
                                </div>
                            </div>
                            <div class="tw-h-full tw-overflow-y-auto tw-p-8 tw-pb-[100px] tw-custom-scrollbar">
                                <div class="tw-prose tw-prose-lg tw-max-w-none" v-html="wordContent"></div>
                            </div>
                        </div>
                    </div>

                    <div v-else-if="source.type.toLowerCase() === 'artifact' && source.content"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center tw-p-4">
                        <div
                            class="tw-w-full tw-h-full tw-rounded-lg tw-overflow-hidden tw-shadow-2xl tw-border tw-border-gray-200">
                            <div class="tw-h-full tw-flex tw-flex-col">
                                <div class="tw-flex-1 tw-relative tw-overflow-hidden">
                                    <iframe ref="artifactIframe" class="tw-w-full tw-h-full tw-border-0"
                                        :srcdoc="source.content">
                                    </iframe>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div v-else-if="source.type.toLowerCase() === 'text' && source.content"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center tw-p-4">
                        <div
                            class="tw-max-w-6xl tw-w-full tw-bg-gradient-to-br tw-from-gray-900 tw-to-gray-800 tw-rounded-xl tw-overflow-hidden tw-shadow-2xl tw-border tw-border-gray-700/50 tw-flex tw-flex-col">
                            <div
                                class="tw-bg-gradient-to-r tw-from-gray-800 tw-to-gray-700 tw-px-6 tw-py-3 tw-border-b tw-border-gray-600/50">
                                <div class="tw-flex tw-items-center tw-justify-between">
                                    <div class="tw-flex tw-items-center tw-gap-3">
                                        <div class="tw-flex tw-gap-1.5">
                                            <div class="tw-w-3 tw-h-3 tw-bg-red-500 tw-rounded-full"></div>
                                            <div class="tw-w-3 tw-h-3 tw-bg-yellow-500 tw-rounded-full"></div>
                                            <div class="tw-w-3 tw-h-3 tw-bg-green-500 tw-rounded-full"></div>
                                        </div>
                                        <span class="tw-text-gray-300 tw-text-sm tw-font-medium">{{
                                            source?.type }}</span>
                                    </div>
                                    <button @click="copySourceContent"
                                        class="tw-p-1.5 tw-text-gray-400 hover:tw-text-white hover:tw-bg-gray-600/50 tw-rounded tw-transition-colors"
                                        title="Copy to clipboard">
                                        <Icon name="copy01-icon" size="16" />
                                    </button>
                                </div>
                            </div>
                            <div class="tw-relative tw-flex-1 tw-overflow-hidden">
                                <pre
                                    class="tw-h-full tw-overflow-y-auto tw-p-6 tw-m-0 tw-bg-transparent tw-text-gray-100 tw-font-mono tw-text-sm tw-leading-relaxed tw-whitespace-pre-wrap">{{ source.content }}</pre>
                            </div>
                        </div>
                    </div>

                    <div v-else-if="source.type.toLowerCase() === 'url'"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center tw-p-4">
                        <div
                            class="tw-w-full tw-h-full tw-rounded-lg tw-overflow-hidden tw-shadow-2xl tw-bg-background-secondary">
                            <div class="tw-h-full tw-flex tw-flex-col">
                                <div
                                    class="tw-bg-background-secondary tw-px-4 tw-py-3 tw-border-b tw-border-gray-200 tw-flex tw-items-center tw-justify-between tw-shrink-0">
                                    <div class="tw-flex tw-items-center tw-gap-3 tw-flex-1 tw-min-w-0">
                                        <div class="tw-flex tw-gap-1">
                                            <div class="tw-w-3 tw-h-3 tw-bg-red-500 tw-rounded-full"></div>
                                            <div class="tw-w-3 tw-h-3 tw-bg-yellow-500 tw-rounded-full"></div>
                                            <div class="tw-w-3 tw-h-3 tw-bg-green-500 tw-rounded-full"></div>
                                        </div>
                                        <div
                                            class="tw-bg-background-secondary tw-px-3 tw-py-1 tw-rounded tw-text-sm tw-text-text-primary tw-border tw-border-gray-300 tw-flex-1 tw-truncate tw-min-w-0">
                                            {{ source.url || source.storagePath }}
                                        </div>
                                    </div>
                                    <div class="tw-flex tw-items-center tw-gap-2 tw-ml-2">
                                        <UIButton hierarchy="secondary" icon-left="link02-icon" icon-only
                                            @click="openInNewTab" />
                                        <UIButton hierarchy="secondary" icon-left="copy01-icon" icon-only
                                            @click="copyUrlToClipboard" />
                                    </div>
                                </div>

                                <div class="tw-flex-1 tw-relative">
                                    <iframe :src="source.url || source.storagePath"
                                        class="tw-w-full tw-h-full tw-border-0"
                                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-top-navigation"
                                        title="Website Preview" @error="handleIframeError" ref="websiteIframe">
                                    </iframe>

                                    <div v-if="iframeError"
                                        class="tw-absolute tw-inset-0 tw-bg-white tw-flex tw-flex-col tw-items-center tw-justify-center tw-p-8">
                                        <div class="tw-text-center tw-space-y-4">
                                            <Icon name="alert-triangle" size="48"
                                                class="tw-mx-auto tw-text-orange-500" />
                                            <div>
                                                <h3 class="tw-text-lg tw-font-semibold tw-text-gray-900 tw-mb-2">
                                                    Cannot display this website</h3>
                                                <p class="tw-text-sm tw-text-gray-600 tw-mb-4">
                                                    This website cannot be displayed in a frame due to security
                                                    restrictions.
                                                </p>
                                            </div>
                                            <div class="tw-space-y-2">
                                                <button @click="openInNewTab"
                                                    class="tw-w-full tw-px-4 tw-py-2 tw-bg-blue-500 tw-text-white tw-rounded hover:tw-bg-blue-600 tw-transition-colors">
                                                    Open in New Tab
                                                </button>
                                                <button @click="copyUrlToClipboard"
                                                    class="tw-w-full tw-px-4 tw-py-2 tw-bg-gray-100 tw-text-gray-700 tw-rounded hover:tw-bg-gray-200 tw-transition-colors">
                                                    Copy URL
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div v-else-if="highlightLanguage && fileContent"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center tw-p-4">
                        <div
                            class="tw-max-w-6xl tw-w-full tw-h-full tw-bg-gradient-to-br tw-from-gray-900 tw-to-gray-800 tw-rounded-xl tw-overflow-hidden tw-shadow-2xl tw-border tw-border-gray-700/50 tw-flex tw-flex-col">
                            <div
                                class="tw-bg-gradient-to-r tw-from-gray-800 tw-to-gray-700 tw-px-6 tw-py-3 tw-border-b tw-border-gray-600/50 tw-shrink-0">
                                <div class="tw-flex tw-items-center tw-justify-between">
                                    <div class="tw-flex tw-items-center tw-gap-3 tw-flex-1 tw-min-w-0">
                                        <div class="tw-flex tw-gap-1.5">
                                            <div class="tw-w-3 tw-h-3 tw-bg-red-500 tw-rounded-full"></div>
                                            <div class="tw-w-3 tw-h-3 tw-bg-yellow-500 tw-rounded-full"></div>
                                            <div class="tw-w-3 tw-h-3 tw-bg-green-500 tw-rounded-full"></div>
                                        </div>
                                        <span class="tw-text-gray-300 tw-text-sm tw-font-medium tw-truncate">{{
                                            getFileExtension(source?.storagePath) || "code"
                                            }}</span>
                                    </div>
                                    <div class="tw-flex tw-items-center tw-gap-2">
                                        <div
                                            class="tw-px-2 tw-py-1 tw-bg-blue-500/20 tw-border tw-border-blue-500/30 tw-rounded tw-text-xs tw-text-blue-300">
                                            {{ highlightLanguage }}
                                        </div>
                                        <button @click="copyToClipboard"
                                            class="tw-p-1.5 tw-text-gray-400 hover:tw-text-white hover:tw-bg-gray-600/50 tw-rounded tw-transition-colors"
                                            title="Copy to clipboard">
                                            <Icon name="copy01-icon" size="16" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                            <div class="tw-flex-1 tw-overflow-hidden">
                                <pre
                                    class="tw-h-full tw-overflow-auto tw-p-6 tw-m-0 tw-bg-gradient-to-br tw-from-gray-900 tw-to-gray-800 tw-text-sm tw-leading-relaxed tw-block"><code
                                    ref="codeBlock"
                                    :class="`language-${highlightLanguage}`"
                                    class="hljs tw-text-gray-100 tw-bg-transparent tw-font-mono tw-block"
                                >{{ fileContent }}</code></pre>
                            </div>
                        </div>
                    </div>

                    <div v-else-if="fileContent && (source.type.toLowerCase() === 'text' || source.type.toLowerCase() === 'data')"
                        class="tw-w-full tw-h-full tw-flex tw-justify-center tw-p-4">
                        <div
                            class="tw-max-w-6xl tw-w-full tw-bg-gradient-to-br tw-from-gray-900 tw-to-gray-800 tw-rounded-xl tw-overflow-hidden tw-shadow-2xl tw-border tw-border-gray-700/50">
                            <div
                                class="tw-bg-gradient-to-r tw-from-gray-800 tw-to-gray-700 tw-px-6 tw-py-3 tw-border-b tw-border-gray-600/50">
                                <div class="tw-flex tw-items-center tw-justify-between">
                                    <div class="tw-flex tw-items-center tw-gap-3 tw-flex-1 tw-min-w-0">
                                        <div class="tw-flex tw-gap-1.5">
                                            <div class="tw-w-3 tw-h-3 tw-bg-red-500 tw-rounded-full"></div>
                                            <div class="tw-w-3 tw-h-3 tw-bg-yellow-500 tw-rounded-full"></div>
                                            <div class="tw-w-3 tw-h-3 tw-bg-green-500 tw-rounded-full"></div>
                                        </div>
                                        <span class="tw-text-gray-300 tw-text-sm tw-font-medium tw-truncate">{{
                                            getFileExtension(source?.storagePath) || source?.type
                                            }}</span>
                                    </div>
                                    <button @click="copyToClipboard"
                                        class="tw-p-1.5 tw-text-gray-400 hover:tw-text-white hover:tw-bg-gray-600/50 tw-rounded tw-transition-colors"
                                        title="Copy to clipboard">
                                        <Icon name="copy01-icon" size="16" />
                                    </button>
                                </div>
                            </div>
                            <div class="tw-relative">
                                <pre
                                    class="tw-h-full tw-max-h-[calc(90vh-350px)] tw-overflow-auto tw-p-6 tw-m-0 tw-bg-transparent tw-text-gray-100 tw-font-mono tw-text-sm tw-leading-relaxed tw-whitespace-pre-wrap">{{ fileContent }}</pre>
                            </div>
                        </div>
                    </div>

                    <div v-else class="tw-p-8 tw-text-center tw-text-gray-300">
                        <div class="tw-space-y-4">
                            <Icon name="file02-icon" size="48" class="tw-mx-auto" />
                            <div>
                                <p class="tw-text-lg tw-font-medium">Preview not available</p>
                                <p class="tw-text-sm tw-text-gray-400">This file type is not supported for preview
                                </p>
                            </div>
                            <UIButton v-if="fileUrl" hierarchy="primary" size="sm" @click="downloadFile">
                                Download File
                            </UIButton>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </q-dialog>
</template>
<script setup>
import { ref, computed, onMounted, nextTick, watch } from 'vue';
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import FileTypeIcon from 'src/components/icons/FileTypeIcon.vue';
import { useDialogPluginComponent, useQuasar } from 'quasar';
import VuePdfEmbed from 'vue-pdf-embed';
import hljs from 'highlight.js';
import 'highlight.js/styles/atom-one-dark.css';

import { getStorage, ref as storageRef, getDownloadURL } from 'firebase/storage';
import EditSourceDialog from './EditSourceDialog.vue';
import ShareSourceDialog from './ShareSourceDialog.vue';
import ConfirmationDialog from './confirmationDialog.vue';
import { useSourcesCollection } from 'src/composables/useSources';

// Import mammoth for Word document conversion
import * as mammoth from 'mammoth';
import UIDropdown from '../ui/UIDropdown.vue';
import { storeToRefs } from 'pinia';
import { useAuthStore } from 'src/stores/auth';
import UITag from '../ui/UITag.vue';

const { dialogRef, onDialogHide } = useDialogPluginComponent();
const quasar = useQuasar()
const props = defineProps({
    source: {
        type: Object,
        required: true
    },
    creator:{
        type:String,
        
    }
});
const { deleteSource, changeSourcePrivacy } = useSourcesCollection(props.source.projectId)
defineEmits([
    ...useDialogPluginComponent.emits
]);



const { user } = storeToRefs(useAuthStore())
const loading = ref(true);
const error = ref(null);
const fileUrl = ref(null);
const fileContent = ref('');
const wordContent = ref('');
const codeBlock = ref(null);
const iframeError = ref(false);
const websiteIframe = ref(null);
const sourceData = ref(props.source);
const privacyOptions = ref([
    { name: 'Public', id: 'public' },
    { name: 'Private', id: 'private' },
]);
const youtubeVideoId = computed(() => {
    if (sourceData.value?.type?.toLowerCase() !== 'youtube' || !sourceData.value.url) {
        return null;
    }
    const url = sourceData.value.url;
    // Regex to capture video ID from various YouTube URL formats
    const regex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:[^/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
    const match = url.match(regex);
    return match ? match[1] : null;
});
const handlePrivacyChange = async (sourceId, privacy) => {
    try {
        quasar.loading.show()
        await changeSourcePrivacy(sourceId, privacy)
    } catch (error) {
        console.error(error)

    } finally {
        quasar.loading.hide()
    }
}
const highlightLanguage = computed(() => {
    if (!sourceData.value) return null;
    const { type, storagePath } = sourceData.value;
    if (!storagePath) return null;
    const extension = storagePath.split('.').pop()?.toLowerCase();
    const normalizedType = type?.toLowerCase();

    if (normalizedType === 'code') {
        const languageMap = {
            'js': 'javascript',
            'ts': 'typescript',
            'py': 'python',
            'rb': 'ruby',
            'java': 'java',
            'c': 'c',
            'cpp': 'cpp',
            'cs': 'csharp',
            'php': 'php',
            'swift': 'swift',
            'kt': 'kotlin',
            'rs': 'rust',
            'sql': 'sql',
            'sh': 'bash',
            'go': 'go',
            'html': 'html',
            'css': 'css',
            'scss': 'scss',
            'vue': 'vue'
        };
        return languageMap[extension] || 'plaintext';
    }

    if (normalizedType === 'data') {
        const dataLanguageMap = {
            'json': 'json',
            'yaml': 'yaml',
            'yml': 'yaml',
            'xml': 'xml',
            'csv': 'plaintext'
        };
        return dataLanguageMap[extension] || 'plaintext';
    }

    if (normalizedType === 'text') {
        const textLanguageMap = {
            'md': 'markdown',
            'txt': 'plaintext'
        };
        return textLanguageMap[extension] || 'plaintext';
    }

    return null;
});

const getInitials = (name) => {
    if (!name) return '??';
    const nameParts = name.split(' ').filter(Boolean);
    if (nameParts.length === 0) return '';
    const firstInitial = nameParts[0][0];
    const lastInitial = nameParts.length > 1 ? nameParts[nameParts.length - 1][0] : '';
    return `${firstInitial}${lastInitial}`.toUpperCase();
};

const formatFileSize = (bytes) => {
    if (!bytes) return '0 KB';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
};

const formatDate = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
};

const getFileExtension = (path) => {
    if (!path) return '';
    const parts = path.split('.');
    return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : '';
};

// New function to convert Word document to HTML
const convertWordToHtml = async (arrayBuffer) => {
    try {
        const result = await mammoth.convertToHtml({ arrayBuffer });
        return result.value;
    } catch (err) {
        console.error('Error converting Word document:', err);
        throw new Error('Failed to convert Word document');
    }
};

const loadFileData = async () => {
    if (!sourceData.value) return;

    // Skip loading for types that have inline content or are URLs/Embeds
    if (
        sourceData.value.type.toLowerCase() === 'url' ||
        sourceData.value.type.toLowerCase() === 'youtube' ||
        sourceData.value.type.toLowerCase() === 'artifact' ||
        (sourceData.value.type.toLowerCase() === 'text' && sourceData.value.content)
    ) {
        loading.value = false;
        return;
    }

    try {
        loading.value = true;
        error.value = null;

        const storage = getStorage();
        const storagePath = sourceData.value.storagePath;
        const fileRef = storageRef(storage, storagePath);
        fileUrl.value = await getDownloadURL(fileRef);

        // Handle Word documents
        if (sourceData.value.type.toLowerCase() === 'word') {
            const response = await fetch(fileUrl.value);
            const arrayBuffer = await response.arrayBuffer();
            wordContent.value = await convertWordToHtml(arrayBuffer);
        }
        // Handle other text-based files
        else if (sourceData.value.type.toLowerCase() === 'text' || sourceData.value.type.toLowerCase() === 'data' || sourceData.value.type.toLowerCase() === 'code') {
            const response = await fetch(fileUrl.value);
            fileContent.value = await response.text();
        }
    } catch (err) {
        console.error('Error loading file data:', err);
        error.value = 'Failed to load file content.';
    } finally {
        loading.value = false;
    }
};

const copyWordContent = async () => {
    if (!wordContent.value) return;
    try {
        // Create a temporary element to extract text from HTML
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = wordContent.value;
        const textContent = tempDiv.textContent || tempDiv.innerText || '';

        await navigator.clipboard.writeText(textContent);
        quasar.notify({
            type: 'positive',
            message: 'Word content copied to clipboard',
            timeout: 2000
        });
    } catch (err) {
        console.error('Failed to copy Word content to clipboard:', err);
        quasar.notify({
            type: 'negative',
            message: 'Failed to copy content',
            timeout: 2000
        });
    }
};

const copyToClipboard = async () => {
    if (!fileContent.value) return;
    try {
        await navigator.clipboard.writeText(fileContent.value);
        quasar.notify({
            type: 'positive',
            message: 'Content copied to clipboard',
            timeout: 2000
        });
    } catch (err) {
        console.error('Failed to copy to clipboard:', err);
    }
};

const copySourceContent = async () => {
    if (!sourceData.value?.content) return;
    try {
        await navigator.clipboard.writeText(sourceData.value.content);
        quasar.notify({
            type: 'positive',
            message: 'Content copied to clipboard',
            timeout: 2000
        });
    } catch (err) {
        console.error('Failed to copy source content to clipboard:', err);
    }
};

const copyUrlToClipboard = async () => {
    const url = sourceData.value.url || sourceData.value.storagePath;
    if (!url) return;
    try {
        await navigator.clipboard.writeText(url);
        quasar.notify({
            type: 'positive',
            message: 'URL copied to clipboard',
            timeout: 2000
        });
    } catch (err) {
        console.error('Failed to copy URL to clipboard:', err);
    }
};

const openInNewTab = () => {
    const url = sourceData.value.url || sourceData.value.storagePath;
    if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
    }
};

const handleIframeError = () => {
    iframeError.value = true;
};

const downloadFile = () => {
    if (fileUrl.value) {
        const link = document.createElement('a');
        link.href = fileUrl.value;
        link.download = sourceData.value.name || sourceData.value.title || 'download';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
};

const handleEditSource = () => {
    quasar.dialog({ component: EditSourceDialog, componentProps: { source: sourceData.value } }).onOk((data) => {
        sourceData.value.title = data.title;
        sourceData.value.description = data.description;
    })
};

const handleShareSource = () => {
    if (sourceData.value.type.toLowerCase() === 'url' || sourceData.value.type.toLowerCase() === 'youtube') {
        copyUrlToClipboard()
    } else {
        quasar.dialog({ component: ShareSourceDialog, componentProps: { source: sourceData.value } })
    }
};

const handleDeleteSource = () => {
    quasar.dialog({ component: ConfirmationDialog, componentProps: { title: 'Delete Source', message: 'Are you sure you want to delete this source?', okText: 'Delete' } }).onOk(async () => {
        try {
            quasar.loading.show()
            await deleteSource(sourceData.value.id, sourceData.value.projectId)
            onDialogHide()
        } catch {
            quasar.notify({
                type: 'negative',
                message: 'Failed to delete source',
                timeout: 2000
            })
        } finally {
            quasar.loading.hide()
        }
    })
};

watch([loading, fileContent], ([newLoading, newContent]) => {
    if (!newLoading && newContent && highlightLanguage.value) {
        nextTick(() => {
            if (codeBlock.value) {
                hljs.highlightElement(codeBlock.value);
            }
        });
    }
});

onMounted(() => {
    loadFileData();
});
</script>
<style scoped>
.tw-custom-scrollbar::-webkit-scrollbar {
    width: 4px;
}

.tw-custom-scrollbar::-webkit-scrollbar-track {
    background: rgba(148, 163, 184, 0.1);
    border-radius: 2px;
}

.tw-custom-scrollbar::-webkit-scrollbar-thumb {
    background: rgba(148, 163, 184, 0.3);
    border-radius: 2px;
}

.tw-custom-scrollbar::-webkit-scrollbar-thumb:hover {
    background: rgba(148, 163, 184, 0.5);
}

pre {
    background-color: #1f2937 !important;
    color: #f3f4f6 !important;
}

code {
    background-color: transparent !important;
    color: inherit !important;
    font-family: "Monaco", "Menlo", "Ubuntu Mono", monospace;
    font-size: 14px;
    line-height: 1.5;
}

.hljs {
    background: transparent !important;
    color: #f3f4f6 !important;
    padding: 0 !important;
}

.custom-width :deep(main) {
    max-width: none !important;
}

/* Word document styling */
.tw-prose {
    line-height: 1.7;
}

.tw-prose :deep(h1) {
    font-size: 2rem;
    font-weight: bold;
    margin: 1.5rem 0 1rem 0;
    color: #1f2937;
}

.tw-prose :deep(h2) {
    font-size: 1.5rem;
    font-weight: bold;
    margin: 1.25rem 0 0.75rem 0;
    color: #374151;
}

.tw-prose :deep(h3) {
    font-size: 1.25rem;
    font-weight: semibold;
    margin: 1rem 0 0.5rem 0;
    color: #4b5563;
}

.tw-prose :deep(p) {
    margin: 0.75rem 0;
    color: #1f2937;
}

.tw-prose :deep(ul),
.tw-prose :deep(ol) {
    margin: 0.75rem 0;
    padding-left: 1.5rem;
}

.tw-prose :deep(li) {
    margin: 0.25rem 0;
    color: #1f2937;
}

.tw-prose :deep(strong) {
    font-weight: bold;
    color: #111827;
}

.tw-prose :deep(em) {
    font-style: italic;
}

.tw-prose :deep(table) {
    width: 100%;
    border-collapse: collapse;
    margin: 1rem 0;
}

.tw-prose :deep(th),
.tw-prose :deep(td) {
    border: 1px solid #d1d5db;
    padding: 0.5rem;
    text-align: left;
}

.tw-prose :deep(th) {
    background-color: #f9fafb;
    font-weight: semibold;
}

.tw-prose :deep(blockquote) {
    border-left: 4px solid #e5e7eb;
    padding-left: 1rem;
    margin: 1rem 0;
    font-style: italic;
    color: #6b7280;
}
</style>