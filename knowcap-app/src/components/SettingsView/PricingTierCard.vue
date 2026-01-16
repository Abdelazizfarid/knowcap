<template>
    <div
        class="tw-bg-background-primary tw-rounded-2xl tw-border tw-border-border-secondary-alt tw-shadow-lg tw-flex tw-flex-col tw-overflow-hidden tw-h-full">
        <!-- Header - Fixed height section -->
        <div class="tw-p-2">
            <div class="tw-bg-background-secondary tw-rounded-xl tw-p-4 tw-flex tw-flex-col tw-gap-8">
                <div class="tw-flex tw-flex-col tw-gap-4">
                    <div class="tw-flex tw-justify-between tw-items-start">
                        <h3 class="tw-text-text-tertiary tw-text-lg tw-font-semibold">{{ plan.name }}</h3>
                        <div v-if="plan.popular"
                            class="tw-bg-brand-50 tw-text-blue-600 tw-text-sm tw-font-medium tw-px-3 tw-py-1 tw-rounded-full tw-border tw-border-brand-200">
                            Popular</div>
                    </div>
                    <div class="tw-flex tw-items-end tw-gap-1">
                        <span class="tw-text-text-primary tw-text-5xl tw-font-semibold tw-tracking-tight">${{ plan.price
                            }}</span>
                        <span class="tw-text-text-tertiary tw-font-medium tw-pb-2">per month</span>
                    </div>
                    <p class="tw-text-text-tertiary tw-text-md">{{ plan.description }}</p>
                </div>
                <UIButton :hierarchy="plan.popular ? 'primary' : 'secondary'" size="xl" class="tw-w-full"
                    :disabled="selected" @click="changeSubscriptionPlan(plan.stripePriceId, ownedOrganization?.id)">
                    {{ selected ? 'Selected' : 'Select' }}
                </UIButton>
            </div>
        </div>

        <!-- Features Section - Always renders for consistent alignment -->
        <div class="tw-p-8 tw-pt-6 tw-flex-1 tw-flex tw-flex-col tw-gap-6">
            <div>
                <p class="tw-text-text-primary tw-font-semibold tw-text-md">FEATURES</p>
            </div>

            <!-- Show features list if available -->
            <ul v-if="plan.features && plan.features.length > 0" class="tw-space-y-4">
                <li class="tw-flex tw-items-start tw-gap-3" v-for="feature in plan.features" :key="feature">
                    <Icon name="check-icon" size="24" class="tw-text-brand-600 tw-flex-shrink-0" />
                    <span class="tw-text-text-tertiary tw-text-md">{{ feature }}</span>
                </li>
            </ul>

            <!-- Show placeholder when no features -->
            <div v-else class="tw-text-text-quaternary tw-text-md tw-italic">
                No additional features
            </div>
        </div>
    </div>
</template>

<script setup>
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import { useSubscription } from "src/composables/useSubscription"
import { storeToRefs } from 'pinia';
import { useOrganizationStore } from 'src/stores/organization';
import { computed } from 'vue';
const { changeSubscriptionPlan } = useSubscription()

const { organizations } = storeToRefs(useOrganizationStore())
const ownedOrganization = computed(() => {
    return organizations.value.find(org => org.userRole === 'owner');
});
defineProps({
    plan: {
        type: Object,
        required: true,
    },
    selected: {
        type: Boolean,
        required: true,
    },
});
</script>