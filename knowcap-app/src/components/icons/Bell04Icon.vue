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
        d="M14.3909 18.015C14.8197 19.6154 13.8699 21.2604 12.2695 21.6893C10.6691 22.1181 9.02414 21.1683 8.59531 19.5679M10.8914 5.74109C11.1956 5.19379 11.2958 4.53229 11.121 3.8797C10.7636 2.54603 9.39275 1.75457 8.05909 2.11193C6.72542 2.46928 5.93397 3.84013 6.29132 5.17379C6.46619 5.82639 6.88372 6.34916 7.42082 6.67103M16.2358 9.44553C15.8788 8.1134 14.9259 6.99944 13.5866 6.3487C12.2474 5.69797 10.6314 5.56377 9.09437 5.97563C7.55729 6.38749 6.22496 7.31167 5.39048 8.54486C4.556 9.77805 4.28773 11.2192 4.64467 12.5514C5.23524 14.7554 5.12057 16.5138 4.74761 17.8499C4.32255 19.3728 4.11001 20.1342 4.16743 20.2871C4.23312 20.462 4.28064 20.5101 4.45488 20.5776C4.60717 20.6366 5.24694 20.4651 6.52648 20.1223L18.3915 16.9431C19.6711 16.6002 20.3109 16.4288 20.4132 16.3015C20.5304 16.1559 20.5475 16.0906 20.517 15.9063C20.4902 15.7451 19.9255 15.192 18.7959 14.0857C17.8049 13.115 16.8264 11.6496 16.2358 9.44553Z" 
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