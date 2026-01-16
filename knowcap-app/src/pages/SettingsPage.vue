<template>
    <div class="tw-bg-background-primary tw-text-text-primary tw-h-screen tw-grid tw-grid-rows-[auto_1fr]">
        <header class="tw-py-8" v-if="!showPlans">
            <div class="tw-max-w-7xl tw-mx-auto tw-px-4 md:tw-px-8">
                <div class="tw-flex tw-justify-between tw-items-start tw-gap-5">
                    <div class="tw-flex tw-gap-4 tw-items-center">
                        <UIButton icon-left="arrow-left-icon" icon-only hierarchy="secondary" @click="$router.push('/')" />
                        <div class="tw-text-display-xs tw-font-semibold">Settings</div>
                    </div>
                </div>
            </div>
        </header>
        <main class="tw-py-6 tw-overflow-hidden">
            <div
                class="tw-max-w-7xl tw-mx-auto tw-px-4 md:tw-px-8 tw-flex tw-flex-col md:tw-flex-row tw-gap-8 md:tw-gap-16 tw-h-full">
                <SettingsSidebar :active-tab="activeTab" @tab-changed="handleTabChange" v-if="!showPlans"
                    class="tw-flex-shrink-0" />
                <section class="tw-flex-1 tw-overflow-y-auto" v-if="!showPlans">
                    <component :is="currentComponent" @save="handleSave" @upgrade-plan="showPlans = true" />
                </section>
                <section class="tw-flex-1 tw-overflow-y-auto" v-if="showPlans">
                    <SubscriptionPlans @close="showPlans = false" />
                </section>
            </div>
        </main>
    </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useRouteQuery } from '@vueuse/router';

import SettingsSidebar from 'src/components/SettingsView/SettingsSidebar.vue';
import PersonalInfoSettings from 'src/components/SettingsView/PersonalInfoSettings.vue';
import PasswordSettings from 'src/components/SettingsView/PasswordSettings.vue';
import OrganizationSettings from 'src/components/SettingsView/OrganizationSettings.vue';
import PlanSettings from 'src/components/SettingsView/PlanSettings.vue';
import IntegrationsSettings from 'src/components/SettingsView/IntegrationsSettings.vue';
import SubscriptionPlans from 'src/components/SettingsView/SubscriptionPlans.vue';
import UIButton from 'src/components/ui/UIButton.vue';

const path = useRouteQuery('path', 'personal-info');
const showPlans = ref(false);


const activeTab = ref(path.value);
watch(path, (newPath) => {
    activeTab.value = newPath;
});

const componentMap = {
    'personal-info': PersonalInfoSettings,
    'password': PasswordSettings,
    'organization': OrganizationSettings,
    'integrations': IntegrationsSettings,
    'plan': PlanSettings
};

const currentComponent = computed(() => {
    return componentMap[activeTab.value] || PersonalInfoSettings;
});

const handleTabChange = (tabId) => {
    activeTab.value = tabId;
    path.value = tabId;
};


</script>