import { ref, onUnmounted } from 'vue';
import { db, functions, storage } from 'src/boot/firebase';
import { doc, onSnapshot, collection, query, orderBy, startAfter, limit, getDocs } from 'firebase/firestore';
import { ref as storageRef, getDownloadURL } from 'firebase/storage';
import { useRoute } from 'vue-router';
import { httpsCallable } from 'firebase/functions';

export function useTranscribedSource() {
    const route = useRoute();
    const projectId = route.params.projectId;
    const sourceId = route.params.sourceId;

    const loading = ref(true);
    const source = ref(null);
    const videoUrl = ref(null);
    const videoError = ref(null);
    let sourceUnsubscribe = null;

    // --- Pagination State ---
    const transcriptions = ref([]);
    const loadingTranscriptions = ref(false);
    const isSeekingAndLoading = ref(false);
    const TRANSCRIPTIONS_PAGE_SIZE = 50;
    const orderByField = 'timestamp_seconds';

    // Forward pagination (scrolling down)
    const hasMoreTranscriptions = ref(true);
    let lastVisibleTranscription = null;

    // Backward pagination (scrolling up)
    const hasMorePreviousTranscriptions = ref(true);
    let firstVisibleTranscription = null;


    const loadVideo = async (videoPath) => {
        if (!videoPath) {
            videoError.value = "No video path provided.";
            return;
        }
        try {
            const videoRef = storageRef(storage, videoPath);
            videoUrl.value = await getDownloadURL(videoRef);
        } catch (error) {
            console.error("Error loading video:", error);
            videoError.value = "Failed to load video.";
        }
    };

    const fetchPreviousTranscriptionsPage = async () => {
        if (!hasMorePreviousTranscriptions.value || loadingTranscriptions.value || !firstVisibleTranscription) return;

        loadingTranscriptions.value = true;
        try {
            const transcriptionsRef = collection(db, 'Projects', projectId, 'Sources', sourceId, 'Transcriptions');
            const q = query(transcriptionsRef, orderBy(orderByField, "desc"), startAfter(firstVisibleTranscription), limit(TRANSCRIPTIONS_PAGE_SIZE));
            const documentSnapshots = await getDocs(q);

            if (documentSnapshots.docs.length > 0) {
                const newTranscriptions = [];
                documentSnapshots.forEach(doc => newTranscriptions.push({ id: doc.id, ...doc.data() }));
                transcriptions.value.unshift(...newTranscriptions.reverse());
                firstVisibleTranscription = documentSnapshots.docs[documentSnapshots.docs.length - 1];
            }

            if (documentSnapshots.docs.length < TRANSCRIPTIONS_PAGE_SIZE) {
                hasMorePreviousTranscriptions.value = false;
            }
        } catch (error) {
            console.error("Error fetching previous transcriptions:", error);
        } finally {
            loadingTranscriptions.value = false;
        }
    };

    const fetchTranscriptionsPage = async () => {
        if (!hasMoreTranscriptions.value || loadingTranscriptions.value) return;

        loadingTranscriptions.value = true;
        try {
            const transcriptionsRef = collection(db, 'Projects', projectId, 'Sources', sourceId, 'Transcriptions');
            let q;
            if (lastVisibleTranscription) {
                q = query(transcriptionsRef, orderBy(orderByField), startAfter(lastVisibleTranscription), limit(TRANSCRIPTIONS_PAGE_SIZE));
            } else {
                q = query(transcriptionsRef, orderBy(orderByField), limit(TRANSCRIPTIONS_PAGE_SIZE));
            }
            const documentSnapshots = await getDocs(q);
            
            if (documentSnapshots.docs.length > 0) {
                const newTranscriptions = [];
                documentSnapshots.forEach(doc => newTranscriptions.push({ id: doc.id, ...doc.data() }));
                transcriptions.value.push(...newTranscriptions);

                if (!firstVisibleTranscription) {
                    firstVisibleTranscription = documentSnapshots.docs[0];
                }
                lastVisibleTranscription = documentSnapshots.docs[documentSnapshots.docs.length - 1];
            }

            hasMoreTranscriptions.value = documentSnapshots.docs.length === TRANSCRIPTIONS_PAGE_SIZE;
        } catch (error) {
            console.error("Error fetching transcriptions:", error);
        } finally {
            loadingTranscriptions.value = false;
        }
    };

    const loadTranscriptionsUntil = async (targetSeconds) => {
        if (loadingTranscriptions.value) return;
        isSeekingAndLoading.value = true;
        loadingTranscriptions.value = true;

        try {
            const transcriptionsRef = collection(db, 'Projects', projectId, 'Sources', sourceId, 'Transcriptions');
            const q = query(transcriptionsRef, orderBy(orderByField), startAfter(targetSeconds), limit(TRANSCRIPTIONS_PAGE_SIZE));
            const documentSnapshots = await getDocs(q);

            const newTranscriptions = [];
            documentSnapshots.forEach(doc => newTranscriptions.push({ id: doc.id, ...doc.data() }));
            transcriptions.value = newTranscriptions;

            firstVisibleTranscription = documentSnapshots.docs.length > 0 ? documentSnapshots.docs[0] : null;
            lastVisibleTranscription = documentSnapshots.docs.length > 0 ? documentSnapshots.docs[documentSnapshots.docs.length - 1] : null;
            
            hasMoreTranscriptions.value = documentSnapshots.docs.length === TRANSCRIPTIONS_PAGE_SIZE;
            hasMorePreviousTranscriptions.value = true; // After a seek, assume there are previous items

        } catch (error) {
            console.error("Error seeking to transcription:", error);
        } finally {
            loadingTranscriptions.value = false;
            isSeekingAndLoading.value = false;
        }
    };
    const exportTranscriptions = async () => {
        try {
            const exportFn = httpsCallable(functions, 'exportTranscriptionsAsWord');
            const downloadURL = await exportFn({ projectId, sourceId });
            window.open(downloadURL.data.url, '_blank');
        } catch (error) {
            console.error('Error exporting transcriptions:', error);
        }
    };
    const initializeListener = () => {
        if (!projectId || !sourceId) {
            console.error('Project ID or Source ID not found in route params.');
            loading.value = false;
            return;
        }

        loading.value = true;
        const sourceRef = doc(db, 'Projects', projectId, 'Sources', sourceId);

        sourceUnsubscribe = onSnapshot(sourceRef, async (docSnap) => {
            if (docSnap.exists()) {
                const sourceData = { id: docSnap.id, ...docSnap.data(), projectId: projectId };
                source.value = sourceData;

                transcriptions.value = [];
                firstVisibleTranscription = null;
                lastVisibleTranscription = null;
                hasMoreTranscriptions.value = true;
                hasMorePreviousTranscriptions.value = true;
                loadingTranscriptions.value = false;

                if (sourceData.version_transcriptions === 2) {
                    await fetchTranscriptionsPage();
                } else {
                    const rawTranscriptions = sourceData.transcription || [];
                    if (sourceData.type === 'video' || sourceData.type === 'audio') {
                        transcriptions.value = rawTranscriptions.map(transcription => {
                            // eslint-disable-next-line no-unused-vars
                            const { speaker: _speaker, ...rest } = transcription;
                            return rest;
                        });
                    } else {
                        transcriptions.value = rawTranscriptions;
                    }
                    hasMoreTranscriptions.value = false;
                    hasMorePreviousTranscriptions.value = false;
                }

                let videoPath = sourceData.video || sourceData.storagePath;
                if (videoPath) {
                    await loadVideo(videoPath);
                }
            } else {
                source.value = null;
                transcriptions.value = [];
            }
            loading.value = false;
        }, (err) => {
            console.error('Error loading transcribed source:', err);
            loading.value = false;
        });
    };

    const cleanup = () => {
        if (sourceUnsubscribe) {
            sourceUnsubscribe();
        }
    };

    initializeListener();

    onUnmounted(cleanup);

    return {
        loading,
        source,
        videoUrl,
        videoError,
        transcriptions,
        loadingTranscriptions,
        isSeekingAndLoading,
        hasMoreTranscriptions,
        loadMoreTranscriptions: fetchTranscriptionsPage,
        hasMorePreviousTranscriptions,
        loadPreviousTranscriptions: fetchPreviousTranscriptionsPage,
        loadTranscriptionsUntil,
        exportTranscriptions
    };
}