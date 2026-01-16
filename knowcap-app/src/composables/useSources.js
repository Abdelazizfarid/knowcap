import { ref, onUnmounted, computed } from 'vue';
import { db, functions } from 'src/boot/firebase';
import { collection, getDoc, onSnapshot, orderBy, query, Timestamp, doc, updateDoc, deleteDoc, setDoc, arrayUnion, arrayRemove, where, and, or } from 'firebase/firestore';
import { getStorage, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { useEventBus } from 'src/utils/eventBus';
import { useAuthStore } from 'src/stores/auth';
import { httpsCallable } from 'firebase/functions';

export function useSourcesCollection(projectId) {
    const { emit, EVENTS } = useEventBus();
    const authStore = useAuthStore();
    const storage = getStorage();
    const tags = ref([]);
    const projectSources = ref([]);
    const loading = ref(true);
    const error = ref(null);
    const selectedSources = ref([]);
    const uploadProgress = ref([]);
    const isUploading = ref(false);
    const activeTasks = ref(new Map());
    const userCache = ref(new Map());
    const keys = ref([]);
    const loadingKeys = ref(true);

    let sourcesUnsubscribe = null;
    let tagsUnsubscribe = null;
    let unsubscribeShareKeys = null;

    const totalProgress = computed(() => {
        if (uploadProgress.value.length === 0) return 0;
        const total = uploadProgress.value.reduce((sum, item) => sum + item.progress, 0);
        return Math.round(total / uploadProgress.value.length);
    });

    const completedUploads = computed(() =>
        uploadProgress.value.filter(item => item.status === 'completed')
    );

    const failedUploads = computed(() =>
        uploadProgress.value.filter(item => item.status === 'error')
    );

    const pendingUploads = computed(() =>
        uploadProgress.value.filter(item => ['pending', 'uploading'].includes(item.status))
    );

    const allCompleted = computed(() =>
        uploadProgress.value.length > 0 && uploadProgress.value.every(item =>
            ['completed', 'error', 'cancelled'].includes(item.status)
        )
    );

    const formatTimeAgo = (date) => {
        const now = new Date();
        let seconds = Math.floor((now - date) / 1000);

        // Handle negative values (future dates) by treating them as 0
        if (seconds < 0) {
            seconds = 0;
        }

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
    };

    const generateUUID = () => {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            const r = (Math.random() * 16) | 0;
            const v = c == 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
        });
    };
    const addTagToSource = async (sourceId, tagName) => {
        if (!sourceId || !tagName) {
            throw new Error('Source ID and tag name are required');
        }

        const normalizedTag = tagName.toLowerCase().trim();

        if (!normalizedTag) {
            throw new Error('Tag name cannot be empty');
        }

        try {
            const tagRef = doc(db, 'Projects', projectId, 'Tags', normalizedTag);
            const tagDoc = await getDoc(tagRef);

            if (!tagDoc.exists()) {
                await setDoc(tagRef, {
                    name: normalizedTag,
                    createdAt: Timestamp.now(),
                    createdBy: authStore.userId || 'unknown'
                });
            }

            const sourceRef = doc(db, 'Projects', projectId, 'Sources', sourceId);
            await updateDoc(sourceRef, {
                tags: arrayUnion(normalizedTag)
            });

            const sourceIndex = projectSources.value.findIndex(source => source.id === sourceId);
            if (sourceIndex !== -1) {
                const currentTags = projectSources.value[sourceIndex].tags || [];
                if (!currentTags.includes(normalizedTag)) {
                    projectSources.value[sourceIndex].tags = [...currentTags, normalizedTag];
                }
            }

            return normalizedTag;
        } catch (error) {
            console.error('Error adding tag to source:', error);
            throw new Error(`Failed to add tag: ${error.message}`);
        }
    };
    const removeTagFromSource = async (sourceId, tagName) => {
        if (!sourceId || !tagName) {
            throw new Error('Source ID and tag name are required');
        }

        const normalizedTag = tagName.toLowerCase().trim();

        try {
            const sourceRef = doc(db, 'Projects', projectId, 'Sources', sourceId);
            await updateDoc(sourceRef, {
                tags: arrayRemove(normalizedTag)
            });

            const sourceIndex = projectSources.value.findIndex(source => source.id === sourceId);
            if (sourceIndex !== -1) {
                const currentTags = projectSources.value[sourceIndex].tags || [];
                projectSources.value[sourceIndex].tags = currentTags.filter(tag => tag !== normalizedTag);
            }

            return true;
        } catch (error) {
            console.error('Error removing tag from source:', error);
            throw new Error(`Failed to remove tag: ${error.message}`);
        }
    };
    const updateSourceTags = async (sourceId, newTags) => {
        if (!sourceId || !Array.isArray(newTags)) {
            throw new Error('Source ID and tags array are required');
        }

        const normalizedTags = newTags.map(tag => tag.toLowerCase().trim()).filter(Boolean);

        try {
            // Create any new tags that don't exist
            const tagPromises = normalizedTags.map(async (tag) => {
                const tagRef = doc(db, 'Projects', projectId, 'Tags', tag);
                const tagDoc = await getDoc(tagRef);

                if (!tagDoc.exists()) {
                    await setDoc(tagRef, {
                        name: tag,
                        createdAt: Timestamp.now(),
                        createdBy: authStore.userId || 'unknown'
                    });
                }
            });

            await Promise.all(tagPromises);

            // Update the source document with new tags array
            const sourceRef = doc(db, 'Projects', projectId, 'Sources', sourceId);
            await updateDoc(sourceRef, {
                tags: normalizedTags
            });

            // Update local state
            const sourceIndex = projectSources.value.findIndex(source => source.id === sourceId);
            if (sourceIndex !== -1) {
                projectSources.value[sourceIndex].tags = normalizedTags;
            }

            return normalizedTags;
        } catch (error) {
            console.error('Error updating source tags:', error);
            throw new Error(`Failed to update tags: ${error.message}`);
        }
    };
    const createProgressItem = (file, id, storagePath) => {
        return {
            id,
            fileName: file.name,
            fileSize: file.size,
            storagePath,
            progress: 0,
            status: 'pending',
            downloadURL: null,
            error: null
        };
    };

    const updateProgress = (id, updates) => {
        const index = uploadProgress.value.findIndex(item => item.id === id);
        if (index !== -1) {
            uploadProgress.value[index] = { ...uploadProgress.value[index], ...updates };
        }
    };

    const createSourceFromText = async (projectid, text) => {
        const createSourceFromTextFn = httpsCallable(functions, 'createSourceFromText');

        await createSourceFromTextFn({
            projectId: projectid,
            text: text
        });
    };
    const moveSource = async (sourceId, targetProjectId) => {
        const moveSourceFn = httpsCallable(functions, 'moveSource');
        await moveSourceFn({ sourceId, originalProjectId: projectId, targetProjectId });
    };

    const uploadSingleFile = async (file, options = {}) => {
        const {
            storagePath,
            metadata = {},
            onProgress,
            onComplete,
            onError
        } = options;

        const fileId = generateUUID();
        const defaultPath = storagePath || `projects/${projectId}/sources/${fileId}/${file.name}`;

        const defaultMetadata = {
            customMetadata: {
                uploadedBy: authStore.userId || '',
                uploadedAt: new Date().toISOString(),
                originalName: file.name,
                projectId: projectId,
                ...metadata.customMetadata
            },
            ...metadata
        };

        const progressItem = createProgressItem(file, fileId, defaultPath);
        uploadProgress.value.push(progressItem);

        try {
            const fileStorageRef = storageRef(storage, defaultPath);
            const uploadTask = uploadBytesResumable(fileStorageRef, file, defaultMetadata);

            activeTasks.value.set(fileId, uploadTask);

            return new Promise((resolve, reject) => {
                uploadTask.on(
                    'state_changed',
                    (snapshot) => {
                        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                        const updates = {
                            progress,
                            status: 'uploading',
                            bytesTransferred: snapshot.bytesTransferred,
                            totalBytes: snapshot.totalBytes
                        };

                        updateProgress(fileId, updates);
                        onProgress?.({ ...progressItem, ...updates });
                    },
                    (error) => {
                        const updates = {
                            status: 'error',
                            error: error.message,
                            progress: 0
                        };

                        updateProgress(fileId, updates);
                        activeTasks.value.delete(fileId);

                        const errorItem = { ...progressItem, ...updates };
                        onError?.(errorItem);
                        reject(errorItem);
                    },
                    async () => {
                        try {

                            const updates = {
                                status: 'completed',
                                progress: 100
                            };

                            updateProgress(fileId, updates);
                            activeTasks.value.delete(fileId);

                            const completedItem = { ...progressItem, ...updates };
                            onComplete?.(completedItem);
                            resolve(completedItem);
                        } catch (error) {
                            const updates = {
                                status: 'error',
                                error: `Failed to get download URL: ${error.message}`,
                                progress: 0
                            };

                            updateProgress(fileId, updates);
                            activeTasks.value.delete(fileId);

                            const errorItem = { ...progressItem, ...updates };
                            onError?.(errorItem);
                            reject(errorItem);
                        }
                    }
                );
            });
        } catch (error) {
            const updates = {
                status: 'error',
                error: `Upload failed: ${error.message}`,
                progress: 0
            };

            updateProgress(fileId, updates);
            throw { ...progressItem, ...updates };
        }
    };

    const uploadFiles = async (projectid, files, options = {}) => {
        if (!files || files.length === 0) {
            throw new Error('No files provided for upload');
        }

        isUploading.value = true;
        const results = [];
        const errors = [];

        try {
            const uploadPromises = files.map(async (file) => {
                try {
                    const result = await uploadSingleFile(file, {
                        ...options,
                        storagePath: options.generatePath?.(file) || options.storagePath || `projects/${projectid}/sources/${generateUUID()}/${file.name}`
                    });
                    results.push(result);
                    return result;
                } catch (error) {
                    errors.push(error);
                    throw error;
                }
            });

            if (options.concurrent !== false) {
                await Promise.allSettled(uploadPromises);
            } else {
                for (const promise of uploadPromises) {
                    try {
                        await promise;
                    } catch (error) {
                        console.error('Upload failed:', error);
                    }
                }
            }

            return {
                results,
                errors,
                success: errors.length === 0,
                completed: results.length,
                failed: errors.length,
                total: files.length
            };
        } finally {
            isUploading.value = false;
        }
    };
    const changeSourcePrivacy = async (sourceId, privacy) => {
        const sourceRef = doc(db, 'Projects', projectId, 'Sources', sourceId);
        await updateDoc(sourceRef, { privacy });
    };
    const cancelUpload = (fileId) => {
        const task = activeTasks.value.get(fileId);
        if (task) {
            task.cancel();
            activeTasks.value.delete(fileId);
            updateProgress(fileId, { status: 'cancelled', error: 'Upload cancelled' });
        }
    };

    const cancelAllUploads = () => {
        activeTasks.value.forEach((task, fileId) => {
            task.cancel();
            updateProgress(fileId, { status: 'cancelled', error: 'Upload cancelled' });
        });
        activeTasks.value.clear();
        isUploading.value = false;
    };

    const retryUpload = async (fileId) => {
        const progressItem = uploadProgress.value.find(item => item.id === fileId);
        if (!progressItem || progressItem.status !== 'error') {
            throw new Error('Cannot retry: upload not found or not in error state');
        }

        updateProgress(fileId, { status: 'pending', error: null, progress: 0 });

        return new Promise((resolve, reject) => {
            setTimeout(async () => {
                try {
                    const result = await uploadSingleFile(
                        { name: progressItem.fileName, size: progressItem.fileSize },
                        { storagePath: progressItem.storagePath }
                    );
                    resolve(result);
                } catch (error) {
                    reject(error);
                }
            }, 1000);
        });
    };

    const clearProgress = () => {
        uploadProgress.value = [];
    };

    const updateSource = async (sourceId, projectId, name, description, privacy) => {
        const sourceRef = doc(db, 'Projects', projectId, 'Sources', sourceId);
        await updateDoc(sourceRef, { title: name, description, privacy });
    };

    const deleteSource = async (sourceId, projectId) => {
        const sourceRef = doc(db, 'Projects', projectId, 'Sources', sourceId);
        await deleteDoc(sourceRef);
    };

    const removeFromProgress = (fileId) => {
        const index = uploadProgress.value.findIndex(item => item.id === fileId);
        if (index !== -1) {
            uploadProgress.value.splice(index, 1);
        }
    };

    const getProgressById = (fileId) => {
        return uploadProgress.value.find(item => item.id === fileId);
    };

    const initializeSourcesListener = (userRole) => {
        if (!projectId) {
            error.value = 'Project ID not found';
            loading.value = false;
            return;
        }
        loading.value = true;
        error.value = null;

        try {
            const sourcesRef = collection(db, 'Projects', projectId, 'Sources');
            const tagsRef = collection(db, 'Projects', projectId, 'Tags');

            // Detach any existing listeners before creating new ones
            if (tagsUnsubscribe) tagsUnsubscribe();
            if (sourcesUnsubscribe) sourcesUnsubscribe();

            // 1. Set up the Tags listener (remains unchanged)
            tagsUnsubscribe = onSnapshot(
                tagsRef,
                (snapshot) => {
                    const _tags = snapshot.docs.map(doc => doc.data());
                    tags.value = _tags;
                }
            );

            // 2. Determine the Firestore query based on the user's role
            let sourcesQuery;
            const currentUserId = authStore.userId || ''; // Ensure we have a valid string

            switch (userRole) {
                case 'owner':
                    // Owners can see all sources, sorted by newest first.
                    sourcesQuery = query(sourcesRef, orderBy('metadata.createdAt', 'desc'));
                    break;

                case 'admin':
                case 'member':
                    sourcesQuery = query(
                        sourcesRef,
                        or(
                            where('privacy', '==', 'public'),
                            and(
                                where('privacy', '==', 'private'),
                                where('metadata.createdBy', '==', currentUserId)
                            )
                        )
                    );
                    break;

                case 'chat-only':
                default:
                    // Chat Only users (and any unknown roles) can only see public sources.
                    sourcesQuery = query(
                        sourcesRef,
                        where('privacy', '==', 'public'),
                        orderBy('metadata.createdAt', 'desc')
                    );
                    break;
            }


            // 3. Set up the main Sources listener with the role-based query
            sourcesUnsubscribe = onSnapshot(
                sourcesQuery,
                async (snapshot) => {
                    let sortedDocs = snapshot.docs;

                    // 4. Perform client-side sorting for roles that need it
                    if (userRole === 'admin' || userRole === 'member') {
                        sortedDocs = snapshot.docs.sort((a, b) => {
                            const timeA = a.data().metadata?.createdAt?.toMillis() || 0;
                            const timeB = b.data().metadata?.createdAt?.toMillis() || 0;
                            return timeB - timeA; // Sort descending (newest first)
                        });
                    }

                    // Aggregate user IDs for batch fetching
                    const userIds = new Set();
                    sortedDocs.forEach(doc => {
                        const data = doc.data();
                        const uploadedById = data.metadata?.uploadedBy || data.metadata?.createdBy;
                        if (uploadedById && uploadedById !== authStore.userId) {
                            userIds.add(uploadedById);
                        }
                    });

                    const sources = [];
                    for (const doc of sortedDocs) {
                        const data = doc.data();
                        const createdAt = data.metadata?.createdAt;
                        const timeAgo = createdAt ? formatTimeAgo(createdAt.toDate()) : 'Unknown';


                        sources.push({
                            id: doc.id,
                            title: data.title || 'Untitled Source',
                            timestamp: timeAgo,
                            url: data.url,
                            privacy: data.privacy || 'public',
                            type: data.type,
                            tags: data.tags || [],
                            content: data.content,
                            description: data.description || '',
                            status: data.status || 'completed',
                            storagePath: data.storagePath || '',
                            hasError: !!data.error,
                            projectId: projectId,
                            metadata: {
                                createdBy: data.metadata?.uploadedBy || data.metadata?.createdBy || '',
                                createdAt: data.metadata?.createdAt || Timestamp.now(),
                                updatedAt: data.metadata?.updatedAt,
                            },
                            video: data.video,
                            transcription: data.transcription,
                            speakers: data.speakers,
                            media_type: data.media_type,
                            error: data.error
                        });
                    }

                    projectSources.value = sources;
                    loading.value = false;
                    error.value = null;
                    emit(EVENTS.SOURCES_LOADED, sources);
                },
                (err) => {
                    console.error('Error listening to sources:', err);
                    error.value = 'Failed to load sources. Please try again.';
                    loading.value = false;
                    emit(EVENTS.SOURCES_ERROR, err.message);
                }
            );
        } catch (err) {
            console.error('Error setting up sources listener:', err);
            error.value = 'Failed to initialize sources listener.';
            loading.value = false;
            emit(EVENTS.SOURCES_ERROR, err.message);
        }
    };

    const retryLoading = () => {
        error.value = null;
        loading.value = true;

        if (sourcesUnsubscribe) {
            sourcesUnsubscribe();
            sourcesUnsubscribe = null;
        }
        if (tagsUnsubscribe) {
            tagsUnsubscribe();
            tagsUnsubscribe = null;
        }
        setTimeout(() => {
            initializeSourcesListener();
        }, 500);
    };

    const toggleSourceSelection = (sourceId) => {
        const index = selectedSources.value.indexOf(sourceId);
        if (index > -1) {
            selectedSources.value.splice(index, 1);
        } else {
            selectedSources.value.push(sourceId);
        }
        // emit(EVENTS.SOURCES_SELECTION_CHANGED, {
        //     selectedSources: selectedSources.value,
        //     selectedCount: selectedSources.value.length
        // });
    };

    const selectAllSources = () => {
        selectedSources.value = projectSources.value.map(source => source.id);
        // emit(EVENTS.SOURCES_SELECTION_CHANGED, {
        //     selectedSources: selectedSources.value,
        //     selectedCount: selectedSources.value.length
        // });
    };

    const clearSelectedSources = () => {
        selectedSources.value = [];
        // emit(EVENTS.SOURCES_SELECTION_CHANGED, {
        //     selectedSources: selectedSources.value,
        //     selectedCount: 0
        // });
    };

    const findSourceById = (sourceId) => {
        return projectSources.value.find(source => source.id === sourceId);
    };

    const getSourcesByType = (type) => {
        return projectSources.value.filter(source => source.type === type);
    };

    const getSelectedSourcesData = () => {
        return projectSources.value.filter(source =>
            selectedSources.value.includes(source.id)
        );
    };

    const uploadUrls = async (projectid, urls) => {

        const createSourceFromUrl = httpsCallable(functions, 'createSourceFromUrl')
        try {
            await createSourceFromUrl({
                projectId: projectid,
                urls: urls
            });
        } catch (error) {
            console.error("Error creating sources:", error);
        }
    }

    const cleanup = () => {
        if (sourcesUnsubscribe) {
            sourcesUnsubscribe();
            sourcesUnsubscribe = null;
        }
        if (tagsUnsubscribe) {
            tagsUnsubscribe();
            tagsUnsubscribe = null;
        }
        if (unsubscribeShareKeys) {
            unsubscribeShareKeys();
            unsubscribeShareKeys = null;
        }
        cancelAllUploads();
        userCache.value.clear();
    };

    onUnmounted(() => {
        cleanup();
    });

    const setupKeysListener = (sourceId) => {
        loadingKeys.value = true;
        const keysRef = collection(db, 'Projects', projectId, 'Keys');
        const q = query(
            keysRef,
            where('sourceId', '==', sourceId),
            where('type', '==', 'source-public-key'),
            orderBy('metadata.createdAt', 'desc')
        );
        unsubscribeShareKeys = onSnapshot(q, (snapshot) => {
            const keysList = [];
            snapshot.forEach((doc) => {
                const data = doc.data();
                keysList.push({
                    id: doc.id,
                    key: data.key,
                    projectId: data.projectId,
                    sourceId: data.sourceId,
                    type: data.type,
                    analytics: data.analytics || { clicks: 0 },
                    metadata: {
                        createdAt: data.metadata?.createdAt || Timestamp.now(),
                        createdBy: data.metadata?.createdBy || 'unknown'
                    }
                });
            });
            keys.value = keysList;
            loadingKeys.value = false;
        });
    }

    const generateSourceUrl = async (sourceId) => {
        try {
            const generateUrlFn = httpsCallable(functions, 'generateSourcePublicUrl');
            const result = await generateUrlFn({
                projectId: projectId,
                sourceId: sourceId,
            });
            return result.data.url;
        } catch (error) {
            console.error('Failed to generate source URL:', error);
            return null;
        }
    }

    const getShareUrl = (key) => {
        const baseUrl = process.env.FRONTEND_URL || 'https://share.knowcap.ai';
        return `${baseUrl}?token=${key}`;
    };

    const deleteKey = async (key) => {
        const keyRef = doc(db, 'Projects', projectId, 'Keys', key);
        await deleteDoc(keyRef);
    };

    return {
        projectSources,
        loading,
        error,
        selectedSources,
        uploadProgress,
        isUploading,
        totalProgress,
        completedUploads,
        failedUploads,
        pendingUploads,
        allCompleted,
        initializeSourcesListener,
        retryLoading,
        toggleSourceSelection,
        selectAllSources,
        clearSelectedSources,
        findSourceById,
        getSourcesByType,
        getSelectedSourcesData,
        uploadFiles,
        uploadSingleFile,
        createSourceFromText,
        updateSource,
        cancelUpload,
        cancelAllUploads,
        retryUpload,
        clearProgress,
        removeFromProgress,
        getProgressById,
        cleanup,
        deleteSource,
        uploadUrls,
        moveSource,
        tags,
        addTagToSource,
        removeTagFromSource,
        updateSourceTags,
        changeSourcePrivacy,
        keys,
        loadingKeys,
        setupKeysListener,
        generateSourceUrl,
        deleteKey,
        getShareUrl
    };
}



