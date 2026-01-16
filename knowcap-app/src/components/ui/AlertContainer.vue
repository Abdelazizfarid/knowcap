<template>
    <div v-for="(position, positionKey) in alertsByPosition" :key="positionKey"
        :class="getContainerClasses(positionKey)">
        <transition-group name="alert" tag="div" :enter-active-class="getEnterActiveClass(positionKey)"
            :enter-from-class="getEnterFromClass(positionKey)" :enter-to-class="getEnterToClass(positionKey)"
            :leave-active-class="getLeaveActiveClass(positionKey)" :leave-from-class="getLeaveFromClass(positionKey)"
            :leave-to-class="getLeaveToClass(positionKey)">
            <UIAlert v-for="alert in position" :key="alert.id" :title="alert.title" :message="alert.message"
                :type="alert.type" :action-text="alert.actionText" :dismiss-text="alert.dismissText"
                @close="removeAlert(alert.id)" @action="handleAction(alert)" class="tw-mb-2" />
        </transition-group>
    </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useEventBus } from 'src/utils/eventBus';
import UIAlert from './UIAlert.vue';

const { on, off, EVENTS } = useEventBus();
const alerts = ref([]);

// Group alerts by position
const alertsByPosition = computed(() => {
    const grouped = {
        'top-left': [],
        'top': [],
        'top-right': [],
        'bottom-left': [],
        'bottom': [],
        'bottom-right': []
    };

    alerts.value.forEach(alert => {
        const position = alert.position || 'bottom';
        if (grouped[position]) {
            grouped[position].push(alert);
        }
    });

    // Filter out empty positions
    return Object.fromEntries(
        Object.entries(grouped).filter(([alerts]) => alerts.length > 0)
    );
});

// Get container positioning classes
const getContainerClasses = (position) => {
    const baseClasses = 'tw-fixed tw-z-[9999] tw-space-y-3 tw-max-w-sm tw-min-w-[250px]';

    const positionClasses = {
        'top-left': 'tw-top-4 tw-left-4',
        'top': 'tw-top-4 tw-left-1/2 tw--translate-x-1/2',
        'top-right': 'tw-top-4 tw-right-4',
        'bottom-left': 'tw-bottom-4 tw-left-4',
        'bottom': 'tw-bottom-4 tw-left-1/2 tw--translate-x-1/2',
        'bottom-right': 'tw-bottom-4 tw-right-4'
    };

    return `${baseClasses} ${positionClasses[position] || positionClasses['bottom']}`;
};

// Animation classes based on position
const getEnterActiveClass = () => 'tw-transition tw-duration-300 tw-ease-out';

const getEnterFromClass = (position) => {
    const animations = {
        'top-left': 'tw-transform tw--translate-x-full tw-opacity-0',
        'top': 'tw-transform tw--translate-y-full tw-opacity-0',
        'top-right': 'tw-transform tw-translate-x-full tw-opacity-0',
        'bottom-left': 'tw-transform tw--translate-x-full tw-opacity-0',
        'bottom': 'tw-transform tw-translate-y-full tw-opacity-0',
        'bottom-right': 'tw-transform tw-translate-x-full tw-opacity-0'
    };
    return animations[position] || animations['bottom'];
};

const getEnterToClass = () => 'tw-transform tw-translate-x-0 tw-translate-y-0 tw-opacity-100';

const getLeaveActiveClass = () => 'tw-transition tw-duration-300 tw-ease-in';

const getLeaveFromClass = () => 'tw-transform tw-translate-x-0 tw-translate-y-0 tw-opacity-100';

const getLeaveToClass = (position) => {
    const animations = {
        'top-left': 'tw-transform tw--translate-x-full tw-opacity-0',
        'top': 'tw-transform tw--translate-y-full tw-opacity-0',
        'top-right': 'tw-transform tw-translate-x-full tw-opacity-0',
        'bottom-left': 'tw-transform tw--translate-x-full tw-opacity-0',
        'bottom': 'tw-transform tw-translate-y-full tw-opacity-0',
        'bottom-right': 'tw-transform tw-translate-x-full tw-opacity-0'
    };
    return animations[position] || animations['bottom'];
};

const addAlert = (alertData) => {
    alerts.value.push(alertData);

    // Auto-hide after duration (if not persistent)
    if (!alertData.persistent && alertData.duration > 0) {
        setTimeout(() => {
            removeAlert(alertData.id);
        }, alertData.duration);
    }
};

const removeAlert = (id) => {
    const index = alerts.value.findIndex(alert => alert.id === id);
    if (index > -1) {
        const alert = alerts.value[index];
        if (alert.onClose) {
            alert.onClose();
        }
        alerts.value.splice(index, 1);
    }
};

const handleAction = (alert) => {
    if (alert.onAction) {
        alert.onAction();
    }
    // Optionally close the alert after action
    removeAlert(alert.id);
};

const hideAlert = ({ id }) => {
    removeAlert(id);
};

onMounted(() => {
    on(EVENTS.ALERT_SHOW, addAlert);
    on(EVENTS.ALERT_HIDE, hideAlert);
});

onUnmounted(() => {
    off(EVENTS.ALERT_SHOW, addAlert);
    off(EVENTS.ALERT_HIDE, hideAlert);
});
</script>