<template>
  <div class="tw-p-3 tw-rounded-lg tw-bg-red-50 dark:tw-bg-red-900/10 tw-border tw-border-red-200 dark:tw-border-red-800/20 tw-flex tw-items-center tw-gap-3">
    <div class="tw-text-red-500">
      <svg xmlns="http://www.w3.org/2000/svg" class="tw-w-6 tw-h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </div>
    <div class="tw-flex-1">
      <p class="tw-font-medium tw-text-sm tw-text-red-800 dark:tw-text-red-200">Artifact generation failed</p>
      <p v-if="artifact.name" class="tw-text-xs tw-text-red-600 dark:tw-text-red-400">{{ artifact.name }}</p>
    </div>
    <button @click="$emit('dismiss', artifact.id)" class="tw-text-red-500 hover:tw-text-red-700 dark:hover:tw-text-red-300">
      <svg xmlns="http://www.w3.org/2000/svg" class="tw-w-5 tw-h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  </div>
</template>

<script setup>
defineProps({
  artifact: {
    type: Object,
    required: true
  }
});

defineEmits(['dismiss']);
</script>
