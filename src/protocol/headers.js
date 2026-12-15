import { DEFAULT_HEADERS, HEADER_CACHE_KEY } from '../constants.js';

export class NitroHeaderManager {
    constructor(logger = null, storage = null, host = null) {
        this.logger = logger;
        this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        this.host = host || (typeof location !== 'undefined' ? location.hostname : 'default');
        this.headers = { ...DEFAULT_HEADERS };
        this.sources = {};
        for (const k of Object.keys(DEFAULT_HEADERS)) {
            this.sources[k] = 'default';
        }
        this.nitroDetectado = false;
        this.detecting = false;
        this.lastScanMeta = { scriptsScanned: 0, source: 'default' };
        this.interestingInSet = new Set();

        this._loadCache();
        this._rebuildInterestingSet();
    }

    _rebuildInterestingSet() {
        const h = this.headers;
        this.interestingInSet = new Set([
            h.IN_ROOM_READY,
            h.IN_DESKTOP_VIEW,
            h.IN_USER_INFO,
            h.IN_USERS,
            h.IN_USER_CHANGE,
            h.IN_USER_REMOVE,
            h.IN_TALK,
            h.IN_SHOUT,
            h.IN_WHISPER,
            h.IN_FLOOD_CONTROL,
            h.IN_KICK,
            h.IN_GENERIC_ERROR,
            h.IN_CANT_CONNECT
        ]);
    }

    _loadCache() {
        if (!this.storage) return;
        try {
            const raw = JSON.parse(this.storage.getItem(HEADER_CACHE_KEY) || '{}');
            const cached = raw[this.host];
            if (cached && typeof cached === 'object') {
                for (const [k, v] of Object.entries(cached)) {
                    if (Object.prototype.hasOwnProperty.call(this.headers, k) && Number.isInteger(v) && v > 0) {
                        this.headers[k] = v;
                        this.sources[k] = 'cache';
                    }
                }
            }
        } catch {}
    }

    _saveCache() {
        if (!this.storage) return;
        try {
            const raw = JSON.parse(this.storage.getItem(HEADER_CACHE_KEY) || '{}');
            raw[this.host] = { ...this.headers };
            this.storage.setItem(HEADER_CACHE_KEY, JSON.stringify(raw));
        } catch {}
    }

    applyOverrides(overrides) {
        if (!overrides || typeof overrides !== 'object') return;
        for (const [k, v] of Object.entries(overrides)) {
            const num = parseInt(v, 10);
            if (Object.prototype.hasOwnProperty.call(this.headers, k) && Number.isInteger(num) && num > 0) {
                this.headers[k] = num;
                this.sources[k] = 'override';
            }
        }
        this._rebuildInterestingSet();
    }

    setHeader(key, val, source = 'override') {
        const num = parseInt(val, 10);
        if (!Object.prototype.hasOwnProperty.call(this.headers, key) || !Number.isInteger(num) || num <= 0) {
            return false;
        }
        this.headers[key] = num;
        this.sources[key] = source;
        this._rebuildInterestingSet();
        return true;
    }

    extractMapFromSource(src, anchor) {
        if (!src || !src.includes(anchor)) return null;

        const idPat = '[A-Za-z_$][\\w$]*';
        const mEnum = new RegExp(`(${idPat})\\.${anchor}\\s*=\\s*\\d+`).exec(src);
        if (mEnum?.[1]) {
            const obj = mEnum[1].replace(/\$/g, '\\$');
            const rx = new RegExp(`(?:^|[^\\w$])${obj}\\.([A-Z][A-Z0-9_]*)\\s*=\\s*(\\d+)`, 'g');
            const map = {};
            for (const [, k, v] of src.matchAll(rx)) {
                const n = Number(v);
                if (k && n > 0) map[k] = n;
            }
            if (Object.keys(map).length >= 4) return map;
        }

        const anchorIdx = src.indexOf(anchor);
        if (anchorIdx !== -1) {
            let start = src.lastIndexOf('{', anchorIdx);
            if (start !== -1 && (anchorIdx - start) < 35000) {
                let depth = 0;
                let end = -1;
                const limit = Math.min(src.length, start + 45000);
                for (let i = start; i < limit; i++) {
                    if (src[i] === '{') depth++;
                    else if (src[i] === '}') {
                        depth--;
                        if (depth === 0) { end = i; break; }
                    }
                }
                if (end > anchorIdx) {
                    const block = src.slice(start, end + 1);
                    const rxLit = /([A-Z][A-Z0-9_]{2,})\s*:\s*(\d+)/g;
                    const map = {};
                    for (const [, k, v] of block.matchAll(rxLit)) {
                        const n = Number(v);
                        if (k && n > 0) map[k] = n;
                    }
                    if (Object.keys(map).length >= 4) return map;
                }
            }
        }

        return null;
    }

    applyNitroMaps(inc, out, overrides = null) {
        if (!inc || !out) return false;
        const setIf = (key, val) => {
            if (Number.isInteger(val) && val > 0) {
                this.headers[key] = val;
                this.sources[key] = 'nitro';
            }
        };

        setIf('IN_ROOM_READY', inc.ROOM_READY);
        setIf('IN_DESKTOP_VIEW', inc.DESKTOP_VIEW);
        setIf('IN_USER_INFO', inc.USER_INFO);
        setIf('IN_USERS', inc.UNIT);
        setIf('IN_USER_CHANGE', inc.UNIT_INFO || inc.USER_CHANGE);
        setIf('IN_USER_REMOVE', inc.UNIT_REMOVE);
        setIf('IN_TALK', inc.UNIT_CHAT);
        setIf('IN_SHOUT', inc.UNIT_CHAT_SHOUT);
        setIf('IN_WHISPER', inc.UNIT_CHAT_WHISPER);
        setIf('IN_FLOOD_CONTROL', inc.FLOOD_CONTROL);
        setIf('IN_KICK', inc.ROOM_KICK);
        setIf('IN_GENERIC_ERROR', inc.GENERIC_ERROR);
        setIf('IN_CANT_CONNECT', inc.CANT_CONNECT);

        setIf('OUT_TALK', out.UNIT_CHAT);
        setIf('OUT_SHOUT', out.UNIT_CHAT_SHOUT);
        setIf('OUT_WHISPER', out.UNIT_CHAT_WHISPER);
        setIf('OUT_ROOM_ENTER', out.ROOM_ENTER);
        setIf('OUT_DESKTOP_VIEW', out.DESKTOP_VIEW);
        setIf('OUT_USER_FIGURE', out.USER_FIGURE);
        setIf('OUT_USER_PROFILE', out.USER_PROFILE);
        setIf('OUT_CLICK_1', out.UNIT_LOOK || this.headers.OUT_CLICK_1);
        setIf('OUT_CLICK_2', out.USER_RELATIONSHIPS || this.headers.OUT_CLICK_2);

        if (overrides) this.applyOverrides(overrides);
        this._rebuildInterestingSet();
        this.nitroDetectado = true;
        this._saveCache();
        return true;
    }

    collectCandidateScripts() {
        if (typeof document === 'undefined') return [];
        const urls = new Set();
        const origin = typeof location !== 'undefined' ? location.origin : '';

        document.querySelectorAll('script[src], link[rel="modulepreload"][href]').forEach(el => {
            const u = el.src || el.href;
            if (u && (u.startsWith(origin) || u.includes('/assets/') || u.includes('/static/'))) {
                urls.add(u);
            }
        });

        try {
            if (typeof performance !== 'undefined' && performance.getEntriesByType) {
                for (const entry of performance.getEntriesByType('resource')) {
                    const u = entry.name;
                    if (u && /\.m?js(\?|$)/i.test(u) && (u.startsWith(origin) || u.includes('/assets/') || u.includes('/static/'))) {
                        urls.add(u);
                    }
                }
            }
        } catch {}

        return [...urls];
    }

    async autoDetect(nativeFetch, { force = false, overrides = null } = {}) {
        if ((this.nitroDetectado && !force) || this.detecting || !nativeFetch) return false;
        this.detecting = true;
        let scriptsScanned = 0;

        try {
            const scripts = this.collectCandidateScripts();
            let incFound = null;
            let outFound = null;

            for (const srcUrl of scripts) {
                try {
                    const res = await nativeFetch(srcUrl, { cache: 'force-cache' });
                    if (!res.ok) continue;
                    scriptsScanned++;
                    const js = await res.text();
                    if (!incFound && js.includes('WIRED_TRIGGER')) {
                        incFound = this.extractMapFromSource(js, 'WIRED_TRIGGER');
                    }
                    if (!outFound && js.includes('WIRED_TRIGGER_SAVE')) {
                        outFound = this.extractMapFromSource(js, 'WIRED_TRIGGER_SAVE');
                    }
                    if (incFound && outFound) {
                        this.applyNitroMaps(incFound, outFound, overrides);
                        this.lastScanMeta = { scriptsScanned, source: 'nitro' };
                        this.logger?.log('proto', `Headers Nitro OK (${scriptsScanned} scripts): Talk=${this.headers.OUT_TALK}, Enter=${this.headers.OUT_ROOM_ENTER}, Figure=${this.headers.OUT_USER_FIGURE}`);
                        return true;
                    }
                } catch {}
            }

            this.lastScanMeta = { scriptsScanned, source: this.nitroDetectado ? 'nitro' : 'fallback' };
            return false;
        } finally {
            this.detecting = false;
        }
    }
}
