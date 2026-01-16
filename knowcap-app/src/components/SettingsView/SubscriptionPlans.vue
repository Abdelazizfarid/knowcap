<template>
    <div class="tw-bg-background-primary tw-text-text-primary">
        <UIButton icon-only icon-left="arrow-left-icon" hierarchy="secondary" @click="$emit('close')" />
        <div class="tw-bg-background-primary ">
            <div class="tw-max-w-7xl tw-mx-auto tw-px-8 tw-flex tw-flex-col tw-items-center tw-gap-12">
                <div class="tw-max-w-3xl tw-text-center tw-space-y-6">
                    <div>
                        <p class="tw-text-brand-600 tw-font-semibold tw-text-md">Pricing</p>
                        <h2 class="tw-text-display-lg tw-font-semibold tw-text-text-primary tw-tracking-tight">Find the
                            Plan That’s Right for You</h2>
                    </div>
                    <div class="tw-text-xl tw-text-text-tertiary">
                        A transparent, flexible way to measure usage — powered by Knowcap Credits.
                    </div>
                </div>
                <!-- <div
                    class="tw-inline-flex tw-p-1.5 tw-bg-background-secondary-alt tw-border tw-border-border-secondary tw-rounded-xl">
                    <UIButton @click="billingCycle = 'monthly'"
                        :hierarchy="billingCycle === 'monthly' ? 'primary' : 'tertiary'" size="lg">
                        Monthly billing
                    </UIButton>
                    <UIButton @click="billingCycle = 'annual'"
                        :hierarchy="billingCycle === 'annual' ? 'primary' : 'tertiary'" size="lg">
                        Annual billing
                    </UIButton>
                </div> -->
            </div>
        </div>

        <!-- Pricing Tiers Section -->
        <section class="tw-pb-24 tw-mt-6">
            <div class="tw-max-w-7xl tw-mx-auto tw-px-8">
                <div class="tw-grid tw-grid-cols-1 lg:tw-grid-cols-4 tw-gap-8 tw-items-start">
                    <PricingTierCard v-for="plan in subscriptionPlans" :key="plan.name" :plan="plan" class="tw-h-full"
                        :selected="plan?.id === userPlan?.id" />
                </div>
            </div>
        </section>
    </div>
</template>

<script setup>
import { computed, onMounted } from 'vue';

import UIButton from 'src/components/ui/UIButton.vue';
import PricingTierCard from './PricingTierCard.vue';
import { useSubscription } from 'src/composables/useSubscription';
import { useAuthStore } from 'src/stores/auth';
import { useOrganizationStore } from 'src/stores/organization';
import { storeToRefs } from 'pinia'

const organizationStore = useOrganizationStore();
const { organizations } = storeToRefs(organizationStore);
const { subscriptionPlans, loadSubscriptionPlans } = useSubscription()
const { userProfile } = storeToRefs(useAuthStore())
const userPlan = computed(() => {
    return subscriptionPlans.value.find((plan) => plan.id === userProfile.value?.subscription?.planId)
})
onMounted(() => {
    loadSubscriptionPlans()
    if (organizations.value.length === 0) {
        organizationStore.fetchOrganizations();
    }
})
</script>