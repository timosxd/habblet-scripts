import { ANTI_MUTE_PERFIS, DEFAULT_CONFIG, STORAGE_KEY } from './constants.js';
import { parseList } from './utils.js';

export class ConfigStore {
    constructor(storage = null) {
        this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
        this.cfg = this.load();
        this._saveTimer = null;
        this._lastAlvosRef = null;
        this._cachedWhitelistRaw = null;
        this._cachedWhitelistSet = new Set();
    }

    load() {
        try {
            const raw = this.storage ? this.storage.getItem(STORAGE_KEY) : null;
            const salvo = JSON.parse(raw || '{}');
            const merged = { ...DEFAULT_CONFIG, ...salvo };
            if (!ANTI_MUTE_PERFIS[merged.perfilAntiMute]) merged.perfilAntiMute = 'turbo';
            if (!merged.headerOverrides || typeof merged.headerOverrides !== 'object') merged.headerOverrides = {};
            if (!merged.dispPacks || typeof merged.dispPacks !== 'object') merged.dispPacks = {};
            if (!salvo._v140Migrated) {
                merged.hopAntiMute = true;
                merged.hopAntiRep = true;
                merged.hopIntervaloFalaMs = merged.hopIntervaloFalaMs || 1600;
                merged._v140Migrated = true;
            }
            if (!salvo._v150Migrated) {
                merged._v150Migrated = true;
                merged.hopModoEspera = merged.hopModoEspera || 'continuo';
                merged.dispApenasNaSala = merged.dispApenasNaSala !== undefined ? merged.dispApenasNaSala : true;
                this._writeRaw(merged);
            }
            return merged;
        } catch {
            return { ...DEFAULT_CONFIG };
        }
    }

    _writeRaw(obj) {
        if (!this.storage) return;
        try {
            this.storage.setItem(STORAGE_KEY, JSON.stringify(obj));
        } catch {}
    }

    _syncAlvos(alvosMap) {
        if (!alvosMap) return;
        if (this.cfg.persistirAlvos) {
            this.cfg.alvosSalvos = [...alvosMap.values()]
                .filter(a => a.isPrimary && ((a.nick && !a.nick.startsWith('Boneco #')) || a.userId))
                .map(a => ({
                    nick: a.nick && !a.nick.startsWith('Boneco #') ? a.nick : null,
                    userId: a.userId || null
                }));
        } else {
            this.cfg.alvosSalvos = [];
        }
    }

    save(alvosMap = this._lastAlvosRef, immediate = false) {
        if (alvosMap) this._lastAlvosRef = alvosMap;
        if (immediate) {
            if (this._saveTimer) {
                clearTimeout(this._saveTimer);
                this._saveTimer = null;
            }
            this._syncAlvos(this._lastAlvosRef);
            this._writeRaw(this.cfg);
            return;
        }
        if (this._saveTimer) clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => {
            this._saveTimer = null;
            this._syncAlvos(this._lastAlvosRef);
            this._writeRaw(this.cfg);
        }, 150);
    }

    exportJson(alvosMap = this._lastAlvosRef) {
        this.save(alvosMap, true);
        return JSON.stringify(this.cfg, null, 2);
    }

    importJson(jsonText) {
        const parsed = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('JSON invalido');
        }
        this.cfg = {
            ...DEFAULT_CONFIG,
            ...parsed,
            headerOverrides: (parsed.headerOverrides && typeof parsed.headerOverrides === 'object') ? parsed.headerOverrides : {},
            dispPacks: (parsed.dispPacks && typeof parsed.dispPacks === 'object') ? parsed.dispPacks : {},
            _v140Migrated: true,
            _v150Migrated: true
        };
        if (!ANTI_MUTE_PERFIS[this.cfg.perfilAntiMute]) this.cfg.perfilAntiMute = 'turbo';
        this._cachedWhitelistRaw = null;
        this._writeRaw(this.cfg);
        return this.cfg;
    }

    reset() {
        this.cfg = { ...DEFAULT_CONFIG };
        this._cachedWhitelistRaw = null;
        this._writeRaw(this.cfg);
        return this.cfg;
    }

    getWhitelistSet() {
        const raw = this.cfg.whitelist || '';
        if (raw !== this._cachedWhitelistRaw) {
            this._cachedWhitelistRaw = raw;
            const next = new Set();
            for (const entry of parseList(raw)) {
                next.add(entry.toLowerCase());
            }
            this._cachedWhitelistSet = next;
        }
        return this._cachedWhitelistSet;
    }

    estaNaWhitelist(nick) {
        if (!nick) return false;
        return this.getWhitelistSet().has(String(nick).trim().toLowerCase());
    }
}
