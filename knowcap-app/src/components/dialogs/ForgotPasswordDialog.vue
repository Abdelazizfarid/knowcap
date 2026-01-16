<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
        <div
            class="tw-w-full tw-max-w-md tw-bg-background-primary !tw-rounded-xl tw-shadow-lg tw-border tw-border-border-secondary">
            <div class="tw-p-6 sm:tw-p-8 tw-flex tw-flex-col tw-gap-6">

                <!-- Before sending -->
                <template v-if="!emailSent">
                    <!-- Header Section -->
                    <header class="tw-flex tw-flex-col tw-gap-2">
                        <h2 class="tw-text-lg tw-font-semibold tw-text-text-primary">Forgot Password?</h2>
                        <p class="tw-text-sm tw-text-text-tertiary">No worries, we'll send you reset instructions.</p>
                    </header>

                    <!-- Form Inputs Section -->
                    <div class="tw-flex tw-flex-col tw-gap-4">
                        <UIInput 
                            v-model="email" 
                            label="Email" 
                            placeholder="Enter your email" 
                            type="email"
                            class="tw-w-full" 
                            required 
                        />
                    </div>

                    <!-- Actions Section -->
                    <footer class="tw-flex tw-flex-col sm:tw-flex-row-reverse tw-gap-3 tw-mt-2">
                        <UIButton 
                            hierarchy="primary" 
                            @click="handleSendLink" 
                            class="tw-w-full sm:tw-w-auto"
                            :disabled="!isEmailValid || isLoading"
                        >
                            {{ isLoading ? 'Sending...' : 'Send Reset Link' }}
                        </UIButton>
                        <UIButton 
                            hierarchy="secondary" 
                            @click="onDialogHide" 
                            class="tw-w-full sm:tw-w-auto"
                            :disabled="isLoading"
                        >
                            Cancel
                        </UIButton>
                    </footer>
                </template>

                <!-- After sending -->
                <template v-else>
                    <!-- Header Section -->
                    <header class="tw-flex tw-flex-col tw-gap-2">
                        <h2 class="tw-text-lg tw-font-semibold tw-text-text-primary">Check your inbox</h2>
                        <p class="tw-text-sm tw-text-text-tertiary">
                            If an account with that email exists, we've sent a password reset link to 
                            <span class="tw-font-medium">{{ email }}</span>. 
                            Don't forget to check your spam or junk folder.
                        </p>
                    </header>

                    <!-- Actions Section -->
                    <footer class="tw-flex tw-flex-col sm:tw-flex-row-reverse tw-gap-3 tw-mt-2">
                        <UIButton 
                            hierarchy="primary" 
                            @click="onDialogHide" 
                            class="tw-w-full sm:tw-w-auto"
                        >
                            Done
                        </UIButton>
                        <UIButton 
                            hierarchy="secondary" 
                            @click="handleResend" 
                            class="tw-w-full sm:tw-w-auto"
                            :disabled="isLoading || resendCooldown > 0"
                        >
                            {{ resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Email' }}
                        </UIButton>
                    </footer>
                </template>

            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { useDialogPluginComponent, useQuasar } from 'quasar';
import { ref, computed, onUnmounted } from 'vue';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import { useAuthStore } from 'src/stores/auth';

const { dialogRef, onDialogHide } = useDialogPluginComponent();
const authStore = useAuthStore();
const quasar = useQuasar();

defineEmits([
    ...useDialogPluginComponent.emits
]);

const email = ref('');
const emailSent = ref(false);
const isLoading = ref(false);
const resendCooldown = ref(0);
let cooldownInterval = null;

// Improved email validation regex
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isEmailValid = computed(() => {
    return email.value && emailPattern.test(email.value.trim());
});

const sendResetEmail = async () => {
    if (!isEmailValid.value || isLoading.value) return;

    isLoading.value = true;
    try {
        await authStore.sendPasswordReset(email.value.trim());
        emailSent.value = true;
        startResendCooldown();
    } catch (error) {
        console.error('Failed to send reset link:', error);
        quasar.notify({
            type: 'negative',
            message: error.message || 'Failed to send password reset email.',
            icon: 'warning'
        });
    } finally {
        isLoading.value = false;
    }
};

const handleSendLink = async () => {
    await sendResetEmail();
};

const handleResend = async () => {
    if (resendCooldown.value > 0) return;
    await sendResetEmail();
};

const startResendCooldown = () => {
    resendCooldown.value = 60; // 60 seconds cooldown
    cooldownInterval = setInterval(() => {
        resendCooldown.value--;
        if (resendCooldown.value <= 0) {
            clearInterval(cooldownInterval);
            cooldownInterval = null;
        }
    }, 1000);
};

// Cleanup interval on unmount
onUnmounted(() => {
    if (cooldownInterval) {
        clearInterval(cooldownInterval);
    }
});
</script>
