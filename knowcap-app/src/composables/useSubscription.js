import { ref, onUnmounted } from 'vue'
import { onSnapshot, collection, query, orderBy, where } from 'firebase/firestore'
import { db, functions } from 'src/boot/firebase'
import { httpsCallable } from 'firebase/functions'
import { useQuasar } from 'quasar'

export function useSubscription() {
    const subscriptionPlans = ref([])

    const loading = ref(false)
    const error = ref(null)
    const quasar = useQuasar()
    let unsubscribePlans = null

    const loadSubscriptionPlans = () => {




        loading.value = true
        error.value = null

        try {

            const plansRef = collection(db, 'Plans')
            const plansQuery = query(plansRef, orderBy('sortOrder'), where('active', '==', true))
            unsubscribePlans = onSnapshot(plansQuery, (snapshot) => {
                const plansList = []
                snapshot.forEach((doc) => {
                    const planData = doc.data()

                    plansList.push({
                        id: doc.id,
                        credits: planData.credits,
                        description: planData.description,
                        name: planData.name,
                        price: planData.price,
                        features: planData.features,
                        stripePriceId: planData.stripePriceId,
                        stripeProductId: planData.stripeProductId,
                        limits: planData.limits
                    })

                })

                subscriptionPlans.value = plansList
                loading.value = false
            }, (err) => {
                console.error('Error loading plans:', err)
                loading.value = false
                error.value = 'Failed to load plans'
            })

        } catch (err) {
            console.error('Error setting up project details subscription:', err)
            loading.value = false
            error.value = 'Failed to fetch subscription plans'
        }
    }
    const getBaseUrl = () => {
        let url = process.env.APP_URL || 'https://app.knowcap.ai';
        // Remove trailing slash if exists
        if (url.endsWith('/')) {
            url = url.slice(0, -1);
        }
        return url;
    }

    const changeSubscriptionPlan = async (priceId, organizationId) => {
        try {
            quasar.loading.show()
            const changeSubscriptionFn = httpsCallable(functions, 'createCheckoutSession')
            const result = await changeSubscriptionFn({
                priceId,
                organizationId,
                returnUrl: getBaseUrl() + '/settings?path=plan'
            })
            window.open(result.data.url, '_blank')
        } catch (err) {
            console.error('Error changing subscription plan:', err)
            quasar.notify({
                type: 'negative',
                message: err.message || 'Failed to initiate checkout session'
            })
            throw err
        } finally {
            quasar.loading.hide()
        }

    }
    const managePlan = async (organizationId) => {
        try {
            quasar.loading.show()
            const createPortalSessionFn = httpsCallable(functions, 'createPortalSession')
            const result = await createPortalSessionFn({
                organizationId,
                returnUrl: getBaseUrl() + '/settings?path=plan'
            })
            window.open(result.data.url, '_blank')
        } catch (err) {
            console.error('Error opening billing portal:', err)
            quasar.notify({
                type: 'negative',
                message: err.message || 'Failed to open billing portal'
            })
            throw err
        } finally {
            quasar.loading.hide()
        }
    }

    const cleanup = () => {
        if (unsubscribePlans) {
            unsubscribePlans()
            unsubscribePlans = null
        }

    }

    const retryLoading = () => {
        cleanup()
        loadSubscriptionPlans()
    }

    // Auto cleanup on component unmount
    onUnmounted(() => {
        cleanup()
    })

    return {
        subscriptionPlans,
        loadSubscriptionPlans,
        retryLoading,
        cleanup,
        changeSubscriptionPlan,
        managePlan
    }
}