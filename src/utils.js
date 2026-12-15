import { MAX_CHAT_BYTES } from './constants.js';

export const textDecoder = new TextDecoder('utf-8');
export const textEncoder = new TextEncoder();

export function toUint8Array(data) {
    if (!data) return null;
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) {
        return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    return null;
}

export function utf8ByteLen(cp) {
    if (cp <= 0x7f) return 1;
    if (cp <= 0x7ff) return 2;
    if (cp <= 0xffff) return 3;
    return 4;
}

export function limitarBytesUTF8(str, maxBytes = MAX_CHAT_BYTES) {
    if (!str || maxBytes <= 0) return '';
    let bytes = 0;
    let out = '';
    for (const ch of str) {
        const cp = ch.codePointAt(0);
        const len = utf8ByteLen(cp);
        if (bytes + len > maxBytes) break;
        out += ch;
        bytes += len;
    }
    return out;
}

export function limparInvisiveis(str) {
    if (!str) return '';
    return str.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
}

export function clamp(val, min, max) {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
}

export function parseList(str) {
    if (!str) return [];
    return String(str)
        .split(/[,;\n]+/)
        .map(s => s.trim())
        .filter(Boolean);
}

export function formatClock(ts = Date.now()) {
    return new Date(ts).toLocaleTimeString('pt-BR', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}

export function createRingBuffer(limit = 250) {
    const items = [];
    return {
        push(entry) {
            items.push(entry);
            if (items.length > limit) items.shift();
        },
        toArray() {
            return items.slice();
        },
        clear() {
            items.length = 0;
        },
        get size() {
            return items.length;
        }
    };
}
