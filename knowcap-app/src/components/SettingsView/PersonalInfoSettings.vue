<template>
    <div>
        <div class="tw-pb-5 tw-border-b tw-border-border-secondary">
            <div class="tw-text-lg tw-font-semibold tw-text-text-primary">Personal info</div>
            <div class="tw-text-sm tw-text-text-tertiary">Update your photo and personal details here.</div>
        </div>

        <div class="tw-py-6 tw-space-y-5">
            <div class="tw-grid tw-grid-cols-2 tw-gap-6">
                <UIInput v-model="formData.firstName" label="First name" required />
                <UIInput v-model="formData.lastName" label="Last name" required />
            </div>
            <UIInput v-model="formData.email" label="Email address" icon-left="mail01-icon" disabled />
        </div>

        <div class="tw-pt-5 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
            <UIButton hierarchy="primary" size="md" @click="handleSave" :loading="isSaving" :disabled="!isChanged">Save
            </UIButton>
        </div>
    </div>
</template>

<script setup>
import { ref, watch, computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import { useAuthStore } from 'src/stores/auth';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';

const authStore = useAuthStore();
const quasar = useQuasar();

// Use storeToRefs to get reactive references to the store's state
const { userProfile, userEmail } = storeToRefs(authStore);

// formData will hold the local, editable state of the form
const formData = ref({
    firstName: '',
    lastName: '',
    email: ''
});

const isSaving = ref(false);

// Function to set form data from the store
const setFormData = () => {
    if (userProfile.value) {
        formData.value.firstName = userProfile.value.firstName || '';
        formData.value.lastName = userProfile.value.lastName || '';
    }
    formData.value.email = userEmail.value || '';
};

// Watch for changes in the store's profile data and update the form
watch([userProfile, userEmail], setFormData, { immediate: true, deep: true });

// Computed property to check if the form data has changed from the original
const isChanged = computed(() => {
    if (!userProfile.value) return false;
    return formData.value.firstName !== userProfile.value.firstName ||
        formData.value.lastName !== userProfile.value.lastName;
});

const handleSave = async () => {
    if (!isChanged.value) return;

    isSaving.value = true;
    try {
        await authStore.updateUserInfo({
            firstName: formData.value.firstName,
            lastName: formData.value.lastName
        });
        quasar.notify({
            type: 'positive',
            message: 'Personal info updated successfully!',
            icon: 'check_circle'
        });
    } catch (error) {
        console.error("Failed to update user info:", error);
        quasar.notify({
            type: 'negative',
            message: error.message || 'An error occurred while saving.',
            icon: 'error'
        });
    } finally {
        isSaving.value = false;
    }
};


</script>