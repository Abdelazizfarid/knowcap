<template>
    <div class="tw-relative" ref="dropdownRef">
        <button @click="toggleDropdown" :class="buttonClasses" ref="buttonRef" :disabled="disabled">
            <div class="tw-flex-1 tw-text-left tw-flex tw-items-center tw-gap-2 tw-min-w-0">
                <Icon v-if="selectedOption?.icon" :name="selectedOption.icon" size="16" class="tw-text-text-tertiary" />
                <span v-if="selectedOption" :title="selectedOption.name" class="tw-text-md tw-truncate" :class="dense ? 'tw-text-text-secondary tw-font-medium' : 'tw-text-text-primary tw-font-medium'">{{ selectedOption.name }}</span>
                <span v-else class="tw-text-text-placeholder tw-text-md">{{ placeholder }}</span>
            </div>
            <Icon name="chevron-down-icon" size="16" class="tw-text-text-tertiary" />
        </button>
        <Teleport to="body">
            <transition name="fade">
                <div v-if="isOpen" ref="menuRef" :style="menuStyle"
                    class="tw-fixed tw-z-[9999] tw-mt-1 tw-bg-background-primary tw-rounded-lg tw-shadow-lg tw-border tw-border-border-secondary-alt tw-max-h-64 tw-overflow-y-auto">
                    <div class="tw-p-1">
                        <div v-for="option in filteredOptions" :key="option.id" @click="selectOption(option)"
                            :class="['tw-p-2 tw-rounded-md tw-cursor-pointer tw-flex tw-items-center tw-justify-between hover:tw-bg-background-secondary', { 'tw-bg-background-active': isSelected(option) }]">
                            <div class="tw-flex tw-items-center tw-gap-2 tw-flex-1 tw-min-w-0">
                                <Icon v-if="option.icon" :name="option.icon" size="16" class="tw-text-text-tertiary" />
                                <div class="tw-flex tw-flex-col tw-min-w-0">
                                    <span class="tw-text-text-primary tw-font-medium tw-text-md tw-truncate" :title="option.name">{{ option.name }}</span>
                                    <span v-if="option.handle" class="tw-text-text-tertiary tw-text-md tw-truncate">{{ option.handle }}</span>
                                </div>
                            </div>
                            <Icon v-if="isSelected(option)" name="check-icon" size="16"
                                class="tw-text-text-brand-primary" />
                        </div>
                    </div>
                </div>
            </transition>
        </Teleport>
    </div>
</template>

<script setup>
import { ref, computed, onUnmounted, watch, nextTick } from 'vue';
import Icon from 'src/components/icons/Icon.vue';

const props = defineProps({
    modelValue: {
        type: [String, Number, Object],
        default: null,
    },
    options: {
        type: Array,
        default: () => [
            { id: 1, name: 'Phoenix Baker', handle: '@phoenix' },
            { id: 2, name: 'Olivia Rhye', handle: '@olivia' },
            { id: 3, name: 'Lana Steiner', handle: '@lana' },
            { id: 4, name: 'Demi Wilkinson', handle: '@demi' },
            { id: 5, name: 'Candice Wu', handle: '@candice' },
            { id: 6, name: 'Natali Craig', handle: '@natali' },
            { id: 7, name: 'Drew Cano', handle: '@drew' },
            { id: 8, name: 'Orlando Diggs', handle: '@orlando' },
        ],
    },
    placeholder: {
        type: String,
        default: 'Select',
    },
    disabled: {
        type: Boolean,
        default: false,
    },
    dense: {
        type: Boolean,
        default: false,
    },
});

const emit = defineEmits(['update:modelValue']);

const isOpen = ref(false);
const dropdownRef = ref(null);
const buttonRef = ref(null);
const menuRef = ref(null);
const menuStyle = ref({});

const selectedOption = computed(() => {
    return props.options.find(opt => opt.id === props.modelValue);
});
const filteredOptions = computed(() => {
    return props.options.filter(opt => !opt.hide);
});
const isSelected = (option) => {
    return props.modelValue === option.id;
};

const calculateMenuPosition = () => {
    if (!buttonRef.value) return;

    const buttonRect = buttonRef.value.getBoundingClientRect();

    // Always position below the button
    let top = buttonRect.bottom + 4; // 4px gap
    let left = buttonRect.left;
    let minWidth = buttonRect.width;

    // Ensure menu doesn't go off-screen horizontally
    if (left + minWidth > window.innerWidth) {
        left = window.innerWidth - minWidth - 16;
    }

    menuStyle.value = {
        top: `${top}px`,
        left: `${left}px`,
        minWidth: `${minWidth}px`,
        maxWidth: `${minWidth}px`,
    };
};

const toggleDropdown = async () => {
    isOpen.value = !isOpen.value;

    if (isOpen.value) {
        await nextTick();
        calculateMenuPosition();

        // Recalculate position on scroll/resize
        window.addEventListener('scroll', calculateMenuPosition, true);
        window.addEventListener('resize', calculateMenuPosition);
    } else {
        window.removeEventListener('scroll', calculateMenuPosition, true);
        window.removeEventListener('resize', calculateMenuPosition);
    }
};

const selectOption = (option) => {
    emit('update:modelValue', option.id);
    isOpen.value = false;
};

const handleClickOutside = (event) => {
    if (dropdownRef.value && !dropdownRef.value.contains(event.target) &&
        menuRef.value && !menuRef.value.contains(event.target)) {
        isOpen.value = false;
    }
};

watch(isOpen, (value) => {
    if (value) {
        document.addEventListener('click', handleClickOutside, true);
    } else {
        document.removeEventListener('click', handleClickOutside, true);
        window.removeEventListener('scroll', calculateMenuPosition, true);
        window.removeEventListener('resize', calculateMenuPosition);
    }
});

onUnmounted(() => {
    document.removeEventListener('click', handleClickOutside, true);
    window.removeEventListener('scroll', calculateMenuPosition, true);
    window.removeEventListener('resize', calculateMenuPosition);
});

const buttonClasses = computed(() => [
    props.dense ? 'tw-bg-background-quaternary' : 'tw-bg-background-primary',
    'tw-border',
    'tw-border-border-primary',
    'tw-rounded-lg',
    'tw-py-2.5',
    'tw-px-3.5',
    'tw-flex',
    'tw-items-center',
    'tw-justify-between',
    'tw-w-full',
    'tw-gap-2',
    'tw-shadow-xs',
    'hover:tw-border-brand-300',
    'focus:tw-shadow-focus-ring',
    'tw-transition-all',
    props.dense ? 'tw-h-[32px]' : ''
]);
</script>

<style scoped>
.fade-enter-active,
.fade-leave-active {
    transition: opacity 0.1s ease, transform 0.1s ease;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
    transform: translateY(-4px);
}
</style>