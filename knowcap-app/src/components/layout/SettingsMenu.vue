<template>
    <div
        class="tw-absolute tw-z-10 tw-mt-2 tw-w-[140px] tw-bg-background-primary tw-rounded-md tw-shadow-lg tw-border tw-border-border-secondary-alt">
        <div class="tw-p-1">
            <div v-for="item in menuItems" :key="item.label" class="tw-p-1">
                <button @click="handleAction(item.action)"
                    class="tw-w-full tw-p-2 tw-rounded-md tw-flex tw-items-center tw-gap-3 tw-text-sm tw-font-semibold tw-transition-colors tw-text-text-secondary hover:tw-bg-background-secondary">
                    <div class="tw-flex tw-items-center tw-gap-2 tw-flex-1">
                        <Icon :name="getItemIcon(item)" size="16" />
                        <span>{{ getItemLabel(item) }}</span>
                    </div>
                    <div v-if="item.shortcut"
                        class="tw-border tw-border-border-secondary tw-rounded-md tw-px-1.5 tw-py-0.5">
                        <span class="tw-text-text-quaternary tw-text-xs tw-font-medium">{{ item.shortcut }}</span>
                    </div>
                </button>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import { storeToRefs } from 'pinia';
import Icon from 'src/components/icons/Icon.vue';
import { useThemeStore } from 'src/stores/theme';
import { useQuasar } from 'quasar';
import ReportIssueDialog from '../dialogs/ReportIssueDialog.vue';
const quasar = useQuasar()
const emit = defineEmits(['support', 'report-issue', 'toggle-mode', 'change-language', 'close']);

const themeStore = useThemeStore();
const { isDarkMode } = storeToRefs(themeStore);

const menuItems = ref([
    { label: 'Support', icon: 'help-circle-icon', action: 'support' },
    { label: 'Report issue', icon: 'annotation-alert-icon', action: 'report-issue' },
    { label: 'Mode', icon: 'theme', action: 'toggle-mode' },

]);

const getItemIcon = (item) => {
    if (item.action === 'toggle-mode') {
        return isDarkMode.value ? 'sun-icon' : 'moon01-icon';
    }
    return item.icon;
};

const getItemLabel = (item) => {
    if (item.action === 'toggle-mode') {
        return isDarkMode.value ? 'Light mode' : 'Dark mode';
    }
    return item.label;
};
const handleIssueReport = () => {
    quasar.dialog({ component: ReportIssueDialog })
}
const handleAction = (action) => {
    if (action === 'toggle-mode') themeStore.toggleTheme();
    if (action === 'report-issue') handleIssueReport();
    emit('close')
}
</script>