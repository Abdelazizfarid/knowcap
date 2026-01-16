import { ref, computed, onUnmounted } from 'vue'
import { collection, query, onSnapshot, orderBy } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import { db } from 'src/boot/firebase'
import { storeToRefs } from 'pinia'
import { useAuthStore } from 'src/stores/auth'

const functions = getFunctions()

export function useBilling() {
    const billings = ref([])
    const loading = ref(false)
    const error = ref(null)
    const { user } = storeToRefs(useAuthStore())

    let unsubscribe = null

    const userBillings = computed(() => billings.value)

    const totalBillings = computed(() => userBillings.value.length)

    const getInvoicesAsZip = httpsCallable(functions, 'getInvoicesAsZip')

    const loadBillings = () => {
        if (!user.value?.uid) {
            console.warn("useBilling: No authenticated user found.")
            return
        }

        unsubscribeAll()

        loading.value = true
        error.value = null

        try {
            const billingsCollectionPath = `Users/${user.value.uid}/Billings`
            const q = query(
                collection(db, billingsCollectionPath),
                orderBy('created', 'desc')
            )

            unsubscribe = onSnapshot(q, (snapshot) => {
                billings.value = snapshot.docs.map(doc => ({
                    id: doc.id,
                    ...doc.data()
                }))
                loading.value = false
            }, (err) => {
                console.error('Error loading billings:', err)
                error.value = 'Failed to load billing history.'
                loading.value = false
            })

        } catch (err) {
            console.error('Error setting up billing subscription:', err)
            error.value = 'Failed to load billing history.'
            loading.value = false
        }
    }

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
        billings,
        loading,
        error,
        userBillings,
        totalBillings,
        loadBillings,
        unsubscribeAll,
        getInvoicesAsZip,
    }
}