<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
        <div
            class="tw-w-full tw-max-w-md tw-bg-background-primary !tw-rounded-xl tw-shadow-lg tw-border tw-border-border-secondary">
            <div class="tw-p-6 sm:tw-p-8 tw-flex tw-flex-col tw-gap-6">

                <!-- Header Section -->
                <header class="tw-flex tw-flex-col tw-gap-2">
                    <h2 class="tw-text-lg tw-font-semibold tw-text-text-primary">{{ title ? 'Edit Project' : `Create a
                        new project` }}</h2>
                    <p class="tw-text-sm tw-text-text-tertiary">Please enter a title for your new project.</p>
                </header>

                <!-- Form Inputs Section -->
                <div class="tw-flex tw-flex-col tw-gap-4">
                    <!-- Project Title Input: Utilizes your custom UIInput component -->
                    <UIInput v-model="projectTitle" label="Project Title" placeholder="Enter project title"
                        class="tw-w-full" required />
                </div>

                <!-- Actions Section -->
                <footer class="tw-flex tw-flex-col sm:tw-flex-row-reverse tw-gap-3 tw-mt-2">
                    <!-- Create Button: Utilizes your custom UIButton component -->
                    <UIButton hierarchy="primary" @click="handleCreate" class="tw-w-full sm:tw-w-auto"
                        :disabled="!projectTitle.trim()">
                        {{ title ? 'Edit Project' : 'Create Project' }}
                    </UIButton>
                    <!-- Cancel Button: Utilizes your custom UIButton component -->
                    <UIButton hierarchy="secondary" @click="onDialogHide" class="tw-w-full sm:tw-w-auto">
                        Cancel
                    </UIButton>
                </footer>

            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { useDialogPluginComponent } from 'quasar';
import { ref } from 'vue';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
const props = defineProps({
    title: {
        type: String,
        required: false,
        default: ''
    }
})
const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();

defineEmits([
    ...useDialogPluginComponent.emits
]);

const projectTitle = ref(props.title);


const handleCreate = () => {
    if (!projectTitle.value.trim()) return;
    onDialogOK(projectTitle.value);
};
</script>