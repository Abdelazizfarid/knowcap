import { useEventBus } from 'src/utils/eventBus';

export function useAlert() {
    const { emit } = useEventBus();

    const alert = ({
        type = 'default',
        title,
        message,
        actionText = null,
        dismissText = null,
        duration = 5000, // Auto-hide after 5 seconds
        persistent = false, // Don't auto-hide if true
        position = 'bottom', // Default position
        onAction = null,
        onClose = null
    }) => {
        const alertData = {
            id: Date.now() + Math.random(), // Unique ID
            type,
            title,
            message,
            actionText,
            dismissText,
            duration,
            persistent,
            position,
            onAction,
            onClose
        };

        emit('alert:show', alertData);
        return alertData.id; // Return ID so caller can hide it manually if needed
    };

    const hideAlert = (id) => {
        emit('alert:hide', { id });
    };

    // Convenience methods for different alert types
    const success = (title, message, options = {}) =>
        alert({ type: 'success', title, message, ...options });

    const error = (title, message, options = {}) =>
        alert({ type: 'error', title, message, ...options });

    const warning = (title, message, options = {}) =>
        alert({ type: 'warning', title, message, ...options });

    const info = (title, message, options = {}) =>
        alert({ type: 'brand', title, message, ...options });

    return {
        alert,
        hideAlert,
        success,
        error,
        warning,
        info
    };
}