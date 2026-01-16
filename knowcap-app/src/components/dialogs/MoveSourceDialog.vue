<template>
    <q-dialog ref="dialogRef" @hide="onDialogHide">
        <div class="tw-bg-background-primary tw-rounded-2xl tw-shadow-xl tw-overflow-hidden tw-w-full tw-max-w-md"
            @click.stop>
            <div class="tw-p-6 tw-border-b tw-border-border-secondary">
                <div class="tw-flex tw-items-center tw-justify-between">
                    <div>
                        <div class="tw-text-text-primary tw-font-semibold tw-text-md">Move Source</div>
                        <div class="tw-text-text-tertiary tw-text-sm">Move "{{ source.title }}" to another project</div>
                    </div>
                    <UIButton hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" v-close-popup />
                </div>
            </div>

            <div class="tw-p-6">
                <UIDropdown :options="movableProjects" v-model="selectedProjectId" placeholder="Select project" />
                <div v-if="isMoving" class="tw-text-center tw-py-8">
                    <div class="tw-mb-4">
                        <div
                            class="tw-w-8 tw-h-8 tw-mx-auto tw-border-2 tw-border-brand-500 tw-border-t-transparent tw-rounded-full tw-animate-spin">
                        </div>
                    </div>
                    <div class="tw-text-text-secondary tw-text-sm">Moving source...</div>
                </div>
                <div v-else-if="moveCompleted" class="tw-text-center tw-py-8">
                    <div class="tw-mb-4">
                        <div
                            class="tw-w-12 tw-h-12 tw-mx-auto tw-bg-green-100 tw-rounded-full tw-flex tw-items-center tw-justify-center">
                            <Icon name="check-icon" size="24" class="tw-text-green-600" />
                        </div>
                    </div>
                    <div class="tw-text-text-primary tw-font-medium tw-mb-2">Source moved successfully!</div>
                    <div class="tw-text-text-tertiary tw-text-sm">
                        Source has been moved to {{ getSelectedProjectName() }}.
                    </div>
                </div>
                <div v-else class="tw-space-y-4">

                </div>

                <div v-if="errorMessage" class="tw-bg-red-50 tw-border tw-border-red-200 tw-rounded-xl tw-p-4 tw-mt-4">
                    <div class="tw-flex tw-items-center tw-gap-2">
                        <Icon name="alert-circle-icon" size="16" class="tw-text-red-500" />
                        <span class="tw-text-red-700 tw-text-sm">{{ errorMessage }}</span>
                    </div>
                </div>
            </div>

            <div v-if="!moveCompleted"
                class="tw-px-6 tw-py-4 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton hierarchy="secondary" size="md" :disabled="isMoving" v-close-popup>
                    Cancel
                </UIButton>
                <UIButton @click="handleMoveSource" hierarchy="primary" size="md"
                    :disabled="isMoving || !selectedProjectId || movableProjects.length === 0">
                    <span v-if="isMoving">Moving...</span>
                    <span v-else>Move Source</span>
                </UIButton>
            </div>

            <div v-else class="tw-px-6 tw-py-4 tw-border-t tw-border-border-secondary tw-flex tw-justify-end tw-gap-3">
                <UIButton v-close-popup hierarchy="primary" size="md">
                    Done
                </UIButton>
            </div>
        </div>
    </q-dialog>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import UIButton from '../ui/UIButton.vue';
import Icon from '../icons/Icon.vue';
import { useDialogPluginComponent } from 'quasar';
import { useSourcesCollection } from 'src/composables/useSources';
import UIDropdown from '../ui/UIDropdown.vue';
import { useProjects } from 'src/composables/useProjects';
import { useRouter } from 'vue-router';

const props = defineProps({
    source: {
        type: Object,
        required: true
    },
    currentProjectId: {
        type: String,
        required: true
    }
});

const { dialogRef, onDialogHide } = useDialogPluginComponent();
defineEmits([...useDialogPluginComponent.emits]);
const router = useRouter()
const { moveSource } = useSourcesCollection(props.currentProjectId);
const { loadProjects, projects } = useProjects()
const movableProjects = computed(() => {
    return projects.value
        .filter(p => p.id !== props.currentProjectId)
        .map(p => ({
            id: p.id,
            name: p.name
        })) || [];
});
const selectedProjectId = ref('');
const isMoving = ref(false);
const moveCompleted = ref(false);
const errorMessage = ref('');

const getSelectedProjectName = () => {
    const project = movableProjects.value.find(p => p.id === selectedProjectId.value);
    return project?.name || '';
};

const handleMoveSource = async () => {
    if (!selectedProjectId.value) return;

    isMoving.value = true;
    errorMessage.value = '';

    try {
        await moveSource(props.source.id, selectedProjectId.value);
        moveCompleted.value = true;
        router.push(`/project/${selectedProjectId.value}`)
        onDialogHide()

    } catch {
        errorMessage.value = 'Failed to move source. Please try again.';
    } finally {
        isMoving.value = false;
    }
};
onMounted(() => {
    loadProjects()
})
</script>

<style scoped>
/* All styles are handled by Tailwind classes */
</style>