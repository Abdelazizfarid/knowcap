import { collection, addDoc, Timestamp } from 'firebase/firestore';
import { db } from 'src/boot/firebase';
import { useAuthStore } from 'src/stores/auth';

export function useReports() {
    const authStore = useAuthStore();

    const createReport = async (title, description, type) => {
        if (!authStore.user) {
            throw new Error('User is not authenticated.');
        }

        if (!title || !description || !type) {
            throw new Error('Title, description, and type are required.');
        }

        try {
            const issuesCollection = collection(db, 'Issues');
            await addDoc(issuesCollection, {
                title,
                description,
                type,
                status: 'new',
                reporter: {
                    id: authStore.user.uid,
                    email: authStore.user.email,
                    name: authStore.user.displayName || '',
                },
                createdAt: Timestamp.now(),
            });
        } catch (error) {
            console.error('Error reporting issue:', error);
            throw new Error('Failed to submit issue report.');
        }
    };

    return {
        createReport,
    };
}
