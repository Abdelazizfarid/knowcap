<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
        <div class="tw-bg-background-primary !tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-max-w-xl"
            @click.stop>
            <div class="tw-p-4 tw-flex tw-items-start tw-gap-4">
                <div
                    class="tw-bg-background-primary tw-rounded-lg tw-border tw-border-border-primary tw-w-12 tw-h-12 tw-flex tw-items-center tw-justify-center tw-shadow-xs tw-flex-shrink-0">
                    <Icon name="annotation-alert-icon" size="24" class="tw-text-text-secondary" />
                </div>
                <div class="tw-flex-1">
                    <div class="tw-text-text-primary tw-font-semibold tw-text-md">Report an Issue</div>
                    <div class="tw-text-text-tertiary tw-text-sm">Help us improve by describing the issue you
                        encountered.</div>
                </div>
                <UIButton v-close-popup hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" />
            </div>
            <div class="tw-px-6 tw-py-5 tw-space-y-5">
                <UIInput v-model="title" label="Issue Title" required placeholder="e.g., Unable to upload files" />
                <UIDropdown v-model="type" :options="issueTypes" label="Issue Type" required />
                <UIInput v-model="description" label="Description" textarea required
                    placeholder="Please provide as much detail as possible..." />
            </div>
            <div class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton v-close-popup hierarchy="secondary" size="md">Cancel</UIButton>
                <UIButton hierarchy="primary" size="md" @click="handleSubmit"
                    :disabled="!title.trim() || !description.trim() || !type">
                    Submit Report
                </UIButton>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { ref } from 'vue';
import { useDialogPluginComponent, useQuasar } from 'quasar';
import { useReports } from 'src/composables/useReports';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import UIDropdown from 'src/components/ui/UIDropdown.vue';
import Icon from 'src/components/icons/Icon.vue';

const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
const quasar = useQuasar();
const { createReport } = useReports();

defineEmits([...useDialogPluginComponent.emits]);

const title = ref('');
const description = ref('');
const type = ref(null);

const issueTypes = [
    { id: 'bug', name: 'Bug' },
    { id: 'feature_request', name: 'Feature Request' },
    { id: 'feedback', name: 'Feedback' },
    { id: 'other', name: 'Other' },
];

const handleSubmit = async () => {
    try {
        quasar.loading.show();
        await createReport(title.value, description.value, type.value);
        quasar.notify({
            type: 'positive',
            message: 'Thank you! Your issue report has been submitted.',
            position: 'top',
        });
        onDialogOK();
    } catch (error) {
        console.error('Failed to submit issue report:', error);
        quasar.notify({
            type: 'negative',
            message: 'Failed to submit the report. Please try again.',
            position: 'top',
        });
    } finally {
        quasar.loading.hide();
    }
};
</script>
