import { ref, onMounted } from 'vue'
import { functions } from 'src/boot/firebase'
import { httpsCallable } from 'firebase/functions'
import { useAuthStore } from 'src/stores/auth'
import { storeToRefs } from 'pinia'
import { useQuasar } from 'quasar'

export function useOrganizations() {
    const organizations = ref([])
    const loading = ref(false)
    const error = ref(null)
    const { user } = storeToRefs(useAuthStore())
    const quasar = useQuasar()
    const getUserOrganizations = httpsCallable(functions, 'getUserOrganizations')

    const loadOrganizations = async () => {
        if (!user.value?.uid) return
        quasar.loading.show()
        loading.value = true
        error.value = null
        try {
            const result = await getUserOrganizations()
            const data = result.data
            if (data && data.organizations) {
                organizations.value = data.organizations.map(org => ({
                    ...org,
                    id: org.organizationId
                }));
            } else {
                organizations.value = []
            }
        } catch (err) {
            console.error('Error fetching organizations:', err)
            error.value = 'Failed to load organizations'
        } finally {
            loading.value = false
            quasar.loading.hide()
        }
    }

    onMounted(loadOrganizations)

    return {
        organizations,
        loading,
        error,
        loadOrganizations
    }
}
