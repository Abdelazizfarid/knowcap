
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { auth, db, googleProvider } from 'src/boot/firebase'
import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    updateProfile,
    signInWithPopup,
    updatePassword,
    EmailAuthProvider,
    reauthenticateWithCredential,
    sendPasswordResetEmail
} from 'firebase/auth'
import { doc, getDoc, updateDoc, onSnapshot } from 'firebase/firestore'
import { useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import AccountSetupProgressDialog from 'src/components/dialogs/accountSetupProgressDialog.vue'
import ProfileSetupDialog from 'src/components/dialogs/profileSetupDialog.vue'

export const useAuthStore = defineStore('auth', () => {
    const user = ref(null)
    const userProfile = ref(null)
    let setupDialog = null;
    let profileDialog = null;
    const loading = ref(true)
    const quasar = useQuasar()
    const error = ref(null)
    const isUserLoaded = ref(false)
    const router = useRouter()
    let profileUnsubscribe = null

    const formatAuthError = (error) => {
        if (!error.code) {
            return "An unknown error occurred. Please try again.";
        }

        switch (error.code) {
            case 'auth/invalid-email':
                return 'The email address you entered is not valid.'
            case 'auth/user-disabled':
                return 'This user account has been disabled.'
            case 'auth/user-not-found':
                return 'No account found with this email address.'
            case 'auth/wrong-password':
            case 'auth/invalid-credential':
                return 'The email or password you entered is incorrect.'
            case 'auth/email-already-in-use':
                return 'An account with this email address already exists.'
            case 'auth/weak-password':
                return 'The password is too weak. Please choose a stronger one.'
            case 'auth/too-many-requests':
                return "You's made too many attempts. Please try again later."
            default:
                return 'An unexpected error occurred. Please try again.'
        }
    };

    const isAuthenticated = computed(() => !!user.value)
    const userId = computed(() => user.value?.uid || null)
    const userEmail = computed(() => user.value?.email || null)
    const displayName = computed(() => userProfile.value?.firstName && userProfile.value?.lastName
        ? `${userProfile.value.firstName} ${userProfile.value.lastName}`
        : user.value?.displayName || user.value?.email || 'Unknown User')

    const initializeAuth = () => {
        return new Promise((resolve) => {
            const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
                if (firebaseUser) {
                    user.value = firebaseUser
                    await setupProfileListener(firebaseUser.uid)
                } else {
                    user.value = null
                    userProfile.value = null
                    // Clean up profile listener when user logs out
                    if (profileUnsubscribe) {
                        profileUnsubscribe()
                        profileUnsubscribe = null
                    }
                    if (setupDialog) {
                        setupDialog.hide()
                        setupDialog = null
                    }
                    if (profileDialog) {
                        profileDialog.hide()
                        profileDialog = null
                    }
                    isUserLoaded.value = false
                }
                loading.value = false
                resolve()
                unsubscribe()
            })
        })
    }
    const isPasswordUser = computed(() => {
        if (!user.value || !user.value.providerData) return false;
        return user.value.providerData.some(
            (provider) => provider.providerId === 'password'
        );
    });
    const setupProfileListener = async (uid) => {
        try {
            if (profileUnsubscribe) {
                profileUnsubscribe()
            }

            profileUnsubscribe = onSnapshot(
                doc(db, 'Users', uid),
                (doc) => {
                    if (doc.exists()) {
                        userProfile.value = doc.data();
                        isUserLoaded.value = true;

                        // Manage AccountSetupProgressDialog
                        if (userProfile.value.status === 'pending') {
                            if (!setupDialog) {
                                setupDialog = quasar.dialog({ component: AccountSetupProgressDialog })
                                    .onDismiss(() => { setupDialog = null; });
                            }
                        } else if (setupDialog) {
                            setupDialog.hide();
                            setupDialog = null;
                        }

                        // Manage ProfileSetupDialog
                        if (userProfile.value.status !== 'pending' && (!userProfile.value.firstName || !userProfile.value.lastName) && user.value) {
                            if (!profileDialog && !setupDialog) { // Don't show if the pending dialog is active
                                profileDialog = quasar.dialog({ component: ProfileSetupDialog })
                                    .onDismiss(() => { profileDialog = null; });
                            }
                        } else if (profileDialog) {
                            profileDialog.hide();
                            profileDialog = null;
                        }

                    } else {
                        userProfile.value = null;
                        isUserLoaded.value = false;
                        // Close any open dialogs
                        if (setupDialog) {
                            setupDialog.hide();
                            setupDialog = null;
                        }
                        if (profileDialog) {
                            profileDialog.hide();
                            profileDialog = null;
                        }
                    }
                },
                (error) => {
                    console.error('Error listening to user profile:', error);

                    // Close dialog on error
                    if (setupDialog) {
                        setupDialog.hide();
                        setupDialog = null;
                    }
                    if (profileDialog) {
                        profileDialog.hide();
                        profileDialog = null;
                    }
                }
            );
        } catch (err) {
            console.error('Error setting up profile listener:', err)
        }
    }

    const fetchUserProfile = async (uid) => {
        try {
            const userDoc = await getDoc(doc(db, 'Users', uid))
            if (userDoc.exists()) {
                userProfile.value = userDoc.data()
                isUserLoaded.value = true
            }
        } catch (err) {
            console.error('Error fetching user profile:', err)
        }
    }
    const changePassword = async (currentPassword, newPassword) => {
        const user = auth.currentUser;

        if (!user) {
            throw new Error("No user is currently signed in.");
        }

        const credential = EmailAuthProvider.credential(user.email, currentPassword);

        try {
            await reauthenticateWithCredential(user, credential);

            await updatePassword(user, newPassword);

        } catch (error) {
            console.error("Password change error:", error.code);
            throw new Error(formatAuthError(error));
        }
    };
    const sendPasswordReset = async (email) => {
        try {
            loading.value = true;
            error.value = null;
            await sendPasswordResetEmail(auth, email);
            return { success: true };
        } catch (err) {
            const friendlyError = formatAuthError(err);
            error.value = friendlyError;
            console.error('Password reset error:', err);
            throw new Error(friendlyError);
        } finally {
            loading.value = false;
        }
    };
    const updateUserProfile = async (firstName, lastName) => {
        if (!user.value) return;

        try {
            error.value = null;
            const updates = {
                firstName,
                lastName,
                updatedAt: new Date()
            };

            // The real-time listener will automatically update userProfile.value
            await updateDoc(doc(db, 'Users', user.value.uid), updates);
        } catch (err) {
            error.value = err.message;
            throw err;
        }
    };
    const updateUserInfo = async ({ firstName, lastName }) => {
        if (!user.value || !userProfile.value) {
            throw new Error("User not authenticated or profile not loaded.");
        }

        const newDisplayName = `${firstName} ${lastName}`.trim();

        try {
            const userDocRef = doc(db, 'Users', user.value.uid);
            await updateDoc(userDocRef, {
                firstName: firstName,
                lastName: lastName,
                updatedAt: new Date()
            });

            if (auth.currentUser && auth.currentUser.displayName !== newDisplayName) {
                await updateProfile(auth.currentUser, {
                    displayName: newDisplayName
                });
            }

        } catch (err) {
            console.error("Error updating user info:", err);
            // Rethrow the error to be caught by the component
            throw new Error("Failed to update profile. Please try again.");
        }
    };

    const login = async (email, password) => {
        try {
            loading.value = true
            error.value = null

            const result = await signInWithEmailAndPassword(auth, email, password)
            user.value = result.user
            // setupProfileListener will be called by onAuthStateChanged
            // await fetchUserProfile(result.user.uid)

            return { success: true, user: result.user }
        } catch (err) {
            const friendlyError = formatAuthError(err);
            error.value = friendlyError;
            console.error('Login error:', err)
            return { success: false, error: friendlyError }
        } finally {
            loading.value = false
        }
    }

    const signInWithGoogle = async () => {
        try {
            error.value = null;
            loading.value = true;
            const result = await signInWithPopup(auth, googleProvider);
            user.value = result.user

        } catch (err) {
            const friendlyError = formatAuthError(err);
            error.value = friendlyError;
            throw err;
        } finally {
            loading.value = false;
        }
    };

    const register = async (email, password) => {
        try {
            loading.value = true
            error.value = null

            const result = await createUserWithEmailAndPassword(auth, email, password)

          

           

            user.value = result.user
           

            return { success: true, user: result.user }
        } catch (err) {
            const friendlyError = formatAuthError(err);
            error.value = friendlyError;
            console.error('Registration error:', err)
            return { success: false, error: friendlyError }
        } finally {
            loading.value = false
        }
    }

    const logout = async () => {
        try {
            loading.value = true
            error.value = null

            await signOut(auth)
            user.value = null
            userProfile.value = null

            // Clean up profile listener
            if (profileUnsubscribe) {
                profileUnsubscribe()
                profileUnsubscribe = null
            }
            if (setupDialog) {
                setupDialog.hide()
                setupDialog = null
            }
            if (profileDialog) {
                profileDialog.hide()
                profileDialog = null
            }
            isUserLoaded.value = false
            router.push('/auth')
            return { success: true }
        } catch (err) {
            error.value = err.message
            console.error('Logout error:', err)
            return { success: false, error: err.message }
        } finally {
            loading.value = false
        }
    }

    const clearError = () => {
        error.value = null
    }

    // Optional: Method to manually clean up listeners (useful for cleanup)
    const cleanup = () => {
        if (profileUnsubscribe) {
            profileUnsubscribe()
            profileUnsubscribe = null
        }
        if (setupDialog) {
            setupDialog.hide()
            setupDialog = null
        }
        if (profileDialog) {
            profileDialog.hide()
            profileDialog = null
        }
    }

    return {
        user,
        userProfile,
        loading,
        error,
        isAuthenticated,
        userId,
        userEmail,
        displayName,
        initializeAuth,
        fetchUserProfile,
        login,
        register,
        logout,
        isUserLoaded,
        updateUserProfile,
        updateUserInfo,
        clearError,
        signInWithGoogle,
        cleanup,
        setupProfileListener,
        changePassword,
        isPasswordUser,
        formatAuthError,
        sendPasswordReset
    }
})
