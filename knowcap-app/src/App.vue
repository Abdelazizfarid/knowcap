<template>
  <AlertContainer />
  <router-view />
</template>

<script setup>
import { useThemeStore } from './stores/theme';
import { onMounted } from 'vue';
import AlertContainer from './components/ui/AlertContainer.vue';
import { ref } from 'vue';
const isExtensionInstalled = ref(false);
const isLoading = ref(true);

const themeStore = useThemeStore();
onMounted(async () => {
  themeStore.initializeTheme();
  const extensionId = 'mdcodkbhabjcmbajfmapfiimlkeheche'; // Replace with your actual extension ID
  const resourceUrl = `chrome-extension://${extensionId}/installed.json`;
  try {
    const response = await fetch(resourceUrl);
    // If the fetch resolves and we get a 200 OK status, the resource exists.
    if (response.ok) {
      isExtensionInstalled.value = true;
    } else {
      isExtensionInstalled.value = false;
    }
  } catch (error) {
    // A failed fetch (e.g., network error) means the extension is not installed
    // or the resource is not accessible.
    console.log('Detection failed, assuming extension is not installed:', error);
    isExtensionInstalled.value = false;
  } finally {
    isLoading.value = false;
  }
});
</script>