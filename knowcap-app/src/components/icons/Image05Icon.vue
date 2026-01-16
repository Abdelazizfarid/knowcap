<template>
  <div
    :class="containerClasses"
    :style="containerStyles"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
  >
    <svg 
      :width="computedSize" 
      :height="computedSize" 
      viewBox="0 0 24 24" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <path 
        fill="none" 
        :stroke="currentIconColor" 
        stroke-width="2" 
        stroke-linecap="round" 
        stroke-linejoin="round" 
        d="M18.9999 21H20.0103C20.9814 21 21.467 21 21.7347 20.7975C21.9679 20.6211 22.1122 20.3515 22.1296 20.0596C22.1496 19.7246 21.8802 19.3205 21.3415 18.5125L18.3312 13.9969C17.886 13.3292 17.6635 12.9954 17.383 12.8791C17.1377 12.7773 16.8621 12.7773 16.6168 12.8791C16.3363 12.9954 16.1137 13.3292 15.6686 13.9969L14.9244 15.1132M18.9999 21L11.3154 9.90018C10.8735 9.26182 10.6525 8.94264 10.3765 8.83044C10.135 8.73228 9.86477 8.73228 9.62331 8.83044C9.3473 8.94264 9.12633 9.26182 8.68439 9.90018L2.7381 18.4893C2.17507 19.3025 1.89356 19.7092 1.90958 20.0473C1.92354 20.3419 2.06676 20.6152 2.30097 20.7943C2.5699 21 3.06447 21 4.0536 21H18.9999ZM20.9999 6C20.9999 7.65685 19.6567 9 17.9999 9C16.343 9 14.9999 7.65685 14.9999 6C14.9999 4.34315 16.343 3 17.9999 3C19.6567 3 20.9999 4.34315 20.9999 6Z" 
      />
    </svg>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  size: {
    type: [String, Number],
    default: 24
  },
  color: {
    type: String,
    default: 'currentColor'
  },
  bgColor: {
    type: String,
    default: 'transparent'
  },
  hoverColor: {
    type: String,
    default: 'transparent'
  },
  hoverIconColor: {
    type: String,
    default: null
  },
  rounded: {
    type: Boolean,
    default: false
  },
  padding: {
    type: [String, Number],
    default: 0
  }
})

const isHovered = ref(false)

const computedSize = computed(() => {
  if (typeof props.size === 'string' && props.size.includes('px')) {
    return props.size.replace('px', '')
  }
  return props.size
})

const computedPadding = computed(() => {
  if (typeof props.padding === 'string' && props.padding.includes('px')) {
    return props.padding.replace('px', '')
  }
  return props.padding
})

const currentIconColor = computed(() => {
  if (isHovered.value && props.hoverIconColor) {
    return props.hoverIconColor
  }
  return props.color
})

const containerClasses = computed(() => {
  return {
    'icon-container': true,
    'icon-rounded': props.rounded
  }
})

const containerStyles = computed(() => {
  const currentBgColor = isHovered.value ? props.hoverColor : props.bgColor
  const totalSize = parseInt(computedSize.value) + (parseInt(computedPadding.value) * 2)
  
  return {
    backgroundColor: currentBgColor,
    width: `${totalSize}px`,
    height: `${totalSize}px`,
    padding: `${computedPadding.value}px`,
    transition: 'background-color 0.2s ease, color 0.2s ease'
  }
})

const handleMouseEnter = () => {
  isHovered.value = true
}

const handleMouseLeave = () => {
  isHovered.value = false
}
</script>

<style scoped>
.icon-container {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  box-sizing: border-box;
}

.icon-rounded {
  border-radius: 50%;
}

svg {
  display: block;
}
</style>