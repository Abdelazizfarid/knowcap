<template>
    <div class="tw-p-2 tw-rounded-[8px] tw-h-full" :style="{ backgroundColor: computedBgColor }">
        <div class="tw-flex tw-items-start tw-gap-2">
            <div class="tw-p-2 tw-rounded-[8px] tw-flex tw-items-center tw-justify-center">
                <Icon :name="icon" size="24" :style="{ color: iconColor }" />
            </div>
            <div>
                <div class="tw-text-text-primary tw-text-sm tw-font-medium tw-leading-5">{{ title }}</div>
                <div class="tw-text-text-tertiary tw-text-sm tw-leading-5">{{ subtitle }}</div>
            </div>
        </div>
         </div>
</template>

<script setup>
import { computed } from 'vue'
import Icon from 'src/components/icons/Icon.vue';

const props = defineProps({
    title: {
        type: String,
        default: 'Meeting Knowledge'
    },
    subtitle: {
        type: String,
        default: "Next Steps"
    },
    icon: {
        type: String,
        default: "video-recorder-icon"
    },
    iconColor: {
        type: String,
        default: '#10b981' // or whatever your success color is
    }
})

const computedBgColor = computed(() => {
    const color = props.iconColor
    
    // Handle hex colors
    if (color.startsWith('#')) {
        const hex = color.slice(1)
        const r = parseInt(hex.substring(0, 2), 16)
        const g = parseInt(hex.substring(2, 4), 16)  
        const b = parseInt(hex.substring(4, 6), 16)
        return `rgba(${r}, ${g}, ${b}, 0.1)` 
    }
    
    // Handle rgb/rgba colors
    if (color.startsWith('rgb')) {
        return color.replace('rgb(', 'rgba(').replace(')', ', 0.1)')
    }
    
    // Fallback - modern CSS approach
    return `color-mix(in srgb, ${color} 10%, transparent)`
})
</script>