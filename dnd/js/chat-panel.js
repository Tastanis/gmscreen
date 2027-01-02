(function () {
    // When Pusher is connected, polling is just a safety net for missed
    // events; we slow to 30s to keep socket-pool pressure off chat
    // (avoids ERR_INSUFFICIENT_RESOURCES on busy VTT tabs). When Pusher
    // is unavailable we fall back to the legacy fast-poll cadence so
    // chat still feels live.
    const FETCH_INTERVAL_PUSHER_MS = 30000;
    const FETCH_INTERVAL_FALLBACK_MS = 1500;
    const MAX_MESSAGES = 100;
    const clipModule = new URL('chat-clip.js', document.currentScript?.src || document.baseURI);
    clipModule.search = new URL(document.currentScript?.src || document.baseURI).search;
    let escapeListenerAttached = false;
    const CHAT_ENDPOINT = (typeof window !== 'undefined' && window.chatHandlerUrl)
        ? window.chatHandlerUrl
        : 'chat_handler.php';

    const chatEndpointBase = (() => {
        if (typeof window === 'undefined') {
            return '';
        }

        const ensureTrailingSlash = (value) => {
            if (typeof value !== 'string' || value === '') {
                return '/';
            }
            return value.endsWith('/') ? value : `${value}/`;
        };

        try {
            const endpointUrl = new URL(CHAT_ENDPOINT, window.location.href);
            const path = endpointUrl.pathname || '/';
            const basePath = path.endsWith('/') ? path : path.replace(/[^/]+$/, '');
            return `${endpointUrl.origin}${ensureTrailingSlash(basePath)}`;
        } catch (error) {
            try {
                const origin = window.location && window.location.origin ? window.location.origin : '';
                const path = window.location && window.location.pathname ? window.location.pathname : '';
                const basePath = path === '' ? '/' : path.replace(/[^/]*$/, '');
                return `${origin}${ensureTrailingSlash(basePath)}`;
            } catch (innerError) {
                return '';
            }
        }
    })();

    const decodeHtmlEntities = (() => {
        let textarea = null;
        return (value) => {
            if (typeof value !== 'string') {
                return '';
            }
            if (value.indexOf('&') === -1) {
                return value;
            }
            if (!textarea) {
                textarea = document.createElement('textarea');
            }
            textarea.innerHTML = value;
            return textarea.value;
        };
    })();

    function getDisplayText(value) {
        const decoded = decodeHtmlEntities(value);
        return typeof decoded === 'string' ? decoded : '';
    }

    function normalizeChatImageUrl(value) {
        if (typeof value !== 'string') {
            return '';
        }

        const trimmed = value.trim();
        if (trimmed === '') {
            return '';
        }

        const hasProtocol = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
        if (hasProtocol || trimmed.startsWith('//')) {
            return trimmed;
        }

        if (typeof window !== 'undefined' && trimmed.startsWith('/')) {
            const origin = window.location && window.location.origin ? window.location.origin : '';
            return origin ? `${origin}${trimmed}` : trimmed;
        }

        if (chatEndpointBase) {
            try {
                return new URL(trimmed, chatEndpointBase).toString();
            } catch (error) {
                // Fall through to the final attempt
            }
        }

        if (typeof window !== 'undefined') {
            try {
                return new URL(trimmed, window.location.href).toString();
            } catch (error) {
                return trimmed;
            }
        }

        return trimmed;
    }

    // options.headless: a hidden chat kept only so the page can post to chat (the Projects screen's project rolls,
    // campaign/index.php). It shows no toasts, whisper pop-ups or sounds and starts no Ask-a-Test, because the
    // visible chat on the same desk already does.
    function initChatPanel(isGM, currentUser, options) {
        const headless = Boolean(options && options.headless);
        // A detached project calculator sends its result but never reads or polls chat.
        const postOnly = headless && !!options.postOnly;
        const panel = document.getElementById('chat-panel');
        const toggleButton = document.getElementById('chat-panel-toggle');
        const closeButton = document.getElementById('chat-panel-close');
        const messageList = document.getElementById('chat-message-list');
        const form = document.getElementById('chat-input-form');
        const textarea = document.getElementById('chat-input');
        const sendButton = document.getElementById('chat-send-btn');
        const clearButton = document.getElementById('chat-clear-btn');
        const dropTarget = document.getElementById('chat-drop-target');
        const dropScope = (dropTarget && dropTarget.dataset && dropTarget.dataset.dropScope)
            ? dropTarget.dataset.dropScope
            : (panel && panel.dataset ? panel.dataset.dropScope : '');
        const restrictDropToPanel = dropScope === 'panel';
        if (restrictDropToPanel && dropTarget && panel && dropTarget.parentElement !== panel) {
            try {
                panel.appendChild(dropTarget);
            } catch (error) {
                // Ignore DOM move issues.
            }
        }
        const whisperContainer = document.getElementById('chat-whisper-targets');
        // options.whisperHost: a function giving the element whisper pop-outs go in, when that is not this page's
        // own #chat-whisper-popouts. The Table's chat is a window (a frame), and a pop-out inside it could not leave
        // it: "The whisper pop-out in chat is stuck in the chat. It should pop out as its own box." (Brandon,
        // November 10, 2026). The Table's chat page gives an element on the Table itself (table/chat.php).
        const ownWhisperPopoutHost = document.getElementById('chat-whisper-popouts');
        function getWhisperPopoutHost() {
            if (options && typeof options.whisperHost === 'function') {
                try {
                    const host = options.whisperHost();
                    if (host) {
                        return host;
                    }
                } catch (error) {
                    // Fall back to this page's own host.
                }
            }
            return ownWhisperPopoutHost;
        }
        // The window a pop-out is shown in (the Table's, when it is there), for its size.
        function popoutView(element) {
            return (element && element.ownerDocument && element.ownerDocument.defaultView) || window;
        }
        const whisperAlertHost = document.getElementById('chat-whisper-alerts');
        const sceneDisplay = document.getElementById('scene-display');
        const sceneMap = document.getElementById('scene-map');

        if (!panel || !toggleButton || !messageList || !form || !textarea || !sendButton) {
            return;
        }

        let isOpen = false;
        let fetchTimer = null;
        let fetchInProgress = false;
        let clearGeneration = 0, refreshRequested = false;
        function parentTable() {
            try { return window.parent !== window ? window.parent?.Table : null; } catch { return null; }
        }
        let fetchIntervalMs = FETCH_INTERVAL_FALLBACK_MS;
        let chatPusherClient = null;
        let chatPusherChannel = null;
        let chatPusherWasConnected = false;
        let latestServerTimestamp = '';
        let messages = [];
        let chatSyncChannel = null;
        let lightboxElements = null;
        let lastFocusedBeforeLightbox = null;
        const participants = Array.isArray(window.chatParticipants) ? window.chatParticipants.filter(Boolean) : [];
        const participantLookup = new Map();
        participants.forEach((participant) => {
            if (!participant || typeof participant.id !== 'string') {
                return;
            }
            const id = participant.id;
            const label = typeof participant.label === 'string' && participant.label.trim() !== ''
                ? participant.label
                : id;
            participantLookup.set(id, label);
        });
        const MAX_WHISPER_MESSAGES = 5;
        const whisperPopouts = new Map();
        const whisperMessages = new Map();
        const whisperButtons = new Map();
        const unreadWhispers = new Set();
        let whisperAudioContext = null;
        let hasCompletedInitialFetch = false;
        let whisperPopoutZIndex = 1600;
        let whisperPopoutStackOffset = 0;
        let activeWhisperDrag = null;

        // Chat notification toast queue
        const chatNotificationQueue = [];
        let chatNotificationActive = false;
        let chatNotificationHost = null;

        function ensureChatNotificationHost() {
            if (chatNotificationHost) {
                return chatNotificationHost;
            }
            chatNotificationHost = document.createElement('div');
            chatNotificationHost.className = 'chat-notification-host';
            chatNotificationHost.setAttribute('aria-live', 'polite');
            chatNotificationHost.setAttribute('aria-atomic', 'true');
            document.body.appendChild(chatNotificationHost);
            return chatNotificationHost;
        }

        function showNextChatNotification() {
            if (chatNotificationQueue.length === 0) {
                chatNotificationActive = false;
                return;
            }

            chatNotificationActive = true;
            const msg = chatNotificationQueue.shift();
            const host = ensureChatNotificationHost();

            const toast = document.createElement('div');
            toast.className = 'chat-notification-toast';

            const sender = document.createElement('div');
            sender.className = 'chat-notification-toast__sender';
            sender.textContent = getParticipantLabel(msg.user);

            const body = document.createElement('div');
            body.className = 'chat-notification-toast__body';

            if (msg.type === 'dice_roll') {
                body.textContent = msg.message || 'Rolled dice';
            } else if (msg.imageUrl) {
                body.textContent = 'Sent an image';
            } else {
                const text = msg.message || '';
                body.textContent = text.length > 120 ? text.substring(0, 120) + '…' : text;
            }

            toast.appendChild(sender);
            toast.appendChild(body);

            // Clicking the toast opens chat
            toast.addEventListener('click', () => {
                removeToast();
                setOpen(true);
            });

            host.appendChild(toast);

            const DISPLAY_DURATION = 4000;
            const FADE_DURATION = 300;

            const removeToast = () => {
                if (!toast.parentElement) {
                    return;
                }
                toast.classList.add('chat-notification-toast--exit');
                window.setTimeout(() => {
                    if (toast.parentElement) {
                        toast.parentElement.removeChild(toast);
                    }
                    showNextChatNotification();
                }, FADE_DURATION);
            };

            window.setTimeout(removeToast, DISPLAY_DURATION);
        }

        function queueChatNotification(message) {
            if (headless || !message || message.user === currentUser) {
                return;
            }
            // Only in the window being used (Brandon: not in every version of the chat that is open). The chat
            // button is still marked unread everywhere.
            if (typeof document.hasFocus === 'function' && !document.hasFocus()) {
                toggleButton.classList.add('chat-panel-toggle--unread');
                return;
            }
            chatNotificationQueue.push(message);
            toggleButton.classList.add('chat-panel-toggle--unread');
            if (!chatNotificationActive) {
                showNextChatNotification();
            }
        }

        const existingMessages = messageList.dataset.initialMessages;
        if (existingMessages) {
            try {
                const parsed = JSON.parse(existingMessages);
                if (Array.isArray(parsed)) {
                    messages = parsed
                        .map((msg) => normalizeChatMessage(msg))
                        .filter((msg) => Boolean(msg && msg.id));
                } else {
                    messages = [];
                }
            } catch (error) {
                messages = [];
            }
        }

        // Our POST can overtake the other players' earlier lines. Retain the same
        // tail the server has by timestamp. Pending lines cannot evict a saved one.
        function trimHistory(list, limit) {
            const saved = [], local = [];
            for (const line of list) (line.pending || line.error ? local : saved).push(line);
            saved.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
            list.splice(0, list.length, ...saved.slice(-limit), ...local.slice(-limit));
        }

        function trimMessages() {
            trimHistory(messages, MAX_MESSAGES);
        }

        function getParticipantLabel(id) {
            return participantLookup.get(id) || (/^player[ _-]*\d+$/i.test(id) ? 'Hero' : id || '');
        }

        function normalizeChatMessage(message) {
            if (!message || typeof message !== 'object') {
                return null;
            }

            const id = typeof message.id === 'string'
                ? message.id
                : (message.id !== undefined && message.id !== null ? String(message.id) : '');
            if (id === '') {
                return null;
            }

            const normalized = Object.assign({}, message, { id });
            normalized.message = getDisplayText(typeof message.message === 'string' ? message.message : '');
            if (message.projectComplete && message.user) {
                normalized.message = `Project complete! ${message.projectComplete} (${getParticipantLabel(message.user)})`;
            }
            if (typeof message.imageUrl === 'string') {
                normalized.imageUrl = normalizeChatImageUrl(message.imageUrl);
            } else {
                delete normalized.imageUrl;
            }
            if (typeof message.thumbnailUrl === 'string' && message.thumbnailUrl !== '') {
                normalized.thumbnailUrl = normalizeChatImageUrl(message.thumbnailUrl);
            } else {
                delete normalized.thumbnailUrl;
            }
            return normalized;
        }

        function getWhisperTargets() {
            return participants.filter((participant) => {
                if (!participant || typeof participant.id !== 'string') {
                    return false;
                }
                return participant.id !== currentUser;
            });
        }

        function ensureWhisperStore(targetId) {
            if (!whisperMessages.has(targetId)) {
                whisperMessages.set(targetId, []);
            }
            return whisperMessages.get(targetId);
        }

        function isWhisperPopoutOpen(targetId) {
            const popout = whisperPopouts.get(targetId);
            return Boolean(popout && popout.element && popout.element.classList.contains('chat-whisper-popout--open'));
        }

        function setWhisperButtonUnread(targetId, state) {
            const button = whisperButtons.get(targetId);
            if (!button) {
                if (!state) {
                    unreadWhispers.delete(targetId);
                } else {
                    unreadWhispers.add(targetId);
                }
                return;
            }

            if (state) {
                unreadWhispers.add(targetId);
                button.classList.add('chat-whisper-btn--unread');
                button.setAttribute('data-unread', 'true');
            } else {
                unreadWhispers.delete(targetId);
                button.classList.remove('chat-whisper-btn--unread');
                button.removeAttribute('data-unread');
            }
        }

        function renderWhisperButtons() {
            if (!whisperContainer) {
                return;
            }

            const targets = getWhisperTargets();
            whisperContainer.innerHTML = '';
            whisperButtons.clear();

            if (targets.length === 0) {
                whisperContainer.hidden = true;
                return;
            }

            whisperContainer.hidden = false;

            targets.forEach((participant) => {
                if (!participant || typeof participant.id !== 'string') {
                    return;
                }

                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'chat-whisper-btn';
                button.textContent = getParticipantLabel(participant.id);
                button.addEventListener('click', () => {
                    openWhisperPopout(participant.id);
                });
                whisperButtons.set(participant.id, button);
                if (unreadWhispers.has(participant.id)) {
                    button.classList.add('chat-whisper-btn--unread');
                    button.setAttribute('data-unread', 'true');
                }
                whisperContainer.appendChild(button);
            });
        }

        function bringWhisperPopoutToFront(popoutData) {
            if (!popoutData || !popoutData.element) {
                return;
            }
            whisperPopoutZIndex += 1;
            popoutData.element.style.zIndex = String(whisperPopoutZIndex);
        }

        function setWhisperPopoutPosition(popoutData, left, top) {
            if (!popoutData || !popoutData.element) {
                return;
            }

            const element = popoutData.element;
            const view = popoutView(element);
            const maxLeft = Math.max(0, view.innerWidth - element.offsetWidth);
            const maxTop = Math.max(0, view.innerHeight - element.offsetHeight);
            const clampedLeft = Math.min(Math.max(left, 0), maxLeft);
            const clampedTop = Math.min(Math.max(top, 0), maxTop);

            element.style.left = `${clampedLeft}px`;
            element.style.top = `${clampedTop}px`;
            element.style.right = 'auto';
            element.style.bottom = 'auto';
            popoutData.position = { left: clampedLeft, top: clampedTop };
        }

        function initializeWhisperPopoutPosition(popoutData) {
            if (!popoutData || !popoutData.element) {
                return;
            }

            window.requestAnimationFrame(() => {
                if (!popoutData || !popoutData.element) {
                    return;
                }

                const existing = popoutData.position;
                if (existing) {
                    setWhisperPopoutPosition(popoutData, existing.left, existing.top);
                    return;
                }

                const element = popoutData.element;
                const defaultLeft = 24 + (whisperPopoutStackOffset % 3) * 24;
                const defaultTop = Math.max(
                    24,
                    popoutView(element).innerHeight - element.offsetHeight - 24 - whisperPopoutStackOffset
                );
                whisperPopoutStackOffset = (whisperPopoutStackOffset + 48) % 240;
                setWhisperPopoutPosition(popoutData, defaultLeft, defaultTop);
            });
        }

        function initializeWhisperPopoutDrag(popoutData, dragHandle) {
            if (!popoutData || !popoutData.element || !dragHandle) {
                return;
            }

            dragHandle.addEventListener('pointerdown', (event) => {
                if (event.button !== undefined && event.button !== 0) {
                    return;
                }
                if (event.target && event.target.closest('.chat-whisper-popout__close')) {
                    return;
                }
                event.preventDefault();
                if (typeof dragHandle.setPointerCapture === 'function') {
                    dragHandle.setPointerCapture(event.pointerId);
                }
                const rect = popoutData.element.getBoundingClientRect();
                activeWhisperDrag = {
                    popoutData,
                    pointerId: event.pointerId,
                    offsetX: event.clientX - rect.left,
                    offsetY: event.clientY - rect.top
                };
                bringWhisperPopoutToFront(popoutData);
            });

            dragHandle.addEventListener('pointermove', (event) => {
                if (!activeWhisperDrag || event.pointerId !== activeWhisperDrag.pointerId) {
                    return;
                }
                event.preventDefault();
                const left = event.clientX - activeWhisperDrag.offsetX;
                const top = event.clientY - activeWhisperDrag.offsetY;
                setWhisperPopoutPosition(activeWhisperDrag.popoutData, left, top);
            });

            function endDrag(event) {
                if (!activeWhisperDrag || event.pointerId !== activeWhisperDrag.pointerId) {
                    return;
                }
                if (typeof dragHandle.releasePointerCapture === 'function') {
                    try {
                        dragHandle.releasePointerCapture(event.pointerId);
                    } catch (error) {
                        // Ignore failures when the pointer was not captured.
                    }
                }
                activeWhisperDrag = null;
            }

            dragHandle.addEventListener('pointerup', endDrag);
            dragHandle.addEventListener('pointercancel', endDrag);
            dragHandle.addEventListener('lostpointercapture', () => {
                activeWhisperDrag = null;
            });
        }

        function keepWhisperPopoutsInView() {
            whisperPopouts.forEach((popoutData) => {
                if (!popoutData || !popoutData.element || !popoutData.position) {
                    return;
                }
                setWhisperPopoutPosition(popoutData, popoutData.position.left, popoutData.position.top);
            });
        }
        window.addEventListener('resize', keepWhisperPopoutsInView);
        // Pop-outs shown on another page (the Table) follow that page's size, and go when this chat page goes
        // (its window closed or reloaded), so none is left behind that nothing answers.
        let foreignPopoutView = null;
        function watchForeignPopoutView(view) {
            if (!view || view === window || foreignPopoutView === view) {
                return;
            }
            foreignPopoutView = view;
            view.addEventListener('resize', keepWhisperPopoutsInView);
            window.addEventListener('pagehide', () => {
                try {
                    view.removeEventListener('resize', keepWhisperPopoutsInView);
                } catch (error) {
                    // The other page may already be gone.
                }
                whisperPopouts.forEach((popoutData) => {
                    if (popoutData && popoutData.element && popoutData.element.parentNode) {
                        popoutData.element.parentNode.removeChild(popoutData.element);
                    }
                });
                whisperPopouts.clear();
            });
        }

        function createWhisperPopout(targetId) {
            const whisperPopoutHost = getWhisperPopoutHost();
            if (!whisperPopoutHost) {
                return null;
            }
            watchForeignPopoutView(popoutView(whisperPopoutHost));

            const popout = document.createElement('div');
            popout.className = 'chat-whisper-popout';
            popout.setAttribute('role', 'dialog');
            popout.setAttribute('aria-live', 'polite');
            popout.setAttribute('aria-modal', 'false');
            popout.setAttribute('aria-hidden', 'true');
            popout.dataset.target = targetId;

            const header = document.createElement('div');
            header.className = 'chat-whisper-popout__header';

            const title = document.createElement('h4');
            title.className = 'chat-whisper-popout__title';
            title.textContent = `Whisper with ${getParticipantLabel(targetId)}`;

            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'chat-whisper-popout__close';
            closeBtn.setAttribute('aria-label', 'Close whisper window');
            closeBtn.innerHTML = '&times;';

            header.appendChild(title);
            header.appendChild(closeBtn);

            const messagesContainer = document.createElement('div');
            messagesContainer.className = 'chat-whisper-popout__messages';

            const formElement = document.createElement('form');
            formElement.className = 'chat-whisper-popout__form';
            formElement.noValidate = true;

            const textareaElement = document.createElement('textarea');
            textareaElement.className = 'chat-whisper-popout__textarea';
            textareaElement.rows = 3;
            textareaElement.placeholder = `Send a whisper to ${getParticipantLabel(targetId)}...`;

            const controls = document.createElement('div');
            controls.className = 'chat-whisper-popout__controls';

            const imageBtn = document.createElement('button');
            imageBtn.type = 'button';
            imageBtn.className = 'chat-whisper-popout__attach';
            imageBtn.textContent = 'Attach';
            imageBtn.setAttribute('aria-label', 'Attach image, GIF or MP4 to whisper');

            const fileInput = document.createElement('input');
            fileInput.type = 'file';
            fileInput.accept = 'image/*,video/mp4';
            fileInput.hidden = true;
            fileInput.setAttribute('aria-hidden', 'true');
            fileInput.tabIndex = -1;

            const sendBtn = document.createElement('button');
            sendBtn.type = 'submit';
            sendBtn.className = 'chat-whisper-popout__send';
            sendBtn.textContent = 'Send Whisper';

            imageBtn.addEventListener('click', () => {
                fileInput.value = '';
                fileInput.click();
            });

            fileInput.addEventListener('change', async () => {
                const [file] = fileInput.files || [];
                if (!file) {
                    return;
                }
                const popoutData = whisperPopouts.get(targetId);
                await handleWhisperImageUpload(targetId, file, popoutData);
                fileInput.value = '';
            });

            // The Director can ask the hero he is whispering to for a test, privately (js/ask-test.js).
            if (isGM && targetId !== 'GM' && window.AskTest) {
                const testBtn = document.createElement('button');
                testBtn.type = 'button';
                testBtn.className = 'chat-whisper-popout__attach chat-whisper-popout__test';
                testBtn.textContent = 'Test';
                testBtn.title = `Ask ${getParticipantLabel(targetId)} for a test, privately`;
                testBtn.dataset.askTestOpen = '';
                testBtn.dataset.askTestOnly = targetId;
                controls.appendChild(testBtn);
            }
            controls.appendChild(imageBtn);
            controls.appendChild(sendBtn);
            formElement.appendChild(textareaElement);
            formElement.appendChild(controls);
            formElement.appendChild(fileInput);

            formElement.addEventListener('submit', (event) => {
                event.preventDefault();
                handleWhisperSubmit(targetId, textareaElement, sendBtn);
            });

            textareaElement.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    formElement.requestSubmit();
                }
            });

            closeBtn.addEventListener('click', () => {
                closeWhisperPopout(targetId);
            });

            popout.appendChild(header);
            popout.appendChild(messagesContainer);
            popout.appendChild(formElement);

            whisperPopoutHost.appendChild(popout);

            const popoutData = {
                element: popout,
                messageContainer: messagesContainer,
                textarea: textareaElement,
                sendButton: sendBtn,
                imageButton: imageBtn,
                fileInput,
                position: null
            };
            whisperPopouts.set(targetId, popoutData);
            initializeWhisperPopoutDrag(popoutData, header);
            initializeWhisperPopoutPosition(popoutData);
            popout.addEventListener('pointerdown', () => {
                bringWhisperPopoutToFront(popoutData);
            });
            popout.addEventListener('focusin', () => {
                bringWhisperPopoutToFront(popoutData);
            });
            return popoutData;
        }

        function openWhisperPopout(targetId) {
            let popout = whisperPopouts.get(targetId);
            if (!popout) {
                popout = createWhisperPopout(targetId);
            }

            if (!popout || !popout.element) {
                return;
            }
            // Its box was taken off the page that showed it (the Table's): put it back.
            if (!popout.element.isConnected) {
                const host = getWhisperPopoutHost();
                if (host) {
                    host.appendChild(popout.element);
                }
            }

            popout.element.classList.add('chat-whisper-popout--open');
            popout.element.setAttribute('aria-hidden', 'false');
            initializeWhisperPopoutPosition(popout);
            bringWhisperPopoutToFront(popout);
            setWhisperButtonUnread(targetId, false);
            renderWhisperMessages(targetId);
            window.setTimeout(() => {
                popout.textarea.focus();
            }, 10);
        }

        function closeWhisperPopout(targetId) {
            const popout = whisperPopouts.get(targetId);
            if (!popout || !popout.element) {
                return;
            }

            popout.element.classList.remove('chat-whisper-popout--open');
            pausePreviews(popout.messageContainer);
            popout.element.setAttribute('aria-hidden', 'true');
        }

        function normalizeWhisperMessage(message, overrides = {}) {
            if (!message || typeof message !== 'object') {
                return null;
            }

            const sender = typeof message.user === 'string' ? message.user : '';
            const target = typeof message.target === 'string' ? message.target : '';
            const direction = sender === currentUser ? 'outgoing' : 'incoming';

            return {
                id: typeof message.id === 'string' ? message.id : '',
                timestamp: typeof message.timestamp === 'string' && message.timestamp !== ''
                    ? message.timestamp
                    : new Date().toISOString(),
                message: getDisplayText(typeof message.message === 'string' ? message.message : ''),
                imageUrl: normalizeChatImageUrl(message.imageUrl),
                thumbnailUrl: normalizeChatImageUrl(message.thumbnailUrl),
                user: sender,
                target,
                direction,
                pending: overrides.pending !== undefined ? overrides.pending : Boolean(message.pending),
                error: overrides.error !== undefined ? overrides.error : Boolean(message.error)
            };
        }

        function deriveWhisperPartner(message) {
            if (!message || typeof message !== 'object') {
                return '';
            }

            const sender = typeof message.user === 'string' ? message.user : '';
            const target = typeof message.target === 'string' ? message.target : '';

            if (sender === currentUser && target !== '') {
                return target;
            }

            if (target === currentUser && sender !== '') {
                return sender;
            }

            return '';
        }

        function renderWhisperMessages(targetId) {
            const popout = whisperPopouts.get(targetId);
            if (!popout || !popout.messageContainer) {
                return;
            }

            const store = ensureWhisperStore(targetId);
            const sorted = [...store].sort((a, b) => {
                const timeA = new Date(a.timestamp || 0).getTime();
                const timeB = new Date(b.timestamp || 0).getTime();
                return timeA - timeB;
            });

            releasePreviews(popout.messageContainer);
            popout.messageContainer.innerHTML = '';

            sorted.forEach((message) => {
                const item = document.createElement('div');
                item.className = 'chat-whisper-popout__message';
                if (message.direction === 'outgoing') {
                    item.classList.add('chat-whisper-popout__message--outgoing');
                }
                if (message.pending) {
                    item.classList.add('chat-whisper-popout__message--pending');
                }
                if (message.error) {
                    item.classList.add('chat-whisper-popout__message--error');
                }

                const meta = document.createElement('div');
                meta.className = 'chat-whisper-popout__meta';

                const author = document.createElement('span');
                author.textContent = message.direction === 'outgoing' ? 'You' : getParticipantLabel(message.user);

                const timestamp = document.createElement('span');
                if (message.pending) {
                    timestamp.textContent = 'Sending…';
                } else if (message.error) {
                    timestamp.textContent = 'Unconfirmed';
                } else {
                    timestamp.textContent = formatTimestamp(message.timestamp);
                }

                meta.appendChild(author);
                meta.appendChild(timestamp);

                const body = document.createElement('div');
                body.className = 'chat-whisper-popout__body';

                if (message.message) {
                    const text = document.createElement('div');
                    text.className = 'chat-whisper-popout__text';
                    text.textContent = message.message;
                    body.appendChild(text);
                }

                if (message.imageUrl) {
                    const imageWrapper = document.createElement('div');
                    imageWrapper.className = 'chat-whisper-popout__image';

                    const imageButton = document.createElement('button');
                    imageButton.type = 'button';
                    imageButton.className = 'chat-whisper-popout__thumbnail-button';

                    const image = createAttachment(message, true);

                    const handlePreview = (event) => {
                        event.preventDefault();
                        expandAttachment(message);
                    };

                    imageButton.addEventListener('click', handlePreview);
                    imageButton.setAttribute('aria-label', image.alt || 'Open attachment');

                    imageButton.appendChild(image);
                    imageWrapper.appendChild(imageButton);
                    body.appendChild(imageWrapper);
                }

                if (!message.message && !message.imageUrl) {
                    const text = document.createElement('div');
                    text.className = 'chat-whisper-popout__text';
                    text.textContent = '';
                    body.appendChild(text);
                }

                item.appendChild(meta);
                item.appendChild(body);

                popout.messageContainer.appendChild(item);
            });

            observePreviews(popout.messageContainer);
            popout.messageContainer.scrollTop = popout.messageContainer.scrollHeight;
        }

        function addOptimisticWhisper(targetId, message) {
            const normalized = normalizeWhisperMessage(message, { pending: true, error: false });
            if (!normalized) {
                return;
            }

            const store = ensureWhisperStore(targetId);
            store.push(normalized);
            trimHistory(store, MAX_WHISPER_MESSAGES);
            renderWhisperMessages(targetId);
        }

        function resolveWhisperMessage(targetId, tempId, serverMessage) {
            const normalized = normalizeWhisperMessage(serverMessage, { pending: false, error: false });
            if (!normalized) {
                return;
            }

            const store = ensureWhisperStore(targetId);
            const index = store.findIndex((entry) => entry.id === tempId || entry.id === normalized.id);
            if (index !== -1) {
                store[index] = normalized;
            } else {
                store.push(normalized);
            }

            trimHistory(store, MAX_WHISPER_MESSAGES);

            renderWhisperMessages(targetId);
        }

        function markWhisperMessageError(targetId, tempId) {
            const store = ensureWhisperStore(targetId);
            const index = store.findIndex((entry) => entry.id === tempId);
            if (index === -1) {
                return;
            }

            store[index] = Object.assign({}, store[index], {
                pending: false,
                error: true
            });
            renderWhisperMessages(targetId);
        }

        function playWhisperSound() {
            try {
                if (!whisperAudioContext) {
                    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                    if (!AudioContextClass) {
                        return;
                    }
                    whisperAudioContext = new AudioContextClass();
                }

                if (whisperAudioContext.state === 'suspended') {
                    whisperAudioContext.resume().catch(() => {});
                }

                const context = whisperAudioContext;
                const oscillator = context.createOscillator();
                const gain = context.createGain();

                oscillator.type = 'sine';
                oscillator.frequency.setValueAtTime(880, context.currentTime);

                gain.gain.setValueAtTime(0.0001, context.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.2, context.currentTime + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.4);

                oscillator.connect(gain);
                gain.connect(context.destination);

                oscillator.start();
                oscillator.stop(context.currentTime + 0.45);
            } catch (error) {
                // Ignore audio errors silently
            }
        }

        function showWhisperAlert(message) {
            if (!whisperAlertHost) {
                return;
            }

            const alert = document.createElement('div');
            alert.className = 'chat-whisper-alert';

            const title = document.createElement('div');
            title.className = 'chat-whisper-alert__title';
            title.textContent = `Whisper from ${getParticipantLabel(message.user)}`;

            const body = document.createElement('div');
            body.className = 'chat-whisper-alert__body';
            const alertText = message.message
                ? message.message
                : (message.imageUrl ? 'Sent an image' : '');
            body.textContent = alertText;

            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'chat-whisper-alert__close';
            closeBtn.setAttribute('aria-label', 'Dismiss whisper alert');
            closeBtn.innerHTML = '&times;';

            const removeAlert = () => {
                if (!alert.parentElement) {
                    return;
                }
                alert.parentElement.removeChild(alert);
            };

            closeBtn.addEventListener('click', removeAlert);

            alert.appendChild(closeBtn);
            alert.appendChild(title);
            alert.appendChild(body);

            whisperAlertHost.appendChild(alert);

            window.setTimeout(removeAlert, 6500);
        }

        function handleIncomingWhisper(serverMessage, { notify = true } = {}) {
            const partnerId = deriveWhisperPartner(serverMessage);
            if (!partnerId) {
                return;
            }

            const normalized = normalizeWhisperMessage(serverMessage, { pending: false, error: false });
            if (!normalized) {
                return;
            }

            const store = ensureWhisperStore(partnerId);
            const own = noticeDelivery(serverMessage);
            const existingIndex = normalized.id ? store.findIndex((entry) => entry.id === normalized.id || entry.id === own) : -1;
            const wasPending = existingIndex !== -1 ? Boolean(store[existingIndex].pending) : false;

            if (existingIndex !== -1) {
                store[existingIndex] = normalized;
            } else {
                store.push(normalized);
            }
            trimHistory(store, MAX_WHISPER_MESSAGES);

            if (normalized.direction === 'incoming' && notify && !headless) {
                const isNewMessage = existingIndex === -1 || wasPending;
                if (isNewMessage) {
                    openWhisperPopout(partnerId);
                    if (!isWhisperPopoutOpen(partnerId)) {
                        setWhisperButtonUnread(partnerId, true);
                    }
                    showWhisperAlert(normalized);
                    playWhisperSound();
                } else if (!isWhisperPopoutOpen(partnerId)) {
                    setWhisperButtonUnread(partnerId, true);
                }
            }

            renderWhisperMessages(partnerId);
        }

        function formatTimestamp(timestamp) {
            if (!timestamp) {
                return '';
            }

            const parsed = new Date(timestamp);
            if (Number.isNaN(parsed.getTime())) {
                return '';
            }

            return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }

        function showChatToast(message, type = 'error') {
            const existing = document.querySelector('.chat-toast');
            if (existing) {
                existing.parentElement.removeChild(existing);
            }

            const toast = document.createElement('div');
            toast.className = `chat-toast chat-toast--${type}`;
            toast.textContent = message;

            document.body.appendChild(toast);

            window.setTimeout(() => {
                toast.classList.add('chat-toast--hide');
                window.setTimeout(() => {
                    if (toast.parentElement) {
                        toast.parentElement.removeChild(toast);
                    }
                }, 220);
            }, 3200);
        }

        function getAbsoluteUrl(value) {
            if (!value) {
                return '';
            }

            const trimmed = typeof value === 'string' ? value.trim() : '';
            if (trimmed === '') {
                return '';
            }

            const hasProtocol = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
            if (hasProtocol || trimmed.startsWith('//')) {
                return trimmed;
            }

            if (typeof window !== 'undefined' && trimmed.startsWith('/')) {
                const origin = window.location && window.location.origin ? window.location.origin : '';
                return origin ? `${origin}${trimmed}` : trimmed;
            }

            if (chatEndpointBase) {
                try {
                    return new URL(trimmed, chatEndpointBase).toString();
                } catch (error) {
                    // Fall through to final attempt below
                }
            }

            if (typeof window !== 'undefined') {
                try {
                    return new URL(trimmed, window.location.href).toString();
                } catch (error) {
                    return trimmed;
                }
            }

            return trimmed;
        }

        function isSupportedImageUrl(url) {
            if (!url) {
                return false;
            }

            try {
                const base = chatEndpointBase || (typeof window !== 'undefined' ? window.location.href : undefined);
                const absolute = new URL(url, base);
                const path = absolute.pathname ? absolute.pathname.toLowerCase() : '';
                return /(\.png|\.jpe?g|\.gif|\.webp|\.bmp|\.svg)$/i.test(path);
            } catch (error) {
                return /(\.png|\.jpe?g|\.gif|\.webp|\.bmp|\.svg)$/i.test(url.toLowerCase());
            }
        }

        function isChatDropIgnored(event) {
            if (!event) {
                return false;
            }

            const isElement = typeof Element !== 'undefined' && event.target instanceof Element;
            const target = isElement
                ? event.target
                : (event.target && event.target.nodeType === 1 ? event.target : null);
            if (target && target.closest('[data-chat-drop-ignore="true"]')) {
                return true;
            }

            const x = Number.isFinite(event.clientX) ? event.clientX : null;
            const y = Number.isFinite(event.clientY) ? event.clientY : null;
            if (x === null || y === null) {
                return false;
            }

            if (typeof document !== 'undefined') {
                if (typeof document.elementsFromPoint === 'function') {
                    const elements = document.elementsFromPoint(x, y) || [];
                    return elements.some(function (element) {
                        return element instanceof Element
                            && Boolean(element.closest('[data-chat-drop-ignore="true"]'));
                    });
                }

                if (typeof document.elementFromPoint === 'function') {
                    const element = document.elementFromPoint(x, y);
                    if (element && element.closest('[data-chat-drop-ignore="true"]')) {
                        return true;
                    }
                }
            }

            return false;
        }

        // Keep each visible preview across chat redraws. The only network resource
        // used by a loop is a single sheet of twelve small, silent frames.
        const previewObservers = new WeakMap();
        const reusablePreviews = new Map();
        let clipDialog = null;

        function pausePreviews(container) {
            previewObservers.get(container)?.disconnect();
            for (const preview of container.querySelectorAll('[data-chat-preview]')) {
                preview.getAnimations().forEach(animation => animation.pause());
            }
        }

        function releasePreviews(container) {
            pausePreviews(container);
            reusablePreviews.clear();
            for (const preview of container.querySelectorAll('[data-chat-preview]')) {
                reusablePreviews.set(preview.dataset.chatPreview, preview);
            }
        }

        function observePreviews(container) {
            reusablePreviews.clear();
            if (headless || container.ownerDocument.hidden || container.closest('[aria-hidden="true"]') ||
                !container.querySelector('[data-chat-preview]')) return;
            const view = popoutView(container);
            const observer = new view.IntersectionObserver(entries => {
                for (const { target, isIntersecting } of entries) {
                    if (!target.isConnected) continue;
                    const visible = isIntersecting && !target.ownerDocument.hidden && !target.closest('[aria-hidden="true"]');
                    if (visible && !target.style.backgroundImage.startsWith('url(')) {
                        target.style.backgroundImage = 'url("' + target.dataset.chatPreview + '")';
                    }
                    let animation = target.getAnimations()[0];
                    if (visible && !animation && !view.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                        const frames = Array.from({ length: 12 }, (_, i) => ({
                            backgroundPosition: ((i % 4) * 100 / 3) + '% ' + (Math.floor(i / 4) * 50) + '%',
                            offset: i / 12, easing: 'steps(1, end)'
                        }));
                        frames.push({ backgroundPosition: '0% 0%', offset: 1 });
                        animation = target.animate(frames, { duration: 2000, iterations: Infinity });
                    }
                    if (visible) animation?.play();
                    else animation?.pause();
                }
            });
            previewObservers.set(container, observer);
            container.querySelectorAll('[data-chat-preview]').forEach(node => observer.observe(node));
        }

        function isClip(message) {
            return /\.(gif|mp4)(?:[?#]|$)/i.test(message.imageUrl) ||
                /\/chat_uploads\/clips\/[a-f0-9]{32}\.webp$/.test(message.imageUrl);
        }

        function createAttachment(message, whisper) {
            if (isClip(message)) {
                const label = /\.mp4(?:[?#]|$)/i.test(message.imageUrl) ? '▶ MP4' : 'GIF';
                const url = message.thumbnailUrl;
                if (url?.startsWith(chatEndpointBase + 'chat_uploads/clips/') &&
                    /\/chat_uploads\/clips\/[a-f0-9]{32}\.jpg$/.test(url)) {
                    const saved = reusablePreviews.get(url);
                    if (saved) {
                        reusablePreviews.delete(url);
                        return saved;
                    }
                    const tile = document.createElement('span');
                    tile.dataset.chatPreview = url;
                    tile.style.cssText = 'display:flex;align-items:end;width:min(180px,55vw);aspect-ratio:3/2;' +
                        'background:#17110d 0 0 / 400% 300% no-repeat;border-radius:8px;overflow:hidden;cursor:zoom-in';
                    const badge = document.createElement('span');
                    badge.style.cssText = 'margin:5px;padding:3px 6px;border-radius:4px;background:#100c09db;color:#ffe3ac;font:600 11px/1.3 system-ui';
                    badge.textContent = label;
                    tile.appendChild(badge);
                    return tile;
                }
                // Older GIFs and shared links may have no separate preview.
                if (!url || url === message.imageUrl) {
                    const prompt = document.createElement('span');
                    prompt.style.lineHeight = '2';
                    prompt.textContent = 'Open ' + label;
                    return prompt;
                }
            }
            const image = document.createElement('img');
            image.className = whisper ? 'chat-whisper-popout__thumbnail' : 'chat-message__image';
            image.alt = message.message || 'Shared image';
            image.loading = 'lazy';
            image.dataset.fullUrl = message.imageUrl;
            if (message.thumbnailUrl) image.dataset.thumbnailUrl = message.thumbnailUrl;
            if (!headless) image.src = message.thumbnailUrl || message.imageUrl;
            return image;
        }

        function expandAttachment(message) {
            if (!isClip(message)) {
                openImageLightbox(message.imageUrl, message.message || 'Shared image', message.message);
                return;
            }
            clipDialog?.close();
            const host = getWhisperPopoutHost()?.ownerDocument || document;
            const dialog = host.createElement('dialog');
            clipDialog = dialog;
            dialog.style.cssText = 'background:#17110d;border:1px solid #826436;border-radius:10px;padding:12px;max-width:94vw;color:#ffe3ac';
            dialog.setAttribute('aria-label', message.message || 'Chat clip');
            const close = host.createElement('button');
            close.textContent = 'Close ×';
            close.style.cssText = 'display:block;margin:0 0 8px auto;color:inherit;background:transparent;border:0;cursor:pointer';
            close.onclick = () => dialog.close();
            const video = /\.mp4(?:[?#]|$)/i.test(message.imageUrl);
            const player = host.createElement(video ? 'video' : 'img');
            player.style.cssText = 'display:block;max-width:88vw;max-height:75vh';
            if (video) {
                player.controls = true;
                player.playsInline = true;
                player.autoplay = true;
            } else {
                player.alt = message.message || 'Animation';
            }
            dialog.append(close, player);
            dialog.addEventListener('click', event => {
                if (event.target === dialog) dialog.close();
            });
            dialog.addEventListener('close', () => {
                if (video) player.pause();
                player.removeAttribute('src');
                if (video) player.load();
                dialog.remove();
                if (clipDialog === dialog) clipDialog = null;
            }, { once: true });
            host.body.appendChild(dialog);
            dialog.showModal();
            player.src = message.imageUrl;
        }

        window.addEventListener('pagehide', () => clipDialog?.close());
        document.addEventListener('visibilitychange', () => {
            observePreviewsAfterVisibilityChange(messageList);
            whisperPopouts.forEach(popout => observePreviewsAfterVisibilityChange(popout.messageContainer));
            // Retain background notification checks and catch up immediately
            // on return, including when an older request is still in flight.
            window.clearInterval(fetchTimer);
            fetchTimer = null;
            ensureInterval();
            if (!document.hidden) fetchMessages(true);
        });
        window.addEventListener('online', () => {
            if (!document.hidden) fetchMessages(true);
        });

        function observePreviewsAfterVisibilityChange(container) {
            pausePreviews(container);
            observePreviews(container);
        }

        function closeImageLightbox() {
            if (!lightboxElements) {
                return;
            }

            const { overlay, image, caption } = lightboxElements;
            if (!overlay.classList.contains('chat-image-lightbox--visible')) {
                return;
            }

            overlay.classList.remove('chat-image-lightbox--visible');
            overlay.setAttribute('aria-hidden', 'true');
            image.src = '';
            image.alt = '';
            caption.textContent = '';
            caption.hidden = true;

            if (lastFocusedBeforeLightbox && typeof lastFocusedBeforeLightbox.focus === 'function') {
                lastFocusedBeforeLightbox.focus();
            }

            lastFocusedBeforeLightbox = null;
        }

        function ensureImageLightbox() {
            if (lightboxElements) {
                return lightboxElements;
            }

            const overlay = document.createElement('div');
            overlay.className = 'chat-image-lightbox';
            overlay.setAttribute('aria-hidden', 'true');
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');

            const backdrop = document.createElement('div');
            backdrop.className = 'chat-image-lightbox__backdrop';

            const body = document.createElement('div');
            body.className = 'chat-image-lightbox__body';

            const closeButton = document.createElement('button');
            closeButton.type = 'button';
            closeButton.className = 'chat-image-lightbox__close';
            closeButton.setAttribute('aria-label', 'Close image preview');
            closeButton.innerHTML = '&times;';

            const image = document.createElement('img');
            image.className = 'chat-image-lightbox__image';
            image.alt = '';

            const caption = document.createElement('div');
            caption.className = 'chat-image-lightbox__caption';

            body.appendChild(closeButton);
            body.appendChild(image);
            body.appendChild(caption);

            overlay.appendChild(backdrop);
            overlay.appendChild(body);

            overlay.addEventListener('click', (event) => {
                if (event.target === overlay) {
                    closeImageLightbox();
                }
            });

            backdrop.addEventListener('click', closeImageLightbox);
            closeButton.addEventListener('click', closeImageLightbox);

            document.body.appendChild(overlay);

            lightboxElements = { overlay, image, caption, closeButton };
            return lightboxElements;
        }

        function openImageLightbox(src, altText, captionText) {
            if (!src) {
                return;
            }

            const elements = ensureImageLightbox();
            const { overlay, image, caption, closeButton } = elements;

            image.src = src;
            image.alt = altText || '';

            if (captionText) {
                caption.textContent = captionText;
                caption.hidden = false;
            } else {
                caption.textContent = '';
                caption.hidden = true;
            }

            overlay.classList.add('chat-image-lightbox--visible');
            overlay.setAttribute('aria-hidden', 'false');

            lastFocusedBeforeLightbox = document.activeElement;
            closeButton.focus();
        }

        if (!escapeListenerAttached) {
            document.addEventListener('keydown', (event) => {
                if (event.key === 'Escape') {
                    closeImageLightbox();
                }
            });
            escapeListenerAttached = true;
        }

        function normalizeMessageType(rawType) {
            if (!rawType) {
                return 'text';
            }
            return typeof rawType === 'string' ? rawType : 'text';
        }

        function createRollBreakdownList(payload) {
            const breakdown = Array.isArray(payload.breakdown) ? payload.breakdown : [];
            if (breakdown.length === 0) {
                return null;
            }

            const list = document.createElement('ul');
            list.className = 'chat-roll-card__breakdown';

            breakdown.forEach((entry) => {
                if (!entry || typeof entry !== 'object') {
                    return;
                }

                const item = document.createElement('li');
                if (entry.type === 'dice') {
                    const notation = entry.notation || 'Dice';
                    const rolls = Array.isArray(entry.rolls) ? entry.rolls.map((roll) => parseInt(roll, 10)).join(', ') : '';
                    const total = Number.isFinite(entry.total) ? entry.total : parseInt(entry.total, 10);
                    const totalText = Number.isFinite(total) ? ` = ${total}` : '';
                    item.textContent = `${notation}: [${rolls}]${totalText}`;
                } else if (entry.type === 'modifier') {
                    const value = Number.isFinite(entry.value) ? entry.value : parseInt(entry.value, 10) || 0;
                    const label = entry.notation || (value >= 0 ? `+${value}` : `${value}`);
                    item.textContent = `${label} modifier`;
                } else {
                    item.textContent = '';
                }
                list.appendChild(item);
            });

            return list.childElementCount > 0 ? list : null;
        }

        function appendRollSummary(card, payload) {
            if (!payload) {
                return;
            }

            const expression = payload.expression || (Array.isArray(payload.components) ? payload.components.filter(Boolean).join(' ') : '');
            const totalValue = Number.isFinite(payload.total) ? payload.total : parseInt(payload.total, 10);

            const headerRow = document.createElement('div');
            headerRow.className = 'chat-roll-card__row';

            const expressionSpan = document.createElement('span');
            expressionSpan.className = 'chat-roll-card__expression';
            expressionSpan.textContent = expression || 'Roll';

            const totalSpan = document.createElement('span');
            totalSpan.className = 'chat-roll-card__total';
            totalSpan.textContent = Number.isFinite(totalValue) ? `Total: ${totalValue}` : 'Total: -';

            headerRow.appendChild(expressionSpan);
            headerRow.appendChild(totalSpan);
            card.appendChild(headerRow);

            const breakdownList = createRollBreakdownList(payload);
            if (breakdownList) {
                card.appendChild(breakdownList);
            }
        }

        function createDiceRollCard(message) {
            const payload = message && message.payload ? message.payload : {};
            const card = document.createElement('div');
            card.className = 'chat-roll-card';
            appendRollSummary(card, payload);

            return card;
        }

        function createProjectRollCard(message) {
            const payload = message && message.payload ? message.payload : {};
            const status = (payload.status || 'pending').toLowerCase();
            const card = document.createElement('div');
            card.className = 'chat-roll-card chat-roll-card--project';

            const name = document.createElement('div');
            name.className = 'chat-roll-card__project-name';
            name.textContent = payload.projectName || 'Project Roll';
            card.appendChild(name);

            if (payload.slot) {
                const { actor, followerName, week, day, block } = payload.slot;
                const phase = { block1: 'Morning', block2: 'Afternoon', block3: 'Evening ½', block4: 'Night' }[block];
                const details = document.createElement('div');
                details.className = 'chat-roll-card__block';
                const who = getParticipantLabel(actor) + (followerName ? ' · ' + followerName : '');
                const recipient = actor !== payload.characterId ? ' → ' + getParticipantLabel(payload.characterId) : '';
                details.textContent = `Week ${week} · ${day[0].toUpperCase() + day.slice(1)} · ${phase}`;
                details.append(document.createElement('br'), who + recipient);
                card.appendChild(details);
            }
            appendRollSummary(card, payload);

            const statusLabel = document.createElement('div');
            statusLabel.className = `chat-roll-card__status chat-roll-card__status--${status}`;
            if (status === 'accepted') {
                statusLabel.textContent = 'Accepted';
            } else if (status === 'denied') {
                statusLabel.textContent = 'Denied';
            } else {
                statusLabel.textContent = isGM ? 'Awaiting decision' : 'Pending GM review';
            }

            if (isGM && status === 'pending' && !message.pending && !message.error) {
                const actions = document.createElement('div');
                actions.className = 'chat-roll-card__actions';

                const acceptBtn = document.createElement('button');
                acceptBtn.type = 'button';
                acceptBtn.className = 'chat-roll-card__btn chat-roll-card__btn--accept';
                acceptBtn.textContent = 'Accept';

                const denyBtn = document.createElement('button');
                denyBtn.type = 'button';
                denyBtn.className = 'chat-roll-card__btn chat-roll-card__btn--deny';
                denyBtn.textContent = 'Deny';

                const buttons = [acceptBtn, denyBtn];

                acceptBtn.addEventListener('click', () => {
                    handleProjectRollDecision(message, 'accepted', buttons);
                });

                denyBtn.addEventListener('click', () => {
                    handleProjectRollDecision(message, 'denied', buttons);
                });

                actions.appendChild(acceptBtn);
                actions.appendChild(denyBtn);
                card.appendChild(actions);
            } else {
                card.appendChild(statusLabel);
            }

            return card;
        }

        function createMessageElement(message) {
            const messageType = normalizeMessageType(message.type);

            if (messageType === 'whisper') {
                return null;
            }

            const wrapper = document.createElement('div');
            wrapper.className = 'chat-message';
            // When and who, for pages that group lines or add day dividers (the Table's chat window).
            if (message.timestamp) wrapper.dataset.ts = String(message.timestamp);
            // A line the board wrote itself is its own "person" (lines in a row from it group together).
            const boardSpeaker = typeof message.speaker === 'string' ? message.speaker.trim() : '';
            wrapper.dataset.user = boardSpeaker ? `board:${boardSpeaker}` : String(message.user || '');

            const messageText = getDisplayText(typeof message.message === 'string' ? message.message : '');

            if (message.user === currentUser && messageType !== 'project_roll') {
                wrapper.classList.add('chat-message--self');
            }

            if (message.pending) {
                wrapper.classList.add('chat-message--pending');
            }

            if (message.error) {
                wrapper.classList.add('chat-message--error');
            }

            if (messageType === 'dice_roll') {
                wrapper.classList.add('chat-message--dice-roll');
            }

            if (messageType === 'project_roll') {
                const status = (message.payload && message.payload.status) ? message.payload.status.toLowerCase() : 'pending';
                wrapper.classList.add('chat-message--project-roll');
                wrapper.classList.add(`chat-message--project-roll-${status}`);
            }

            const meta = document.createElement('div');
            meta.className = 'chat-message__meta';

            const userSpan = document.createElement('span');
            // Use the same roster name as whispers.
            userSpan.textContent = getParticipantLabel(message.user) || 'Unknown';
            // Written by the board (a zone ticking, a trigger made ready, a push's result), not said by a person: it is
            // shown under the board's name. Whose page worked it out is in the tooltip.
            if (boardSpeaker) {
                userSpan.title = `Written by the board, from ${userSpan.textContent}'s page`;
                userSpan.textContent = boardSpeaker;
                wrapper.classList.add('chat-message--board');
            }
            meta.appendChild(userSpan);

            const timeSpan = document.createElement('span');
            timeSpan.textContent = message.error ? 'Unconfirmed' : message.pending ? 'Sending…' : formatTimestamp(message.timestamp);
            meta.appendChild(timeSpan);

            const body = document.createElement('div');
            body.className = 'chat-message__text';

            if (messageType === 'dice_roll') {
                body.appendChild(createDiceRollCard(message));
            } else if (messageType === 'project_roll') {
                body.appendChild(createProjectRollCard(message));
            } else if (message.imageUrl) {
                body.classList.add('chat-message__text--image');

                const imageLink = document.createElement('a');
                imageLink.href = message.imageUrl;
                imageLink.target = '_blank';
                imageLink.rel = 'noopener noreferrer';
                imageLink.className = 'chat-message__image-link';

                const image = createAttachment(message, false);

                const handleImageInteraction = (event) => {
                    event.preventDefault();
                    expandAttachment(message);
                };

                imageLink.setAttribute('aria-label', image.alt || 'Open attachment');
                imageLink.addEventListener('click', handleImageInteraction);

                imageLink.appendChild(image);
                body.appendChild(imageLink);

                if (messageText) {
                    const caption = document.createElement('div');
                    caption.className = 'chat-message__caption';
                    caption.textContent = messageText;
                    body.appendChild(caption);
                }
            } else {
                body.textContent = messageText;
            }

            wrapper.appendChild(meta);
            wrapper.appendChild(body);

            // A line the site wrote for two people only (the result of a test the Director asked for).
            if (Array.isArray(message.only)) {
                const others = message.only
                    .filter((id) => id !== currentUser)
                    .map((id) => (id === 'GM' ? 'the Director' : getParticipantLabel(id)));
                const note = document.createElement('div');
                note.className = 'chat-message__only';
                note.textContent = `Only you and ${others.join(' and ') || 'the Director'} see this.`;
                wrapper.appendChild(note);
            }

            return wrapper;
        }

        function updateMessageFromServer(serverMessage) {
            if (!serverMessage || !serverMessage.id) {
                return;
            }

            const messageType = normalizeMessageType(serverMessage.type);
            if (messageType === 'whisper') {
                handleIncomingWhisper(serverMessage, { notify: serverMessage.user !== currentUser });
                return;
            }

            const normalized = normalizeChatMessage(serverMessage);
            if (!normalized) {
                return;
            }

            const own = noticeDelivery(serverMessage);
            const index = messages.findIndex((msg) => msg.id === normalized.id || msg.id === own);
            if (index !== -1) {
                const existing = messages[index] || {};
                messages[index] = Object.assign({}, existing, normalized, { pending: false, error: false });
            } else {
                messages.push(Object.assign({ pending: false, error: false }, normalized));
            }

            trimMessages();
            renderMessages();
        }

        function broadcastChatMessageUpdate(serverMessage) {
            if (!chatSyncChannel || !serverMessage || !serverMessage.id) {
                return;
            }
            chatSyncChannel.postMessage({
                type: 'chat-message-updated',
                message: serverMessage
            });
        }

        // A deleted project or two older projects with one title require an
        // explicit choice. Never preselect the old array position.
        function chooseProjectTarget(message, result) {
            const host = getWhisperPopoutHost()?.ownerDocument || document;
            const dialog = host.createElement('dialog');
            dialog.setAttribute('aria-label', 'Choose a project');
            dialog.style.cssText = 'margin:auto;background:#17110d;border:1px solid #826436;border-radius:10px;padding:16px;width:min(26rem,90vw);box-sizing:border-box;color:#ffe3ac;overflow-wrap:anywhere;line-height:1.4';
            const reason = host.createElement('p');
            reason.style.marginBottom = '12px';
            reason.textContent = result.error;
            const label = host.createElement('label');
            label.textContent = `Which project should receive the points for “${message.payload.projectName}” (${getParticipantLabel(message.payload.characterId)})?`;
            const select = host.createElement('select');
            select.style.cssText = 'display:block;width:100%;margin:12px 0;padding:8px;border-radius:5px;color:#fce5bb;background:#2a211a;border:1px solid #826436;font:inherit';
            select.append(new Option('Choose a project…', ''));
            result.choices.forEach(({ key, index, name, points, total }) => {
                select.append(new Option(`#${Number(index) + 1} ${name} (${points}${total ? '/' + total : ''} points)`, key));
            });
            label.appendChild(select);
            const cancel = host.createElement('button'), award = host.createElement('button');
            cancel.textContent = 'Keep pending';
            award.textContent = `Award ${message.payload.total} points`;
            for (const button of [cancel, award]) {
                button.type = 'button';
                button.style.cssText = 'min-height:38px;padding:6px 9px;margin:3px;cursor:pointer;background:#2b2019;color:#ffe3ac;border-radius:5px;border:1px solid #826436';
            }
            select.onchange = () => {
                award.disabled = !select.value;
                award.style.background = select.value ? '#d5a955' : '#342c26';
                award.style.color = select.value ? '#21150c' : '#c5b6a1';
                award.style.cursor = select.value ? 'pointer' : 'default';
            };
            select.onchange();
            cancel.onclick = () => dialog.close();
            award.onclick = () => dialog.close(select.value);
            dialog.append(reason, label, cancel, award);
            host.body.appendChild(dialog);
            return new Promise(resolve => {
                dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue); }, { once: true });
                dialog.showModal();
            });
        }

        async function handleProjectRollDecision(message, status, buttons) {
            if (!message || !message.id) {
                return;
            }

            const previousStatus = message.payload && message.payload.status ? message.payload.status : 'pending';
            if (previousStatus === status) {
                return;
            }

            const controls = Array.isArray(buttons) ? buttons : [];
            controls.forEach((btn) => {
                if (btn) {
                    btn.disabled = true;
                }
            });

            try {
                const params = new URLSearchParams();
                params.append('action', 'chat_update_roll');
                params.append('messageId', message.id);
                params.append('status', status);
                let data;
                for (;;) {
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), 15000);
                    try {
                        const response = await fetch(CHAT_ENDPOINT, {
                            method: 'POST', signal: controller.signal,
                            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                            body: params.toString()
                        });
                        if (!response.ok) throw new Error('Failed to update roll');
                        data = await response.json();
                    } finally { clearTimeout(timer); }
                    if (data?.success || !data?.choices?.length || status !== 'accepted') break;
                    const choice = await chooseProjectTarget(message, data);
                    if (!choice) {
                        controls.forEach(button => { if (button) button.disabled = false; });
                        return;
                    }
                    params.set('targetProject', choice);
                }
                if (!data || !data.success || !data.message) {
                    throw new Error(data && data.error ? data.error : 'Failed to update roll');
                }

                updateMessageFromServer(data.message);
                broadcastChatMessageUpdate(data.message);

                const resolvedStatus = data.message && data.message.payload && data.message.payload.status
                    ? String(data.message.payload.status).toLowerCase()
                    : status;
                if (resolvedStatus === 'accepted'
                    && data.changed !== false
                    && !data.award?.replayed
                    && typeof window.handleAcceptedProjectRoll === 'function') {
                    // The server selects the stable project and returns its confirmed total.
                    window.handleAcceptedProjectRoll(data.award ?? null);
                }

                const toastMessage = resolvedStatus === 'accepted' ? 'Project roll accepted' : resolvedStatus === 'denied' ? 'Project roll denied' : 'Project roll updated';
                showChatToast(toastMessage, 'success');
            } catch (error) {
                controls.forEach((btn) => {
                    if (btn) {
                        btn.disabled = false;
                    }
                });
                showChatToast(error.message || 'Failed to update roll', 'error');
            }
        }

        function renderMessages() {
            releasePreviews(messageList);
            messageList.innerHTML = '';

            const sorted = [...messages].sort((a, b) => {
                const timeA = new Date(a.timestamp || 0).getTime();
                const timeB = new Date(b.timestamp || 0).getTime();
                return timeA - timeB;
            });

            for (const message of sorted) {
                const element = createMessageElement(message);
                if (element) {
                    messageList.appendChild(element);
                }
            }

            observePreviews(messageList);
            if (headless) return;
            applyChatImageTiering();
            setupChatImageObserver();

            messageList.scrollTop = messageList.scrollHeight;
        }

        function applyChatImageTiering() {
            const allImages = Array.from(messageList.querySelectorAll('img.chat-message__image'));
            if (allImages.length === 0) {
                return;
            }

            // Images are in DOM order (oldest first), reverse to get newest first
            const reversed = [...allImages].reverse();

            reversed.forEach((img, index) => {
                if (index === 0) {
                    // Prefer the thumbnail even for the newest message.
                    img.src = img.dataset.thumbnailUrl || img.dataset.fullUrl || img.src;
                    img.loading = 'eager';
                } else if (index >= 1 && index <= 5) {
                    // Images 2-6: thumbnail (already set by createMessageElement), eager load
                    img.loading = 'eager';
                } else {
                    // Images 7+: defer loading until scrolled into view
                    const thumbOrFull = img.dataset.thumbnailUrl || img.dataset.fullUrl || img.src;
                    img.dataset.originalSrc = thumbOrFull;
                    img.removeAttribute('src');
                    img.alt = '[image — scroll to load]';
                    img.loading = 'lazy';
                }
            });
        }

        let chatImageObserver = null;

        function setupChatImageObserver() {
            if (chatImageObserver) {
                chatImageObserver.disconnect();
            }

            chatImageObserver = new IntersectionObserver((entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        const img = entry.target;
                        if (img.dataset.originalSrc && !img.src) {
                            img.src = img.dataset.originalSrc;
                            img.alt = img.dataset.fullUrl ? 'Shared image' : (img.alt || 'Shared image');
                        }
                        chatImageObserver.unobserve(img);
                    }
                }
            }, {
                root: messageList,
                rootMargin: '200px'
            });

            const deferredImages = messageList.querySelectorAll('img.chat-message__image[data-original-src]');
            deferredImages.forEach((img) => {
                if (!img.src) {
                    chatImageObserver.observe(img);
                }
            });
        }

        function setOpen(state) {
            isOpen = state;
            panel.classList.toggle('chat-panel--open', state);
            panel.classList.toggle('chat-panel--closed', !state);
            if (document.body) {
                document.body.classList.toggle('chat-panel-is-open', state);
            }
            panel.setAttribute('aria-hidden', state ? 'false' : 'true');
            observePreviewsAfterVisibilityChange(messageList);
            toggleButton.setAttribute('aria-expanded', state ? 'true' : 'false');
            toggleButton.textContent = state ? 'Close Chat' : 'Open Chat';
            document.dispatchEvent(new CustomEvent('chat-panel:toggle', {
                detail: {
                    open: state,
                    panel
                }
            }));

            if (state) {
                // Clear notification queue and remove any visible toasts when chat opens
                chatNotificationQueue.length = 0;
                chatNotificationActive = false;
                if (chatNotificationHost) {
                    chatNotificationHost.innerHTML = '';
                }
                toggleButton.classList.remove('chat-panel-toggle--unread');
                textarea.focus();
            }
        }

        function ensureInterval() {
            if (postOnly) return;
            if (fetchTimer === null) {
                const interval = document.hidden ? Math.max(fetchIntervalMs, 15000) : fetchIntervalMs;
                fetchTimer = window.setInterval(fetchMessages, interval);
            }
        }

        function setFetchCadence(nextMs) {
            if (typeof nextMs !== 'number' || nextMs <= 0 || nextMs === fetchIntervalMs) {
                return;
            }
            fetchIntervalMs = nextMs;
            if (fetchTimer !== null) {
                window.clearInterval(fetchTimer);
                fetchTimer = null;
                ensureInterval();
            }
        }

        function initChatPusher() {
            const config = (typeof window !== 'undefined' && window.chatPusherConfig)
                ? window.chatPusherConfig
                : null;
            if (!config || !config.key || !config.channel) {
                return;
            }
            if (typeof window === 'undefined' || typeof window.Pusher !== 'function') {
                return;
            }

            try {
                chatPusherClient = new window.Pusher(config.key, {
                    cluster: config.cluster || 'us3',
                    forceTLS: true,
                    disableStats: true,
                });

                chatPusherChannel = chatPusherClient.subscribe(config.channel);
                // A single action can publish many lines. Pull them together, keeping
                // the existing safety poll for hidden pages and catch-up on return.
                let notification = null;
                chatPusherChannel.bind('chat-updated', () => {
                    if (notification !== null || document.hidden) return;
                    notification = window.setTimeout(() => {
                        notification = null;
                        if (!document.hidden) fetchMessages(true);
                    }, 120);
                });

                chatPusherClient.connection.bind('connected', () => {
                    // Safety-net cadence is sufficient once the websocket
                    // is alive — pushed events drive the UI.
                    setFetchCadence(FETCH_INTERVAL_PUSHER_MS);
                    // On *re*-connect (not the initial connect), catch up
                    // on any messages that landed during the gap.
                    if (chatPusherWasConnected) {
                        fetchMessages(true);
                    }
                    chatPusherWasConnected = true;
                });

                // If the websocket goes away, fall back to fast polling so
                // chat keeps flowing while reconnect is in progress.
                const handleDrop = () => setFetchCadence(FETCH_INTERVAL_FALLBACK_MS);
                chatPusherClient.connection.bind('disconnected', handleDrop);
                chatPusherClient.connection.bind('unavailable', handleDrop);
                chatPusherClient.connection.bind('failed', handleDrop);
            } catch (error) {
                chatPusherClient = null;
                chatPusherChannel = null;
            }
        }

        function updateLatestTimestamp(candidate) {
            if (!candidate) {
                return;
            }

            if (!latestServerTimestamp) {
                latestServerTimestamp = candidate;
                return;
            }

            const currentTime = new Date(latestServerTimestamp).getTime();
            const candidateTime = new Date(candidate).getTime();
            if (!Number.isNaN(candidateTime) && candidateTime > currentTime) {
                latestServerTimestamp = candidate;
            }
        }

        // Several Table windows share one top document. Queue concurrent finishes there once.
        function celebrateProject(message) {
            let doc = document;
            try { doc = window.top.document; } catch (_) { /* cross-origin embed */ }
            const state = doc.projectCelebrations ||= { seen: new Set(), queue: [] };
            if (state.seen.has(message.id)) return;
            state.seen.add(message.id);
            // Chat only retains the latest 100 entries.
            if (state.seen.size > 200) state.seen.delete(state.seen.values().next().value);
            state.queue.push(message);
            if (state.queue.length > 1) return;
            function show() {
                const item = state.queue[0];
                const banner = doc.createElement('button');
                banner.type = 'button';
                banner.setAttribute('aria-live', 'polite');
                banner.title = 'Dismiss';
                banner.style.cssText = 'position:fixed;left:50%;top:24%;transform:translateX(-50%);z-index:2147483647;width:min(680px,92vw);padding:28px 18px;border:2px solid #dbb367;border-radius:12px;background:radial-gradient(ellipse at top,#49321b,#150e09);color:#f4cc7c;box-shadow:0 12px 60px #000b,inset 0 0 0 5px #20170f;font:700 17px Georgia;letter-spacing:2px;cursor:pointer;white-space:normal';
                banner.textContent = '✦  PROJECT COMPLETE  ✦';
                const title = doc.createElement('strong');
                title.style.cssText = 'display:block;font:700 clamp(26px,5vw,48px) Georgia;color:#fff2ce;letter-spacing:normal;overflow-wrap:anywhere;margin:12px 0';
                title.textContent = item.projectComplete;
                banner.append(title, getParticipantLabel(item.user).toUpperCase());
                doc.body.append(banner);
                const dismiss = () => {
                    if (!banner.isConnected) return;
                    banner.remove();
                    state.queue.shift();
                    if (state.queue.length) show();
                };
                banner.onclick = dismiss;
                doc.defaultView.setTimeout(dismiss, 8000);
            }
            show();
        }

        function mergeMessages(incoming) {
            if (!Array.isArray(incoming) || incoming.length === 0) {
                hasCompletedInitialFetch = true;
                return;
            }

            const idToIndex = new Map();
            messages.forEach((msg, index) => {
                if (msg && msg.id) {
                    idToIndex.set(msg.id, index);
                }
            });

            let hasChanges = false;
            for (const message of incoming) {
                if (!message || !message.id) {
                    continue;
                }

                updateLatestTimestamp(message.timestamp);

                const messageType = normalizeMessageType(message.type);
                if (messageType === 'whisper') {
                    const shouldNotify = hasCompletedInitialFetch && message.user !== currentUser;
                    handleIncomingWhisper(message, { notify: shouldNotify });
                    continue;
                }

                const normalized = normalizeChatMessage(message);
                if (!normalized) {
                    continue;
                }

                const own = noticeDelivery(message);
                if (idToIndex.has(normalized.id) || idToIndex.has(own)) {
                    const idx = idToIndex.get(normalized.id) ?? idToIndex.get(own);
                    messages[idx] = Object.assign({}, messages[idx], normalized, { pending: false, error: false });
                    idToIndex.set(normalized.id, idx);
                } else {
                    messages.push(Object.assign({}, normalized, { pending: false, error: false }));

                    if (hasCompletedInitialFetch && normalized.projectComplete) celebrateProject(normalized);
                    // Queue chat notification if panel is closed and this is not the initial fetch
                    if (hasCompletedInitialFetch && !isOpen && normalized.user !== currentUser) {
                        queueChatNotification(normalized);
                    }
                }

                hasChanges = true;
            }

            if (hasChanges) {
                trimMessages();
                renderMessages();
            }

            hasCompletedInitialFetch = true;
        }

        // A different window may have cleared chat, or private lines may have
        // pushed a clip out of the server's 100-message window.
        function reconcileHistory(oldest, knownIds) {
            const cutoff = Date.parse(oldest);
            // Only expire confirmed entries that predate this request. An
            // optimistic message or a later send may already be on screen.
            const keep = message => message.pending || message.error || !knownIds.has(message.id)
                || (oldest && !(Date.parse(message.timestamp) < cutoff));
            const kept = messages.filter(keep);
            if (kept.length !== messages.length) {
                messages = kept;
                renderMessages();
            }
            whisperMessages.forEach((history, id) => {
                const recent = history.filter(keep);
                if (recent.length === history.length) return;
                whisperMessages.set(id, recent);
                renderWhisperMessages(id);
            });
            if (!oldest) {
                latestServerTimestamp = '';
                chatNotificationQueue.length = 0;
                toggleButton.classList.remove('chat-panel-toggle--unread');
            }
        }

        async function fetchMessages(fresh = false) {
            if (postOnly) return;
            if (window.navigator?.onLine === false) return;
            if (fetchInProgress) {
                if (fresh) refreshRequested = true;
                return;
            }

            fetchInProgress = true;
            const generation = clearGeneration;
            const knownIds = new Set(messages.map(m => m.id));
            whisperMessages.forEach(history => history.forEach(m => knownIds.add(m.id)));
            try {
                const params = new URLSearchParams();
                params.append('action', 'chat_fetch');
                if (latestServerTimestamp) {
                    params.append('since', latestServerTimestamp);
                }
                const knownRollStatuses = {};
                messages.forEach((message) => {
                    if (normalizeMessageType(message && message.type) !== 'project_roll' || !message.id) {
                        return;
                    }
                    const status = message.payload && message.payload.status
                        ? String(message.payload.status).toLowerCase()
                        : 'pending';
                    knownRollStatuses[message.id] = status;
                });
                params.append('knownRollStatuses', JSON.stringify(knownRollStatuses));

                const read = async () => {
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), 12000);
                    try {
                        const response = await fetch(CHAT_ENDPOINT, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                            body: params.toString(), signal: controller.signal
                        });
                        return response.ok ? await response.json() : null;
                    } finally { clearTimeout(timer); }
                };
                const table = parentTable();
                const cursor = new URL(CHAT_ENDPOINT, location.href).href + '?' + params.toString();
                if (fresh) table?.invalidateRead?.('chat');
                const data = table?.sharedRead ? await table.sharedRead(window, currentUser, 'chat', cursor, read) : await read();
                if (generation !== clearGeneration) return;
                if (data && data.success) {
                    if (data.oldest !== undefined) reconcileHistory(data.oldest, knownIds);
                    mergeMessages(data.messages || []);
                    updateLatestTimestamp(data.latest);
                    if (window.AskTest && typeof window.AskTest.noticed === 'function') {
                        window.AskTest.noticed(data.tests);
                    }
                }
            } catch (error) {
                // Swallow errors to keep polling running
            } finally {
                fetchInProgress = false;
                if (refreshRequested) { refreshRequested = false; fetchMessages(true); }
            }
        }

        async function requestChatClear() {
            if (!isGM) {
                throw new Error('Only the GM can clear the chat.');
            }

            const params = new URLSearchParams();
            params.append('action', 'chat_clear');

            const response = await fetch(CHAT_ENDPOINT, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded'
                },
                body: params.toString()
            });

            if (!response.ok) {
                throw new Error('Failed to clear chat history.');
            }

            const data = await response.json();
            if (!data || !data.success) {
                throw new Error((data && data.error) || 'Failed to clear chat history.');
            }

            clearGeneration++;
            parentTable()?.invalidateRead?.('chat');
            messages = [];
            whisperMessages.clear();
            whisperPopouts.forEach((_, id) => renderWhisperMessages(id));
            latestServerTimestamp = '';
            if (messageList && messageList.dataset) {
                messageList.dataset.initialMessages = '[]';
            }

            renderMessages();
            showChatToast('Chat history cleared.', 'success');
            return true;
        }

        async function handleWhisperSubmit(targetId, textareaElement, sendBtn) {
            if (!textareaElement) {
                return;
            }

            const text = textareaElement.value.trim();
            if (text === '') {
                return;
            }

            textareaElement.value = '';
            if (sendBtn) {
                sendBtn.disabled = true;
            }

            let tempId = null;

            try {
                const result = await sendChatMessage({
                    message: text,
                    type: 'whisper',
                    target: targetId,
                    onOptimistic: (optimisticMessage) => {
                        tempId = optimisticMessage && optimisticMessage.id ? optimisticMessage.id : null;
                        addOptimisticWhisper(targetId, optimisticMessage);
                    },
                    onSuccess: (serverMessage) => {
                        if (tempId) {
                            resolveWhisperMessage(targetId, tempId, serverMessage);
                        } else {
                            handleIncomingWhisper(serverMessage, { notify: false });
                        }
                    },
                    onError: () => {
                        if (tempId) {
                            markWhisperMessageError(targetId, tempId);
                        }
                    }
                });

                if (!result && tempId) {
                    markWhisperMessageError(targetId, tempId);
                }
            } catch (error) {
                if (tempId) {
                    markWhisperMessageError(targetId, tempId);
                }
                showChatToast('Failed to send whisper', 'error');
            } finally {
                if (sendBtn) {
                    sendBtn.disabled = false;
                }
                textareaElement.focus();
            }
        }

        async function handleWhisperImageUpload(targetId, file, popoutData = null) {
            if (!file) {
                return;
            }

            if (!targetId || typeof targetId !== 'string') {
                showChatToast('Invalid whisper target', 'error');
                return;
            }

            if (!isImageFile(file)) {
                showChatToast('Choose an image, GIF or MP4.', 'error');
                return;
            }

            const textareaElement = popoutData && popoutData.textarea ? popoutData.textarea : null;
            const sendBtn = popoutData && popoutData.sendButton ? popoutData.sendButton : null;
            const imageBtn = popoutData && popoutData.imageButton ? popoutData.imageButton : null;

            const previousSendDisabled = sendBtn ? sendBtn.disabled : false;
            const previousImageDisabled = imageBtn ? imageBtn.disabled : false;

            if (sendBtn) {
                sendBtn.disabled = true;
            }
            if (imageBtn) {
                imageBtn.disabled = true;
            }

            const caption = textareaElement ? textareaElement.value.trim() : '';

            try {
                const sent = await uploadFileForChat(file, { type: 'whisper', target: targetId, caption });
                if (sent === false) return;
                if (textareaElement) {
                    textareaElement.value = '';
                }
            } catch (error) {
                const errorMessage = error && error.message ? error.message : 'Failed to send image';
                showChatToast(errorMessage, 'error');
            } finally {
                if (sendBtn) {
                    sendBtn.disabled = previousSendDisabled;
                }
                if (imageBtn) {
                    imageBtn.disabled = previousImageDisabled;
                }
                if (textareaElement) {
                    textareaElement.focus();
                }
            }
        }

        async function handleSend(event) {
            event.preventDefault();
            const text = textarea.value.trim();
            if (text === '') {
                return;
            }

            textarea.value = '';
            sendButton.disabled = true;

            try {
                await sendChatMessage({ message: text });
            } finally {
                sendButton.disabled = false;
                textarea.focus();
            }
        }

        function resolvePendingMessage(tempId, serverMessage) {
            const index = messages.findIndex((message) => message.id === tempId);
            if (index !== -1) {
                messages.splice(index, 1);
            }

            updateMessageFromServer(serverMessage);
        }

        function markMessageError(tempId) {
            const index = messages.findIndex((message) => message.id === tempId);
            if (index !== -1) {
                messages[index].pending = false;
                messages[index].error = true;
                renderMessages();
            }
        }

        // Messages go to the server one at a time, in the order they were written. Whatever writes several lines
        // (an ability: its roll, its damage, its conditions) can then write them all at once without waiting for
        // each to be answered, and they still arrive in order (December 2, 2026: on a slow night every line an
        // ability wrote held the ability up until the server had answered).
        let sendsInOrder = Promise.resolve();
        function sentInOrder(send) {
            const mine = sendsInOrder.then(send);
            sendsInOrder = mine.then(() => {}, () => {});
            return mine;
        }

        // Polling can see our saved line before the POST finishes. It is an equally
        // good acknowledgement and can release the next line without a second send.
        const awaitingChat = new Map();
        function noticeDelivery(message) {
            const key = message.user === currentUser && message.clientMessageId;
            if (!key) return null;
            awaitingChat.get(key)?.({ success: true, message });
            return key;
        }

        async function deliverChat(body, id, generation, { media, dated }) {
            const budget = media ? 60000 : dated ? 15000 : 5000;
            const observed = new Promise(resolve => awaitingChat.set(id, resolve));
            // Only ordinary messages get a single transport retry. Project slots
            // and uploads keep their own confirmation and recovery flows.
            const attempts = media || dated ? 1 : 2;
            try {
                for (let attempt = 1; attempt <= attempts; attempt++) {
                    if (generation !== clearGeneration) return null;
                    const controller = new AbortController();
                    let timer;
                    try {
                        const deadline = new Promise((_, reject) => {
                            timer = window.setTimeout(() => reject(new Error('Chat delivery unconfirmed.')), budget);
                        });
                        const post = fetch(CHAT_ENDPOINT, { method: 'POST', body, signal: controller.signal })
                            .then(response => response.ok ? response.json() : { success: false, error: 'Chat request failed.' });
                        // Include the response body in the deadline. Some transports can
                        // stall after sending headers or ignore cancellation.
                        return await Promise.race([post, observed, deadline]);
                    } catch (error) {
                        if (attempt === attempts || navigator.onLine === false) throw error;
                    } finally {
                        window.clearTimeout(timer);
                        controller.abort();
                    }
                }
            } finally {
                awaitingChat.delete(id);
            }
        }

        async function sendChatMessage({ message = '', imageUrl = '', thumbnailUrl = '', media = null, type = 'text', payload = null, target = '', speaker = '', onOptimistic = null, onSuccess = null, onError = null }) {
            const text = typeof message === 'string' ? message.trim() : '';
            const displayText = getDisplayText(text);
            const image = typeof imageUrl === 'string' ? imageUrl.trim() : '';
            const normalizedImage = image ? normalizeChatImageUrl(image) : '';
            const thumbnail = typeof thumbnailUrl === 'string' ? thumbnailUrl.trim() : '';
            const normalizedType = typeof type === 'string' && type.trim() !== '' ? type.trim() : 'text';
            const payloadObject = payload && typeof payload === 'object' ? payload : null;
            const normalizedTarget = typeof target === 'string' ? target.trim() : '';
            const isWhisper = normalizedType === 'whisper';

            if (text === '' && image === '' && !payloadObject) {
                return false;
            }

            const generation = clearGeneration;
            const tempId = `temp-${window.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(16).slice(2)}`;
            const optimisticMessage = {
                id: tempId,
                timestamp: new Date().toISOString(),
                user: currentUser || 'You',
                message: displayText,
                type: normalizedType,
                pending: true,
                error: false
            };
            const boardSpeaker = typeof speaker === 'string' && normalizedType === 'text' ? speaker.trim().slice(0, 40) : '';
            if (boardSpeaker) {
                optimisticMessage.speaker = boardSpeaker;
            }

            if (image) {
                optimisticMessage.imageUrl = normalizedImage || image;
            }

            if (thumbnail) {
                optimisticMessage.thumbnailUrl = normalizeChatImageUrl(thumbnail);
            }

            if (payloadObject) {
                try {
                    optimisticMessage.payload = JSON.parse(JSON.stringify(payloadObject));
                } catch (error) {
                    optimisticMessage.payload = payloadObject;
                }
            }

            if (isWhisper) {
                if (normalizedTarget === '') {
                    return false;
                }
                optimisticMessage.target = normalizedTarget;
                if (typeof onOptimistic === 'function') {
                    onOptimistic(optimisticMessage);
                } else {
                    addOptimisticWhisper(normalizedTarget, optimisticMessage);
                }
            } else {
                messages.push(optimisticMessage);
                trimMessages();
                renderMessages();
            }

            try {
                const params = new URLSearchParams();
                params.append('action', 'chat_send');
                params.append('clientMessageId', tempId);
                if (text !== '') {
                    params.append('message', text);
                }
                if (image !== '') {
                    params.append('imageUrl', image);
                }
                if (thumbnail !== '') {
                    params.append('thumbnailUrl', thumbnail);
                }
                if (normalizedType !== 'text' || payloadObject) {
                    params.append('type', normalizedType);
                }
                if (boardSpeaker) {
                    params.append('speaker', boardSpeaker);
                }
                if (payloadObject) {
                    try {
                        params.append('payload', JSON.stringify(payloadObject));
                    } catch (error) {
                        // Ignore serialization error
                    }
                }
                if (isWhisper && normalizedTarget !== '') {
                    params.append('target', normalizedTarget);
                }

                let body = params;
                if (media) {
                    body = new FormData();
                    params.forEach((value, key) => body.append(key, value));
                    body.append('clip', media.clip, 'clip');
                    body.append('preview', media.preview, 'preview.jpg');
                }
                const data = await sentInOrder(() => deliverChat(body, tempId, generation, {
                    media: Boolean(media), dated: Boolean(payloadObject?.slot),
                }));
                if (generation !== clearGeneration) return false;
                if (data && data.success && data.message) {
                    // Only a complete history poll advances the cursor. An
                    // acknowledgement can overtake another participant's line.
                    parentTable()?.invalidateRead?.('chat');
                    if (isWhisper) {
                        if (typeof onSuccess === 'function') {
                            onSuccess(data.message);
                        } else {
                            resolveWhisperMessage(normalizedTarget, tempId, data.message);
                        }
                    } else {
                        resolvePendingMessage(tempId, data.message);
                        if (data.message.payload?.slot) broadcastChatMessageUpdate(data.message);
                    }
                    return true;
                }

                if (isWhisper) {
                    if (typeof onError === 'function') {
                        onError(data && data.error ? data.error : null);
                    }
                    markWhisperMessageError(normalizedTarget, tempId);
                } else {
                    markMessageError(tempId);
                    if (typeof onError === 'function') onError(data?.error, data);
                }
                showChatToast(data && data.error ? data.error : 'Failed to send message', 'error');
            } catch (error) {
                if (generation !== clearGeneration) return false;
                if (isWhisper) {
                    if (typeof onError === 'function') {
                        onError(error);
                    }
                    markWhisperMessageError(normalizedTarget, tempId);
                } else {
                    markMessageError(tempId);
                    if (typeof onError === 'function') onError(error);
                }
                showChatToast('Delivery unconfirmed. Check chat before resending.', 'error');
            }

            return false;
        }

        function handleTextareaKeydown(event) {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                form.requestSubmit();
            }
        }

        function isChatPanelOpenNow() {
            if (typeof isOpen === 'boolean') {
                return isOpen;
            }
            return panel.classList.contains('chat-panel--open');
        }

        function shouldHandleDrag(event) {
            if (!event.dataTransfer) {
                return false;
            }
            const types = Array.from(event.dataTransfer.types || []);
            const hasSupportedType = types.includes('Files') || types.includes('text/uri-list') || types.includes('text/plain');
            if (!hasSupportedType) {
                return false;
            }
            if (isChatDropIgnored(event)) {
                return false;
            }
            if (isDragOverScene(event)) {
                return false;
            }
            if (restrictDropToPanel) {
                if (!isChatPanelOpenNow()) {
                    return false;
                }
                if (!isEventWithinElement(event, panel)) {
                    return false;
                }
            }
            return true;
        }

        function isDragOverScene(event) {
            if (isEventWithinElement(event, sceneMap)) {
                return true;
            }
            if (!sceneMap && isEventWithinElement(event, sceneDisplay)) {
                return true;
            }
            return false;
        }

        function isEventWithinElement(event, element) {
            if (!event || !element) {
                return false;
            }

            if (event.target instanceof Node && element.contains(event.target)) {
                return true;
            }

            if (typeof event.composedPath === 'function') {
                const path = event.composedPath();
                if (Array.isArray(path) && path.includes(element)) {
                    return true;
                }
            }

            if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
                const rect = element.getBoundingClientRect();
                const x = event.clientX;
                const y = event.clientY;
                if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
                    return true;
                }
            }

            return false;
        }

        function isImageFile(file) {
            if (!file) {
                return false;
            }

            if (file.type === 'video/mp4' || /\.mp4$/i.test(file.name) || file.type?.startsWith('image/')) {
                return true;
            }

            const name = file.name || '';
            return /(\.png|\.jpe?g|\.gif|\.webp|\.bmp|\.svg)$/i.test(name);
        }

        let preparingClip = false;
        async function uploadFileForChat(file, { type = 'text', target = '', caption = '' } = {}) {
            if (file.type === 'image/gif' || file.type === 'video/mp4' || /\.(gif|mp4)$/i.test(file.name)) {
                if (preparingClip) throw new Error('Wait for the current clip to finish.');
                preparingClip = true;
                const attach = document.getElementById('chat-attach');
                if (attach) {
                    attach.disabled = true;
                    attach.textContent = '…';
                }
                try {
                    const { prepareClip } = await import(clipModule.href);
                    const media = await prepareClip(file);
                    return await sendChatMessage({ type, target, message: caption || file.name || 'Clip', media });
                } finally {
                    preparingClip = false;
                    if (attach) {
                        attach.disabled = false;
                        attach.textContent = '+';
                    }
                }
            }
            const formData = new FormData();
            formData.append('action', 'chat_upload');
            formData.append('file', file);

            const response = await fetch(CHAT_ENDPOINT, {
                method: 'POST',
                body: formData
            });

            if (!response.ok) {
                throw new Error('Failed to upload file');
            }

            const data = await response.json();
            if (data && data.success && data.url) {
                const normalizedType = typeof type === 'string' && type.trim() !== '' ? type.trim() : 'text';
                const normalizedTarget = typeof target === 'string' ? target.trim() : '';
                const normalizedCaption = typeof caption === 'string' ? caption.trim() : '';

                const payload = {
                    message: normalizedCaption !== '' ? normalizedCaption : (file.name || ''),
                    imageUrl: data.url,
                    thumbnailUrl: data.thumbnailUrl || ''
                };

                if (normalizedType !== 'text') {
                    payload.type = normalizedType;
                }

                if (normalizedType === 'whisper' && normalizedTarget !== '') {
                    payload.target = normalizedTarget;
                }

                const result = await sendChatMessage(payload);
                if (!result) {
                    throw new Error('Failed to send image');
                }
                return;
            }

            throw new Error(data && data.error ? data.error : 'Failed to upload file');
        }

        async function handleFileDrop(fileList) {
            const files = Array.from(fileList || []);
            if (files.length === 0) {
                return;
            }

            for (const file of files) {
                if (!isImageFile(file)) {
                    showChatToast('Choose an image, GIF or MP4.', 'error');
                    continue;
                }

                try {
                    await uploadFileForChat(file);
                } catch (error) {
                    showChatToast(error.message || 'Failed to upload file', 'error');
                }
            }
        }

        // Follower portraits are small JPEGs held on the private roster. Only
        // an explicit share creates an attachment. Never post the data URL.
        async function sendPortrait(photo) {
            if (typeof photo !== 'string' || photo.length > 200000 ||
                !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]*={0,2}$/.test(photo)) {
                throw new Error('Choose a valid follower portrait.');
            }
            const bytes = Uint8Array.from(atob(photo.slice(photo.indexOf(',') + 1)), c => c.charCodeAt(0));
            await uploadFileForChat(new File([bytes], 'Follower portrait.jpg', { type: 'image/jpeg' }));
        }

        async function processDroppedUrl(rawData) {
            if (!rawData) {
                showChatToast('Only image URLs can be dropped into chat.', 'error');
                return;
            }

            const cleaned = rawData.trim().split('\n')[0];
            if (cleaned.startsWith('data:image/jpeg;base64,')) {
                try { await sendPortrait(cleaned); }
                catch (error) { showChatToast(error.message || 'Could not share the portrait.', 'error'); }
                return;
            }
            if (cleaned === '') {
                showChatToast('Only image URLs can be dropped into chat.', 'error');
                return;
            }

            const absolute = getAbsoluteUrl(cleaned);
            if (!isSupportedImageUrl(absolute)) {
                showChatToast('Only image URLs can be dropped into chat.', 'error');
                return;
            }

            await sendChatMessage({ imageUrl: absolute });
        }

        function showDropTarget() {
            if (!dropTarget) {
                return;
            }
            if (restrictDropToPanel && !isChatPanelOpenNow()) {
                return;
            }
            dropTarget.hidden = false;
            dropTarget.setAttribute('aria-hidden', 'false');
        }

        function hideDropTarget() {
            if (!dropTarget) {
                return;
            }
            dropTarget.hidden = true;
            dropTarget.setAttribute('aria-hidden', 'true');
        }

        const picker = document.getElementById('chat-attachment');
        document.getElementById('chat-attach')?.addEventListener('click', () => picker.click());
        picker?.addEventListener('change', async () => {
            const files = [...picker.files];
            picker.value = '';
            await handleFileDrop(files);
        });

        let dragDepth = 0;
        const dragEventTarget = restrictDropToPanel && panel ? panel : document;

        dragEventTarget.addEventListener('dragenter', (event) => {
            if (!shouldHandleDrag(event)) {
                if (!restrictDropToPanel) {
                    hideDropTarget();
                }
                return;
            }
            event.preventDefault();
            if (restrictDropToPanel) {
                dragDepth += 1;
            }
            showDropTarget();
        });

        dragEventTarget.addEventListener('dragover', (event) => {
            if (!shouldHandleDrag(event)) {
                if (!restrictDropToPanel) {
                    hideDropTarget();
                }
                return;
            }
            event.preventDefault();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'copy';
            }
        });

        dragEventTarget.addEventListener('dragleave', (event) => {
            if (restrictDropToPanel) {
                dragDepth = Math.max(0, dragDepth - 1);
                if (dragDepth === 0) {
                    hideDropTarget();
                }
                return;
            }
            if (event.target === dropTarget || !event.relatedTarget) {
                hideDropTarget();
            }
        });

        document.addEventListener('drop', async (event) => {
            hideDropTarget();
            if (!event.dataTransfer) {
                return;
            }

            if (!shouldHandleDrag(event)) {
                return;
            }

            if (restrictDropToPanel && !isEventWithinElement(event, panel)) {
                return;
            }

            event.preventDefault();

            if (restrictDropToPanel) {
                dragDepth = 0;
            }

            if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
                await handleFileDrop(event.dataTransfer.files);
                return;
            }

            const uriData = event.dataTransfer.getData('text/uri-list');
            const textData = event.dataTransfer.getData('text/plain');
            if (uriData || textData) {
                await processDroppedUrl(uriData || textData);
                return;
            }

            showChatToast('Only image files or image links can be dropped into chat.', 'error');
        });

        if (isGM && clearButton) {
            clearButton.addEventListener('click', async () => {
                const confirmed = window.confirm('Are you sure you want to clear the entire chat history? This cannot be undone.');
                if (!confirmed) {
                    return;
                }

                clearButton.disabled = true;
                try {
                    await requestChatClear();
                } catch (error) {
                    showChatToast(error.message || 'Failed to clear chat history.', 'error');
                } finally {
                    clearButton.disabled = false;
                }
            });
        }

        renderWhisperButtons();

        toggleButton.addEventListener('click', () => {
            setOpen(!isOpen);
        });

        if (closeButton) {
            closeButton.addEventListener('click', () => setOpen(false));
        }

        form.addEventListener('submit', handleSend);
        textarea.addEventListener('keydown', handleTextareaKeydown);

        setOpen(false);
        renderMessages();
        if (typeof window.BroadcastChannel === 'function') {
            try {
                chatSyncChannel = new window.BroadcastChannel('dnd-chat-sync-v1');
                chatSyncChannel.addEventListener('message', (event) => {
                    if (postOnly) return;
                    const payload = event && event.data;
                    if (payload && payload.type === 'chat-message-updated' && payload.message) {
                        updateMessageFromServer(payload.message);
                    }
                });
                window.addEventListener('pagehide', () => {
                    if (chatSyncChannel) {
                        chatSyncChannel.close();
                        chatSyncChannel = null;
                    }
                }, { once: true });
            } catch (error) {
                chatSyncChannel = null;
            }
        }
        // Tests the Director asks heroes for ride on the chat (js/ask-test.js).
        if (!headless && window.AskTest && typeof window.AskTest.start === 'function') {
            window.AskTest.start({ isGM, currentUser, endpoint: CHAT_ENDPOINT, participants });
        }
        if (!postOnly) initChatPusher();
        ensureInterval();
        fetchMessages();

        window.dashboardChat = {
            sendMessage: sendChatMessage,
            sendPortrait,
            updateFromServer: updateMessageFromServer,
            isGM,
            clearHistory: requestChatClear,
            historyCursor() {
                if (!hasCompletedInitialFetch) return null;
                return messages.filter(m => m.id && !m.pending && !m.error)
                    .map(m => ({ id: m.id, time: Date.parse(m.timestamp) || 0 }))
                    .sort((a, b) => a.time - b.time);
            },
            getMessages() {
                return [...messages];
            }
        };
    }

    window.initChatPanel = initChatPanel;
})();
