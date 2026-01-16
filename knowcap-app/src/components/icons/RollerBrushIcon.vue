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
        d="M19 4.5C19 4.96466 19 5.19698 18.9616 5.39018C18.8038 6.18356 18.1836 6.80376 17.3902 6.96157C17.197 7 16.9647 7 16.5 7H5.5C5.03534 7 4.80302 7 4.60982 6.96157C3.81644 6.80376 3.19624 6.18356 3.03843 5.39018C3 5.19698 3 4.96466 3 4.5C3 4.03534 3 3.80302 3.03843 3.60982C3.19624 2.81644 3.81644 2.19624 4.60982 2.03843C4.80302 2 5.03534 2 5.5 2H16.5C16.9647 2 17.197 2 17.3902 2.03843C18.1836 2.19624 18.8038 2.81644 18.9616 3.60982C19 3.80302 19 4.03534 19 4.5ZM19 4.5C19.9319 4.5 20.3978 4.5 20.7654 4.65224C21.2554 4.85523 21.6448 5.24458 21.8478 5.73463C22 6.10218 22 6.56812 22 7.5V7.8C22 8.9201 22 9.48016 21.782 9.90798C21.5903 10.2843 21.2843 10.5903 20.908 10.782C20.4802 11 19.9201 11 18.8 11H15.2C14.0799 11 13.5198 11 13.092 11.218C12.7157 11.4097 12.4097 11.7157 12.218 12.092C12 12.5198 12 13.0799 12 14.2V15M11.6 22H12.4C12.9601 22 13.2401 22 13.454 21.891C13.6422 21.7951 13.7951 21.6422 13.891 21.454C14 21.2401 14 20.9601 14 20.4V16.6C14 16.0399 14 15.7599 13.891 15.546C13.7951 15.3578 13.6422 15.2049 13.454 15.109C13.2401 15 12.9601 15 12.4 15H11.6C11.0399 15 10.7599 15 10.546 15.109C10.3578 15.2049 10.2049 15.3578 10.109 15.546C10 15.7599 10 16.0399 10 16.6V20.4C10 20.9601 10 21.2401 10.109 21.454C10.2049 21.6422 10.3578 21.7951 10.546 21.891C10.7599 22 11.0399 22 11.6 22Z" 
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