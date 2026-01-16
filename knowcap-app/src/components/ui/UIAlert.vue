<template>
    <div
        class="tw-bg-background-primary-alt tw-rounded-xl tw-border tw-border-border-primary tw-p-4 tw-shadow-xs tw-flex tw-flex-col md:tw-flex-row tw-gap-4 tw-items-start tw-relative">
        <div class="tw-absolute tw-top-2 tw-right-2">
            <UIButton hierarchy="tertiary" size="sm" icon-only icon-left="x-close-icon" @click="$emit('close')" />
        </div>
        <div class="tw-flex-shrink-0">
            <div v-if="!isOutlineStyle"
                class="tw-bg-background-primary tw-rounded-lg tw-border tw-border-border-primary tw-w-10 tw-h-10 tw-flex tw-items-center tw-justify-center tw-shadow-xs-skeuomorphic">
                <Icon :name="iconData.name" size="20" :class="iconData.iconColor" />
            </div>
            <div v-else class="tw-relative tw-w-10 tw-h-10 tw-flex tw-items-center tw-justify-center">
                <div class="tw-absolute tw-w-[80%] tw-h-[80%] tw-rounded-full tw-border-2 tw-opacity-30"
                    :class="iconData.outlineColor"></div>
                <div class="tw-absolute tw-w-[110%] tw-h-[110%] tw-rounded-full tw-border-2 tw-opacity-10"
                    :class="iconData.outlineColor"></div>
                <Icon :name="iconData.name" size="20" :class="iconData.iconColor" />
            </div>
        </div>
        <div class="tw-flex tw-flex-col tw-gap-3 tw-flex-1">
            <div class="tw-space-y-1">
                <h3 class="tw-text-text-secondary tw-font-semibold tw-text-sm">{{ title }}</h3>
                <p class="tw-text-text-tertiary tw-text-sm">{{ message }}</p>
            </div>
            <div v-if="actionText || dismissText" class="tw-flex tw-gap-3">
                <UIButton v-if="dismissText" hierarchy="tertiary" size="sm" @click="$emit('close')">{{ dismissText }}
                </UIButton>
                <UIButton v-if="actionText" hierarchy="link" size="sm" @click="$emit('action')"
                    :class="iconData.actionColor">
                    {{ actionText }}
                </UIButton>
            </div>
        </div>
    </div>
</template>

<script setup>
import { computed } from 'vue';
import UIButton from 'src/components/ui/UIButton.vue';
import Icon from 'src/components/icons/Icon.vue';

const props = defineProps({
    title: {
        type: String,
        required: true,
    },
    message: {
        type: String,
        required: true,
    },
    type: {
        type: String,
        default: 'default',
    },
    actionText: {
        type: String,

    },
    dismissText: {
        type: String,

    }
});

defineEmits(['close', 'action']);

const isOutlineStyle = computed(() => props.type !== 'default');

const iconData = computed(() => {
    switch (props.type) {
        case 'success':
            return {
                name: 'check-circle-icon',
                iconColor: 'tw-text-success-600',
                outlineColor: 'tw-border-success-600',
                actionColor: 'tw-text-success-700'
            };
        case 'warning':
            return {
                name: 'alert-circle-icon',
                iconColor: 'tw-text-warning-600',
                outlineColor: 'tw-border-warning-600',
                actionColor: 'tw-text-warning-700'
            };
        case 'error':
            return {
                name: 'alert-circle-icon',
                iconColor: 'tw-text-error-600',
                outlineColor: 'tw-border-error-600',
                actionColor: 'tw-text-error-700'
            };
        case 'brand':
            return {
                name: 'info-circle-icon',
                iconColor: 'tw-text-brand-600',
                outlineColor: 'tw-border-brand-600',
                actionColor: 'tw-text-brand-700'
            };
        default:
            return {
                name: 'info-circle-icon',
                iconColor: 'tw-text-text-secondary',
                outlineColor: 'tw-border-border-primary',
                actionColor: 'tw-text-brand-700'
            };
    }
});
</script>