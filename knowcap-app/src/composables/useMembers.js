import { ref, onUnmounted, unref, computed } from 'vue'
import { functions, db } from 'src/boot/firebase'
import { httpsCallable } from 'firebase/functions'
import { collection, doc, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore'
import { useQuasar } from 'quasar'

export function useMembers(projectId, userRole) {
    const invitations = ref([])
    const invitationsLoading = ref(true)
    const invitationsError = ref(null)
    const quasar = useQuasar()
    const currentUserRole = computed(() => {
        return unref(userRole)
    })
    let unsubscribeInvitations = null

    const inviteUser = async (email, role) => {
        try {
            const inviteUserFn = httpsCallable(functions, 'inviteUser')
            const result = await inviteUserFn({
                projectId: projectId,
                email: email.toLowerCase(),
                role: role
            })
            const data = result.data
            if (data.success) {
                return {
                    success: true,
                    emailSent: data.emailSent,
                    message: data.message
                }
            } else {
                throw new Error(data.message || 'Failed to send invitation')
            }
        } catch (err) {
            console.error('Error inviting user:', err)
            return {
                success: false,
                message: err.message || 'Failed to send invitation'
            }
        }
    }
    const changeMemberRole = async (memberId, newRole) => {
        if (!projectId) {
            throw new Error('Project ID is required')
        }

        if (!memberId) {
            throw new Error('Member ID is required')
        }

        if (!newRole) {
            throw new Error('New role is required')
        }

        try {
            quasar.loading.show()
            const memberRef = doc(db, 'Projects', projectId, 'Members', memberId)

            await updateDoc(memberRef, {
                role: newRole,
                'metadata.updatedAt': new Date()
            })


            return { success: true }

        } catch (err) {
            console.error('Error changing member role:', err)
            throw new Error('Failed to change member role')
        } finally {
            quasar.loading.hide()
        }
    }
    const removeUser = async (userId) => {
        try {
            const removeUserFn = httpsCallable(functions, 'removeUser')
            const result = await removeUserFn({
                projectId: projectId,
                userIdToRemove: userId
            })
            const data = result.data
            if (data.success) {
                return true
            } else {
                throw new Error('Failed to remove user')
            }
        } catch (err) {
            console.error('Error removing user:', err)
            return false
        }
    }

    const revokeInvitation = async (invitationId) => {
        try {
            const revokeInvitationFn = httpsCallable(functions, 'revokeInvitation')
            const result = await revokeInvitationFn({ invitationId })
            const data = result.data
            if (data.success) {
                return true
            } else {
                throw new Error('Failed to revoke invitation')
            }
        } catch (err) {
            console.error('Error revoking invitation:', err)
            return false
        }
    }

    const canRevokeInvitation = () => {
        return currentUserRole.value === 'owner' || currentUserRole.value === 'admin'
    }

    const canRemoveMember = (member) => {
        if (currentUserRole.value !== 'owner' && currentUserRole.value !== 'admin') {
            return false
        }
        if (member.role === 'owner') {
            return false
        }
        if (currentUserRole.value === 'admin' && member.role === 'admin') {
            return false
        }
        return true
    }

    const setupInvitationsListener = () => {
        if (!projectId) {
            invitationsError.value = 'Project ID is required'
            invitationsLoading.value = false
            return
        }

        invitationsLoading.value = true
        invitationsError.value = null

        try {
            const invitationsRef = collection(db, 'OrganizationInvitations')
            const q = query(
                invitationsRef,
                where('targetProjectId', '==', projectId),
                where('status', '==', 'pending'),
                orderBy('metadata.createdAt', 'desc')
            )

            unsubscribeInvitations = onSnapshot(q, (snapshot) => {
                const invitationsList = []
                snapshot.forEach((doc) => {
                    const data = doc.data()
                    invitationsList.push({
                        id: doc.id,
                        email: data.email,
                        projectId: data.targetProjectId || data.projectId,
                        role: data.targetProjectRole || data.role,
                        status: data.status,
                        metadata: {
                            createdAt: data.metadata?.createdAt,
                            createdBy: data.metadata?.createdBy,
                            updatedAt: data.metadata?.updatedAt
                        }
                    })
                })
                invitations.value = invitationsList
                invitationsLoading.value = false
            }, (err) => {
                console.error('Firestore invitations listener error:', err)
                invitationsError.value = 'Failed to load invitations'
                invitationsLoading.value = false
            })
        } catch (err) {
            console.error('Failed to set up invitations Firestore listener:', err)
            invitationsError.value = 'Failed to initialize invitations listener'
            invitationsLoading.value = false
        }
    }

    const cleanupInvitations = () => {
        if (unsubscribeInvitations) {
            unsubscribeInvitations()
            unsubscribeInvitations = null
        }
    }

    const retryInvitations = () => {
        cleanupInvitations()
        setupInvitationsListener()
    }

    onUnmounted(() => {
        cleanupInvitations()
    })

    return {
        inviteUser,
        removeUser,
        revokeInvitation,
        canRevokeInvitation,
        canRemoveMember,
        invitations,
        invitationsLoading,
        invitationsError,
        setupInvitationsListener,
        cleanupInvitations,
        retryInvitations,
        changeMemberRole
    }
}