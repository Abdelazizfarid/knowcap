<template>
    <div
        class="tw-absolute tw-z-10 tw-mt-2 tw-w-[20vw] tw-bg-background-primary-alt tw-rounded-lg tw-shadow-lg tw-border tw-border-border-secondary-alt tw-p-2">
        <div v-for="option in options" :key="option.id" @click="selectOption(option.id)"
            :class="['tw-p-2 tw-flex tw-items-center tw-gap-2 tw-rounded-md tw-cursor-pointer hover:tw-bg-background-active']">

            <!-- Icon Section -->
            <div v-if="option.icons" class="tw-relative tw-w-9 tw-h-9">
                <div v-for="(icon, index) in option.icons" :key="index"
                    :class="['tw-absolute tw-p-1 tw-rounded-full tw-border tw-border-background-primary-hover tw-flex tw-items-center tw-justify-center', icon.wrapperClass]">
                    <Icon :name="icon.name" size="16" />
                </div>
            </div>
            <div v-else class="tw-p-2 tw-rounded-full tw-flex tw-items-center tw-justify-center"
                :class="option.iconBgColor">
                <Icon :name="option.icon" size="20" />
            </div>

            <!-- Text Section -->
            <div class="tw-flex-1">
                <p class="tw-text-sm"
                    :class="selectedOption === option.id ? 'tw-text-text-primary' : 'tw-text-text-secondary'">{{
                        option.label }}</p>
                <p v-if="option.sublabel" class="tw-text-sm tw-text-text-tertiary">{{ option.sublabel }}</p>
            </div>

            <!-- Checkmark or Badge -->
            <Icon v-if="selectedOption === option.id" name="check-icon" size="20" class="tw-text-text-brand-primary" />
            <span v-if="option.badge"
                class="tw-bg-background-quaternary tw-text-text-primary tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full">{{
                    option.badge }}</span>
        </div>
    </div>
</template>

<script setup>
import { ref } from 'vue';
import Icon from 'src/components/icons/Icon.vue';

defineProps({
    selectedOption: {
        type: String,
        required: true,
    },
});

const emit = defineEmits(['select']);

const options = ref([
    { id: 'all', label: 'All', sublabel: 'On-screen interactions only', icons: [{ name: 'microphone01-icon', wrapperClass: 'tw-bg-utility-green-50 tw-top-0 tw-left-0 tw-text-utility-green-700' }, { name: 'video-recorder-icon', wrapperClass: 'tw-bg-utility-blue-light-50 tw-bottom-0 tw-right-0 tw-text-utility-blue-dark-600' }] },
    { id: 'audio', label: 'Voice only', sublabel: 'On-screen interactions only', icon: 'microphone01-icon', iconBgColor: 'tw-bg-utility-green-50 tw-text-utility-green-700' },
    { id: 'visual', label: 'Visual only', sublabel: 'On-screen interactions only', icon: 'video-recorder-icon', iconBgColor: 'tw-bg-utility-blue-light-50 tw-text-utility-blue-dark-600' },
]);

const selectOption = (optionId) => {
    emit('select', optionId);
};
</script>