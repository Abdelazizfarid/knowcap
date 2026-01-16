// Shared event bus for project menu coordination
// This ensures all ProjectRow components share the same event bus
const projectMenuEvents = new Map();

export const emitProjectMenuEvent = (eventName, data) => {
    const listeners = projectMenuEvents.get(eventName) || [];
    listeners.forEach(callback => callback(data));
};

export const onProjectMenuEvent = (eventName, callback) => {
    if (!projectMenuEvents.has(eventName)) {
        projectMenuEvents.set(eventName, []);
    }
    projectMenuEvents.get(eventName).push(callback);
};

export const offProjectMenuEvent = (eventName, callback) => {
    const listeners = projectMenuEvents.get(eventName) || [];
    const index = listeners.indexOf(callback);
    if (index > -1) {
        listeners.splice(index, 1);
    }
};

