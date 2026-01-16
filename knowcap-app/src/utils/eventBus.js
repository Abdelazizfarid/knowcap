import { reactive } from 'vue'

class EventBus {
    constructor() {
        this.events = reactive({})
    }

    emit(event, data) {
        if (this.events[event]) {
            this.events[event].forEach(callback => {
                callback(data)
            })
        }
    }

    on(event, callback) {
        if (!this.events[event]) {
            this.events[event] = []
        }
        this.events[event].push(callback)
    }

    off(event, callback) {
        if (this.events[event]) {
            const index = this.events[event].indexOf(callback)
            if (index > -1) {
                this.events[event].splice(index, 1)
            }
        }
    }

    offAll(event) {
        if (this.events[event]) {
            this.events[event] = []
        }
    }

    once(event, callback) {
        const onceCallback = (data) => {
            callback(data)
            this.off(event, onceCallback)
        }
        this.on(event, onceCallback)
    }
}

export const eventBus = new EventBus()

export const EVENTS = {
    ARTIFACT_SELECTED: 'artifact:selected',
    ARTIFACT_BACK: 'artifact:back',
    ARTIFACT_UPDATED: 'artifact:updated',
    ARTIFACTS_LOADED: 'artifacts:loaded',
    ARTIFACTS_ERROR: 'artifacts:error',

    CHAT_HISTORY_OPEN: 'chat:history:open',
    CHAT_HISTORY_CLOSE: 'chat:history:close',
    CHAT_HISTORY_LOADED: 'chat:history:loaded',
    CHAT_HISTORY_ERROR: 'chat:history:error',
    CHAT_SELECTED: 'chat:selected',
    CHAT_CREATED: 'chat:created',
    CHAT_ERROR: 'chat:error',
    CHAT_CLEAR: 'chat:clear',
    CHAT_MESSAGES_LOADED: 'chat:messages:loaded',
    CHAT_MESSAGES_ERROR: 'chat:messages:error',
    MESSAGE_SENT: 'message:sent',
    MESSAGE_CREATED: 'message:created',
    MESSAGE_ERROR: 'message:error',
    MESSAGE_REGENERATE: 'message:regenerate',
    ARTIFACT_VERSION_UPDATED: 'artifact-version-updated',
    SOURCES_LOADED: 'sources:loaded',
    SOURCES_ERROR: 'sources:error',
    SOURCES_SELECTION_CHANGED: 'sources:selection:changed',
    SOURCES_CLEAR_ALL: 'sources:clear:all',
    SOURCES_REMOVE: 'sources:remove',
    SOURCES_SELECT_ALL: 'sources:select:all',
    SOURCES_ADD: 'sources:add',
    SOURCES_DISCOVER: 'sources:discover',

    MODAL_OPEN: 'modal:open',
    MODAL_CLOSE: 'modal:close',
    ADD_RESOURCE_OPEN: 'sources:modal:open',
    ADD_RESOURCE_CLOSE: 'sources:modal:close',
    SIDEBAR_TOGGLE: 'sidebar:toggle',
    SIDEBAR_COLLAPSE: 'sidebar:collapse',
    SIDEBAR_EXPAND: 'sidebar:expand',

    NOTIFICATION_SHOW: 'notification:show',
    NOTIFICATION_HIDE: 'notification:hide',

    APP_LOADING: 'app:loading',
    APP_ERROR: 'app:error',
    USER_LOGOUT: 'user:logout',

    PROJECT_MEMBERS_OPEN: 'project:members:open',
    PROJECT_MEMBERS_CLOSE: 'project:members:close',

    ALERT_SHOW: 'alert:show',
    ALERT_HIDE: 'alert:hide',


}

export function useEventBus() {
    const emit = (event, data) => eventBus.emit(event, data)
    const on = (event, callback) => eventBus.on(event, callback)
    const off = (event, callback) => eventBus.off(event, callback)
    const once = (event, callback) => eventBus.once(event, callback)

    return { emit, on, off, once, EVENTS }
}