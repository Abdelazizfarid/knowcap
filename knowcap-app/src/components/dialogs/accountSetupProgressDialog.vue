<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
        <div class="tw-bg-background-primary tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-max-w-md"
            @click.stop>
            <div class="tw-p-8 tw-text-center tw-space-y-6">
                <div class="tw-relative tw-mx-auto tw-w-20 tw-h-20">
                    <div class="tw-absolute tw-inset-0 tw-border-4 tw-border-brand-200 tw-rounded-full tw-animate-spin">
                        <div
                            class="tw-absolute tw-top-0 tw-left-1/2 tw-transform tw--translate-x-1/2 tw--translate-y-1/2 tw-w-2 tw-h-2 tw-bg-brand-600 tw-rounded-full">
                        </div>
                    </div>

                    <div
                        class="tw-absolute tw-inset-2 tw-bg-gradient-to-br tw-from-brand-500 tw-to-brand-600 tw-rounded-full tw-flex tw-items-center tw-justify-center tw-animate-pulse">
                        <Icon name="user-plus01-icon" size="24" class="tw-text-white" />
                    </div>

                    <div
                        class="tw-absolute tw--top-2 tw--right-2 tw-w-2 tw-h-2 tw-bg-brand-400 tw-rounded-full tw-animate-bounce tw-animation-delay-100">
                    </div>
                    <div
                        class="tw-absolute tw--bottom-2 tw--left-2 tw-w-2 tw-h-2 tw-bg-brand-400 tw-rounded-full tw-animate-bounce tw-animation-delay-200">
                    </div>
                    <div
                        class="tw-absolute tw--top-2 tw--left-2 tw-w-1.5 tw-h-1.5 tw-bg-brand-300 tw-rounded-full tw-animate-bounce tw-animation-delay-300">
                    </div>
                </div>

                <div class="tw-space-y-2">
                    <h3 class="tw-text-text-primary tw-font-semibold tw-text-lg">Setting up your account</h3>
                    <p class="tw-text-text-tertiary tw-text-sm">
                        Please wait while we prepare everything for you...
                    </p>
                </div>

                <div class="tw-space-y-3">
                    <div v-for="(step, index) in setupSteps" :key="index"
                        class="tw-flex tw-items-center tw-gap-3 tw-text-sm tw-transition-all tw-duration-500"
                        :class="currentStep >= index ? 'tw-opacity-100' : 'tw-opacity-40'">
                        <div class="tw-flex-shrink-0 tw-w-5 tw-h-5 tw-rounded-full tw-flex tw-items-center tw-justify-center tw-transition-all tw-duration-500"
                            :class="currentStep > index
                                ? 'tw-bg-success-500'
                                : currentStep === index
                                    ? 'tw-bg-brand-500 tw-animate-pulse'
                                    : 'tw-bg-background-tertiary tw-border tw-border-border-secondary'">
                            <Icon v-if="currentStep > index" name="check-icon" size="12" class="tw-text-white" />
                            <div v-else-if="currentStep === index"
                                class="tw-w-2 tw-h-2 tw-bg-white tw-rounded-full tw-animate-ping"></div>
                        </div>

                        <span :class="currentStep >= index ? 'tw-text-text-secondary' : 'tw-text-text-tertiary'">
                            {{ step }}
                        </span>
                    </div>
                </div>

                <div class="tw-w-full tw-bg-background-secondary tw-rounded-full tw-h-2 tw-overflow-hidden">
                    <div class="tw-h-full tw-bg-gradient-to-r tw-from-brand-500 tw-to-brand-600 tw-transition-all tw-duration-1000 tw-ease-out"
                        :style="{ width: `${progressPercentage}%` }">
                        <div
                            class="tw-h-full tw-w-full tw-bg-gradient-to-r tw-from-transparent tw-via-white/20 tw-to-transparent tw-animate-pulse">
                        </div>
                    </div>
                </div>

                <div class="tw-text-brand-600 tw-font-medium tw-text-sm tw-tabular-nums">
                    {{ Math.round(progressPercentage) }}%
                </div>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import Icon from 'src/components/icons/Icon.vue';
import { useDialogPluginComponent } from 'quasar';

const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();

defineEmits([
    ...useDialogPluginComponent.emits
]);

defineExpose({
    closeDialog: () => {
        onDialogOK();
    }
});

const currentStep = ref(0);
const progressPercentage = ref(0);
let progressInterval;
let stepInterval;

const setupSteps = [
    'Creating your profile',
    'Setting up workspace',
    'Configuring preferences',
    'Finalizing setup'
];

const totalSteps = setupSteps.length;

// Computed progress based on current step
const baseProgress = computed(() => {
    return (currentStep.value / totalSteps) * 100;
});

onMounted(() => {
    // Animate progress bar smoothly
    progressInterval = setInterval(() => {
        const targetProgress = baseProgress.value + (Math.random() * 15); // Add some randomness
        const maxProgress = Math.min(targetProgress, ((currentStep.value + 1) / totalSteps) * 100);

        if (progressPercentage.value < maxProgress) {
            progressPercentage.value = Math.min(progressPercentage.value + 2, maxProgress);
        }
    }, 100);

    // Advance steps automatically
    stepInterval = setInterval(() => {
        if (currentStep.value < totalSteps - 1) {
            currentStep.value++;
        }
    }, 2000);
});

onUnmounted(() => {
    if (progressInterval) {
        clearInterval(progressInterval);
    }
    if (stepInterval) {
        clearInterval(stepInterval);
    }
});
</script>

<style scoped>
/* Custom animation delays */
.tw-animation-delay-100 {
    animation-delay: 0.1s;
}

.tw-animation-delay-200 {
    animation-delay: 0.2s;
}

.tw-animation-delay-300 {
    animation-delay: 0.3s;
}

/* Custom keyframes for more complex animations */
@keyframes float {

    0%,
    100% {
        transform: translateY(0px);
    }

    50% {
        transform: translateY(-10px);
    }
}

.tw-animate-float {
    animation: float 3s ease-in-out infinite;
}
</style>