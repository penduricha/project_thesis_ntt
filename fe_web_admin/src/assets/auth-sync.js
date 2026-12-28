const CHANNEL_NAME = 'auth-sync';
const STORAGE_KEY = 'auth-sync:event';
let channel = null;
try {
    if (typeof globalThis.BroadcastChannel === 'function') channel = new BroadcastChannel(CHANNEL_NAME);
} catch { /* fall back to storage events in restricted browser contexts */ }
let messageSequence = 0;

function safeSessionMarker(value) {
    if (typeof value !== 'string' || value.length > 256) return null;
    try {
        const identity = JSON.parse(value);
        if (!Array.isArray(identity) || identity.length !== 3 ||
            !['string', 'number'].includes(typeof identity[0]) || identity[1] !== 'WEB' ||
            typeof identity[2] !== 'string' || identity[2].length > 128) return null;
        return value;
    } catch { return null; }
}

function publish(type, sessionIdentity = null) {
    const message = {
        type,
        sessionIdentity: safeSessionMarker(sessionIdentity),
        at: Date.now(),
        id: `${Date.now()}-${++messageSequence}`,
    };
    // BroadcastChannel is preferred; localStorage is only a compatibility hint
    // for browsers without it. No credential is ever persisted or broadcast.
    try {
        if (channel) {
            channel.postMessage(message);
            return;
        }
    } catch { /* a closed/blocked channel falls back to storage events */ }
    try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(message)); }
    catch { /* storage may be disabled */ }
}

function onMessage(type, callback) {
    const deliver = message => {
        if (message?.type !== type) return;
        callback(safeSessionMarker(message.sessionIdentity));
    };
    const channelHandler = event => deliver(event.data);
    const storageHandler = event => {
        if (event.key !== STORAGE_KEY || !event.newValue) return;
        try { deliver(JSON.parse(event.newValue)); } catch { /* ignore malformed cross-tab hints */ }
    };
    try { channel?.addEventListener('message', channelHandler); } catch { /* storage events remain available */ }
    if (typeof window !== 'undefined') window.addEventListener('storage', storageHandler);
    return () => {
        try { channel?.removeEventListener('message', channelHandler); } catch { /* already closed */ }
        if (typeof window !== 'undefined') window.removeEventListener('storage', storageHandler);
    };
}

// These messages are hints only and contain no access/refresh JWT or cookie value.
export function broadcastLogout() { publish('LOGOUT'); }
export function broadcastSessionChanged(sessionIdentity = null) { publish('SESSION_CHANGED', sessionIdentity); }
export function onRemoteLogout(callback) { return onMessage('LOGOUT', callback); }
export function onRemoteSessionChanged(callback) { return onMessage('SESSION_CHANGED', callback); }
