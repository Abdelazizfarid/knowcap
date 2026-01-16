<template>
    <div v-if="isOpen"
        class="tw-fixed tw-inset-0 tw-bg-utility-alpha-black-20 tw-flex tw-items-center tw-justify-center tw-z-50 tw-px-1"
        @click="closeModal">
        <div class="tw-bg-background-primary tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-max-w-4xl"
            @click.stop>
           
            <div v-if="currentView === 'upload'">
             
                <div class="tw-p-6 tw-border-b tw-border-border-secondary">
                    <div class="tw-flex tw-justify-between tw-items-start">
                        <div>
                            <div class="tw-text-text-primary tw-font-semibold tw-text-md">Add resources</div>
                            <div class="tw-text-text-tertiary tw-text-sm">Upload files, links, or text to add resources
                                to
                                your project.</div>
                        </div>
                        <UIButton @click="closeModal" hierarchy="tertiary" size="sm" icon-only
                            icon-left="x-close-icon" />
                    </div>
                    <div class="tw-mt-6 tw-flex tw-items-center tw-gap-4">
                        <span class="tw-text-text-secondary tw-font-medium tw-text-md">Resources limit</span>
                        <UIProgressbar :value="selectedFiles.length + uploadProgress.length" :max="50"
                            class="tw-flex-1" />
                        <span class="tw-text-text-secondary tw-text-md">{{ selectedFiles.length + uploadProgress.length
                            }}/50</span>
                    </div>
                </div>

                <div class="tw-p-6 tw-flex tw-flex-col tw-gap-6">
                    <div ref="dropZone" @click="triggerFileInput" @dragover.prevent="handleDragOver"
                        @dragleave="handleDragLeave" @drop.prevent="handleDrop" :class="[
                            'tw-border-2 tw-border-dashed tw-rounded-xl tw-p-4 tw-flex tw-flex-col tw-items-center tw-justify-center tw-gap-3  tw-cursor-pointer tw-transition-all tw-duration-200',
                            isDragging ? 'tw-border-brand-500 tw-bg-brand-50' : 'tw-border-border-secondary hover:tw-border-brand-300 hover:tw-bg-background-secondary'
                        ]">
                        <input ref="fileInput" type="file" multiple :accept="acceptAttribute" @change="handleFileSelect"
                            class="tw-hidden">

                        <div v-if="!isUploading" class="tw-flex tw-flex-col tw-items-center tw-gap-3">
                            <div class="tw-bg-blue-50 tw-p-2 tw-rounded-full tw-items-center tw-flex tw-justify-center">
                                <Icon name="upload-cloud02-icon" size="20" class="tw-text-blue-700" />
                            </div>
                            <div class="tw-text-center ">
                                <div class="tw-flex tw-items-center tw-gap-1 tw-justify-center">
                                    <UIButton hierarchy="link" size="sm" dense @click.stop="triggerFileInput">Click to upload</UIButton>
                                    <span class="tw-text-text-tertiary tw-text-sm">or drag and drop</span>
                                </div>
                                <div class="tw-text-text-tertiary tw-text-xs">PDF, TXT, MD, HTML, PY, PNG, JPG, WEBP,
                                    Audio (MP3, WAV, FLAC, etc.), Video (MP4, MOV, AVI, etc.) (max. 512MB each)</div>
                            </div>
                        </div>

                        <div v-else class="tw-flex tw-flex-col tw-items-center tw-gap-3">
                            <div
                                class="tw-w-8 tw-h-8 tw-border-2 tw-border-brand-500 tw-border-t-transparent tw-rounded-full tw-animate-spin">
                            </div>
                            <div class="tw-text-center">
                                <div class="tw-text-text-primary tw-font-medium">Uploading files...</div>
                                <div class="tw-text-text-tertiary tw-text-sm">{{ totalProgress }}% complete</div>
                            </div>
                        </div>
                    </div>

                    <div v-if="selectedFiles.length > 0 || uploadProgress.length > 0"
                        class="tw-bg-background-secondary tw-rounded-xl tw-p-4">
                        <div class="tw-flex tw-items-center tw-justify-between tw-mb-4">
                            <h3 class="tw-text-text-primary tw-font-medium">
                                Files ({{ selectedFiles.length + uploadProgress.length }})
                            </h3>
                            <UIButton hierarchy="tertiary" size="sm" @click="clearAllFiles" :disabled="isUploading">
                                Clear all
                            </UIButton>
                        </div>
                        <div class="tw-space-y-3 tw-max-h-40 tw-overflow-y-auto">

                            <div v-for="(file, index) in selectedFiles" :key="`selected-${index}`"
                                class="tw-bg-background-primary tw-rounded-xl tw-border tw-border-border-secondary tw-p-4 tw-flex tw-items-start tw-self-stretch">
                                <div class="tw-flex tw-gap-3 tw-items-start tw-flex-1">
                                    <div class="tw-shrink-0 tw-w-10 tw-h-10">
                                        <FileTypeIcon :type="getFileType(file)" />
                                    </div>
                                    <div
                                        class="tw-flex tw-flex-col tw-gap-1 tw-items-start tw-flex-1 tw-overflow-hidden">
                                        <div class="tw-flex tw-flex-col tw-gap-0.5 tw-items-start tw-self-stretch">
                                            <div
                                                class="tw-text-text-secondary tw-text-sm tw-font-medium tw-self-stretch tw-truncate">
                                                {{ file.name }}</div>
                                            <div class="tw-flex tw-gap-2 tw-items-center tw-self-stretch">
                                                <div class="tw-text-text-tertiary tw-text-sm tw-truncate">{{
                                                    formatFileSize(file.size) }}</div>
                                                <div class="tw-shrink-0 tw-w-px tw-h-3 tw-bg-border-secondary"></div>
                                                <div class="tw-flex tw-gap-1 tw-items-center tw-shrink-0">
                                                    <Icon name="clock-icon" size="16" class="tw-text-gray-500" />
                                                    <div class="tw-text-text-tertiary tw-text-sm tw-font-medium">Pending
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <UIButton hierarchy="tertiary" size="sm" @click="removeSelectedFile(index)" icon-only
                                    icon-left="trash01-icon" destructive :disabled="isUploading" />
                            </div>

                            <div v-for="progress in uploadProgress" :key="`upload-${progress.id}`"
                                class="tw-bg-background-primary tw-rounded-xl tw-border tw-border-border-secondary tw-p-4 tw-flex tw-items-start tw-self-stretch">
                                <div class="tw-flex tw-gap-3 tw-items-start tw-flex-1">
                                    <div class="tw-shrink-0 tw-w-10 tw-h-10">
                                        <FileTypeIcon :type="getFileTypeFromName(progress.fileName)" />
                                    </div>
                                    <div
                                        class="tw-flex tw-flex-col tw-gap-1 tw-items-start tw-flex-1 tw-overflow-hidden">
                                        <div class="tw-flex tw-flex-col tw-gap-0.5 tw-items-start tw-self-stretch">
                                            <div
                                                class="tw-text-text-secondary tw-text-sm tw-font-medium tw-self-stretch tw-truncate">
                                                {{ progress.fileName }}</div>
                                            <div class="tw-flex tw-gap-2 tw-items-center tw-self-stretch">
                                                <div class="tw-text-text-tertiary tw-text-sm tw-truncate">
                                                    <span v-if="progress.bytesTransferred && progress.totalBytes">
                                                        {{ formatFileSize(progress.bytesTransferred) }} of {{
                                                            formatFileSize(progress.totalBytes) }}
                                                    </span>
                                                    <span v-else>{{ formatFileSize(progress.fileSize) }}</span>
                                                </div>
                                                <div class="tw-shrink-0 tw-w-px tw-h-3 tw-bg-border-secondary"></div>
                                                <div class="tw-flex tw-gap-1 tw-items-center tw-shrink-0">
                                                    <Icon v-if="progress.status === 'completed'"
                                                        name="check-circle-icon" size="16" class="tw-text-green-600" />
                                                    <Icon v-else-if="progress.status === 'error'" name="x-circle-icon"
                                                        size="16" class="tw-text-red-600" />
                                                    <Icon v-else-if="progress.status === 'cancelled'"
                                                        name="x-circle-icon" size="16" class="tw-text-gray-500" />
                                                    <div v-else
                                                        class="tw-w-4 tw-h-4 tw-border-2 tw-border-blue-500 tw-border-t-transparent tw-rounded-full tw-animate-spin">
                                                    </div>

                                                    <div v-if="progress.status === 'completed'"
                                                        class="tw-text-sm tw-font-medium tw-text-green-600">Complete
                                                    </div>
                                                    <div v-else-if="progress.status === 'error'"
                                                        class="tw-text-sm tw-font-medium tw-text-red-600">Failed</div>
                                                    <div v-else-if="progress.status === 'cancelled'"
                                                        class="tw-text-sm tw-font-medium tw-text-gray-500">Cancelled
                                                    </div>
                                                    <div v-else class="tw-text-sm tw-font-medium tw-text-blue-700">
                                                        Uploading</div>
                                                </div>
                                            </div>
                                        </div>
                                        <div class="tw-flex tw-gap-3 tw-items-center tw-self-stretch">
                                            <div class="tw-flex-1 tw-h-2 tw-bg-gray-200 tw-rounded-full">
                                                <div class="tw-bg-blue-700 tw-h-full tw-rounded-full tw-transition-all tw-duration-300"
                                                    :style="{ width: `${progress.progress}%` }"></div>
                                            </div>
                                            <div class="tw-text-text-secondary tw-text-sm tw-font-medium">{{
                                                Math.round(progress.progress) }}%</div>
                                        </div>
                                    </div>
                                </div>

                                <div class="tw-flex tw-gap-2">
                                    <UIButton v-if="progress.status === 'error'" hierarchy="tertiary" size="sm"
                                        @click="retryUpload(progress.id)" icon-only icon-left="refresh-icon" />
                                    <UIButton v-if="['uploading', 'pending'].includes(progress.status)"
                                        hierarchy="tertiary" size="sm" @click="cancelUpload(progress.id)" icon-only
                                        icon-left="x-close-icon" />
                                    <UIButton hierarchy="tertiary" size="sm" @click="removeFromProgress(progress.id)"
                                        icon-only icon-left="trash01-icon" destructive />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div v-if="errorMessage" class="tw-bg-red-50 tw-border tw-border-red-200 tw-rounded-lg tw-p-4">
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <Icon name="alert-circle-icon" size="16" class="tw-text-red-500" />
                            <span class="tw-text-red-700 tw-text-sm">{{ errorMessage }}</span>
                        </div>
                    </div>

                    <div class="tw-grid tw-grid-cols-1 md:tw-grid-cols-3 tw-gap-6"
                        v-if="selectedFiles.length === 0 && uploadProgress.length === 0">
                        <div
                            class="tw-bg-background-primary tw-border tw-border-border-secondary tw-rounded-xl tw-p-4 tw-flex tw-flex-col tw-gap-6">
                            <div class="tw-flex tw-items-center tw-gap-4">
                                <div
                                    class="tw-bg-blue-50 tw-p-2 tw-rounded-xl tw-flex tw-items-center tw-justify-center">
                                    <Icon name="list-icon" size="20" class="tw-text-blue-700" />
                                </div>
                                <span class="tw-font-medium tw-text-text-primary">Google Drive</span>
                            </div>
                            <div class="tw-flex">
                                <div
                                    class="tw-bg-background-tertiary tw-p-2 tw-rounded-xl tw-border tw-border-border-secondary tw-flex tw-items-center tw-px-[10px] tw-py-[6px] tw-text-utility-blue-700 tw-text-md tw-font-[500] tw-gap-2">
                                    <Icon name="browser-icon" size="20" class="tw-text-blue-700" />
                                    <span>Google Doc</span>
                                </div>
                            </div>
                        </div>

                        <div
                            class="tw-bg-background-primary tw-border tw-border-border-secondary tw-rounded-xl tw-p-4 tw-flex tw-flex-col tw-gap-6">
                            <div class="tw-flex tw-items-center tw-gap-4">
                                <div
                                    class="tw-bg-blue-50 tw-p-2 tw-rounded-xl tw-flex tw-items-center tw-justify-center">
                                    <Icon name="link02-icon" size="20" class="tw-text-blue-700" />
                                </div>
                                <span class="tw-font-medium tw-text-text-primary">Link</span>
                            </div>
                            <div class="tw-grid tw-grid-cols-2 tw-gap-4">
                                <div @click="currentView = 'website'"
                                    class="tw-bg-background-tertiary tw-p-2 tw-rounded-xl tw-border tw-border-border-secondary tw-flex tw-items-center tw-px-[10px] tw-py-[6px] tw-text-utility-blue-700 tw-text-md tw-font-[500] tw-gap-2 tw-cursor-pointer hover:tw-border-brand-300">
                                    <Icon name="browser-icon" size="20" class="tw-text-blue-700" />
                                    <span>Website</span>
                                </div>
                                <div @click="currentView = 'website'"
                                    class="tw-bg-background-tertiary tw-p-2 tw-rounded-xl tw-border tw-border-border-secondary tw-flex tw-items-center tw-px-[10px] tw-py-[6px] tw-text-utility-blue-700 tw-text-md tw-font-[500] tw-gap-2 tw-cursor-pointer hover:tw-border-brand-300">
                                    <Icon name="browser-icon" size="20" class="tw-text-blue-700" />
                                    <span>YouTube</span>
                                </div>
                            </div>
                        </div>

                        <div
                            class="tw-bg-background-primary tw-border tw-border-border-secondary tw-rounded-xl tw-p-4 tw-flex tw-flex-col tw-gap-6">
                            <div class="tw-flex tw-items-center tw-gap-4">
                                <div
                                    class="tw-bg-blue-50 tw-p-2 tw-rounded-xl tw-flex tw-items-center tw-justify-center">
                                    <Icon name="clipboard-icon" size="20" class="tw-text-blue-700" />
                                </div>
                                <span class="tw-font-medium tw-text-text-primary">Paste text</span>
                            </div>
                            <div class="tw-flex">
                                <div @click="currentView = 'text'"
                                    class="tw-bg-background-tertiary tw-p-2 tw-rounded-xl tw-border tw-border-border-secondary tw-flex tw-items-center tw-px-[10px] tw-py-[6px] tw-text-utility-blue-700 tw-text-md tw-font-[500] tw-gap-2 tw-cursor-pointer hover:tw-border-brand-300">
                                    <Icon name="browser-icon" size="20" class="tw-text-blue-700" />
                                    <span>Add text</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div v-if="selectedFiles.length > 0"
                        class="tw-flex tw-justify-end tw-gap-3 tw-pt-4 tw-border-t tw-border-border-secondary">
                        <UIButton hierarchy="secondary" size="md" @click="closeModal" :disabled="isUploading">
                            Cancel
                        </UIButton>
                        <UIButton hierarchy="primary" size="md" @click="handleUploadFiles"
                            :disabled="isUploading || selectedFiles.length === 0">
                            <span v-if="isUploading">Uploading...</span>
                            <span v-else>Upload {{ selectedFiles.length }} file{{ selectedFiles.length === 1 ? '' : 's'
                                }}</span>
                        </UIButton>
                    </div>

                    <div v-else-if="uploadProgress.length > 0 && allCompleted"
                        class="tw-flex tw-justify-end tw-gap-3 tw-pt-4 tw-border-t tw-border-border-secondary">
                        <UIButton hierarchy="primary" size="md" @click="closeModal">
                            Done
                        </UIButton>
                    </div>
                </div>
            </div>

            <div v-if="currentView === 'website'">
                <div class="tw-border-b tw-border-border-secondary">
                    <div class="tw-p-6">
                        <div class="tw-flex tw-items-center tw-justify-between">
                            <div class="tw-flex tw-items-center tw-gap-3">
                                <UIButton @click="currentView = 'upload'" hierarchy="secondary" size="sm" icon-only
                                    icon-left="arrow-left-icon" />
                                <div>
                                    <div class="tw-text-text-primary tw-font-semibold">Website URL</div>
                                    <div class="tw-text-text-tertiary tw-text-sm">You can add your website URLs below.
                                    </div>
                                </div>
                            </div>
                            <UIButton @click="closeModal" hierarchy="tertiary" size="sm" icon-only
                                icon-left="x-close-icon" />
                        </div>
                    </div>
                </div>

                <div class="tw-p-6 tw-flex tw-flex-col tw-gap-6">
                    <div class="tw-flex tw-flex-col tw-gap-1.5">
                        <label class="tw-flex tw-items-center tw-gap-0.5">
                            <span class="tw-text-text-secondary tw-text-sm tw-font-medium">Add websites URL</span>
                            <span class="tw-text-brand-tertiary">*</span>
                        </label>
                        <UIInput textarea v-model="linksString" />

                        <p class="tw-text-text-tertiary tw-text-sm">Paste a valid URL (Google Docs, Notion, etc.)</p>
                    </div>

                    <div class="tw-flex tw-flex-col tw-gap-2 tw-self-stretch">
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <Icon name="check-circle-icon" size="20" class="tw-text-green-600" />
                            <span class="tw-text-text-secondary tw-text-sm tw-flex-1">To add multiple URLs, separate
                                them
                                with a space or new line.</span>
                        </div>
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <Icon name="check-circle-icon" size="20" class="tw-text-green-600" />
                            <span class="tw-text-text-secondary tw-text-sm tw-flex-1">Only the visible text on the
                                website
                                will be imported for now.</span>
                        </div>
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <Icon name="check-circle-icon" size="20" class="tw-text-green-600" />
                            <span class="tw-text-text-secondary tw-text-sm tw-flex-1">Use links starting with https://
                                for
                                best compatibility.</span>
                        </div>
                    </div>
                </div>
                <div
                    class="tw-p-6 tw-flex tw-items-center tw-gap-3 tw-self-stretch tw-border-t tw-border-border-secondary">

                    <div class="tw-flex-1 tw-flex tw-justify-end">
                        <UIButton hierarchy="primary" size="md" @click="handleAttachLinks">Attach links</UIButton>
                    </div>
                </div>
            </div>

            <div v-if="currentView === 'text'">
                <div class="tw-border-b tw-border-border-secondary">
                    <div class="tw-p-6">
                        <div class="tw-flex tw-items-center tw-justify-between">
                            <div class="tw-flex tw-items-center tw-gap-3">
                                <UIButton @click="currentView = 'upload'" hierarchy="secondary" size="sm" icon-only
                                    icon-left="arrow-left-icon" />
                                <div>
                                    <div class="tw-text-text-primary tw-font-semibold">Add Text</div>
                                    <div class="tw-text-text-tertiary tw-text-sm">Paste or type your text content below.
                                    </div>
                                </div>
                            </div>
                            <UIButton @click="closeModal" hierarchy="tertiary" size="sm" icon-only
                                icon-left="x-close-icon" />
                        </div>
                    </div>
                </div>

                <div class="tw-p-6 tw-flex tw-flex-col tw-gap-6">
                    <div class="tw-flex tw-flex-col tw-gap-1.5">
                        <label class="tw-flex tw-items-center tw-gap-0.5">
                            <span class="tw-text-text-secondary tw-text-sm tw-font-medium">Content</span>
                            <span class="tw-text-brand-tertiary">*</span>
                        </label>
                        <UIInput textarea v-model="textContent" placeholder="Paste your text content here..."
                            rows="10" />
                        <p class="tw-text-text-tertiary tw-text-sm">{{ textContent.length }} characters</p>
                    </div>

                    <div v-if="textErrorMessage" class="tw-bg-red-50 tw-border tw-border-red-200 tw-rounded-lg tw-p-4">
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <Icon name="alert-circle-icon" size="16" class="tw-text-red-500" />
                            <span class="tw-text-red-700 tw-text-sm">{{ textErrorMessage }}</span>
                        </div>
                    </div>

                    <div v-if="isCreatingText" class="tw-bg-blue-50 tw-border tw-border-blue-200 tw-rounded-lg tw-p-4">
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <div
                                class="tw-w-4 tw-h-4 tw-border-2 tw-border-blue-500 tw-border-t-transparent tw-rounded-full tw-animate-spin">
                            </div>
                            <span class="tw-text-blue-700 tw-text-sm">Creating text source...</span>
                        </div>
                    </div>
                </div>

                <div
                    class="tw-p-6 tw-flex tw-items-center tw-gap-3 tw-self-stretch tw-border-t tw-border-border-secondary">
                    <div class="tw-flex-1 tw-flex tw-justify-end tw-gap-3">
                        <UIButton hierarchy="secondary" size="md" @click="currentView = 'upload'"
                            :disabled="isCreatingText">
                            Cancel
                        </UIButton>
                        <UIButton hierarchy="primary" size="md" @click="handleCreateText"
                            :disabled="!textContent.trim() || isCreatingText">
                            <span v-if="isCreatingText">Creating...</span>
                            <span v-else>Add Text</span>
                        </UIButton>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch, computed } from 'vue';
import { useEventBus } from 'src/utils/eventBus';
import { useSourcesCollection } from 'src/composables/useSources';
import Icon from '../icons/Icon.vue';
import UIButton from '../ui/UIButton.vue';
import UIProgressbar from '../ui/UIProgressbar.vue';
import UIInput from '../ui/UIInput.vue';
import FileTypeIcon from '../icons/FileTypeIcon.vue';
import { useRouteParams } from '@vueuse/router'
const { on, off, EVENTS } = useEventBus();
const projectId = useRouteParams('projectId')

const {
    uploadFiles,
    uploadProgress,
    isUploading,
    totalProgress,
    allCompleted,
    cancelUpload,
    retryUpload,
    removeFromProgress,
    clearProgress,
    uploadUrls,
    createSourceFromText,
} = useSourcesCollection(projectId.value);

const FILE_CONFIG = {
    maxFileSize: 512 * 1024 * 1024,
    allowedMimeTypes: [
        'text/plain', 'text/markdown', 'text/csv', 'text/html', 'text/css',
        'text/javascript', 'application/javascript', 'application/x-javascript',
        'text/xml', 'text/x-python', 'text/x-java-source',
        'text/x-c', 'text/x-csharp', 'text/x-c++src', 'text/x-ruby',
        'text/x-php', 'text/x-go', 'text/x-swift', 'text/x-kotlin',
        'text/rust', 'text/typescript', 'text/tsx', 'application/json',
        'application/x-sh', 'application/x-httpd-php', 'application/xml',
        'application/sql', 'application/x-yaml', 'text/yaml', 'application/toml',
        'image/svg+xml', 'application/pdf', 'image/png', 'image/jpeg',
        'image/webp', 'audio/wav', 'audio/mp3', 'audio/mpeg', 'audio/aac',
        'audio/x-aac', 'audio/flac', 'audio/ogg', 'audio/m4a', 'audio/mpga',
        'audio/mp4', 'audio/opus', 'audio/pcm', 'audio/webm', 'video/mp4',
        'video/mpeg', 'video/quicktime', 'video/x-msvideo', 'video/x-flv',
        'video/x-ms-wmv', 'video/webm', 'video/3gpp', 'video/mpegps'
    ],
    mimeTypeMap: {
        'application/pdf': 'PDF',
        'text/plain': 'TXT',
        'text/markdown': 'MD',
        'text/csv': 'CSV',
        'text/html': 'HTML',
        'text/css': 'CSS',
        'text/javascript': 'JS',
        'application/javascript': 'JS',
        'application/x-javascript': 'JS',
        'text/xml': 'XML',
        'text/x-python': 'PY',
        'text/x-java-source': 'JAVA',
        'text/x-c': 'C',
        'text/x-csharp': 'CS',
        'text/x-c++src': 'CPP',
        'text/x-ruby': 'RB',
        'text/x-php': 'PHP',
        'text/x-go': 'GO',
        'text/x-swift': 'SWIFT',
        'text/x-kotlin': 'KT',
        'text/rust': 'RS',
        'text/typescript': 'TS',
        'text/tsx': 'TSX',
        'application/json': 'JSON',
        'application/x-sh': 'SH',
        'application/x-httpd-php': 'PHP',
        'application/xml': 'XML',
        'application/sql': 'SQL',
        'application/x-yaml': 'YAML',
        'text/yaml': 'YAML',
        'application/toml': 'TOML',
        'image/svg+xml': 'SVG',
        'image/png': 'PNG',
        'image/jpeg': 'JPG',
        'image/webp': 'WEBP',
        'audio/wav': 'WAV',
        'audio/mp3': 'MP3',
        'audio/mpeg': 'MPEG',
        'audio/aac': 'AAC',
        'audio/x-aac': 'AAC',
        'audio/flac': 'FLAC',
        'audio/ogg': 'OGG',
        'audio/m4a': 'M4A',
        'audio/mpga': 'MPGA',
        'audio/mp4': 'MP4A',
        'audio/opus': 'OPUS',
        'audio/pcm': 'PCM',
        'audio/webm': 'WEBA',
        'video/mp4': 'MP4',
        'video/mpeg': 'MPEG',
        'video/quicktime': 'MOV',
        'video/x-msvideo': 'AVI',
        'video/x-flv': 'FLV',
        'video/x-ms-wmv': 'WMV',
        'video/webm': 'WEBM',
        'video/3gpp': '3GP',
        'video/mpegps': 'MPEG'
    },
    extensionToMimeMap: {
        'pdf': 'application/pdf',
        'txt': 'text/plain',
        'md': 'text/markdown',
        'markdown': 'text/markdown',
        'csv': 'text/csv',
        'html': 'text/html',
        'htm': 'text/html',
        'css': 'text/css',
        'js': 'application/javascript',
        'mjs': 'application/javascript',
        'xml': 'text/xml',
        'py': 'text/x-python',
        'java': 'text/x-java-source',
        'c': 'text/x-c',
        'h': 'text/x-c',
        'cs': 'text/x-csharp',
        'cpp': 'text/x-c++src',
        'cc': 'text/x-c++src',
        'cxx': 'text/x-c++src',
        'rb': 'text/x-ruby',
        'php': 'text/x-php',
        'go': 'text/x-go',
        'swift': 'text/x-swift',
        'kt': 'text/x-kotlin',
        'kts': 'text/x-kotlin',
        'rs': 'text/rust',
        'ts': 'text/typescript',
        'tsx': 'text/tsx',
        'json': 'application/json',
        'sh': 'application/x-sh',
        'bash': 'application/x-sh',
        'sql': 'application/sql',
        'yaml': 'application/x-yaml',
        'yml': 'application/x-yaml',
        'toml': 'application/toml',
        'svg': 'image/svg+xml',
        'png': 'image/png',
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'webp': 'image/webp',
        'wav': 'audio/wav',
        'mp3': 'audio/mp3',
        'mpeg': 'audio/mpeg',
        'aac': 'audio/aac',
        'flac': 'audio/flac',
        'ogg': 'audio/ogg',
        'oga': 'audio/ogg',
        'm4a': 'audio/m4a',
        'mpga': 'audio/mpga',
        'opus': 'audio/opus',
        'pcm': 'audio/pcm',
        'weba': 'audio/webm',
        'mp4': 'video/mp4',
        'mpg': 'video/mpeg',
        'mov': 'video/quicktime',
        'qt': 'video/quicktime',
        'avi': 'video/x-msvideo',
        'flv': 'video/x-flv',
        'wmv': 'video/x-ms-wmv',
        'webm': 'video/webm',
        '3gp': 'video/3gpp',
        '3gpp': 'video/3gpp'
    }
};

const currentView = ref('upload');
const linksString = ref('');
const textContent = ref('');
const textErrorMessage = ref('');
const isCreatingText = ref(false);
const isOpen = ref(false);
const isDragging = ref(false);
const selectedFiles = ref([]);
const errorMessage = ref('');
const fileInput = ref(null);
const dropZone = ref(null);

const maxFileSize = FILE_CONFIG.maxFileSize;
const allowedTypes = FILE_CONFIG.allowedMimeTypes;

const acceptAttribute = computed(() => {
    const extensions = Object.keys(FILE_CONFIG.extensionToMimeMap).map(ext => `.${ext}`);
    const mimeTypes = FILE_CONFIG.allowedMimeTypes;
    return [...mimeTypes, ...extensions].join(',');
});

const openModal = () => {
    currentView.value = 'upload';
    isOpen.value = true;
    errorMessage.value = '';
    textErrorMessage.value = '';
    textContent.value = '';
};

const closeModal = () => {
    if (isUploading.value || isCreatingText.value) return;

    isOpen.value = false;
    selectedFiles.value = [];
    errorMessage.value = '';
    textErrorMessage.value = '';
    textContent.value = '';
    clearProgress();
};

const checkurl = (url) => {
    const regex = /^(https?:\/\/)?(www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_+.~#?&//=]*)/;
    return regex.test(url);
}

const handleAttachLinks = () => {
    const urls = linksString.value
        .split(/\s+/)
        .filter(url => url);

    const validUrls = urls.filter(url => checkurl(url));

    if (validUrls.length > 0) {
        uploadUrls(projectId.value,validUrls);
    }
    linksString.value = '';
    closeModal();
};

const handleCreateText = async () => {
    if (!textContent.value.trim()) {
        textErrorMessage.value = 'Content is required.';
        return;
    }

    if (textContent.value.length < 10) {
        textErrorMessage.value = 'Content must be at least 10 characters long.';
        return;
    }

    isCreatingText.value = true;
    textErrorMessage.value = '';

    try {
        await createSourceFromText(projectId.value,textContent.value);
        isCreatingText.value = false;
        textContent.value = '';
        closeModal();
    } catch (error) {
        console.error('Error creating text source:', error);
        textErrorMessage.value = 'Failed to create text source. Please try again.';
    } finally {
        isCreatingText.value = false;
    }
};

const triggerFileInput = () => {
    if (!isUploading.value) {
        fileInput.value?.click();
    }
};

const handleDragOver = (e) => {
    e.preventDefault();
    isDragging.value = true;
};

const handleDragLeave = (e) => {
    e.preventDefault();
    if (!dropZone.value?.contains(e.relatedTarget)) {
        isDragging.value = false;
    }
};

const handleDrop = (e) => {
    e.preventDefault();
    isDragging.value = false;
    const files = Array.from(e.dataTransfer.files);
    processFiles(files);
};

const handleFileSelect = (e) => {
    const files = Array.from(e.target.files);
    processFiles(files);
    e.target.value = '';
};

const processFiles = (files) => {
    errorMessage.value = '';
    const validFiles = [];
    const errors = [];
    let hitLimit = false; 

    files.forEach(file => {
        if (file.size > maxFileSize) {
            errors.push(`${file.name} is too large (max ${formatFileSize(maxFileSize)})`);
            return;
        }

        let isValid = false;

        if (file.type && allowedTypes.includes(file.type)) {
            isValid = true;
        } else {
            const extension = file.name.split('.').pop()?.toLowerCase();
            if (extension && FILE_CONFIG.extensionToMimeMap[extension]) {
                isValid = true;
            }
        }

        if (!isValid) {
            errors.push(`${file.name} is not a supported file type`);
            return;
        }

        if (selectedFiles.value.length + uploadProgress.value.length + validFiles.length >= 50) {
            if (!hitLimit) {
                hitLimit = true;
                errors.push('Maximum 50 files allowed');
            }
            return;
        }

        if (selectedFiles.value.some(existing => existing.name === file.name && existing.size === file.size)) {
            return;
        }

        validFiles.push(file);
    });

    if (errors.length > 0) {
        errorMessage.value = errors.join(', ');
        setTimeout(() => errorMessage.value = '', 5000);
    }

    const remainingCapacity = 50 - (selectedFiles.value.length + uploadProgress.value.length);
    selectedFiles.value = [...selectedFiles.value, ...validFiles.slice(0, remainingCapacity)];
};

const removeSelectedFile = (index) => {
    selectedFiles.value.splice(index, 1);
};

const clearAllFiles = () => {
    if (isUploading.value) return;
    selectedFiles.value = [];
    clearProgress();
    errorMessage.value = '';
};

const getFileType = (file) => {
    if (file.type && FILE_CONFIG.mimeTypeMap[file.type]) {
        return FILE_CONFIG.mimeTypeMap[file.type];
    }

    return getFileTypeFromName(file.name);
};

const getFileTypeFromName = (fileName) => {
    const extension = fileName.split('.').pop()?.toLowerCase();

    const mimeType = FILE_CONFIG.extensionToMimeMap[extension];
    if (mimeType && FILE_CONFIG.mimeTypeMap[mimeType]) {
        return FILE_CONFIG.mimeTypeMap[mimeType];
    }

    return extension ? extension.toUpperCase() : 'FILE';
};

const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const handleUploadFiles = async () => {
    if (selectedFiles.value.length === 0) return;

    const filesToUpload = [...selectedFiles.value];
    selectedFiles.value = [];

    try {
        await uploadFiles(projectId.value,filesToUpload, {
            onError: (error) => {
                errorMessage.value = `Upload failed for ${error.fileName}: ${error.error}`;
            }
        });
    } catch (error) {
        console.error('Upload failed:', error);
        errorMessage.value = 'Upload failed. Please try again.';
    }
};

watch(allCompleted, (completed) => {
    if (completed && uploadProgress.value.length > 0) {
        const hasErrors = uploadProgress.value.some(item => item.status === 'error');
        if (!hasErrors) {
            setTimeout(() => {
                closeModal();
            }, 2000);
        }
    }
});

onMounted(() => {
    on(EVENTS.ADD_RESOURCE_OPEN, openModal);
});

onUnmounted(() => {
    off(EVENTS.ADD_RESOURCE_OPEN, openModal);
});
</script>