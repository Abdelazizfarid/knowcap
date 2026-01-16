<template>
    <div
        class="tw-w-full tw-h-full tw-flex tw-flex-col tw-border tw-border-border-secondary tw-shadow-lg tw-rounded-xl tw-bg-background-primary">
        <div
            class="tw-p-4 tw-border-b tw-border-border-secondary tw-flex tw-items-center tw-justify-between tw-flex-shrink-0 tw-relative">
            <div class="tw-flex tw-items-center tw-gap-3">
                <UIButton @click="goBack" hierarchy="secondary" size="sm" icon-only icon-left="arrow-left-icon" />
                <div
                    class="tw-bg-background-primary tw-rounded-lg tw-p-1 tw-border tw-border-border-primary tw-shadow-xs">
                    <div class="tw-flex tw-items-center">
                        <button :class="[
                            'tw-px-2.5 tw-py-1 tw-rounded-md tw-flex tw-items-center tw-gap-2 tw-text-sm tw-font-medium tw-transition-all',
                            currentViewMode === 'view'
                                ? 'tw-bg-blue-700 tw-text-white tw-shadow-sm'
                                : 'tw-text-fg-tertiary hover:tw-text-gray-900'
                        ]" @click="switchToView">
                            <Icon name="eye-icon"
                                :color="currentViewMode === 'view' ? 'white' : 'var(--colors-foreground-fg-tertiary-600)'" />
                        </button>
                        <button :class="[
                            'tw-px-2.5 tw-py-1 tw-rounded-md tw-flex tw-items-center tw-gap-2 tw-text-sm tw-font-medium tw-transition-all',
                            currentViewMode === 'code'
                                ? 'tw-bg-blue-700 tw-text-white tw-shadow-sm'
                                : 'hover:tw-text-gray-900'
                        ]" @click="switchToCode">
                            <Icon name="code02-icon"
                                :color="currentViewMode === 'code' ? 'white' : 'var(--colors-foreground-fg-tertiary-600)'" />
                        </button>
                    </div>
                </div>
                <div v-if="showVersionDropdown" class="tw-bg-transparent">
                    <UIDropdown :options="versionOptions" v-model="selectedVersion" dense :loading="loadingVersions" />
                </div>
            </div>

            <h2 class="tw-absolute tw-left-1/2 -tw-translate-x-1/2 tw-text-text-primary tw-text-lg tw-font-medium">
                Studio</h2>
            <div class="tw-flex tw-items-center tw-gap-2">
                <UIButton hierarchy="secondary" size="sm" icon-only icon-left="share07-icon"
                    @click="initiateShareArtifact" />

                <UIButton hierarchy="secondary" size="sm" icon-only icon-left="download01-icon"
                    :loading="artifact.pdfGenerationStatus !== 'completed'"
                    @click="downloadArtifact(currentVersionData?.pdf?.path || artifact.pdf?.path)" />
                <UIButton hierarchy="secondary" size="sm" icon-only :icon-left="copyButtonIcon"
                    @click="copyToClipboard" />
            </div>
        </div>
        <div class="tw-flex-1 tw-p-3 tw-overflow-auto">
            <div v-if="currentViewMode === 'view'"
                class="tw-w-full tw-h-full tw-bg-white tw-rounded-xl tw-overflow-y-auto tw-shadow-inner">
                <iframe ref="htmlFrame" :srcdoc="processedContent"
                    class="tw-w-full tw-h-full tw-border-none tw-bg-background-primary" scrolling="yes"
                    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                    @load="onFrameLoad">
                </iframe>
            </div>

            <div v-if="currentViewMode === 'code'"
                class="tw-w-full tw-h-full tw-bg-background-primary tw-rounded-xl tw-p-0 tw-relative tw-flex tw-flex-col"
                style="min-width: 0;">
                <div class="tw-absolute tw-top-4 tw-right-4 tw-z-10">
                </div>
                <div class="tw-flex-1 tw-rounded-lg tw-relative" style="min-width: 0;">
                    <pre class="tw-p-4 tw-text-sm tw-text-text-primary tw-leading-[1.6] tw-font-mono tw-whitespace-pre tw-m-0"
                        style="background: transparent; min-height: 100%;"><code
                        ref="codeBlock"
                        class="language-html hljs tw-text-gray-100 tw-bg-transparent tw-font-mono tw-block"
                    >{{ formattedHtml }}</code></pre>
                </div>
            </div>
        </div>

        <!-- Error Display -->
        <div v-if="error" class="tw-p-4 tw-bg-red-50 tw-border tw-border-red-200 tw-rounded-lg tw-mx-3 tw-mb-3">
            <p class="tw-text-red-800 tw-text-sm">{{ error }}</p>
        </div>
    </div>
</template>

<script setup>
/*eslint-disable*/
import { ref, computed, nextTick, watch, onMounted, onUnmounted } from 'vue';
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import UIDropdown from 'src/components/ui/UIDropdown.vue';
import { useEventBus } from 'src/utils/eventBus';
import hljs from 'highlight.js';
import 'highlight.js/styles/atom-one-dark.css';
import { useQuasar } from 'quasar';
import ShareArtifactDialog from 'src/components/dialogs/ShareArtifactDialog.vue';
import { useArtifactsCollection } from 'src/composables/useArtifacts';

const { setupVersionListener, getVersionHistory, loadSpecificVersion, artifactVersions, downloadArtifact } = useArtifactsCollection();

const props = defineProps({
    artifact: {
        type: Object,
        default: () => ({})
    }
});

const { emit, EVENTS } = useEventBus();
const quasar = useQuasar();

// Component state
const versionHistory = ref([]);
const loadingVersions = ref(false);
const currentVersionData = ref(null);
const versionListener = ref(null);
const currentViewMode = ref('view');
const htmlFrame = ref(null);
const codeBlock = ref(null);
const copyButtonIcon = ref('copy01-icon');
const selectedVersion = ref(null);
const error = ref(null);
const isLoadingVersion = ref(false);

// Computed properties
const displayContent = computed(() => {
    if (currentVersionData.value) {
        return currentVersionData.value.content;
    }
    return props.artifact.html || '';
});

const currentVersion = computed(() => {
    return currentVersionData.value?.version || props.artifact.currentVersion || props.artifact.version || 1;
});
const processedContent = computed(() => {
    if (!displayContent.value) return '';
    
    let content = displayContent.value;
    
    // Replace inline onclick handlers with data attributes
    content = content.replace(
        /onclick="showView\('([^']+)',\s*this\)"/g,
        'data-view-target="$1" data-navigation-link="true"'
    );
    
    // Inject a script that handles navigation properly
    const navigationScript = `
        <script>
            (function() {
                function showView(viewId, clickedLink) {
                    document.querySelectorAll('.view').forEach(view => {
                        view.style.display = 'none';
                    });
                    
                    const targetView = document.querySelector('[data-view-id="' + viewId + '"]');
                    if (targetView) {
                        targetView.style.display = 'block';
                    }
                    
                    document.querySelectorAll('.sidebar nav a').forEach(link => {
                        link.classList.remove('active');
                    });
                    
                    if (clickedLink) {
                        clickedLink.classList.add('active');
                    }
                    
                    document.querySelectorAll('video').forEach(video => video.pause());
                }
                
                // Attach to window for global access
                window.showView = showView;
                
                // Handle navigation clicks
                document.addEventListener('click', function(e) {
                    const link = e.target.closest('a[data-navigation-link]');
                    if (link) {
                        e.preventDefault();
                        const viewId = link.dataset.viewTarget;
                        showView(viewId, link);
                    }
                });
                
                // Initialize
                document.addEventListener('DOMContentLoaded', function() {
                    showView('project_dashboard', document.querySelector('.sidebar nav a'));
                });
            })();
        <\/script>
    `;
    
    // Insert the script before closing body tag
    content = content.replace('</body>', navigationScript + '</body>');
    
    return content;
});
const showVersionDropdown = computed(() => {
    return versionHistory.value.length > 1;
});

const versionOptions = computed(() => {
    return versionHistory.value.map(v => ({
        name: `v${v.version}`,
        id: v
    }));
});

const formattedHtml = computed(() => {
    if (!displayContent.value) return '';

    try {
        let formatted = displayContent.value;
        let indent = 0;
        const indentSize = 2;

        formatted = formatted.replace(/></g, '>\n<');
        const lines = formatted.split('\n');
        const formattedLines = [];

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            if (line.startsWith('</')) {
                indent = Math.max(0, indent - indentSize);
            }

            formattedLines.push(' '.repeat(indent) + line);

            if (line.startsWith('<') && !line.startsWith('</') && !line.endsWith('/>') && !line.includes('</')) {
                indent += indentSize;
            }
        }

        return formattedLines.join('\n');
    } catch (err) {
        console.error('Error formatting HTML:', err);
        return displayContent.value;
    }
});

// Methods
const initiateShareArtifact = () => {
    try {
        let artifactData = currentVersionData.value || props.artifact;
        quasar.dialog({
            component: ShareArtifactDialog,
            componentProps: { artifact: artifactData }
        });
    } catch (err) {
        console.error('Error opening share dialog:', err);
        error.value = 'Failed to open share dialog';
    }
};

const switchToView = () => {
    currentViewMode.value = 'view';
};

const switchToCode = () => {
    currentViewMode.value = 'code';
};

const goBack = () => {
    emit(EVENTS.ARTIFACT_BACK);
};

const refreshVersionHistory = async () => {
    if (!props.artifact.id) return;

    try {
        loadingVersions.value = true;
        error.value = null;

        const history = await getVersionHistory(props.artifact.id);

        // Always include version 1 if it doesn't exist in subcollection
        if (!history.find(v => v.version === 1)) {
            history.push({
                id: props.artifact.id,
                version: 1,
                content: props.artifact.html || props.artifact.content,
                metadata: props.artifact.metadata,
                privacy: props.artifact.privacy
            });
        }

        history.sort((a, b) => b.version - a.version);
        versionHistory.value = history;

        // If we have a current version being displayed, maintain selection
        // Otherwise, select the latest version (first in sorted array)
        if (currentVersionData.value) {
            const matchingVersion = history.find(v => v.version === currentVersionData.value.version);
            if (matchingVersion) {
                selectedVersion.value = matchingVersion;
            } else {
                // If current version not found in history, select latest
                selectedVersion.value = history[0];
            }
        } else {
            // No current version, select the latest
            selectedVersion.value = history[0];
        }
    } catch (err) {
        console.error('Error refreshing version history:', err);
        error.value = 'Failed to load version history';
    } finally {
        loadingVersions.value = false;
    }
};

const copyToClipboard = async () => {
    if (!displayContent.value) return;

    try {
        await navigator.clipboard.writeText(displayContent.value);
        copyButtonIcon.value = 'check-icon';
        setTimeout(() => {
            copyButtonIcon.value = 'copy01-icon';
        }, 2000);
    } catch (err) {
        console.error('Failed to copy to clipboard:', err);
        quasar.notify({
            type: 'negative',
            message: 'Failed to copy code',
            timeout: 2000,
        });
    }
};

const onFrameLoad = () => {
    try {
        const iframe = htmlFrame.value;
        if (!iframe || !iframe.contentDocument) {
            return;
        }
        
        const doc = iframe.contentDocument;
        const win = iframe.contentWindow;
        
        // Add styles
        const style = doc.createElement('style');
        style.textContent = `
            html, body {
                margin: 0;
                overflow-y: auto !important;
                height: auto !important;
            }
        `;
        doc.head.appendChild(style);
        
        // Inject the showView function into the iframe context
        win.showView = function(viewId, clickedLink) {
            // Get all views in the iframe
            const views = doc.querySelectorAll('.view');
            views.forEach(view => {
                view.style.display = 'none';
            });
            
            // Show the target view
            const targetView = doc.querySelector(`[data-view-id='${viewId}']`);
            if (targetView) {
                targetView.style.display = 'block';
            }
            
            // Update active state
            const navLinks = doc.querySelectorAll('.sidebar nav a');
            navLinks.forEach(link => {
                link.classList.remove('active');
            });
            
            if (clickedLink) {
                clickedLink.classList.add('active');
            }
            
            // Pause all videos
            const videos = doc.querySelectorAll('video');
            videos.forEach(video => video.pause());
        };
        
        // Handle all click events
        doc.addEventListener('click', (event) => {
            const link = event.target.closest('a');
            if (!link) return;
            
            // Handle navigation links with onclick
            const onclickAttr = link.getAttribute('onclick');
            if (onclickAttr && onclickAttr.includes('showView')) {
                event.preventDefault();
                
                // Parse the showView call
                const match = onclickAttr.match(/showView\(['"]([^'"]+)['"],\s*this\)/);
                if (match) {
                    const viewId = match[1];
                    win.showView(viewId, link);
                }
            }
            // Handle timestamp links
            else if (link.classList.contains('timestamp-link')) {
                event.preventDefault();
                
                const sourceId = link.dataset.sourceId;
                const startTime = parseFloat(link.dataset.start);
                
                const targetVideo = doc.querySelector(`video[data-source-id="${sourceId}"]`);
                if (targetVideo) {
                    // Check if we need to switch views first
                    const parentView = targetVideo.closest('.view');
                    if (parentView && parentView.style.display === 'none') {
                        // Find and trigger the sidebar link for this meeting
                        const sidebarLink = doc.querySelector(`.sidebar a[onclick*="meeting_${sourceId}"]`);
                        if (sidebarLink) {
                            const onclickAttr = sidebarLink.getAttribute('onclick');
                            const match = onclickAttr.match(/showView\(['"]([^'"]+)['"],\s*this\)/);
                            if (match) {
                                win.showView(match[1], sidebarLink);
                            }
                        }
                    }
                    
                    // Set video time and play
                    targetVideo.currentTime = startTime;
                    targetVideo.play().catch(e => {
                        console.log("Autoplay prevented, user interaction required");
                    });
                    targetVideo.scrollIntoView({ behavior: 'smooth', block: 'center' });
                } else if (link.href && link.target === '_blank') {
                    // Let external links open normally
                    return;
                }
            }
            // Prevent default for # links
            else if (link.getAttribute('href') === '#') {
                event.preventDefault();
            }
        });
        
        // Initialize the default view
        const defaultView = doc.querySelector('[data-view-id="project_dashboard"]');
        const defaultLink = doc.querySelector('.sidebar nav a.active');
        if (defaultView && defaultLink) {
            win.showView('project_dashboard', defaultLink);
        }
        
    } catch (err) {
        console.error('Error setting up iframe:', err);
    }
};

const loadVersionData = async () => {
    if (!props.artifact.id) return;

    try {
        error.value = null;

        // Always set up version listener regardless of hasVersions state
        if (versionListener.value) {
            versionListener.value();
        }
        versionListener.value = setupVersionListener(props.artifact.id);

        // Load initial version history
        await refreshVersionHistory();
    } catch (err) {
        console.error('Error loading version data:', err);
        error.value = 'Failed to load version data';
    }
};

const switchToVersion = async (version) => {
    if (!version || isLoadingVersion.value || version.version === currentVersion.value) {
        return;
    }

    try {
        isLoadingVersion.value = true;
        error.value = null;

        const versionData = await loadSpecificVersion(props.artifact.id, version.version);
        if (versionData) {
            currentVersionData.value = versionData;
        } else {
            error.value = 'Failed to load selected version';
        }
    } catch (err) {
        console.error('Error switching version:', err);
        error.value = 'Failed to switch to selected version';
    } finally {
        isLoadingVersion.value = false;
    }
};

// Watchers
watch([currentViewMode, () => displayContent.value], ([newViewMode, newHtml]) => {
    if (newViewMode === 'code' && newHtml) {
        nextTick(() => {
            if (codeBlock.value) {
                try {
                    hljs.highlightElement(codeBlock.value);
                } catch (err) {
                    console.error('Error highlighting code:', err);
                }
            }
        });
    }
});

watch(() => props.artifact.id, (newId, oldId) => {
    if (newId && newId !== oldId) {
        // Reset state when artifact changes
        currentVersionData.value = null;
        versionHistory.value = [];
        selectedVersion.value = null;
        error.value = null;

        // Load data for new artifact
        loadVersionData();
    }
}, { immediate: true });

watch(selectedVersion, (newSelection) => {
    if (newSelection && newSelection.version !== currentVersion.value) {
        switchToVersion(newSelection);
    }
});

// Prevent infinite loops in version updates
let isUpdatingFromVersion = false;
watch(() => currentVersionData.value, async (newVersion, oldVersion) => {
    if (isUpdatingFromVersion) return;

    if (newVersion && oldVersion && newVersion.version !== oldVersion?.version) {
        try {
            isUpdatingFromVersion = true;
            await refreshVersionHistory();
        } finally {
            isUpdatingFromVersion = false;
        }
    }
});

// Lifecycle hooks
onMounted(() => {
    console.log(props.artifact)
    // Watch for version updates from the composable
    watch(() => artifactVersions.value.get(props.artifact.id), (newVersion) => {
        if (newVersion && !isUpdatingFromVersion) {
            const isNewVersion = !currentVersionData.value ||
                newVersion.version !== currentVersionData.value.version;

            if (isNewVersion) {
                // Automatically switch to the new version
                currentVersionData.value = newVersion;

                // Refresh version history if we have versions loaded
                if (versionHistory.value.length > 0) {
                    refreshVersionHistory().then(() => {
                        // After refreshing history, update the selected version to the new one
                        const latestVersion = versionHistory.value.find(v => v.version === newVersion.version);
                        if (latestVersion) {
                            selectedVersion.value = latestVersion;
                        }
                    });
                } else {
                    // If no history loaded yet, just update selected version
                    selectedVersion.value = newVersion;
                }
            }
        }
    });
});

onUnmounted(() => {
    // Cleanup version listener
    if (versionListener.value) {
        versionListener.value();
        versionListener.value = null;
    }

    // Reset state
    currentVersionData.value = null;
    versionHistory.value = [];
    selectedVersion.value = null;
    error.value = null;
});
</script>

<style scoped>
.tw-overflow-auto::-webkit-scrollbar {
    width: 8px;
    height: 8px;
}

.tw-overflow-auto::-webkit-scrollbar-track {
    background: #374151;
    border-radius: 4px;
}

.tw-overflow-auto::-webkit-scrollbar-thumb {
    background: #6b7280;
    border-radius: 4px;
}

.tw-overflow-auto::-webkit-scrollbar-thumb:hover {
    background: #9ca3af;
}

pre::-webkit-scrollbar {
    width: 4px;
}

pre::-webkit-scrollbar-track {
    background: rgba(148, 163, 184, 0.1);
    border-radius: 2px;
}

pre::-webkit-scrollbar-thumb {
    background: rgba(148, 163, 184, 0.3);
    border-radius: 2px;
}

pre::-webkit-scrollbar-thumb:hover {
    background: rgba(148, 163, 184, 0.5);
}

pre {
    background-color: #1f2937 !important;
    position: absolute;
    top: 0px;
    right: 0px;
    left: 0px;
    bottom: 0px;
    overflow: auto;
    border-radius: 12px;
    color: #f3f4f6 !important;
    scrollbar-width: none;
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
</style>