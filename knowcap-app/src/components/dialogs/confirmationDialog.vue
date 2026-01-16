<template>
    <q-dialog ref="dialogRef" @hide="onDialogHide">
        <div class="tw-bg-background-primary !tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-max-w-md"
            @click.stop>
            <!-- Header -->
            <div class="tw-p-4 tw-flex tw-items-center tw-gap-4">
                <div
                    class="tw-bg-background-primary tw-rounded-lg tw-border tw-border-border-primary tw-w-12 tw-h-12 tw-flex tw-items-center tw-justify-center tw-shadow-xs tw-flex-shrink-0">
                    <Icon name="alert-triangle-icon" size="24" class="tw-text-text-error-primary" />
                </div>
                <div class="tw-flex-1">
                    <div class="tw-text-text-primary tw-font-semibold tw-text-md">{{ title }}</div>
                    <div class="tw-text-text-tertiary tw-text-sm">{{ message }}</div>
                </div>
                <UIButton @click="handleCancel" hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" />
            </div>

            <!-- Footer -->
            <div class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton hierarchy="secondary" size="md" @click="handleCancel">Cancel</UIButton>
                <UIButton hierarchy="primary" size="md" @click="handleConfirm" :destructive="destructive">
                    {{ confirmText }}
                </UIButton>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import { useDialogPluginComponent } from 'quasar';

const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent()
defineProps({
    title: {
        type: String,
        default: 'Are you sure?'
    },
    message: {
        type: String,
        default: 'This action cannot be undone.'
    },
    confirmText: {
        type: String,
        default: 'Confirm'
    },
    destructive: {
        type: Boolean,
        default: false
    }
})


defineEmits([
    ...useDialogPluginComponent.emits
])

const handleCancel = () => {
    onDialogHide()
};

const handleConfirm = () => {
    onDialogOK()
};

</script>