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
        d="M7.13515 11.189L3.3304 4.38052C2.89291 3.59765 2.67417 3.20621 2.71103 2.88573C2.7432 2.60611 2.8917 2.353 3.1201 2.18852C3.38188 2 3.83029 2 4.72711 2H6.96193C7.29523 2 7.46187 2 7.61135 2.04813C7.74362 2.09073 7.86556 2.16042 7.96939 2.25276C8.08674 2.35712 8.17132 2.5007 8.3405 2.78788L12.0001 9L15.6597 2.78788C15.8289 2.5007 15.9135 2.35712 16.0308 2.25276C16.1347 2.16042 16.2566 2.09073 16.3889 2.04813C16.5383 2 16.705 2 17.0383 2H19.2731C20.1699 2 20.6183 2 20.8801 2.18852C21.1085 2.353 21.257 2.60611 21.2892 2.88573C21.326 3.20621 21.1073 3.59765 20.6698 4.38052L16.8651 11.189M10.5001 14L12.0001 13V18M10.7501 18H13.2501M16.5963 10.9038C19.1347 13.4422 19.1347 17.5578 16.5963 20.0962C14.0579 22.6346 9.94232 22.6346 7.40391 20.0962C4.8655 17.5578 4.8655 13.4422 7.40391 10.9038C9.94231 8.3654 14.0579 8.3654 16.5963 10.9038Z" 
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