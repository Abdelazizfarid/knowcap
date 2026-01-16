import { ref, watchEffect } from "vue"; // Import watchEffect instead of onUnmounted
import { collection, query, where, orderBy, onSnapshot } from "firebase/firestore";
import { storeToRefs } from "pinia";
import { db, functions } from "src/boot/firebase";
import { useAuthStore } from "src/stores/auth";
import { httpsCallable } from "firebase/functions";

export function useInvitations() {
    const { user } = storeToRefs(useAuthStore());
    const invitations = ref([]);
    const loading = ref(false);
    const error = ref(null);

    // watchEffect will handle both setup and teardown automatically
    watchEffect((onInvalidate) => {
        // This check ensures we only proceed if the user is logged in
        if (user.value && user.value.email) {
            loading.value = true;
            error.value = null;

            const invitationsRef = collection(db, 'OrganizationInvitations');
            const q = query(
                invitationsRef,
                where('email', '==', user.value.email),
                where('status', '==', 'pending'),
                orderBy('metadata.createdAt', 'desc')
            );

            // onSnapshot returns the unsubscribe function
            const unsubscribe = onSnapshot(q, (snapshot) => {
                invitations.value = snapshot.docs.map(doc => {
                    const data = doc.data();
                    return {
                        id: doc.id,
                        email: data.email,
                        organizationId: data.organizationId,
                        organizationName: data.organizationName || 'An Organization',
                        role: data.role,
                        status: data.status,
                        metadata: {
                            createdAt: data.metadata?.createdAt,
                            createdBy: data.metadata?.createdBy,
                            updatedAt: data.metadata?.updatedAt
                        }
                    };
                });
                loading.value = false;
            }, (err) => {
                console.error('Firestore pending invitations listener error:', err);
                error.value = 'Failed to load pending invitations';
                loading.value = false;
            });

            onInvalidate(() => {
                unsubscribe();
            });

        } else {
            invitations.value = [];
        }
    });
    const acceptInvitation = async (invitationId) => {
        const acceptFn = httpsCallable(functions, 'acceptOrganizationInvitation');
        const result = await acceptFn({ invitationId });
        const data = result.data;
        if (!data.success) {
            throw new Error(data.message);
        }
    };

    const declineInvitation = async (invitationId) => {
        const declineFn = httpsCallable(functions, 'declineOrganizationInvitation');
        const result = await declineFn({ invitationId });
        const data = result.data;
        if (!data.success) {
            throw new Error(data.message);
        }
    };
 

    // setup, cleanup, retry, and onUnmounted are no longer needed
    // as watchEffect handles the entire lifecycle.

    return {
        invitations,
        loading,
        error,
        acceptInvitation,
        declineInvitation,
        // You can still expose getProjectDetails if needed elsewhere
        // getProjectDetails
    };
}