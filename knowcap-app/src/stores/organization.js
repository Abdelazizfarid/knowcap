import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { functions, db } from 'src/boot/firebase';
import { httpsCallable } from 'firebase/functions';
import { collection, onSnapshot, query, where, doc, updateDoc } from 'firebase/firestore';
import { useQuasar } from 'quasar';
import { useAuthStore } from './auth';

export const useOrganizationStore = defineStore('organization', () => {
    const quasar = useQuasar();

    // State
    const organizations = ref([]);
    const selectedOrganizationId = ref(null); // Default to null (Personal Account)
    const members = ref([]);
    const invitations = ref([]);
    const loading = ref({
        organizations: false,
        members: false,
        invitations: false,
        action: false,
    });
    const error = ref(null);

    // Getters
    const selectedOrganization = computed(() => {
        if (selectedOrganizationId.value === null) {
            return null;
        }
        return organizations.value.find(org => org.id === selectedOrganizationId.value);
    });

    const currentUserRole = computed(() => {
        const authStore = useAuthStore();
        if (!selectedOrganization.value || !authStore.user) return null;
        const member = members.value.find(member => member.userId === authStore.user.uid);
        return member ? member.role : null;
    });


    // Firebase Functions
    const getUserOrganizationsFn = httpsCallable(functions, 'getUserOrganizations');
    const getOrganizationMembersFn = httpsCallable(functions, 'getOrganizationMembers');
    const inviteUserToOrganizationFn = httpsCallable(functions, 'inviteUserToOrganization');
    const revokeOrganizationInvitationFn = httpsCallable(functions, 'revokeOrganizationInvitation');
    const removeUserFromOrganizationFn = httpsCallable(functions, 'removeUserFromOrganization');

    // Actions
    async function fetchOrganizations() {
        loading.value.organizations = true;
        error.value = null;
        try {
            const result = await getUserOrganizationsFn();
            const data = result.data;
            if (data && data.organizations && data.organizations.length > 0) {
                organizations.value = data.organizations.map(org => ({ ...org, id: org.organizationId }));
                const selectionIsValid = organizations.value.some(org => org.id === selectedOrganizationId.value);
                if (!selectionIsValid) {
                    // Find the first organization where the user is an owner
                    const ownedOrg = organizations.value.find(org => org.userRole === 'owner');
                    if (ownedOrg) {
                        setSelectedOrganization(ownedOrg.id);
                    } else {
                        // Fallback to first organization if user is not owner of any
                        setSelectedOrganization(organizations.value[0].id);
                    }
                }
            } else {
                organizations.value = [];
                setSelectedOrganization(null);
            }
        } catch (err) {
            console.error('Error fetching organizations:', err);
            error.value = 'Failed to load organizations';
            quasar.notify({ type: 'negative', message: error.value });
        } finally {
            loading.value.organizations = false;
        }
    }

    function setSelectedOrganization(orgId) {
        selectedOrganizationId.value = orgId;
        members.value = [];
        invitations.value = [];
        if (orgId) {
            fetchMembers(orgId);
            listenForInvitations(orgId);
        }
    }

    async function fetchMembers(orgId) {
        if (!orgId) return;
        loading.value.members = true;
        try {
            const result = await getOrganizationMembersFn({ organizationId: orgId });
            members.value = result.data.members;
        } catch (err) {
            console.error('Error fetching members:', err);
            quasar.notify({ type: 'negative', message: 'Failed to load members.' });
        } finally {
            loading.value.members = false;
        }
    }

    let unsubscribeInvitations = null;
    function listenForInvitations(orgId) {
        if (unsubscribeInvitations) unsubscribeInvitations();
        if (!orgId) return;

        loading.value.invitations = true;
        const q = query(
            collection(db, 'OrganizationInvitations'),
            where('organizationId', '==', orgId),
            where('status', '==', 'pending')
        );
        unsubscribeInvitations = onSnapshot(q, snapshot => {
            invitations.value = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            loading.value.invitations = false;
        }, err => {
            console.error('Error listening for invitations:', err);
            loading.value.invitations = false;
        });
    }

    async function updateDetails(orgId, name, description) {
        loading.value.action = true;
        try {
            const orgRef = doc(db, 'Organizations', orgId);
            await updateDoc(orgRef, { name, description });
            
            // This manually updates the local state to reflect changes immediately
            const index = organizations.value.findIndex(o => o.id === orgId);
            if (index !== -1) {
                organizations.value[index] = { 
                    ...organizations.value[index], 
                    name, 
                    description 
                };
            }
            quasar.notify({ type: 'positive', message: 'Organization updated.' });
            return true;
        } catch (err) {
            console.error('Error updating organization:', err);
            quasar.notify({ type: 'negative', message: 'Failed to update organization.' });
            return false;
        } finally {
            loading.value.action = false;
        }
    }
    
    async function inviteUser(orgId, email, role) {
        loading.value.action = true;
        try {
            await inviteUserToOrganizationFn({ organizationId: orgId, email, role });
            quasar.notify({ type: 'positive', message: 'Invitation sent.' });
        } catch (err) {
            console.error('Error inviting user:', err);
            quasar.notify({ type: 'negative', message: 'Failed to send invitation.' });
        } finally {
            loading.value.action = false;
        }
    }

    async function revokeInvitation(invitationId) {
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
    }

    async function removeMember(orgId, userId) {
        loading.value.action = true;
        try {
            await removeUserFromOrganizationFn({ organizationId: orgId, userId });
            await fetchMembers(orgId);
            quasar.notify({ type: 'positive', message: 'Member removed.' });
        } catch (err) {
            console.error('Error removing member:', err);
            quasar.notify({ type: 'negative', message: 'Failed to remove member.' });
        } finally {
            loading.value.action = false;
        }
    }

    return {
        // State
        organizations,
        selectedOrganizationId,
        members,
        invitations,
        loading,
        error,
        // Getters
        selectedOrganization,
        currentUserRole,
        // Actions
        fetchOrganizations,
        setSelectedOrganization,
        fetchMembers,
        listenForInvitations,
        updateDetails,
        inviteUser,
        revokeInvitation,
        removeMember,
    };
});