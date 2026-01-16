import { ref, onUnmounted, computed } from 'vue';
import { db, functions } from 'src/boot/firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, onSnapshot, query, where, doc, updateDoc } from 'firebase/firestore';
import { useQuasar } from 'quasar';
import { useAuthStore } from 'src/stores/auth';
import { storeToRefs } from 'pinia';

export function useOrganization(organizationId) {
    const quasar = useQuasar();
    const { user } = storeToRefs(useAuthStore());

    // State
    const members = ref([]);
    const invitations = ref([]);
    const loading = ref({
        members: false,
        invitations: false,
        action: false
    });
    const error = ref(null);

    // Firestore listeners
    let unsubscribeInvitations = null;

    // Cloud Functions
    const getOrganizationMembersFn = httpsCallable(functions, 'getOrganizationMembers');
    const inviteUserToOrganizationFn = httpsCallable(functions, 'inviteUserToOrganization');
    const revokeOrganizationInvitationFn = httpsCallable(functions, 'revokeOrganizationInvitation');
    const removeUserFromOrganizationFn = httpsCallable(functions, 'removeUserFromOrganization');
    const changeOrganizationMemberRoleFn = httpsCallable(functions, 'changeOrganizationMemberRole');


    const currentUserRole = computed(() => {
        return members.value.find(member => member.userId === user.value?.uid)?.role;
    });

    // Methods
    const getMembers = async () => {
        if (!organizationId) return;
        loading.value.members = true;
        error.value = null;
        try {
            const result = await getOrganizationMembersFn({ organizationId });
            members.value = result.data.members;
        } catch (err) {
            console.error('Error fetching organization members:', err);
            error.value = 'Failed to load members.';
            quasar.notify({ type: 'negative', message: error.value });
        } finally {
            loading.value.members = false;
        }
    };

    const setupInvitationsListener = () => {
        if (unsubscribeInvitations) unsubscribeInvitations();
        if (!organizationId) return;

        loading.value.invitations = true;
        const q = query(
            collection(db, 'OrganizationInvitations'),
            where('organizationId', '==', organizationId),
            where('status', '==', 'pending')
        );

        unsubscribeInvitations = onSnapshot(q, (snapshot) => {
            invitations.value = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            loading.value.invitations = false;
        }, (err) => {
            console.error('Error fetching invitations:', err);
            error.value = 'Failed to load invitations.';
            loading.value.invitations = false;
        });
    };

    const inviteUser = async (email, role) => {
        loading.value.action = true;
        try {
            await inviteUserToOrganizationFn({ organizationId, email, role });
            quasar.notify({ type: 'positive', message: 'Invitation sent successfully.' });
        } catch (err) {
            console.error('Error inviting user:', err);
            quasar.notify({ type: 'negative', message: 'Failed to send invitation.' });
        } finally {
            loading.value.action = false;
        }
    };

    const revokeInvitation = async (invitationId) => {
        loading.value.action = true;
        try {
            await revokeOrganizationInvitationFn({ invitationId });
            quasar.notify({ type: 'positive', message: 'Invitation revoked.' });
        } catch (err) {
            console.error('Error revoking invitation:', err);
            quasar.notify({ type: 'negative', message: 'Failed to revoke invitation.' });
        } finally {
            loading.value.action = false;
        }
    };

    const removeMember = async (userId) => {
        loading.value.action = true;
        try {
            await removeUserFromOrganizationFn({ organizationId, userId });
            await getMembers(); // Refresh member list
            quasar.notify({ type: 'positive', message: 'Member removed.' });
        } catch (err) {
            console.error('Error removing member:', err);
            quasar.notify({ type: 'negative', message: 'Failed to remove member.' });
        } finally {
            loading.value.action = false;
        }
    };

    const updateDetails = async (name, description) => {
        loading.value.action = true;
        try {
            const orgRef = doc(db, 'Organizations', organizationId);
            await updateDoc(orgRef, {
                name: name,
                description: description,
            });
            quasar.notify({ type: 'positive', message: 'Organization updated.' });
            return true;
        } catch (err) {
            console.error('Error updating organization:', err);
            quasar.notify({ type: 'negative', message: 'Failed to update organization.' });
            return false;
        } finally {
            loading.value.action = false;
        }
    };

    const canRevokeInvitation = () => {
        return currentUserRole.value === 'owner' || currentUserRole.value === 'admin';
    }

    const canRemoveMember = (member) => {
        if (currentUserRole.value !== 'owner' && currentUserRole.value !== 'admin') return false;
        if (member.role === 'owner') return false; // Can't remove owner
        if (currentUserRole.value === 'admin' && member.role === 'admin') return false; // Admins can't remove other admins
        if (member.userId === user.value?.uid) return false; // Can't remove self
        return true;
    }

    const canChangeRole = (member) => {
        if (currentUserRole.value !== 'owner') return false; // Only owners can change roles
        if (member.role === 'owner') return false; // Can't change owner's role
        if (member.userId === user.value?.uid) return false; // Can't change own role
        return true;
    }

    const changeMemberRole = async (userId, newRole) => {
        loading.value.action = true;
        try {
            await changeOrganizationMemberRoleFn({ organizationId, userId, newRole });
            await getMembers(); // Refresh member list
            quasar.notify({ type: 'positive', message: "Member's role updated." });
        } catch (err) {
            console.error('Error changing member role:', err);
            quasar.notify({ type: 'negative', message: 'Failed to change role.' });
        } finally {
            loading.value.action = false;
        }
    };


    // Lifecycle
    onUnmounted(() => {
        if (unsubscribeInvitations) unsubscribeInvitations();
    });

    // Initial data load
    getMembers();
    setupInvitationsListener();

    return {
        members,
        invitations,
        loading,
        error,
        currentUserRole,
        getMembers,
        inviteUser,
        revokeInvitation,
        removeMember,
        updateDetails,
        canRevokeInvitation,
        canRemoveMember,
        canChangeRole,
        changeMemberRole
    };
}
