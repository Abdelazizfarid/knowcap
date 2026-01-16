import { ref, computed, onUnmounted, watch } from 'vue'
import { collection, query, where, onSnapshot, doc, getCountFromServer, updateDoc, and, or } from 'firebase/firestore'
import { db, functions } from 'src/boot/firebase'
import { httpsCallable } from 'firebase/functions'
import { storeToRefs } from 'pinia'
import { useAuthStore } from 'src/stores/auth'
import { useOrganizationStore } from 'src/stores/organization'

export function useProjects() {
    const projects = ref([])
    const loading = ref(false)
    const error = ref(null)
    const { user } = storeToRefs(useAuthStore())
    const organizationStore = useOrganizationStore()
    const { currentUserRole, loading: orgLoading } = storeToRefs(organizationStore)

    let unsubscribe = null

    const getProjectUsers = async (projectId) => {
        try {
            const getProjectUsersFn = httpsCallable(functions, 'getProjectUsers')
            const result = await getProjectUsersFn({ projectId })
            return result.data
        } catch (err) {
            console.error('Error getting project users:', err)
            throw err
        }
    }

    const userProjects = computed(() => projects.value)
    const totalProjects = computed(() => userProjects.value.length)

    const getSourcesCount = async (projectId, userRole) => {
        try {
            if (!projectId) {
                console.warn("getSourcesCount: No project ID provided");
                return 0;
            }

            const sourcesRef = collection(db, 'Projects', projectId, 'Sources');
            const currentUserId = user.value?.uid || '';

            let sourcesQuery;

            switch (userRole) {
                case 'owner':
                    sourcesQuery = query(sourcesRef);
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
                    sourcesQuery = query(
                        sourcesRef,
                        where('privacy', '==', 'public')
                    );
                    break;
            }

            const snapshot = await getCountFromServer(sourcesQuery);
            return snapshot.data().count;

        } catch (error) {
            console.error('Error getting sources count:', error);
            return 0;
        }
    };

    const updateProject = async (projectId, name) => {
        await updateDoc(doc(db, 'Projects', projectId), { name });
    };
    const archiveProject = async (projectId) => {
        const _archiveProject = httpsCallable(functions, 'archiveProject');

        await _archiveProject({
            projectId: projectId
        });
    };

    const unarchiveProject = async (projectId) => {
        const _unarchiveProject = httpsCallable(functions, 'restoreProject');

        await _unarchiveProject({
            projectId: projectId
        });
    };

    const deleteProject = async (projectId) => {
        const softDeleteProject = httpsCallable(functions, 'softDeleteProject');

        await softDeleteProject({
            projectId: projectId
        });
    };

    const createProject = async (name, organizationId = null) => {
        try {
            const createProjectFn = httpsCallable(functions, 'createProject')
            await createProjectFn({ name, organizationId })
        } catch (err) {
            console.error('Error creating project:', err.message)
            throw err
        }
    }

    const loadProjects = (organizationId, statuses = ['active']) => {
        const userId = user.value?.uid;
        if (!userId) return;

        unsubscribeAll();
        loading.value = true;
        projects.value = [];
        error.value = null;

        const setupFirestoreListener = (role) => {
            try {
                const projectsCollection = collection(db, 'Projects');
                const queryConstraints = [];

                const statusFilter = (statuses && statuses.length > 0) ? statuses : ['active'];
                queryConstraints.push(where('status', 'in', statusFilter));

                if (organizationId) {
                    queryConstraints.push(where('organizationId', '==', organizationId));
                    if (role !== 'owner' && role !== 'admin') {
                        queryConstraints.push(where('members', 'array-contains', userId));
                    }
                } else {
                    queryConstraints.push(where('ownedBy', '==', userId));
                    queryConstraints.push(where('organizationId', '==', null));
                }

                const finalQuery = query(projectsCollection, ...queryConstraints);

                unsubscribe = onSnapshot(finalQuery, (snapshot) => {
                    projects.value = snapshot.docs.map(doc => ({
                        id: doc.id,
                        ...doc.data()
                    })).sort((a, b) => {
                        const timeA = a.metadata?.createdAt?.seconds || 0;
                        const timeB = b.metadata?.createdAt?.seconds || 0;
                        return timeB - timeA;
                    });
                    error.value = null;
                    loading.value = false;
                }, (err) => {
                    console.error('Error loading projects:', err);
                    error.value = 'Failed to load projects';
                    loading.value = false;
                });

            } catch (err) {
                console.error('Error setting up project subscription:', err);
                error.value = 'Failed to load projects';
                loading.value = false;
            }
        };

        if (organizationId) {
            if (orgLoading.value.members) {
                const unwatch = watch(orgLoading, (newLoadingState) => {
                    if (!newLoadingState.members) {
                        unwatch();
                        setupFirestoreListener(currentUserRole.value);
                    }
                }, { deep: true });
            } else {
                setupFirestoreListener(currentUserRole.value);
            }
        } else {
            setupFirestoreListener(null);
        }
    };

    const unsubscribeAll = () => {
        if (unsubscribe) {
            unsubscribe()
        }
        unsubscribe = null
    }

    onUnmounted(() => {
        unsubscribeAll()
    })

    return {
        projects,
        loading,
        error,
        userProjects,
        totalProjects,
        loadProjects,
        unsubscribeAll,
        createProject,
        getSourcesCount,
        updateProject,
        deleteProject,
        archiveProject,
        unarchiveProject,
        getProjectUsers
    }
}