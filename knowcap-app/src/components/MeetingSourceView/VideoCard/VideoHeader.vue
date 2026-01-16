<template>
    <!-- No changes are needed here, but the parent component will hide this on mobile -->
    <header class="tw-p-6 tw-border-b tw-border-border-secondary">
        <nav
            class="tw-flex tw-items-center tw-gap-1 tw-text-sm tw-font-semibold tw-text-text-quaternary tw-mb-4 tw-hidden xl:tw-flex">
            <UIButton hierarchy="tertiary" size="sm" icon-only icon-left="home-line-icon" @click="$router.push('/')" />
            <Icon name="chevron-right-icon" size="16" />
            <UIButton hierarchy="tertiary" size="sm" @click="$router.push('/')">Projects</UIButton>
            <Icon name="chevron-right-icon" size="16" />
            <UIButton hierarchy="tertiary" size="sm" @click="$router.push(`/project/${project.id}`)">{{ project?.name }}
            </UIButton>
            <Icon name="chevron-right-icon" size="16" />
            <UIButton hierarchy="secondary" size="sm" disabled>{{ source.title }}</UIButton>
        </nav>

        <div class="tw-flex tw-items-start tw-justify-between tw-gap-5">
            <div class="tw-flex tw-flex-col tw-gap-2">
                <div class="tw-text-display-xs tw-font-semibold tw-text-text-primary">{{ source.title }}</div>
                <div class="tw-flex tw-items-center tw-gap-3 tw-text-text-tertiary tw-text-md">
                    <div class="tw-flex tw-items-center tw-gap-2">
                        <Icon name="calendar-icon" size="24" />
                        <div>{{ new Date(source.metadata?.createdAt?.seconds * 1000).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric'
                        }) }}</div>
                    </div>
                    <div class="tw-w-1.5 tw-h-1.5 tw-bg-gray-300 tw-rounded-full"></div>
                    <span>{{ new Date(source.metadata?.createdAt?.seconds * 1000).toLocaleTimeString('en-US', {
                        hour: 'numeric',
                        minute: 'numeric'
                    }) }}</span>
                    <div class="tw-h-3 tw-border-l tw-border-border-secondary"></div>
                    <div class="tw-flex tw-items-center tw-gap-2" v-if="displaySpeakers.length > 0">
                        <div class="tw-flex -tw-space-x-2">
                            <div v-for="(speaker, index) in displaySpeakers" :key="speaker.id || index"
                                class="tw-w-6 tw-h-6 tw-rounded-full tw-border-2 tw-border-white dark:tw-border-gray-900 tw-flex tw-items-center tw-justify-center tw-text-xs tw-font-semibold"
                                :class="getAvatarColor(index)" :title="speaker.name">
                                {{ getInitials(speaker.name) }}
                            </div>
                        </div>
                        <span>{{ speakersText }}</span>
                    </div>
                </div>
            </div>

            <div class="tw-flex tw-items-center tw-gap-3 tw-hidden xl:tw-flex">
                <div class="tw-flex tw-items-center" @click="openShareDialog">
                    <UIButton hierarchy="secondary" size="sm" class="tw-rounded-r-none"
                        :disabled="source.status !== 'completed'">Share
                    </UIButton>
                    <UIButton hierarchy="primary" size="sm" icon-only icon-left="link02-icon" class="tw-rounded-l-none"
                        :disabled="source.status !== 'completed'" />
                </div>
                <UIButton hierarchy="secondary" size="sm" icon-only icon-left="folder-plus-icon"
                    :disabled="source.status !== 'completed'" @click="openMoveDialog" />
                <div class="tw-relative" ref="menuWrapper"
                    v-if="source.metadata.createdBy === user.value?.uid || myRole === 'owner'">
                    <UIButton @click="isMenuOpen = !isMenuOpen" hierarchy="secondary" size="sm" icon-only
                        icon-left="dots-vertical-icon" />

                    <SourceMenu v-if="isMenuOpen" @edit="handleEdit" @delete="handleDelete"
                        class="tw-absolute tw-top-full tw-right-0 tw-mt-2" hideView :owner="source.metadata.createdBy"
                        :userRole="myRole" />
                </div>
            </div>
        </div>
    </header>
</template>

<script setup>
import { computed, ref, onUnmounted, watch, onMounted } from 'vue';
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';
import SourceMenu from 'src/components/ProjectView/Sources/SourceMenu.vue';
import { useQuasar } from 'quasar';
import ShareSourceDialog from 'src/components/dialogs/ShareSourceDialog.vue';
import MoveSourceDialog from 'src/components/dialogs/MoveSourceDialog.vue';
import EditSourceDialog from 'src/components/dialogs/EditSourceDialog.vue';
import ConfirmationDialog from 'src/components/dialogs/confirmationDialog.vue';
import { useSourcesCollection } from 'src/composables/useSources';
import { useRouter } from 'vue-router';
import { useProjectDetails } from 'src/composables/useProjectDetails';
import { storeToRefs } from 'pinia';
import { useAuthStore } from 'src/stores/auth';
import { useRouteParams } from '@vueuse/router';
const router = useRouter()
const { deleteSource } = useSourcesCollection()

const quasar = useQuasar()
const props = defineProps({
    project: {
        type: Object,
        required: true,
    },
    source: {
        type: Object,
        required: true,
    },
});
const projectId = useRouteParams('projectId')
const { loadProjectDetails, members } = useProjectDetails(projectId.value)
const isMenuOpen = ref(false);
const menuWrapper = ref(null);
const { user } = storeToRefs(useAuthStore())
const displaySpeakers = computed(() => {
    if (!props.source.speakers || !Array.isArray(props.source.speakers)) {
        return [];
    }
    return props.source.speakers.slice(0, 3);
});

const speakersText = computed(() => {
    if (!props.source.speakers || !Array.isArray(props.source.speakers)) {
        return 'No speakers';
    }

    const speakers = props.source.speakers;
    const totalCount = speakers.length;

    if (totalCount === 0) {
        return 'No speakers';
    } else if (totalCount === 1) {
        return speakers[0].name;
    } else if (totalCount === 2) {
        return `${speakers[0].name}, ${speakers[1].name}`;
    } else if (totalCount === 3) {
        return `${speakers[0].name}, ${speakers[1].name}, ${speakers[2].name}`;
    } else {
        return `${speakers[0].name}, ${speakers[1].name}, +${totalCount - 2}`;
    }
});

const getInitials = (name) => {
    if (!name) return '?';
    const nameParts = name.split(' ').filter(Boolean);
    if (nameParts.length === 0) return '?';
    if (nameParts.length === 1) {
        return nameParts[0].charAt(0).toUpperCase();
    }
    return nameParts[0].charAt(0).toUpperCase();
};

const getAvatarColor = (index) => {
    const colors = [
        'tw-bg-blue-100 tw-text-blue-800',
        'tw-bg-green-100 tw-text-green-800',
        'tw-bg-purple-100 tw-text-purple-800',
        'tw-bg-yellow-100 tw-text-yellow-800',
        'tw-bg-red-100 tw-text-red-800',
        'tw-bg-indigo-100 tw-text-indigo-800',
    ];
    return colors[index % colors.length];
};

const openShareDialog = () => {
    quasar.dialog({ component: ShareSourceDialog, componentProps: { source: props.source } })
};
const openMoveDialog = () => {
    quasar.dialog({ component: MoveSourceDialog, componentProps: { source: props.source, currentProjectId: props.project.id } })
};




const handleEdit = () => {

    isMenuOpen.value = false;
    quasar.dialog({ component: EditSourceDialog, componentProps: { source: props.source } })
}
onMounted(() => {
    loadProjectDetails()
})
const myRole = computed(() => {
    let _member = members.value.find(member => member.id === user.value?.uid)
    return _member?.role
})
const handleDelete = () => {
    isMenuOpen.value = false;
    quasar.dialog({ component: ConfirmationDialog, componentProps: { title: 'Delete source', message: 'Are you sure you want to delete this source?', destructive: true } }).onOk(async () => {
        try {
            quasar.loading.show()
            await deleteSource(props.source.id, props.project.id)
            router.push(`/project/${props.project.id}`)
        } catch {
            quasar.notify({
                type: 'negative',
                message: 'Failed to delete source',
                timeout: 2000
            })
        } finally {
            quasar.loading.hide()
        }
    })
}

const handleClickOutside = (event) => {
    if (menuWrapper.value && !menuWrapper.value.contains(event.target)) {
        isMenuOpen.value = false;
    }
};

watch(isMenuOpen, (isOpen) => {
    if (isOpen) {
        document.addEventListener('click', handleClickOutside, true);
    } else {
        document.removeEventListener('click', handleClickOutside, true);
    }
});

onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
});
</script>
