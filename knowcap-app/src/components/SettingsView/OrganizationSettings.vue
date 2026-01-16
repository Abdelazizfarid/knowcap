<template>
    <div>
        <div class="tw-pb-5 tw-border-b tw-border-border-secondary">
            <div class="tw-text-lg tw-font-semibold tw-text-text-primary">Organization</div>
            <div class="tw-text-sm tw-text-text-tertiary">Manage your organization settings.</div>
        </div>

        <div class="tw-py-6 tw-space-y-8">
            <div v-if="loading.organizations" class="tw-flex tw-justify-center tw-py-8">
                <div class="tw-animate-spin tw-rounded-full tw-h-8 tw-w-8 tw-border-b-2 tw-border-primary"></div>
            </div>

            <div v-else-if="ownedOrganizations.length === 0" class="tw-text-center tw-py-8 tw-text-text-tertiary">
                You are not an owner of any organization.
            </div>

            <div v-else v-for="org in ownedOrganizations" :key="org.id"
                class="tw-border tw-border-border-secondary tw-rounded-lg tw-p-6">
                <div class="tw-flex tw-justify-between tw-items-start">
                    <div>
                        <h3 class="tw-text-lg tw-font-medium tw-text-text-primary">{{ org.name }}</h3>
                        <p class="tw-text-sm tw-text-text-tertiary">{{ org.description || 'No description' }}</p>
                    </div>
                    <div
                        class="tw-px-2.5 tw-py-0.5 tw-rounded-full tw-text-xs tw-font-medium tw-bg-blue-50 tw-text-blue-700">
                        {{ (org.ownedBy === userId) ? 'Owner' : (org.role || 'Member') }}
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
import { onMounted, computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useOrganizationStore } from 'src/stores/organization';
import { useAuthStore } from 'src/stores/auth';

const organizationStore = useOrganizationStore();
const authStore = useAuthStore();
const { organizations, loading } = storeToRefs(organizationStore);
const { userId } = storeToRefs(authStore);

const ownedOrganizations = computed(() => {
    return organizations.value.filter(org => org.ownedBy === userId.value);
});

onMounted(() => {
    organizationStore.fetchOrganizations();
});
</script>