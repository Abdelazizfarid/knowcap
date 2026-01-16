import { ref, computed, onUnmounted } from 'vue';
import { db } from 'src/boot/firebase';
import { collection, onSnapshot, orderBy, query, addDoc, Timestamp } from 'firebase/firestore';
import { useEventBus } from 'src/utils/eventBus';

export function useChatSidebar(projectId) {
    const { emit, EVENTS } = useEventBus();

    const projectChats = ref([]);
    const loading = ref(true);
    const error = ref(null);
    const selectedChat = ref(null);

    const messages = ref([]);
    const messagesLoading = ref(false);
    const messagesError = ref(null);
    let isInitialLoad = true;

    let unsubscribeChats = null;
    let unsubscribeMessages = null;

    const hasProcessingMessage = computed(() => {
        return messages.value.some(message => message.state === 'processing');
    });

    const processMessageParts = (parts) => {
        const textParts = parts.filter(part => part.type === 'text' || part.type === 'markdown');
        const artifactParts = parts.filter(part => part.type === 'artifact');
        const textContent = textParts.map(part => part.content).join('\n\n');
        const artifactUpdatedParts = parts.filter(part => part.type === 'artifact_update');
        return { textContent, artifactParts, artifactUpdatedParts };
    };

    const initializeChatsListener = () => {
        if (!projectId) {

            error.value = 'Project ID not found';
            loading.value = false;
            return;
        }

        try {
            const chatsRef = collection(db, 'Projects', projectId, 'Chats');
            const chatsQuery = query(chatsRef, orderBy('metadata.createdAt', 'desc'));

            unsubscribeChats = onSnapshot(
                chatsQuery,
                (snapshot) => {
                    const chats = [];
                    snapshot.forEach((doc) => {
                        const data = doc.data();
                        const createdAt = data.metadata?.createdAt;
                        const timeAgo = createdAt ? formatTimeAgo(createdAt.toDate()) : 'Unknown';

                        chats.push({
                            id: doc.id,
                            title: data.title || 'Untitled Chat',
                            projectId: data.projectId || projectId,
                            privacy: data.privacy || 'public',
                            metadata: {
                                createdBy: data.metadata?.createdBy || '',
                                createdAt: data.metadata?.createdAt,
                                updatedAt: data.metadata?.updatedAt
                            },
                            lastMessage: data.lastMessage || '',
                            timeAgo: timeAgo
                        });
                    });

                    projectChats.value = chats;
                    loading.value = false;
                    error.value = null;

                    emit(EVENTS.CHAT_HISTORY_LOADED, chats);
                },
                (err) => {
                    console.error('Error listening to chats:', err);
                    error.value = 'Failed to load chats. Please try again.';
                    loading.value = false;
                    emit(EVENTS.CHAT_HISTORY_ERROR, err.message);
                }
            );
        } catch (err) {
            console.error('Error setting up chats listener:', err);
            error.value = 'Failed to initialize chat listener.';
            loading.value = false;
            emit(EVENTS.CHAT_HISTORY_ERROR, err.message);
        }
    };

    const createNewChat = async (userDisplayName, userId) => {
        try {
            const chatData = {
                title: 'Untitled Chat',
                projectId: projectId,
                privacy: 'public',
                metadata: {
                    createdBy: userId,
                    createdAt: Timestamp.now(),
                    updatedAt: Timestamp.now()
                },
                lastMessage: ''
            };

            const chatsRef = collection(db, 'Projects', projectId, 'Chats');
            const docRef = await addDoc(chatsRef, chatData);

            const newChat = {
                id: docRef.id,
                title: chatData.title,
                projectId: chatData.projectId,
                privacy: chatData.privacy,
                metadata: chatData.metadata,
                lastMessage: chatData.lastMessage,
                timeAgo: 'Just now'
            };

            emit(EVENTS.CHAT_CREATED, newChat);
            return newChat;
        } catch (error) {
            console.error('Error creating new chat:', error);
            emit(EVENTS.CHAT_ERROR, error.message);
            throw error;
        }
    };

    const setupMessageListener = (chatId, onNewMessage) => {
        if (unsubscribeMessages) {
            unsubscribeMessages();
            unsubscribeMessages = null;
        }

        if (!chatId) {
            messages.value = [];
            return;
        }

        messagesLoading.value = true;
        messagesError.value = null;
        isInitialLoad = true;

        try {
            const messagesRef = collection(db, 'Projects', projectId, 'Chats', chatId, 'Messages');
            const messagesQuery = query(messagesRef, orderBy('metadata.createdAt', 'asc'));

            unsubscribeMessages = onSnapshot(messagesQuery, (snapshot) => {
                const previousMessages = [...messages.value];
                const chatMessages = [];

                snapshot.forEach((doc) => {
                    const data = doc.data();
                    const parts = data.parts || [];
                    const { textContent, artifactParts, artifactUpdatedParts } = processMessageParts(parts);

                    chatMessages.push({
                        id: doc.id,
                        textContent,
                        artifactUpdatedParts,
                        artifactParts,
                        isUser: data.senderId !== null,
                        timestamp: data.metadata.createdAt?.toDate() || new Date(),
                        state: data.state,
                        senderId: data.senderId,
                        sender: data.sender
                    });
                });

                if (!isInitialLoad) {
                    const newMessages = chatMessages.filter(m => !previousMessages.some(p => p.id === m.id));
                    newMessages.forEach(newMessage => {
                        if (!newMessage.isUser) {
                            Object.defineProperty(newMessage, '__shouldAnimate', {
                                value: false,
                                configurable: true,
                                writable: true,
                                enumerable: false
                            });
                        }
                    });
                }

                isInitialLoad = false;
                chatMessages.forEach(newMessage => {
                    if (!newMessage.isUser && newMessage.state === 'processed' && newMessage.textContent) {
                        const previousMessage = previousMessages.find(m => m.id === newMessage.id);
                        if (previousMessage?.state === 'processing' && newMessage.state === 'processed' && onNewMessage) {
                            onNewMessage(newMessage, true);
                        }
                    }
                });

                messages.value = chatMessages;
                messagesLoading.value = false;
                messagesError.value = null;

                emit(EVENTS.CHAT_MESSAGES_LOADED, { chatId, messages: chatMessages });
            }, (err) => {
                console.error('Error listening to messages:', err);
                messagesError.value = 'Failed to load messages. Please try again.';
                messagesLoading.value = false;
                emit(EVENTS.CHAT_MESSAGES_ERROR, err.message);
            });
        } catch (error) {
            console.error('Error setting up message listener:', error);
            messagesError.value = 'Failed to initialize message listener.';
            messagesLoading.value = false;
            emit(EVENTS.CHAT_MESSAGES_ERROR, error.message);
        }
    };

    const sendMessageWithChatCreation = async (
        messageText,
        currentChatId,
        userDisplayName,
        userId,
        selectedSources = []
    ) => {
        try {
            let chatId = currentChatId;
            let newChatCreated = null;

            if (!chatId) {
                const newChat = await createNewChat(userDisplayName, userId);
                chatId = newChat.id;
                newChatCreated = newChat;
            }

            const success = await createMessageInFirebase(
                chatId,
                messageText,
                true,
                userDisplayName,
                userId,
                selectedSources
            );

            return {
                success: success,
                newChat: newChatCreated,
                chatId: chatId
            };
        } catch (error) {
            console.error('Error in sendMessageWithChatCreation:', error);
            emit(EVENTS.MESSAGE_ERROR, error.message);
            return {
                success: false,
                error: error.message
            };
        }
    };

    const createMessageInFirebase = async (
        chatId,
        content,
        isUser,
        userDisplayName,
        userId,
        selectedSources = []
    ) => {
        try {
            const messageData = {
                sender: isUser ? userDisplayName : 'Knowcap AI',
                senderId: isUser ? userId : null,
                state: 'processing',
                context: selectedSources.map(source => source.id),
                parts: [{
                    type: 'text',
                    content: content
                }],
                metadata: {
                    createdBy: userId,
                    createdAt: Timestamp.now()
                }
            };

            const messagesRef = collection(db, 'Projects', projectId, 'Chats', chatId, 'Messages');
            const docRef = await addDoc(messagesRef, messageData);

            emit(EVENTS.MESSAGE_CREATED, { chatId, messageId: docRef.id });

            return true;
        } catch (error) {
            console.error('Error creating message:', error);
            emit(EVENTS.MESSAGE_ERROR, error.message);
            return false;
        }
    };

    const clearMessages = () => {
        messages.value = [];
        if (unsubscribeMessages) {
            unsubscribeMessages();
            unsubscribeMessages = null;
        }
    };

    const retryLoading = () => {
        error.value = null;
        loading.value = true;

        if (unsubscribeChats) {
            unsubscribeChats();
            unsubscribeChats = null;
        }

        setTimeout(() => {
            initializeChatsListener();
        }, 500);
    };

    const selectChat = (chat) => {
        selectedChat.value = chat;
        emit(EVENTS.CHAT_SELECTED, chat);
    };

    const findChatById = (chatId) => {
        return projectChats.value.find(c => c.id === chatId);
    };

    const cleanup = () => {
        if (unsubscribeChats) {
            unsubscribeChats();
            unsubscribeChats = null;
        }
        if (unsubscribeMessages) {
            unsubscribeMessages();
            unsubscribeMessages = null;
        }
    };

    const formatTimeAgo = (date) => {
        const now = new Date();
        const seconds = Math.floor((now - date) / 1000);

        let interval = seconds / 31536000;
        if (interval > 1) {
            const years = Math.floor(interval);
            return `${years}y ago`;
        }

        interval = seconds / 2592000;
        if (interval > 1) {
            const months = Math.floor(interval);
            return `${months}mo ago`;
        }

        interval = seconds / 86400;
        if (interval > 1) {
            const days = Math.floor(interval);
            return `${days}d ago`;
        }

        interval = seconds / 3600;
        if (interval > 1) {
            const hours = Math.floor(interval);
            return `${hours}h ago`;
        }

        interval = seconds / 60;
        if (interval > 1) {
            const minutes = Math.floor(interval);
            return `${minutes}m ago`;
        }

        return `${Math.floor(seconds)}s ago`;
    };

    onUnmounted(() => {
        cleanup();
    });

    return {
        projectChats,
        loading,
        error,
        selectedChat,
        initializeChatsListener,
        retryLoading,
        selectChat,
        findChatById,
        cleanup,
        messages,
        messagesLoading,
        messagesError,
        hasProcessingMessage,
        setupMessageListener,
        clearMessages,
        sendMessageWithChatCreation
    };
}