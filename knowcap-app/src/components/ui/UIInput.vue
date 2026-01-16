<template>
    <div class="tw-w-full">
        <label v-if="label" :for="inputId" class="tw-mb-1.5 tw-flex tw-items-center">
            <span class="tw-text-text-secondary tw-text-sm tw-font-medium">{{ label }}</span>
            <span v-if="required" class="tw-text-text-brand-tertiary tw-ml-0.5">*</span>
        </label>

        <div :class="wrapperClasses" @click="focusInput">
            <!-- Prepend slot -->
            <slot name="prepend" />
            
            <template v-if="!tags">
                <Icon v-if="iconLeft && !$slots.prepend" :name="iconLeft" size="20" class="tw-text-text-quaternary" />
                <component :is="textarea ? 'textarea' : 'input'" ref="inputRef" :id="inputId" :value="modelValue"
                    @input="onInput" @blur="onBlur" :placeholder="placeholder" :disabled="disabled" :readonly="readonly"
                    class="tw-w-full tw-bg-transparent placeholder:tw-text-text-placeholder focus:tw-outline-none"
                    :type="type" :class="inputElementClasses" />
                <Icon v-if="iconRight && !$slots.append" :name="iconRight" size="16" :class="iconRightColorClass" />
            </template>

            <div v-else class="tw-flex tw-flex-wrap tw-items-center tw-gap-1.5 tw-w-full">
                <span v-for="(tag, index) in modelValue" :key="index"
                    class="tw-bg-background-primary tw-border tw-border-border-primary tw-rounded-md tw-py-0.5 tw-px-2 tw-flex tw-items-center tw-gap-1.5">
                    <span class="tw-text-text-secondary tw-text-sm tw-font-medium">{{ tag }}</span>
                    <button @click.stop="removeTag(index)"
                        class="tw-rounded-sm hover:tw-bg-background-secondary tw-items-center tw-justify-center tw-flex">
                        <Icon name="x-close-icon" size="12" class="tw-text-text-quaternary" />
                    </button>
                </span>

                <input ref="inputRef" :id="inputId" v-model="newTag" @keydown.enter.prevent="addTag"
                    @keydown.space="onSpaceKeydown" @keydown.backspace="removeLastTag"
                    :placeholder="modelValue.length === 0 ? placeholder : ''" :disabled="disabled"
                    class="tw-flex-1 tw-bg-transparent placeholder:tw-text-text-placeholder focus:tw-outline-none"
                    :class="textClasses" />
            </div>
            
            <!-- Append slot -->
            <slot name="append" />
        </div>

        <p v-if="currentHint" :class="hintClasses">
            {{ currentHint }}
        </p>
    </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import Icon from 'src/components/icons/Icon.vue';

const props = defineProps({
    modelValue: {
        type: [String, Number, Array],
        default: '',
    },
    tags: {
        type: Boolean,
        default: false,
    },
    spaceAddsTag: {
        type: Boolean,
        default: true,
    },
    textarea: {
        type: Boolean,
        default: false,
    },
    label: {
        type: String,
        default: '',
    },
    placeholder: {
        type: String,
        default: '',
    },
    hint: {
        type: String,
        default: '',
    },
    iconLeft: {
        type: String,
        default: null,
    },
    iconRight: {
        type: String,
        default: null,
    },
    required: {
        type: Boolean,
        default: false,
    },
    destructive: {
        type: Boolean,
        default: false,
    },
    disabled: {
        type: Boolean,
        default: false,
    },
    readonly: {
        type: Boolean,
        default: false,
    },
    size: {
        type: String,
        default: 'md',
        validator: (value) => ['sm', 'md'].includes(value),
    },
    rules: {
        type: Array,
        default: () => [],
    },
    lazyRules: {
        type: Boolean,
        default: false,
    },
    type: {
        type: String,
        default: 'text',
    },
});

const emit = defineEmits(['update:modelValue']);


const internalError = ref(false);
const errorMessage = ref('');
const newTag = ref('');
const inputRef = ref(null);

const focusInput = () => {
    if (inputRef.value) {
        inputRef.value.focus();
    }
};

const addTag = () => {
    if (newTag.value.trim() !== '' && Array.isArray(props.modelValue)) {
        const newValue = [...props.modelValue, newTag.value.trim()];
        emit('update:modelValue', newValue);
        newTag.value = '';
    }
};

const onSpaceKeydown = (event) => {
    if (props.spaceAddsTag && newTag.value.trim() !== '') {
        event.preventDefault();
        addTag();
    }
};

const removeTag = (index) => {
    if (Array.isArray(props.modelValue)) {
        const newValue = props.modelValue.filter((_, i) => i !== index);
        emit('update:modelValue', newValue);
    }
};

const removeLastTag = () => {
    if (newTag.value === '' && Array.isArray(props.modelValue) && props.modelValue.length > 0) {
        const newValue = props.modelValue.slice(0, -1);
        emit('update:modelValue', newValue);
    }
};

const validate = () => {
    const valueToValidate = props.tags ? props.modelValue : props.modelValue;
    for (const rule of props.rules) {
        const result = rule(valueToValidate);
        if (typeof result === 'string') {
            internalError.value = true;
            errorMessage.value = result;
            return;
        }
    }
    internalError.value = false;
    errorMessage.value = '';
};

const onInput = (event) => {
    emit('update:modelValue', event.target.value);
    if (!props.lazyRules) {
        validate();
    } else if (internalError.value) {
        internalError.value = false;
        errorMessage.value = '';
    }
};

const onBlur = () => {
    if (props.lazyRules) {
        validate();
    }
};

const isDestructive = computed(() => props.destructive || internalError.value);
const currentHint = computed(() => errorMessage.value || props.hint);
const inputId = computed(() => `ui-input-${Math.random().toString(36).substr(2, 9)}`);

const isTextareaLike = computed(() => props.textarea || props.tags);

const sizeClasses = computed(() => {
    if (props.size === 'sm') {
        return {
            wrapper: isTextareaLike.value ? 'tw-p-3 tw-px-3.5' : 'tw-py-2 tw-px-3.5',
            text: 'tw-text-md',
        };
    }
    return {
        wrapper: isTextareaLike.value ? 'tw-p-3 tw-px-3.5' : 'tw-py-2.5 tw-px-3.5',
        text: 'tw-text-md',
    };
});

const wrapperClasses = computed(() => {
    const base = [
        'tw-flex', 'tw-w-full', 'tw-rounded-lg', 'tw-shadow-xs',
        'tw-transition-all', 'tw-duration-200'
    ];

    const alignment = isTextareaLike.value ? 'tw-items-start' : 'tw-items-center';
    const gap = props.tags ? 'tw-gap-1.5' : 'tw-gap-2';
    const minHeight = isTextareaLike.value ? 'tw-min-h-[128px]' : '';

    if (props.disabled || props.readonly) {
        const stateStyles = props.disabled
            ? ['tw-bg-background-disabled-subtle', 'tw-border', 'tw-border-border-disabled', 'tw-cursor-not-allowed']
            : ['tw-bg-background-primary', 'tw-border', 'tw-border-border-primary'];
        return [...base, alignment, gap, sizeClasses.value.wrapper, minHeight, ...stateStyles];
    }

    if (isDestructive.value) {
        return [
            ...base, alignment, gap, sizeClasses.value.wrapper, minHeight, 'tw-bg-background-primary', 'tw-border',
            'focus-within:tw-border-2', 'tw-border-[var(--colors-border-border-errorsubtle)]',
            'focus-within:tw-border-border-error'
        ];
    }

    return [
        ...base, alignment, gap, sizeClasses.value.wrapper, minHeight, 'tw-bg-background-primary', 'tw-border',
        'tw-border-border-primary', 'hover:tw-border-border-brand',
        'focus-within:tw-border-2', 'focus-within:tw-border-border-brand'
    ];
});

const inputElementClasses = computed(() => {
    const classes = [sizeClasses.value.text];
    if (props.disabled) {
        classes.push('tw-text-text-disabled');
    } else if (props.modelValue) {
        classes.push('tw-text-text-primary');
    }
    if (props.textarea) {
        classes.push('tw-resize-none', 'tw-min-h-[120px]');
    }
    return classes;
});

const textClasses = computed(() => [
    sizeClasses.value.text,
    props.disabled ? 'tw-text-text-disabled' : 'tw-text-text-primary'
]);

const iconRightColorClass = computed(() => {
    if (isDestructive.value) return 'tw-text-text-error-primary';
    return 'tw-text-text-quaternary';
});

const hintClasses = computed(() => {
    const base = ['tw-mt-1.5', 'tw-text-sm'];
    if (isDestructive.value) {
        base.push('tw-text-text-error-primary');
    } else {
        base.push('tw-text-text-tertiary');
    }
    return base;
});
</script>