<template>
  <q-layout view="lHh Lpr lFf" class="flex-layout">

    <q-header>
      <ExtensionBanner />
      <TopBar v-if="$route.name !== 'meeting-view' && $route.name !== 'recording-view'"
        :style="$q.platform.is.capacitor ? { paddingTop: insets?.top + 'px' } : {}" />
      <AddSourceDialog />
    </q-header>

    <q-page-container class="flex-content tw-bg-background-secondary">
      <router-view />
    </q-page-container>

  </q-layout>
</template>

<style scoped>
.flex-layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
  /* This is fine to keep */
  overflow: hidden;
}

.flex-content {
  flex: 1;
  /* This is the key part */
  overflow: auto;
}
</style>

<script setup>
import AddSourceDialog from 'src/components/dialogs/addSourceDialog.vue';
import TopBar from 'src/components/TopBar.vue';
import ExtensionBanner from 'src/components/ExtensionBanner.vue';
import { SafeArea } from 'capacitor-plugin-safe-area';
import { ref, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useExtension } from 'src/composables/useExtension';

const route = useRoute();
const { initializeExtensionCheck, resetDismissedState } = useExtension();

// Your original script setup is correct and should be kept
const insets = ref(null);
SafeArea.getSafeAreaInsets().then((_insets) => {
  insets.value = _insets.insets;
});

onMounted(() => {
  initializeExtensionCheck();
});

// Reset dismissed state on route change so banner appears again on navigation
watch(() => route.fullPath, () => {
  resetDismissedState();
});
</script>