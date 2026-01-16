import { ref, onUnmounted } from 'vue';
import { db, functions, storage } from 'src/boot/firebase';
import { collection, query, orderBy, onSnapshot, Timestamp, updateDoc, doc, deleteDoc, where, addDoc, limit, getDocs, getDoc } from 'firebase/firestore';
import { useEventBus } from 'src/utils/eventBus';
import { useRoute } from 'vue-router';
import { httpsCallable } from 'firebase/functions';
import { storeToRefs } from 'pinia';
import { getDownloadURL, ref as storageRef } from 'firebase/storage';
import { useAuthStore } from 'src/stores/auth';
import { useQuasar } from 'quasar';

export function useArtifactsCollection() {
    const { emit, EVENTS } = useEventBus();
    const route = useRoute();
    const projectId = route.params.projectId;
    const quasar = useQuasar();
    const { user } = storeToRefs(useAuthStore());

    // State management
    const artifacts = ref([]);
    const pendingArtifacts = ref([]);
    const loading = ref(true);
    const loadingPendingArtifacts = ref(true);
    const error = ref(null);
    const loadingKeys = ref(true);
    const artifactVersions = ref(new Map());
    const activeVersionListeners = ref(new Map());
    const selectedArtifact = ref(null);
    const keys = ref([]);
    const loadingArtifactPrompts = ref(true);
    const artifactPrompts = ref([]);

    // Firestore listeners
    let unsubscribe = null;
    let unsubscribeShareKeys = null;
    let unsubscribeArtifactsPrompts = null;
    let unsubscribePendingArtifacts = null;

    // Utility functions
    const formatTimeAgo = (date) => {
        try {
            const now = new Date();
            const seconds = Math.floor((now - date) / 1000);

            let interval = seconds / 31536000;
            if (interval > 1) {
                const years = Math.floor(interval);
                return `${years}y ago`;
            }

            interval = seconds / 2592000;
            if (interval > 1) {
                const months = Math.floor(interval);
                return `${months}mo ago`;
            }

            interval = seconds / 86400;
            if (interval > 1) {
                const days = Math.floor(interval);
                return `${days}d ago`;
            }

            interval = seconds / 3600;
            if (interval > 1) {
                const hours = Math.floor(interval);
                return `${hours}h ago`;
            }

            interval = seconds / 60;
            if (interval > 1) {
                const minutes = Math.floor(interval);
                return `${minutes}m ago`;
            }

            return `${Math.floor(seconds)}s ago`;
        } catch (err) {
            console.error('Error formatting time ago:', err);
            return 'Unknown';
        }
    };

    const generateRandomKey = () => {
        const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
        const segments = [];

        for (let i = 0; i < 8; i++) {
            let segment = '';
            for (let j = 0; j < 4; j++) {
                segment += chars.charAt(Math.floor(Math.random() * chars.length));
            }
            segments.push(segment);
        }

        return segments.join('-');
    };

    // Keys management
    const setupKeysListener = (artifactId) => {
        if (!projectId || !artifactId) {
            console.error('Missing projectId or artifactId for keys listener');
            return;
        }

        try {
            loadingKeys.value = true;
            const keysRef = collection(db, 'Projects', projectId, 'Keys');
            const q = query(
                keysRef,
                where('artifactId', '==', artifactId),
                where('type', '==', 'artifact-public-key'),
                orderBy('metadata.createdAt', 'desc')
            );

            if (unsubscribeShareKeys) {
                unsubscribeShareKeys();
            }

            unsubscribeShareKeys = onSnapshot(q, (snapshot) => {
                const keysList = [];
                snapshot.forEach((doc) => {
                    const data = doc.data();
                    keysList.push({
                        id: doc.id,
                        key: data.key,
                        projectId: data.projectId,
                        artifactId: data.artifactId,
                        type: data.type,
                        version: data.versionNumber,
                        analytics: data.analytics || { clicks: 0 },
                        metadata: {
                            createdAt: data.metadata?.createdAt || Timestamp.now(),
                            createdBy: data.metadata?.createdBy || 'unknown'
                        }
                    });
                });
                keys.value = keysList;
                loadingKeys.value = false;
            }, (err) => {
                console.error('Keys listener error:', err);
                loadingKeys.value = false;
            });
        } catch (err) {
            console.error('Error setting up keys listener:', err);
            loadingKeys.value = false;
        }
    };

    const generateNewKey = async (artifactId) => {
        if (!projectId || !artifactId) {
            throw new Error('Missing projectId or artifactId');
        }

        try {
            const keysRef = collection(db, 'Projects', projectId, 'Keys');
            const newKey = generateRandomKey();
            const keyData = {
                key: newKey,
                projectId: projectId,
                artifactId: artifactId,
                type: 'artifact-public-key',
                analytics: { clicks: 0 },
                metadata: {
                    createdAt: Timestamp.now(),
                    createdBy: user.value?.uid || 'unknown'
                }
            };
            await addDoc(keysRef, keyData);
            return newKey;
        } catch (error) {
            console.error('Failed to generate new key:', error);
            throw error;
        }
    };

    const deleteKey = async (keyId) => {
        if (!projectId || !keyId) {
            throw new Error('Missing projectId or keyId');
        }

        try {
            const keyRef = doc(db, 'Projects', projectId, 'Keys', keyId);
            await deleteDoc(keyRef);
        } catch (error) {
            console.error('Failed to delete key:', error);
            throw error;
        }
    };

    const getShareUrl = (key) => {
        const baseUrl = process.env.FRONTEND_URL || 'https://share.knowcap.ai';
        return `${baseUrl}?token=${key}`;
    };

    // Version management
    const checkForVersions = async (artifactId) => {
        if (!projectId || !artifactId) return false;

        try {
            const versionsRef = collection(db, 'Projects', projectId, 'Artifacts', artifactId, 'Versions');
            const q = query(versionsRef, limit(1));
            const snapshot = await getDocs(q);
            return !snapshot.empty;
        } catch (error) {
            console.error('Error checking versions:', error);
            return false;
        }
    };

    const setupVersionListener = (artifactId) => {
        if (!projectId || !artifactId) {
            console.error('Missing projectId or artifactId for version listener');
            return () => { };
        }

        // Clean up existing listener if any
        if (activeVersionListeners.value.has(artifactId)) {
            const existingUnsub = activeVersionListeners.value.get(artifactId);
            if (typeof existingUnsub === 'function') {
                existingUnsub();
            }
            activeVersionListeners.value.delete(artifactId);
        }

        try {
            const versionsRef = collection(db, 'Projects', projectId, 'Artifacts', artifactId, 'Versions');
            const q = query(versionsRef, orderBy('version', 'desc'), limit(1));

            const unsubscribeVersion = onSnapshot(q, (snapshot) => {
                try {
                    if (!snapshot.empty) {
                        const latestVersionDoc = snapshot.docs[0];
                        const latestVersion = latestVersionDoc.data();
                        latestVersion.id = latestVersionDoc.id;
                        latestVersion.parentArtifactId = artifactId;

                        // Store the latest version
                        artifactVersions.value.set(artifactId, latestVersion);

                        // Update the artifact in the main array
                        const artifactIndex = artifacts.value.findIndex(a => a.id === artifactId);
                        if (artifactIndex !== -1) {
                            artifacts.value[artifactIndex] = {
                                ...artifacts.value[artifactIndex],
                                content: latestVersion.content,
                                parentArtifactId: artifactId,
                                html: latestVersion.content,
                                version: latestVersion.version,
                                currentVersion: latestVersion.version,
                                hasVersions: true,
                                versionMetadata: latestVersion.metadata
                            };
                        }

                        emit(EVENTS.ARTIFACT_VERSION_UPDATED, {
                            artifactId,
                            version: latestVersion
                        });
                    }
                } catch (err) {
                    console.error('Error processing version snapshot:', err);
                }
            }, (err) => {
                console.error('Version listener error:', err);
            });

            activeVersionListeners.value.set(artifactId, unsubscribeVersion);
            return unsubscribeVersion;
        } catch (err) {
            console.error('Error setting up version listener:', err);
            return () => { };
        }
    };

    const getVersionHistory = async (artifactId) => {
        if (!projectId || !artifactId) {
            console.error('Missing projectId or artifactId for version history');
            return [];
        }

        try {
            const versionsRef = collection(db, 'Projects', projectId, 'Artifacts', artifactId, 'Versions');
            const q = query(versionsRef, orderBy('version', 'desc'));
            const snapshot = await getDocs(q);

            const versions = [];
            snapshot.forEach((doc) => {
                versions.push({
                    id: doc.id,
                    parentArtifactId: artifactId,
                    ...doc.data()
                });
            });
            return versions;
        } catch (error) {
            console.error('Error fetching version history:', error);
            return [];
        }
    };

    const loadSpecificVersion = async (artifactId, versionNumber) => {
        if (!projectId || !artifactId || !versionNumber) {
            console.error('Missing parameters for loading specific version');
            return null;
        }

        try {
            if (versionNumber === 1) {
                // Load original artifact for version 1
                const artifactRef = doc(db, 'Projects', projectId, 'Artifacts', artifactId);
                const artifactDoc = await getDoc(artifactRef);
                if (artifactDoc.exists()) {
                    return {
                        id: artifactDoc.id,
                        version: 1,
                        parentArtifactId: artifactId,
                        ...artifactDoc.data()
                    };
                }
                return null;
            } else {
                // Load from versions subcollection
                const versionsRef = collection(db, 'Projects', projectId, 'Artifacts', artifactId, 'Versions');
                const q = query(versionsRef, where('version', '==', versionNumber), limit(1));
                const snapshot = await getDocs(q);

                if (!snapshot.empty) {
                    const versionDoc = snapshot.docs[0];
                    return {
                        id: versionDoc.id,
                        parentArtifactId: artifactId,
                        ...versionDoc.data()
                    };
                }
                return null;
            }
        } catch (error) {
            console.error('Error loading specific version:', error);
            return null;
        }
    };

    // Artifacts management
    const setupFirestoreListener = () => {
        if (!projectId) {
            error.value = 'Project ID not found';
            loading.value = false;
            return;
        }

        loading.value = true;
        error.value = null;

        try {
            const artifactsRef = collection(db, 'Projects', projectId, 'Artifacts');
            const q = query(artifactsRef, orderBy('metadata.createdAt', 'desc'));

            if (unsubscribe) {
                unsubscribe();
            }

            unsubscribe = onSnapshot(q, async (snapshot) => {
                try {
                    const artifactsList = [];
                    const versionCheckPromises = [];

                    snapshot.forEach((doc) => {
                        const data = doc.data();
                        const createdAt = data.metadata?.createdAt;
                        const timeAgo = createdAt ? formatTimeAgo(createdAt.toDate()) : 'Unknown';

                        const artifactItem = {
                            id: doc.id,
                            name: data.name,
                            title: data.name,
                            description: data.description,
                            color: data.color,
                            icon: data.icon,
                            content: data.content,
                            failed: !data?.content?.includes('</html>'),
                            html: data.content,
                            privacy: data.privacy,
                            projectId: data.projectId,
                            chatId: data.chatId,
                            messageId: data.messageId,
                            pdfGenerationStatus: data.pdfGenerationStatus,
                            pdf: data.pdf,
                            type: data.type || 'artifact',
                            timestamp: createdAt ? createdAt.toDate() : new Date(),
                            timeAgo: timeAgo,
                            version: data.version,
                            currentVersion: data.version || 1,
                            hasVersions: false,
                            metadata: {
                                createdBy: data.metadata?.createdBy || 'unknown',
                                createdAt: data.metadata?.createdAt || Timestamp.now()
                            }
                        };

                        artifactsList.push(artifactItem);

                        // Always check for versions and set up listener
                        versionCheckPromises.push(
                            checkForVersions(doc.id).then(hasVersions => {
                                const index = artifactsList.findIndex(a => a.id === doc.id);
                                if (index !== -1) {
                                    artifactsList[index].hasVersions = hasVersions;
                                }

                                // Always set up version listener to catch new versions
                                if (!activeVersionListeners.value.has(doc.id)) {
                                    setupVersionListener(doc.id);
                                }
                            }).catch(err => {
                                console.error(`Error checking versions for ${doc.id}:`, err);
                            })
                        );
                    });

                    // Wait for all version checks to complete
                    await Promise.all(versionCheckPromises);

                    artifacts.value = artifactsList;
                    loading.value = false;
                    error.value = null;

                    emit(EVENTS.ARTIFACTS_LOADED, artifactsList);
                } catch (err) {
                    console.error('Error processing artifacts snapshot:', err);
                    error.value = 'Failed to process artifacts';
                    loading.value = false;
                }
            }, (err) => {
                console.error('Firestore listener error:', err);
                error.value = 'Failed to load artifacts';
                loading.value = false;
                emit(EVENTS.ARTIFACTS_ERROR, err.message);
            });
        } catch (err) {
            console.error('Failed to set up Firestore listener:', err);
            error.value = 'Failed to initialize artifacts listener';
            loading.value = false;
            emit(EVENTS.ARTIFACTS_ERROR, err.message);
        }
    };

    const setupArtifactPromptsListener = () => {
        try {
            loadingArtifactPrompts.value = true;
            const artifactPromptsRef = collection(db, 'ArtifactPrompts');
            const q = query(
                artifactPromptsRef,
                where('status', '==', true)
            );

            if (unsubscribeArtifactsPrompts) {
                unsubscribeArtifactsPrompts();
            }

            unsubscribeArtifactsPrompts = onSnapshot(q, (snapshot) => {
                try {
                    const artifactPromptsList = [];
                    snapshot.forEach((doc) => {
                        const data = doc.data();
                        artifactPromptsList.push({
                            id: doc.id,
                            ...data
                        });
                    });
                    artifactPrompts.value = artifactPromptsList;
                    loadingArtifactPrompts.value = false;
                } catch (err) {
                    console.error('Error processing artifact prompts:', err);
                    loadingArtifactPrompts.value = false;
                }
            }, (err) => {
                console.error('Artifact prompts listener error:', err);
                loadingArtifactPrompts.value = false;
            });
        } catch (err) {
            console.error('Error setting up artifact prompts listener:', err);
            loadingArtifactPrompts.value = false;
        }
    };

    const setupPendingArtifacts = () => {
        if (!projectId) {
            console.error('Missing projectId for pending artifacts');
            return;
        }

        try {
            loadingPendingArtifacts.value = true;
            const pendingArtifactsRef = collection(db, 'Projects', projectId, 'ArtifactQueue');
            const q = query(pendingArtifactsRef);

            if (unsubscribePendingArtifacts) {
                unsubscribePendingArtifacts();
            }

            unsubscribePendingArtifacts = onSnapshot(q, (snapshot) => {
                try {
                    const pendingArtifactsList = [];
                    snapshot.forEach((doc) => {
                        const data = doc.data();
                        pendingArtifactsList.push({
                            id: doc.id,
                            ...data
                        });
                    });
                    pendingArtifacts.value = pendingArtifactsList;
                    loadingPendingArtifacts.value = false;
                } catch (err) {
                    console.error('Error processing pending artifacts:', err);
                    loadingPendingArtifacts.value = false;
                }
            }, (err) => {
                console.error('Pending artifacts listener error:', err);
                loadingPendingArtifacts.value = false;
            });
        } catch (err) {
            console.error('Error setting up pending artifacts listener:', err);
            loadingPendingArtifacts.value = false;
        }
    };

    // Artifact operations
    const updateArtifact = async (artifactId, name) => {
        if (!projectId || !artifactId || !name) {
            throw new Error('Missing required parameters for update');
        }

        try {
            const artifactRef = doc(db, 'Projects', projectId, 'Artifacts', artifactId);
            await updateDoc(artifactRef, { name });
        } catch (error) {
            console.error('Failed to update artifact:', error);
            throw error;
        }
    };

    const deleteArtifact = async (artifactId) => {
        if (!projectId || !artifactId) {
            throw new Error('Missing required parameters for delete');
        }

        try {
            // Clean up version listener first
            if (activeVersionListeners.value.has(artifactId)) {
                const unsubscribeVersion = activeVersionListeners.value.get(artifactId);
                if (typeof unsubscribeVersion === 'function') {
                    unsubscribeVersion();
                }
                activeVersionListeners.value.delete(artifactId);
            }

            // Remove from versions map
            artifactVersions.value.delete(artifactId);

            // Delete from Firestore
            const artifactRef = doc(db, 'Projects', projectId, 'Artifacts', artifactId);
            await deleteDoc(artifactRef);
        } catch (error) {
            console.error('Failed to delete artifact:', error);
            throw error;
        }
    };

    const deletePendingArtifact = async (pendingArtifactId) => {
        if (!projectId || !pendingArtifactId) {
            throw new Error('Missing projectId or pendingArtifactId');
        }

        try {
            const artifactRef = doc(db, 'Projects', projectId, 'ArtifactQueue', pendingArtifactId);
            await deleteDoc(artifactRef);
        } catch (error) {
            console.error('Failed to delete pending artifact:', error);
            throw error;
        }
    };

    const selectArtifact = (artifact) => {
        if (!artifact) {
            console.error('No artifact provided for selection');
            return;
        }

        selectedArtifact.value = artifact;
        emit(EVENTS.ARTIFACT_SELECTED, artifact);
    };

    const clearSelectedArtifact = () => {
        selectedArtifact.value = null;
        emit(EVENTS.ARTIFACT_BACK);
    };

    // Utility functions
    const findArtifactById = (artifactId) => {
        return artifacts.value.find(a => a.id === artifactId) || null;
    };

    const getArtifactsByType = (type) => {
        return artifacts.value.filter(a => a.type === type);
    };

    const getArtifactsByChat = (chatId) => {
        return artifacts.value.filter(a => a.chatId === chatId);
    };

    const retryLoading = () => {
        error.value = null;
        loading.value = true;

        // Clean up existing listener
        if (unsubscribe) {
            unsubscribe();
            unsubscribe = null;
        }

        setTimeout(() => {
            setupFirestoreListener();
        }, 500);
    };

    // Cloud functions
    const transformArtifactToSource = async (artifactId) => {
        if (!projectId || !artifactId) {
            throw new Error('Missing required parameters for transform');
        }

        try {
            const convertArtifactToSource = httpsCallable(functions, 'convertArtifactToSource');
            const result = await convertArtifactToSource({
                projectId: projectId,
                artifactId: artifactId
            });
            return result;
        } catch (error) {
            console.error('Failed to transform artifact to source:', error);
            throw error;
        }
    };

    const createArtifactFromPrompt = async (promptId, sourceIds) => {
        if (!projectId || !promptId) {
            throw new Error('Missing required parameters for creating artifact from prompt');
        }

        try {
            const createArtifactFromPromptFn = httpsCallable(functions, 'generateArtifactFromPrompt');
            const result = await createArtifactFromPromptFn({
                projectId: projectId,
                promptId: promptId,
                sourceIds: sourceIds || []
            });
            return result;
        } catch (error) {
            console.error('Failed to create artifact from prompt:', error);
            throw error;
        }
    };

    const generateArtifactUrl = async (artifactId, versionId = null) => {
        if (!projectId || !artifactId) {
            console.error('[generateArtifactUrl] Missing required parameters:', { projectId, artifactId });
            throw new Error('Missing required parameters for URL generation');
        }

        console.log('[generateArtifactUrl] Calling generateArtifactPublicUrl with:', { projectId, artifactId, versionId });

        try {
            const generateUrlFn = httpsCallable(functions, 'generateArtifactPublicUrl');
            const result = await generateUrlFn({
                projectId: projectId,
                artifactId: artifactId,
                versionId: versionId
            });
            console.log('[generateArtifactUrl] Result:', result.data);
            return result.data?.url || null;
        } catch (error) {
            console.error('[generateArtifactUrl] Failed to generate artifact URL:', error);
            throw error;
        }
    };

    const downloadArtifact = async (storagePath) => {
        if (!storagePath) {
            throw new Error('Storage path is required for download');
        }

        try {
            quasar.loading.show();
            const fileRef = storageRef(storage, storagePath);
            const filename = storagePath.split('/').pop();
            const downloadURL = await getDownloadURL(fileRef);

            const response = await fetch(downloadURL);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const blob = await response.blob();

            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            link.style.display = 'none';

            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            URL.revokeObjectURL(url);

            return { success: true, filename };
        } catch (error) {
            console.error('Error downloading artifact from Firebase:', error);
            throw error;
        } finally {
            quasar.loading.hide();
        }
    };

    // Cleanup function
    const cleanup = () => {
        try {
            // Main artifacts listener
            if (unsubscribe) {
                unsubscribe();
                unsubscribe = null;
            }

            // Share keys listener
            if (unsubscribeShareKeys) {
                unsubscribeShareKeys();
                unsubscribeShareKeys = null;
            }

            // Artifact prompts listener
            if (unsubscribeArtifactsPrompts) {
                unsubscribeArtifactsPrompts();
                unsubscribeArtifactsPrompts = null;
            }

            // Pending artifacts listener
            if (unsubscribePendingArtifacts) {
                unsubscribePendingArtifacts();
                unsubscribePendingArtifacts = null;
            }

            // Version listeners
            activeVersionListeners.value.forEach((unsubscribeVersion, artifactId) => {
                try {
                    if (typeof unsubscribeVersion === 'function') {
                        unsubscribeVersion();
                    }
                } catch (err) {
                    console.error(`Error cleaning up version listener for ${artifactId}:`, err);
                }
            });
            activeVersionListeners.value.clear();

            // Clear state
            artifacts.value = [];
            pendingArtifacts.value = [];
            keys.value = [];
            artifactPrompts.value = [];
            artifactVersions.value.clear();
            selectedArtifact.value = null;
            error.value = null;
        } catch (err) {
            console.error('Error during cleanup:', err);
        }
    };

    // Lifecycle
    onUnmounted(() => {
        cleanup();
    });

    return {
        // State
        artifacts,
        loading,
        error,
        selectedArtifact,
        pendingArtifacts,
        loadingPendingArtifacts,
        keys,
        loadingKeys,
        artifactPrompts,
        loadingArtifactPrompts,
        artifactVersions,

        // Setup functions
        setupFirestoreListener,
        setupKeysListener,
        setupArtifactPromptsListener,
        setupPendingArtifacts,

        // Artifact operations
        selectArtifact,
        clearSelectedArtifact,
        updateArtifact,
        deleteArtifact,
        transformArtifactToSource,
        createArtifactFromPrompt,
        deletePendingArtifact,
        // Version management
        setupVersionListener,
        getVersionHistory,
        loadSpecificVersion,

        // Key management
        generateNewKey,
        deleteKey,
        getShareUrl,

        // Utilities
        findArtifactById,
        getArtifactsByType,
        getArtifactsByChat,
        retryLoading,
        downloadArtifact,
        generateArtifactUrl,
        cleanup
    };
}