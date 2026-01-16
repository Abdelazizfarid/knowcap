<template>
    <div>
        <div class="tw-pb-5 tw-border-b tw-border-border-secondary">
            <div class="tw-text-lg tw-font-semibold tw-text-text-primary">Password</div>
            <div class="tw-text-sm tw-text-text-tertiary">
                {{ isPasswordUser ? 'Please enter your current password to change your password.' : `Manage your sign-in
                method.` }}
            </div>
        </div>

        <template v-if="isPasswordUser">
            <div class="tw-py-6 tw-space-y-5">
                <UIInput v-model="passwordData.currentPassword" label="Current password" type="password" required />
                <UIInput v-model="passwordData.newPassword" label="New password" type="password" required
                    hint="Your new password must be more than 8 characters." />
                <UIInput v-model="passwordData.confirmPassword" label="Confirm new password" type="password" required />
            </div>

            <div class="tw-pt-5 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton hierarchy="secondary" size="md" @click="handleCancel">Cancel</UIButton>
                <UIButton hierarchy="primary" size="md" @click="handleSave" :loading="isSaving">Update password
                </UIButton>
            </div>
        </template>

        <template v-else>
            <div class="tw-py-6">
                <div class="tw-p-4 tw-bg-background-secondary tw-rounded-lg tw-flex tw-items-center tw-gap-4">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <g clip-path="url(#clip0_399_23070)">
                            <path
                                d="M23.7663 12.2763C23.7663 11.4605 23.7001 10.6404 23.559 9.83789H12.2402V14.4589H18.722C18.453 15.9492 17.5888 17.2676 16.3233 18.1054V21.1037H20.1903C22.4611 19.0137 23.7663 15.9272 23.7663 12.2763Z"
                                fill="#4285F4" />
                            <path
                                d="M12.2401 24.0008C15.4766 24.0008 18.2059 22.9382 20.1945 21.1039L16.3276 18.1055C15.2517 18.8375 13.8627 19.252 12.2445 19.252C9.11388 19.252 6.45946 17.1399 5.50705 14.3003H1.5166V17.3912C3.55371 21.4434 7.7029 24.0008 12.2401 24.0008Z"
                                fill="#34A853" />
                            <path
                                d="M5.50277 14.3002C5.00011 12.8099 5.00011 11.196 5.50277 9.70569V6.61475H1.51674C-0.185266 10.0055 -0.185266 14.0004 1.51674 17.3912L5.50277 14.3002Z"
                                fill="#FBBC04" />
                            <path
                                d="M12.2401 4.74966C13.9509 4.7232 15.6044 5.36697 16.8434 6.54867L20.2695 3.12262C18.1001 1.0855 15.2208 -0.034466 12.2401 0.000808666C7.7029 0.000808666 3.55371 2.55822 1.5166 6.61481L5.50264 9.70575C6.45064 6.86173 9.10947 4.74966 12.2401 4.74966Z"
                                fill="#EA4335" />
                        </g>
                        <defs>
                            <clipPath id="clip0_399_23070">
                                <rect width="24" height="24" fill="white" />
                            </clipPath>
                        </defs>
                    </svg>
                    <div class="tw-text-sm tw-text-text-secondary">
                        You've connected your account with Google. To change your password, you'll need to do so through
                        your Google account settings.
                    </div>
                </div>
            </div>
        </template>

    </div>
</template>

<script setup>
import { ref } from 'vue';
import { useQuasar } from 'quasar';
import { storeToRefs } from 'pinia';
import { useAuthStore } from 'src/stores/auth';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';

const authStore = useAuthStore();
const quasar = useQuasar();

const { isPasswordUser } = storeToRefs(authStore);

const isSaving = ref(false);
const passwordData = ref({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
});

// ... handleCancel and handleSave functions remain exactly the same
const handleCancel = () => {
    passwordData.value = {
        currentPassword: '',
        newPassword: '',
        confirmPassword: ''
    };
};

const handleSave = async () => {
    const { currentPassword, newPassword, confirmPassword } = passwordData.value;

    if (!currentPassword || !newPassword || !confirmPassword) {
        quasar.notify({ type: 'negative', message: 'Please fill in all password fields.' });
        return;
    }
    if (newPassword.length < 8) {
        quasar.notify({ type: 'negative', message: 'Your new password must be at least 8 characters long.' });
        return;
    }
    if (newPassword !== confirmPassword) {
        quasar.notify({ type: 'negative', message: 'New passwords do not match.' });
        return;
    }

    isSaving.value = true;
    try {
        await authStore.changePassword(currentPassword, newPassword);
        quasar.notify({
            type: 'positive',
            message: 'Your password has been updated successfully!',
            icon: 'check_circle'
        });
        handleCancel();

    } catch (error) {
        quasar.notify({
            type: 'negative',
            message: error.message || 'An unknown error occurred.',
            icon: 'error'
        });
    } finally {
        isSaving.value = false;
    }
};
</script>