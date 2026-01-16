<template>
    <aside class="tw-flex tw-flex-row md:tw-flex-col tw-gap-1 tw-w-full md:tw-w-56">
        <button v-for="tab in tabs" :key="tab.id" :class="tabClasses(tab.id)" @click="$emit('tab-changed', tab.id)">
            <span>{{ tab.label }}</span>
            <span v-if="tab.badge"
                class="tw-bg-gray-100 tw-text-gray-700 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full">
                {{ tab.badge }}
            </span>
        </button>
    </aside>
</template>

<script setup>


const props = defineProps({
    activeTab: {
        type: String,
        required: true
    }
})

defineEmits(['tab-changed'])

const tabs = [
    { id: 'personal-info', label: 'Personal info' },
    { id: 'password', label: 'Password' },
    { id: 'organization', label: 'Organization' },
    { id: 'integrations', label: 'Integrations' },
    { id: 'plan', label: 'Plan' },
    // { id: 'notifications', label: 'Notifications', badge: '2' },
]

const tabClasses = (tabId) => [
    'tw-px-3 tw-py-2 tw-rounded-md tw-flex tw-justify-center md:tw-justify-between tw-items-center tw-flex-1 md:tw-flex-none md:tw-w-full tw-text-sm tw-font-semibold tw-transition-colors',
    props.activeTab === tabId
        ? 'tw-bg-background-active tw-text-text-secondary'
        : 'tw-text-text-quaternary hover:tw-bg-background-active hover:tw-text-secondary',
]
</script>