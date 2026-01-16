<template>
    <div class="tw-w-full">
        <table class="tw-w-full tw-table-fixed">
            <!-- Table Header -->
            <thead>
                <tr class="tw-border-b tw-border-border-secondary">
                    <th class="tw-w-2/5 tw-px-6 tw-py-3 tw-text-left">
                        <span class="tw-text-xs tw-font-semibold tw-text-text-quaternary">File name</span>
                    </th>
                    <th class="tw-w-1/5 tw-px-6 tw-py-3 tw-text-left">
                        <span class="tw-text-xs tw-font-semibold tw-text-text-quaternary">Resources</span>
                    </th>
                    <th class="tw-w-1/5 tw-px-6 tw-py-3 tw-text-left">
                        <span class="tw-text-xs tw-font-semibold tw-text-text-quaternary">Created</span>
                    </th>
                    <th class="tw-w-1/5 tw-px-6 tw-py-3 tw-text-left">
                        <span class="tw-text-xs tw-font-semibold tw-text-text-quaternary">Role</span>
                    </th>
                    <th class="tw-w-[100px] tw-px-6 tw-py-3 tw-text-right">
                        <span class="tw-text-xs tw-font-semibold tw-text-text-quaternary">Actions</span>
                    </th>
                </tr>
            </thead>
            <!-- Table Body -->
            <tbody>
                <ProjectRow
                    v-for="project in projects" 
                    :key="project.id"
                    :project="project"
                    @click="$emit('click', project)"
                    @pin="$emit('pin', project)"
                    @edit="$emit('edit', project)"
                    @delete="$emit('delete', project)"
                    @view="$emit('view', project)"
                    @duplicate="$emit('duplicate', project)"
                    @share="$emit('share', project)" />
            </tbody>
        </table>
    </div>
</template>

<script setup>
import ProjectRow from 'src/components/HomeView/ProjectRow.vue';

defineProps({
    projects: {
        type: Array,
        required: true,
        default: () => []
    }
});

defineEmits([
    'click', 
    'pin', 
    'edit', 
    'delete', 
    'view', 
    'duplicate', 
    'share'
]);
</script>