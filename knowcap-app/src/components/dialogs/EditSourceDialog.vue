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
                    <div class="tw-text-text-primary tw-font-semibold tw-text-md">Edit source</div>
                    <div class="tw-text-text-tertiary tw-text-sm">Edit source details.</div>
                </div>
                <UIButton v-close-popup hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" />
            </div>
            <div class="tw-px-6 tw-py-5 tw-space-y-5">
                <UIInput v-model="sourceData.title" label="Source title" required>
                    <template #append>
                        <UIDropdown :options="privacyOptions" v-model="sourceData.privacy" placeholder="Privacy"
                            dense  
                            :disabled="sourceData.metadata?.createdBy !== user.uid"/>

                    </template>
                </UIInput>
                <UIInput v-model="sourceData.description" label="Description" textarea required
                    :hint="`${sourceData.description?.length}/275`" />
                <UIInput v-model="sourceData.tags" :tags="true" placeholder="Add tags..." label="Tags"
                    @update:modelValue="handleTagsUpdate" space-adds-tag />
            </div>
            <div class="tw-p-6 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton v-close-popup hierarchy="secondary" size="md">Cancel</UIButton>
                <UIButton hierarchy="primary" size="md" @click="initiateSourceUpdate"
                    :disabled="!sourceData?.title?.trim()">Update
                    source</UIButton>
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
import { useSourcesCollection } from 'src/composables/useSources';
import UIDropdown from '../ui/UIDropdown.vue';
import { storeToRefs } from 'pinia';
import { useAuthStore } from 'src/stores/auth';

const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent()
const {user} = storeToRefs(useAuthStore())
const quasar = useQuasar()

defineEmits([
    ...useDialogPluginComponent.emits
])

const props = defineProps({
    source: {
        type: Object,
        required: true
    }
})
const privacyOptions = ref([
    { name: 'Public', id: 'public', icon: 'globe01-icon' },
    { name: 'Private', id: 'private', icon: 'lock03-icon' },
]);
const { updateSource, updateSourceTags } = useSourcesCollection(props.source.projectId)
const sourceData = ref({
    title: props.source.title,
    description: props.source.description,
    tags: props.source.tags || [],
    privacy: props.source.privacy,
    metadata: props.source.metadata,
});

const handleTagsUpdate = async (tags) => {
    sourceData.value.tags = tags;
    updateSourceTags(props.source.id, tags)
};

const initiateSourceUpdate = async () => {
    try {
        quasar.loading.show()
        await updateSource(props.source.id, props.source.projectId, sourceData.value.title, sourceData.value.description,sourceData.value.privacy)

        onDialogOK({
            title: sourceData.value.title,
            description: sourceData.value.description,
            tags: sourceData.value.tags,
        })
    } catch (error) {
        console.error(error)
    } finally {
        quasar.loading.hide()
    }
}
</script>