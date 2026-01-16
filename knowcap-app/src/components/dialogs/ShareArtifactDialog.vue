<template>
    <q-dialog ref="dialogRef" @hide="onDialogHide">
        <div class="tw-bg-background-primary !tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-max-w-2xl"
            @click.stop>
            <!-- Header -->
            <div class="tw-p-6 tw-border-b tw-border-border-secondary">
                <div class="tw-flex tw-items-center tw-justify-between">
                    <div>
                        <div class="tw-text-text-primary tw-font-semibold tw-text-lg">Share Artifact</div>
                        <div class="tw-text-text-tertiary tw-text-sm">Generate and manage share links for this artifact
                        </div>
                    </div>
                    <UIButton hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" v-close-popup />
                </div>
            </div>
            <!-- Content -->
            <div class="tw-p-6 tw-max-h-[70vh] tw-overflow-y-auto">
                <!-- Artifact Info -->
                <div
                    class="tw-bg-background-secondary tw-rounded-lg tw-p-4 tw-border tw-border-border-secondary tw-mb-6">
                    <div class="tw-flex tw-items-center tw-gap-3">
                        <div
                            class="tw-w-8 tw-h-8 tw-bg-gradient-to-br tw-from-blue-500/10 tw-to-violet-600/10 tw-rounded-lg tw-flex tw-items-center tw-justify-center tw-flex-shrink-0">
                            <Icon name="code-browser-icon" size="16" class="tw-text-blue-500" />
                        </div>
                        <div class="tw-flex-1 tw-min-w-0">
                            <div class="tw-text-text-primary tw-font-medium tw-text-sm tw-truncate">{{ artifact?.title
                                ||
                                'Untitled Artifact' }}</div>
                            <div class="tw-text-text-tertiary tw-text-xs tw-truncate">{{ artifact?.description || `No
                                description available` }}</div>
                        </div>
                    </div>
                </div>

                <!-- Share Links Section -->
                <div class="tw-space-y-4">
                    <div class="tw-flex tw-items-center tw-justify-between">
                        <div class="tw-text-text-primary tw-font-semibold tw-text-sm">Share Links</div>
                        <UIButton hierarchy="primary" size="sm" :disabled="isGenerating" icon-left="plus-icon"
                            @click="handleGenerateUrl">
                            {{ isGenerating ? 'Generating...' : 'Generate New Link' }}
                        </UIButton>
                    </div>

                    <!-- Generating State -->
                    <div v-if="isGenerating"
                        class="tw-bg-background-secondary tw-rounded-lg tw-p-8 tw-border tw-border-border-secondary tw-text-center">
                        <div class="tw-mb-4">
                            <div
                                class="tw-w-8 tw-h-8 tw-mx-auto tw-border-2 tw-border-brand-500 tw-border-t-transparent tw-rounded-full tw-animate-spin">
                            </div>
                        </div>
                        <div class="tw-text-text-secondary tw-text-sm">Generating share link...</div>
                    </div>



                    <!-- Error Message -->
                    <div v-if="errorMessage" class="tw-bg-error-50 tw-border tw-border-error-200 tw-rounded-xl tw-p-4">
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <Icon name="alert-circle-icon" size="16" class="tw-text-error-500" />
                            <span class="tw-text-error-700 tw-text-sm">{{ errorMessage }}</span>
                        </div>
                    </div>

                    <!-- Loading State for existing keys -->
                    <div v-if="loadingKeys" class="tw-flex tw-justify-center tw-items-center tw-py-12">
                        <div class="tw-flex tw-items-center tw-gap-2">
                            <div
                                class="tw-w-4 tw-h-4 tw-border-2 tw-border-border-secondary tw-border-t-brand-600 tw-rounded-full tw-animate-spin">
                            </div>
                            <span class="tw-text-text-tertiary tw-text-sm">Loading share links...</span>
                        </div>
                    </div>

                    <!-- Empty State -->
                    <div v-else-if="keys.length === 0 && !isGenerating && !newGeneratedUrl"
                        class="tw-text-center tw-py-12">
                        <div
                            class="tw-w-12 tw-h-12 tw-bg-background-secondary tw-rounded-xl tw-flex tw-items-center tw-justify-center tw-mx-auto tw-mb-3 tw-border tw-border-border-secondary">
                            <Icon name="share07-icon" size="24" class="tw-text-text-tertiary" />
                        </div>
                        <div class="tw-text-text-secondary tw-font-medium tw-text-sm tw-mb-1">No share links yet</div>
                        <div class="tw-text-text-tertiary tw-text-xs">Generate a new link to share this artifact with
                            others</div>
                    </div>

                    <!-- Existing Share Keys List -->
                    <div v-if="keys.length > 0" class="tw-space-y-3">
                        <div v-for="key in keys" :key="key.id"
                            class="tw-bg-background-secondary tw-border tw-border-border-secondary tw-rounded-lg tw-p-4">
                            <div class="tw-flex tw-items-start tw-justify-between">
                                <div class="tw-flex-1 tw-min-w-0">
                                    <!-- Key Header -->
                                    <div class="tw-flex tw-items-center tw-gap-2 tw-mb-3">
                                        <Icon name="link03-icon" size="16"
                                            class="tw-text-success-500 tw-flex-shrink-0" />
                                        <span class="tw-text-text-primary tw-font-medium tw-text-sm">Share Link</span>
                                        <div>
                                            <div
                                                class="tw-bg-background-tertiary tw-text-text-tertiary tw-text-xs tw-font-medium tw-px-2 tw-py-1 tw-rounded-full tw-border tw-border-border-secondary">
                                                {{ key.analytics?.clicks || 0 }} clicks
                                            </div>
                                        </div>
                                        <div class="tw-bg-background-secondary tw-text-text-tertiary tw-text-xs tw-font-medium tw-px-2 tw-py-1 tw-rounded-full tw-border tw-border-border-secondary">v{{ key.version || 1}}</div>
                                    </div>

                                    <!-- URL Display -->
                                    <div
                                        class="tw-bg-background-primary tw-border tw-border-border-secondary tw-rounded-lg tw-p-3 tw-mb-3">
                                        <div class="tw-text-text-secondary tw-text-sm tw-break-all tw-font-mono">
                                            {{ getShareUrl(key.key) }}
                                        </div>
                                    </div>

                                    <!-- Actions -->
                                    <div class="tw-flex tw-items-center tw-justify-between">
                                        <div class="tw-flex tw-items-center tw-gap-3">
                                            <UIButton hierarchy="secondary" size="sm"
                                                :icon-left="copiedKey === key ? 'check-icon' : 'copy01-icon'"
                                                @click="copyExistingUrl(key)">
                                                {{ copiedKey === key ? 'Copied!' : 'Copy' }}
                                            </UIButton>
                                            <span class="tw-text-text-tertiary tw-text-xs">
                                                Created {{ formatDate(key.metadata?.createdAt) }}
                                            </span>
                                        </div>
                                        <UIButton hierarchy="tertiary" size="sm" icon-only icon-left="trash01-icon"
                                            destructive @click="handleDeleteKey(key)" title="Delete share link" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Footer -->
            <div class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-end">
                <UIButton hierarchy="secondary" size="md" v-close-popup>Close</UIButton>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import UIButton from '../ui/UIButton.vue';
import Icon from '../icons/Icon.vue';
import { useDialogPluginComponent } from 'quasar';
import { useArtifactsCollection } from 'src/composables/useArtifacts';
import { computed } from 'vue';

const props = defineProps({
    artifact: {
        type: Object,
        required: true
    }
});
const artifactId = computed(() => {
    return props.artifact?.version === 1 || props.artifact?.version === undefined ? props.artifact.id : props.artifact?.parentArtifactId;
});
const { dialogRef, onDialogHide } = useDialogPluginComponent();
defineEmits([...useDialogPluginComponent.emits]);

// Use the composable functions
const { loadingKeys, keys, setupKeysListener, generateArtifactUrl, deleteKey, getShareUrl } = useArtifactsCollection();

// Create new link flow state
const newGeneratedUrl = ref(null);

const copiedKey = ref(null);
const isGenerating = ref(false);
const errorMessage = ref('');


const formatDate = (timestamp) => {
    if (!timestamp) return 'Unknown';
    try {
        const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
        return new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
        }).format(date);
    } catch {
        return 'Unknown';
    }
};



const handleGenerateUrl = async () => {

    isGenerating.value = true;
    errorMessage.value = '';
    try {
        let versionId = props.artifact.version === 1 || props.artifact.version === undefined ? null : props.artifact.id;

        await generateArtifactUrl(artifactId.value, versionId);
    } catch (error) {
        console.error('Failed to generate share link:', error);
        errorMessage.value = 'Failed to generate share link. Please try again.';
    } finally {
        isGenerating.value = false;
    }
};



const copyExistingUrl = async (key) => {
    const url = getShareUrl(key.key);

    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
            copiedKey.value = key;
        } else {
            const textArea = document.createElement('textarea');
            textArea.value = url;
            document.body.appendChild(textArea);
            textArea.select();
            const successful = document.execCommand('copy');
            document.body.removeChild(textArea);

            if (successful) {
                copiedKey.value = key;
            } else {
                throw new Error('Copy command failed');
            }
        }

        setTimeout(() => {
            copiedKey.value = null;
        }, 2000);

    } catch {
        errorMessage.value = 'Failed to copy link. Please copy manually.';
    }
};

const handleDeleteKey = async (key) => {
    try {
        await deleteKey(key.id);
    } catch (error) {
        console.error('Failed to delete share key:', error);
        errorMessage.value = 'Failed to delete share link. Please try again.';
    }
};

onMounted(() => {
    setupKeysListener(artifactId.value);
});
</script>