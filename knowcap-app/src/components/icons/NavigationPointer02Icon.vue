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
        d="M5.03685 21.3253C4.45216 21.5826 4.15982 21.7112 3.98042 21.6547C3.8249 21.6057 3.70303 21.484 3.65387 21.3285C3.59717 21.1492 3.72545 20.8567 3.98203 20.2717L11.2634 3.6702C11.495 3.14212 11.6108 2.87808 11.7727 2.79727C11.9133 2.72708 12.0787 2.72708 12.2193 2.79727C12.3812 2.87808 12.497 3.14212 12.7287 3.6702L20.01 20.2717C20.2666 20.8567 20.3949 21.1492 20.3382 21.3285C20.289 21.484 20.1671 21.6057 20.0116 21.6547C19.8322 21.7112 19.5399 21.5826 18.9552 21.3253L12.3182 18.405C12.1995 18.3528 12.1402 18.3267 12.0785 18.3164C12.0239 18.3072 11.9681 18.3072 11.9135 18.3164C11.8519 18.3267 11.7925 18.3528 11.6738 18.405L5.03685 21.3253Z" 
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