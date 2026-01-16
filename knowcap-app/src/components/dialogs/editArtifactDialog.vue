<template>
    <q-dialog persistent ref="dialogRef" @hide="onDialogHide">
      
        <div class="tw-bg-background-primary !tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-max-w-xl"
            @click.stop>

            <div class="tw-p-4 tw-flex tw-items-start tw-gap-4">
                <div
                    class="tw-bg-background-primary tw-rounded-lg tw-border tw-border-border-primary tw-w-12 tw-h-12 tw-flex tw-items-center tw-justify-center tw-shadow-xs tw-flex-shrink-0">
                    <Icon name="edit01-icon" size="24" class="tw-text-text-secondary" />
                </div>
                <div class="tw-flex-1">
                    <div class="tw-text-text-primary tw-font-semibold tw-text-md">Edit artifact</div>
                    <div class="tw-text-text-tertiary tw-text-sm">Share where you’ve worked on your profile.</div>
                </div>
                <UIButton v-close-popup hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" />
            </div>

          
            <div class="tw-px-6 tw-py-5 tw-space-y-5">
                <UIInput v-model="artifactData.title" label="Artifact title" required />
            </div>

            
            <div class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton v-close-popup hierarchy="secondary" size="md">Cancel</UIButton>
                <UIButton hierarchy="primary" size="md" @click="initiateArtifactUpdate"
                    :disabled="!artifactData?.title?.trim()">Update artifact</UIButton>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { ref } from 'vue';
import UIInput from 'src/components/ui/UIInput.vue';
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import { useDialogPluginComponent, useQuasar } from 'quasar';
import { useArtifactsCollection } from 'src/composables/useArtifacts';
const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent()
const { updateArtifact } = useArtifactsCollection()
const quasar = useQuasar()
defineEmits([
    ...useDialogPluginComponent.emits
])
const props = defineProps({
    artifact: {
        type: Object,
        required: true
    }
})
const artifactData = ref({
    title: props.artifact.title,
});
const initiateArtifactUpdate = async () => {
    try {
        quasar.loading.show()
        await updateArtifact(props.artifact.id, artifactData.value.title)
        onDialogOK({ title: artifactData.value.title })
    } catch (error) {
        console.error(error)
    } finally {
        quasar.loading.hide()
    }
}

</script>