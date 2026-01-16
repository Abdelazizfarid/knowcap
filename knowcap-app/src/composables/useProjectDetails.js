import { ref, onUnmounted } from 'vue'
import { doc, onSnapshot, collection, query } from 'firebase/firestore'
import { db } from 'src/boot/firebase'

export function useProjectDetails(projectId) {
    const project = ref(null)
    const members = ref([])
    const loading = ref(false)
    const error = ref(null)

    let unsubscribeProject = null
    let unsubscribeMembers = null

    const loadProjectDetails = () => {
        if (!projectId) {
            error.value = 'Project ID is required'
            return
        }

        // Clean up any existing subscriptions
        cleanup()

        loading.value = true
        error.value = null

        try {
            const projectRef = doc(db, 'Projects', projectId)
            const membersRef = collection(db, 'Projects', projectId, 'Members')
            const membersQuery = query(membersRef)

            unsubscribeProject = onSnapshot(projectRef, (docSnapshot) => {
                if (docSnapshot.exists()) {
                    const projectData = docSnapshot.data()
                    project.value = {
                        id: docSnapshot.id,
                        name: projectData.name || 'Untitled Project',
                        ownedBy: projectData.ownedBy,
                        description: projectData.description,
                        privacy: projectData.privacy,
                        metadata: projectData.metadata,

                        ...projectData
                    }
                    error.value = null
                } else {
                    project.value = null
                    error.value = 'Project not found'
                }
            }, (err) => {
                console.error('Error loading project details:', err)
                loading.value = false
                error.value = 'Failed to load project details'
                project.value = null
            })

            // Listen to members subcollection changes
            unsubscribeMembers = onSnapshot(membersQuery, (snapshot) => {
                const membersList = []
                snapshot.forEach((doc) => {
                    const memberData = doc.data()
                    // Debug logging

                    if (memberData.deleted === true) return;

                    membersList.push({
                        id: doc.id,
                        userId: memberData.userId,
                        email: memberData.email,
                        name: memberData.name,
                        role: memberData.role,
                        status: memberData.status,
                        metadata: memberData.metadata,
                        ...memberData
                    })
                })
                members.value = membersList
                loading.value = false
            }, (err) => {
                console.error('Error loading project members:', err)
                loading.value = false
                error.value = 'Failed to load project members'
            })

        } catch (err) {
            console.error('Error setting up project details subscription:', err)
            loading.value = false
            error.value = 'Failed to initialize project details listener'
        }
    }

    const cleanup = () => {
        if (unsubscribeProject) {
            unsubscribeProject()
            unsubscribeProject = null
        }
        if (unsubscribeMembers) {
            unsubscribeMembers()
            unsubscribeMembers = null
        }
    }

    const retryLoading = () => {
        cleanup()
        loadProjectDetails()
    }

    // Auto cleanup on component unmount
    onUnmounted(() => {
        cleanup()
    })

    return {
        project,
        members,
        loading,
        error,
        loadProjectDetails,
        retryLoading,
        cleanup
    }
}