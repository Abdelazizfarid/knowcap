<template>
    <div>
        <template v-if="ownedOrganization">
            <div class="tw-pb-5 tw-border-b tw-border-border-secondary">
                <div class="tw-text-lg tw-font-semibold tw-text-text-primary">Plan</div>
                <div class="tw-text-sm tw-text-text-tertiary">Manage billing for {{ ownedOrganization.name }}.</div>
            </div>
            <div class="tw-py-6 tw-space-y-6">
                <div class="tw-flex tw-flex-col lg:tw-flex-row tw-gap-6">
                    <div
                        class="tw-bg-background-primary tw-rounded-xl tw-border tw-border-border-secondary tw-shadow-xs tw-overflow-hidden tw-flex-1 tw-min-w-0 lg:tw-min-w-[424px]">
                        <div class="tw-p-6 tw-space-y-6">
                            <div class="tw-flex tw-flex-row tw-gap-8 tw-items-start tw-justify-start">
                                <div class="tw-pt-1 tw-flex tw-flex-col tw-gap-1 tw-flex-1">
                                    <div class="tw-flex tw-flex-row tw-gap-2 tw-items-center">
                                        <div class="tw-text-lg tw-font-semibold tw-text-text-primary">{{
                                            currentPlan?.name }}</div>
                                        <div
                                            class="tw-bg-background-primary tw-rounded tw-border tw-border-border-primary tw-px-2 tw-py-0.5 tw-shadow-xs">
                                            <div
                                                class="tw-text-sm tw-font-medium tw-text-text-secondary tw-text-center">
                                                Monthly</div>
                                        </div>
                                    </div>
                                </div>
                                <div class="tw-flex tw-flex-row tw-gap-0.5 tw-items-end" v-if="currentPlan?.price">
                                    <div class="tw-pb-2.5 tw-flex tw-flex-col tw-gap-2.5">
                                        <div
                                            class="tw-text-4xl tw-font-semibold tw-text-text-primary tw-leading-11 tw-tracking-tight">
                                            $</div>
                                    </div>
                                    <div
                                        class="tw-text-5xl tw-font-semibold tw-text-text-primary tw-leading-15 tw-tracking-tight">
                                        {{ currentPlan.price }}</div>
                                    <div class="tw-pb-1.5 tw-flex tw-flex-row">
                                        <div class="tw-text-base tw-font-medium tw-text-text-tertiary tw-leading-6">per
                                            month</div>
                                    </div>
                                </div>
                            </div>

                            <div class="tw-flex tw-flex-col tw-gap-3">
                                <div class="tw-text-sm tw-font-medium tw-text-text-primary">{{
                                    ownedOrganization.subscription?.credits / 1000 }} / {{ currentPlan?.credits / 1000
                                    }} credits left</div>
                                <div class="tw-flex tw-flex-row tw-gap-3 tw-items-center">
                                    <UIProgressbar :value="ownedOrganization.subscription?.credits"
                                        :max="currentPlan?.credits" />
                                </div>
                            </div>
                        </div>
                        <div class="tw-pb-4 tw-flex tw-flex-col tw-gap-4">
                            <div class="tw-h-px tw-bg-border-secondary"></div>
                            <div class="tw-px-6 tw-flex tw-flex-row tw-gap-4 tw-items-center tw-justify-between">
                                <div class="tw-flex tw-flex-row tw-gap-3 tw-items-center">
                                    <UIButton hierarchy="link" destructive icon-left="x-close-icon"
                                        @click="handleManagePlan" v-if="ownedOrganization.subscription?.priceId">
                                        Cancel Subscription</UIButton>
                                </div>
                                <div class="tw-flex tw-flex-row tw-gap-3 tw-items-center tw-justify-end tw-flex-1">
                                    <UIButton hierarchy="link" icon-right="arrow-up-right-icon"
                                        @click="handleUpgradePlan">
                                        Upgrade Plan</UIButton>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <BillingHistory @download-all="handleDownloadAll" @download-invoice="handleDownloadInvoice" />
            </div>
        </template>
        <!-- No Access Message -->
        <template v-else>
            <div class="tw-text-center tw-py-12">
                <h4 class="tw-text-text-primary tw-font-medium tw-text-lg tw-mb-2">No Access</h4>
                <p class="tw-text-text-tertiary tw-text-sm">You do not own any organizations. You can only manage
                    billing for organizations you own.</p>
            </div>
        </template>
    </div>
</template>

<script setup>
import { computed, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { useOrganizationStore } from 'src/stores/organization';
import { useSubscription } from 'src/composables/useSubscription';
import BillingHistory from './BillingHistory.vue';
import UIProgressbar from '../ui/UIProgressbar.vue';
import UIButton from '../ui/UIButton.vue';

const emit = defineEmits(['upgrade-plan', 'download-all', 'download-invoice']);

const organizationStore = useOrganizationStore();
const { organizations } = storeToRefs(organizationStore);
const { loadSubscriptionPlans, subscriptionPlans, managePlan } = useSubscription();

// Find the first organization owned by the user.
const ownedOrganization = computed(() => {
    return organizations.value.find(org => org.userRole === 'owner');
});

const currentPlan = computed(() => {
    const planId = ownedOrganization.value?.subscription?.planId;
    if (!planId) return null;
    return subscriptionPlans.value.find(plan => plan.id === planId);
});

const handleUpgradePlan = () => {
    // We only allow upgrading the plan for the owned organization
    if (ownedOrganization.value) {
        emit('upgrade-plan');
    }
};

const handleManagePlan = () => {
    if (ownedOrganization.value) {
        managePlan(ownedOrganization.value.id);
    }
};

const handleDownloadAll = () => {
    emit('download-all');
};

const handleDownloadInvoice = (invoiceId) => {
    emit('download-invoice', invoiceId);
};

onMounted(() => {
    loadSubscriptionPlans();
    // Ensure organizations are fetched if not already present
    if (organizations.value.length === 0) {
        organizationStore.fetchOrganizations();
    }
});
</script>
