<template>
    <div
        class="tw-absolute tw-z-10 tw-mt-1 tw-w-[250px] tw-bg-background-primary tw-rounded-md tw-shadow-lg tw-border tw-border-border-secondary-alt">
        <div class="tw-p-1">
            <!-- Role options -->
            <div v-for="role in roles" :key="role" @click="selectRole(role)" :class="[
                'tw-px-2.5 tw-py-2 tw-rounded-md tw-cursor-pointer tw-text-sm tw-font-semibold',
                { 'tw-bg-background-secondary tw-text-text-secondary-hover': currentRole === role, 'tw-text-text-secondary hover:tw-bg-background-secondary': currentRole !== role }
            ]">
                {{ role }}
            </div>

            <!-- Divider -->
            <div class="tw-my-1 tw-h-px tw-bg-border-secondary"></div>

            <!-- Revoke Access -->
            <div @click="revokeAccess"
                class="tw-px-2.5 tw-py-2 tw-rounded-md tw-cursor-pointer tw-flex tw-items-center tw-gap-2 hover:tw-bg-background-secondary">
                <Icon name="x-icon" size="16" class="tw-text-text-error-primary" />
                <span class="tw-text-text-error-primary tw-text-sm tw-font-semibold">Revoke access</span>
            </div>
        </div>
    </div>
</template>

<script setup>
import Icon from 'src/components/icons/Icon.vue';

defineProps({
    currentRole: String,
});

const emit = defineEmits(['select-role', 'revoke-access']);

const roles = ['Admin', 'Member', 'Chat Only'];

const selectRole = (role) => {
    emit('select-role', role);
};

const revokeAccess = () => {
    emit('revoke-access');
};
</script>