<template>
    <div class="tw-grid tw-grid-cols-1 md:tw-grid-cols-2 xl:tw-grid-cols-4 tw-gap-8">
        <!-- Create New Project Card -->
        <div @click="$emit('create-project')"
            class="tw-border-dashed tw-border-2 tw-border-border-secondary tw-rounded-2xl tw-p-6 tw-flex tw-flex-col tw-items-center tw-justify-center tw-h-56 hover:tw-border-border-brand tw-cursor-pointer tw-flex-shrink-0">
            <div class="tw-bg-background-brand-primary tw-rounded-full tw-p-3.5 tw-flex tw-items-center tw-justify-center">
                <Icon name="plus-icon" size="28" class="tw-text-blue-dark-600" />
            </div>
            <div class="tw-mt-6 tw-text-xl tw-font-medium tw-text-text-primary">New project</div>
        </div>
       
        <!-- Project Cards -->
        <ProjectCard 
            v-for="project in projects" 
            :key="project.id" 
            :project="project"
            @click="$emit('project-click', project)"
            @edit="$emit('edit-project', project)" 
            @delete="$emit('delete-project', project)"
            @view="$emit('view-project', project)"
            @duplicate="$emit('duplicate-project', project)"
            @share="$emit('share-project', project)"
            @archive-project="$emit('archive-project', project)"
            @unarchive-project="$emit('unarchive-project', project)"
            class="tw-flex-shrink-0" />
    </div>
</template>

<script setup>
import Icon from 'src/components/icons/Icon.vue';
import ProjectCard from 'src/components/HomeView/ProjectCard.vue';

defineProps({
    projects: {
        type: Array,
        required: true,
        default: () => []
    }
});

defineEmits([
    'create-project',
    'project-click', 
    'edit-project', 
    'delete-project',
    'view-project',
    'duplicate-project',
    'share-project',
    'archive-project',
    'unarchive-project'
]);
</script>