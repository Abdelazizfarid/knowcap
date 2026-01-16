<template>
    <q-page>
        <div
            class="tw-flex tw-flex-col tw-items-center tw-justify-center tw-bg-background-primary tw-p-8 tw-min-h-screen">
            <div class="tw-w-full tw-max-w-sm">
                <div class="tw-flex tw-flex-col tw-gap-6 tw-items-start tw-mb-8">
                    <div class="tw-bg-gray-900 tw-p-1.5 tw-rounded-[15px]">
                        <img src="/logos/logo.jpg" alt="Company Logo"
                            class="tw-rounded-[11px] tw-w-[56px] tw-h-[56px]" />
                    </div>
                    <div class="tw-flex tw-flex-col tw-gap-3">
                        <div class="tw-text-display-sm tw-font-semibold tw-text-text-primary">Log in to your account
                        </div>
                        <div class="tw-text-text-tertiary tw-text-md">Welcome back! Please enter your details.</div>
                    </div>
                </div>

                <div class="tw-flex tw-flex-col tw-gap-6">
                    <div class="tw-flex tw-flex-col tw-gap-4">
                        <UIInput v-model="email" placeholder="Enter your email" type="email"
                            :disabled="authStore.loading" />
                        <UIInput v-model="password" placeholder="Enter your password" type="password"
                            :disabled="authStore.loading" />
                        <div class="tw-flex tw-justify-end">
                            <UIButton hierarchy="link" size="sm" @click="handleForgotPassword"
                                :disabled="authStore.loading">
                                Forgot password?
                            </UIButton>
                        </div>

                        <div v-if="authStore.error"
                            class="tw-text-red-500 tw-text-sm tw-bg-red-50 tw-border tw-border-red-200 tw-rounded-md tw-p-3">
                            {{ authStore.error }}
                        </div>

                        <UIButton hierarchy="primary" size="lg" class="tw-w-full" @click="handleLogin"
                            :disabled="authStore.loading">
                            <span v-if="authStore.loading">Signing in...</span>
                            <span v-else>Continue with email</span>
                        </UIButton>
                    </div>

                    <div class="tw-flex tw-items-center tw-gap-2">
                        <div class="tw-flex-1 tw-h-px tw-bg-border-secondary"></div>
                        <span class="tw-text-text-tertiary tw-text-sm tw-font-medium">OR</span>
                        <div class="tw-flex-1 tw-h-px tw-bg-border-secondary"></div>
                    </div>

                    <div class="tw-flex tw-flex-col tw-gap-3">
                        <SocialLoginButton provider="google" :disabled="authStore.loading"
                            @click="handleGoogleSignin" />
                    </div>
                </div>

                <div class="tw-mt-8 tw-text-center">
                    <span class="tw-text-text-tertiary tw-text-sm">Don't have an account? </span>
                    <UIButton hierarchy="link" size="sm" @click="router.push('/auth/register')">Sign up</UIButton>
                </div>
            </div>

            <div class="tw-absolute tw-bottom-8">
                <p class="tw-text-text-tertiary tw-text-sm">© Knowcap 2025</p>
            </div>
        </div>
    </q-page>
</template>

<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from 'src/stores/auth';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import SocialLoginButton from 'src/components/ui/SocialLoginButton.vue';
import { useQuasar } from 'quasar';
import ForgotPasswordDialog from 'src/components/dialogs/ForgotPasswordDialog.vue';

const router = useRouter();
const authStore = useAuthStore();

const email = ref('');
const password = ref('');
const quasar = useQuasar()

const handleForgotPassword = () => {
    quasar.dialog({
        component: ForgotPasswordDialog
    });
};

const handleLogin = async () => {
    if (!email.value || !password.value) {
        return;
    }
    try {
        quasar.loading.show()
        authStore.clearError();

        const result = await authStore.login(email.value, password.value);

        if (result.success) {
            const redirectTo = router.currentRoute.value.query.redirect || '/';
            router.push(redirectTo);
        }
    } catch (error) {
        console.error('Login error:', error);
        quasar.notify({
            type: 'negative',
            message: 'Failed to log in',
            icon: 'error',
            timeout: 5000
        });
    } finally {
        quasar.loading.hide()
    }
};

const handleGoogleSignin = async () => {
    try {
        quasar.loading.show()
        await authStore.signInWithGoogle();
        const redirectTo = router.currentRoute.value.query.redirect || '/';
        router.push(redirectTo);
    } catch (error) {
        console.error('Google sign-in error:', error);
        quasar.notify({
            type: 'negative',
            message: 'Failed to sign in with Google',
            icon: 'error',
            timeout: 5000
        });
    } finally {
        quasar.loading.hide()
    }
};
</script>