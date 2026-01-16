<script setup>
import { computed } from 'vue';
import { useQuasar } from 'quasar';
import Icon from './icons/Icon.vue';
import { useExtension } from 'src/composables/useExtension';

const $q = useQuasar();
const { 
    extensionInstalled, 
    extensionChecked, 
    extensionDismissed, 
    isLocalDevelopment,
    isIncognito,
    dismissExtensionBanner, 
    EXTENSION_URL 
} = useExtension();

const shouldShow = computed(() => {
    console.log('[Banner] Computing shouldShow...', {
        isLocalDevelopment,
        isIncognito: isIncognito.value,
        extensionChecked: extensionChecked.value,
        extensionInstalled: extensionInstalled.value,
        extensionDismissed: extensionDismissed.value,
        isMobile: $q.platform.is.mobile
    });
    
    // Don't show on localhost since extension detection doesn't work there
    if (isLocalDevelopment) {
        console.log('[Banner] Hidden: localhost');
        return false;
    }
    
    // Don't show in incognito/private browsing mode
    if (isIncognito.value) {
        console.log('[Banner] Hidden: incognito mode');
        return false;
    }
    
    const result = extensionChecked.value && 
           !extensionInstalled.value && 
           !extensionDismissed.value && 
           !$q.platform.is.mobile;
    
    console.log('[Banner] shouldShow result:', result);
    return result;
});

function navigateToExtension() {
    window.open(EXTENSION_URL, '_blank');
}
</script>

<template>
    <div v-if="shouldShow" 
        class="tw-w-full tw-bg-utility-blue-50 tw-border-b tw-border-utility-blue-200 tw-py-2 tw-px-4 tw-flex tw-items-center tw-justify-center tw-gap-3">
        <div class="tw-flex tw-items-center tw-gap-2 tw-cursor-pointer" @click="navigateToExtension">
            <Icon name="puzzle-piece01-icon" size="18" color="utility-blue-dark-600"/>
            <span class="tw-text-[var(--component-colors-utility-blue-dark-utility-blue-dark-600)] tw-text-sm tw-font-medium">
                Get the Knowcap browser extension for a better experience
            </span>
            <span class="tw-text-[var(--component-colors-utility-blue-dark-utility-blue-dark-600)] tw-text-sm tw-font-semibold tw-underline hover:tw-no-underline">
                Install now
            </span>
        </div>
        <button 
            @click.stop="dismissExtensionBanner" 
            class="tw-ml-auto tw-p-1 tw-rounded hover:tw-bg-utility-blue-100 tw-transition-colors"
            aria-label="Dismiss"
        >
            <Icon name="x-close-icon" size="16" color="utility-blue-dark-600"/>
        </button>
    </div>
</template>

