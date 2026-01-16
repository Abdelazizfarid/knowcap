<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
        <div
            class="tw-w-full tw-max-w-md tw-bg-background-primary !tw-rounded-xl tw-shadow-lg tw-border tw-border-border-secondary">
            <div class="tw-p-6 sm:tw-p-8 tw-flex tw-flex-col tw-gap-6">

                <!-- Header Section -->
                <header class="tw-flex tw-flex-col tw-gap-2">
                    <h2 class="tw-text-lg tw-font-semibold tw-text-text-primary">Set up your profile</h2>
                    <p class="tw-text-sm tw-text-text-tertiary">Enter your name as you'd like it to appear.</p>
                </header>

                <!-- Form Inputs Section -->
                <div class="tw-flex tw-flex-col sm:tw-flex-row tw-gap-4">
                    <!-- First Name Input: Utilizes your custom UIInput component -->
                    <UIInput v-model="firstName" label="First Name" placeholder="Enter first name" class="tw-w-full"
                        required />
                    <!-- Last Name Input: Utilizes your custom UIInput component -->
                    <UIInput v-model="lastName" label="Last Name" placeholder="Enter last name" class="tw-w-full"
                        required />
                </div>

                <!-- Actions Section -->
                <footer class="tw-flex tw-flex-col sm:tw-flex-row-reverse tw-gap-3 tw-mt-2">
                    <UIButton hierarchy="primary" @click="handleSave" class="tw-w-full sm:tw-w-auto"
                        :disabled="!firstName.trim() || !lastName.trim()">
                        Save
                    </UIButton>

                </footer>

            </div>
        </div>
    </q-dialog>
</template>

<script setup>

import { useDialogPluginComponent } from 'quasar'
import { ref } from 'vue';

import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import { useAuthStore } from 'src/stores/auth';
const { dialogRef, onDialogHide } = useDialogPluginComponent()
const authStore = useAuthStore()
defineEmits([

    ...useDialogPluginComponent.emits
])

const firstName = ref('');
const lastName = ref('');
const handleSave = () => {
    if (!firstName.value.trim() || !lastName.value.trim()) return
    authStore.updateUserProfile(firstName.value, lastName.value)
    onDialogHide()
}

</script>