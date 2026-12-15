// ==UserScript==
// @name         Habblet Mimic
// @namespace    https://github.com/xitinhodev/habblet-scripts
// @version      15.1
// @description  Mimic de chat e visual, disparador e entra/sai pro Habblet.
// @author       xitinho
// @homepageURL  https://github.com/xitinhodev/habblet-scripts
// @downloadURL  https://raw.githubusercontent.com/xitinhodev/habblet-scripts/main/tampermonkey.user.js
// @updateURL    https://raw.githubusercontent.com/xitinhodev/habblet-scripts/main/tampermonkey.user.js
// @match        *://*.habblet.city/*
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const SUITE_VERSION = '15.1';
    const STORAGE_KEY = 'habblet_mimic_v12_cfg';
    const HEADER_CACHE_KEY = 'habblet_mimic_headers_cache_v15';
    const MAX_CHAT_BYTES = 98;

    const DEFAULT_HEADERS = {
        IN_ROOM_READY: 2031,
        IN_DESKTOP_VIEW: 122,
        IN_USER_INFO: 2725,
        IN_USERS: 374,
        IN_USER_CHANGE: 3920,
        IN_USER_REMOVE: 2661,
        IN_TALK: 1446,
        IN_SHOUT: 1036,
        IN_WHISPER: 2704,
        IN_FLOOD_CONTROL: 566,
        IN_KICK: 4000,
        IN_GENERIC_ERROR: 1600,
        IN_CANT_CONNECT: 899,

        OUT_TALK: 1314,
        OUT_SHOUT: 2085,
        OUT_WHISPER: 1543,
        OUT_ROOM_ENTER: 2312,
        OUT_DESKTOP_VIEW: 105,
        OUT_USER_FIGURE: 2730,
        OUT_USER_PROFILE: 3265,
        OUT_CLICK_1: 431,
        OUT_CLICK_2: 2091,
        OUT_CLICK_3: 2138
    };

    const ANTI_MUTE_PERFIS = {
        ultra: {
            nome: 'Ultra-Rapido (260ms)',
            minGapMs: 260,
            maxCurta: 6,
            janelaCurtaMs: 2800,
            maxLonga: 12,
            janelaLongaMs: 7500
        },
        turbo: {
            nome: 'Rapido Padrao (420ms)',
            minGapMs: 420,
            maxCurta: 5,
            janelaCurtaMs: 3200,
            maxLonga: 10,
            janelaLongaMs: 8500
        },
        seguro: {
            nome: 'Seguro (750ms)',
            minGapMs: 750,
            maxCurta: 4,
            janelaCurtaMs: 4000,
            maxLonga: 8,
            janelaLongaMs: 10000
        },
        custom: {
            nome: 'Personalizado',
            minGapMs: 380,
            maxCurta: 5,
            janelaCurtaMs: 3200,
            maxLonga: 10,
            janelaLongaMs: 8500
        }
    };

    const HOP_PRESETS = {
        insano:   { dfalar: 0,  dsair: 20,  dfora: 25  },
        antikick: { dfalar: 10, dsair: 35,  dfora: 60  },
        estavel:  { dfalar: 80, dsair: 140, dfora: 200 }
    };

    const VARIACOES_ANTI_REP = [
        '.', '..', '...', ',', '!', ' ;', ' -', ' ~', ' .', ' ..', ' !', ' ~.', ' ..!', ' ,'
    ];

    const PT_PALAVRAS_COMUNS = new Set([
        'eu','tu','ele','ela','nos','nós','voce','você','vc','vcs','que','nao','não','sim',
        'com','pra','pro','para','por','uma','um','uns','umas','das','dos','nas','mas','mais',
        'muito','mt','mto','tudo','td','nada','nd','aqui','aki','ali','vai','vou','sou','sao',
        'são','ta','tá','to','tô','tem','ter','ser','foi','era','esta','está','isso','isto',
        'esse','essa','esses','essas','agora','hoje','bem','bom','boa','mal','meu','minha',
        'seu','sua','teu','tua','quem','qm','como','onde','quando','pq','porque','nois','nóis',
        'mano','vei','véi','cara','mina','mlk','bobo','boba','lixo','noob','chora','chorar',
        'cala','calado','calou','boca','otario','otário','burro','burra','feio','feia',
        'idiota','doente','fala','falar','falando','quero','quer','pode','sabe','sei','olha',
        'olhar','vem','sai','sair','saiu','fica','ficar','deixa','faz','fazer','fez','deu',
        'dar','ver','viu','tava','tinha','tenho','gosto','gosta','amo','odeio','mito','lenda',
        'bot','fake','alt','conta','quarto','mimic','copia','copiar','copiando','imita',
        'imitar','imitando','muta','mutar','mutado','mute','ban','kick','staff','vip','claro',
        'obvio','óbvio','vdd','verdade','mentira','oi','oie','ola','olá','tchau','flw','vlw',
        'obg','pfv','ajuda','calma','medo','corre','correu','fugiu','voltou','entrou','chegou',
        'né','neh','msm','mesmo','mesma','tb','tbm','tambem','também','so','só','ja','já','nem',
        'sem','ate','até','pelo','pela','entre','sobre','depois','dps','antes','sempre','nunca',
        'talvez','ainda','pouco','todo','toda','todos','todas','outro','outra','outros','algum',
        'alguma','ninguem','ninguém','alguem','alguém','gente','gnt','pessoal','galera','geral',
        'mundo','normal','invertido','reverso','ao','contrario','contrário','escreve','escrever',
        'escrevendo','digita','digitar','digitando','troca','trocar','desliga','desligar',
        'parar','pare','parece','coisa','texto','frase','palavra','chat','nick','nome','amigo',
        'amiga','amigos','chato','chata','ridiculo','ridículo','perdeu','ganhou','risada',
        'engracado','engraçado','serio','sério','jura','duvido','tenta','tentar','tentando',
        'consegue','consigo','nossa','parceiro','irmao','irmão','bro','man','tipo','assim',
        'entao','então','dai','daí','pois','porem','porém','achei','acho','penso','sinto',
        'queria','quiser','posso','vamos','bora','partiu','volta','voltar','espera','relaxa',
        'suave','tranquilo','deboa','blz','beleza','sucesso','top','massa','legal','daora',
        'ruim','pessimo','péssimo','horrivel','horrível','toma','tomar','leva','levar','pega',
        'pegar','bota','botar','coloca','colocar','tira','tirar','manda','mandar','mandando',
        'envia','enviar','estou','estava','estao','estão','tenha','seja','fosse','dizer',
        'disse','falei','falou','mandei','mandou','passa','passou','cria','criar','criou',
        'usa','usar','usando','usou','script','claro','certo','errado','cuidado','cair','caiu',
        'fica','quieto','quieta','para','parou','muda','mudar','mudou','copiou','imitou'
    ]);

    const DEFAULT_CONFIG = {
        wsUrlFilter: 'game',
        perfilAntiMute: 'turbo',
        customMinGapMs: 380,
        customMaxCurta: 5,
        customJanelaCurtaMs: 3200,
        customMaxLonga: 10,
        customJanelaLongaMs: 8500,

        delayMs: 80,
        agruparRajada: true,
        antiBait: true,
        bloquearComandos: true,
        bloquearLinks: true,
        variarRepetida: true,

        autoCacaAtivo: false,
        cacaCaps: true,
        cacaMencao: true,
        cacaGrito: false,
        cacaFlood: true,
        antiFake: true,
        trocarSeCalar: true,
        autoCutucarCalado: false,
        tempoCaladoSeg: 20,
        palavrasChave: '',
        textoCutucada: 'calou?',
        whitelist: '',
        persistirAlvos: true,
        alvosSalvos: [],

        modoTexto: 'sarcasmo',
        antiReverso: true,
        copiarBalao: true,
        copiarVisual: false,
        visualCooldownMs: 450,
        copiarGrito: true,
        imitarSussurro: false,
        modoEco: false,
        mimicGeral: false,
        prefixo: '',
        sufixo: '',
        estiloBalaoFallback: 0,

        autoReplyAtivo: false,
        autoReplyRegras: '',
        autoReplyCooldownMs: 4000,

        dispCanal: 'talk',
        dispNick: '',
        dispMensagens: '',
        dispOrdem: 'seq',
        dispLoop: true,
        dispQtd: 10,
        dispAplicarEstilo: false,
        dispBalao: 0,
        dispApenasNaSala: true,
        dispPacks: {},

        hopRoomId: '',
        hopRoomPass: '',
        hopFalarAoEntrar: true,
        hopCanal: 'talk',
        hopNick: '',
        hopMensagens: '',
        hopOrdem: 'seq',
        hopBalao: 0,
        hopDelayFalarMs: 10,
        hopDelaySairMs: 35,
        hopDelayForaMs: 60,
        hopIntervaloFalaMs: 1600,
        hopLoop: true,
        hopQtd: 50,
        hopAntiMute: true,
        hopAntiRep: true,
        hopModoEspera: 'continuo',

        headerOverrides: {},
        abaAtiva: 'mimic',
        panelVisible: true,
        ballPos: null,
        panelPos: null,
        _v140Migrated: true,
        _v150Migrated: true
    };

    const textDecoder = new TextDecoder('utf-8');
    const textEncoder = new TextEncoder();

    function toUint8Array(data) {
        if (!data) return null;
        if (data instanceof Uint8Array) return data;
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (ArrayBuffer.isView(data)) {
            return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        }
        return null;
    }

    function utf8ByteLen(cp) {
        if (cp <= 0x7f) return 1;
        if (cp <= 0x7ff) return 2;
        if (cp <= 0xffff) return 3;
        return 4;
    }

    function limitarBytesUTF8(str, maxBytes = MAX_CHAT_BYTES) {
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

    function limparInvisiveis(str) {
        if (!str) return '';
        return str.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
    }

    function clamp(val, min, max) {
        const n = Number(val);
        if (!Number.isFinite(n)) return min;
        return Math.min(max, Math.max(min, n));
    }

    function parseList(str) {
        if (!str) return [];
        return String(str)
            .split(/[,;\n]+/)
            .map(s => s.trim())
            .filter(Boolean);
    }

    function formatClock(ts = Date.now()) {
        return new Date(ts).toLocaleTimeString('pt-BR', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    }

    function createRingBuffer(limit = 250) {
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

    class TelemetryLogger {
        constructor(limit = 250) {
            this.ring = createRingBuffer(limit);
            this.listeners = new Set();
        }

        log(category, message, level = 'info') {
            const entry = {
                ts: Date.now(),
                time: formatClock(),
                category: category || 'sys',
                level,
                message: String(message ?? '')
            };
            this.ring.push(entry);
            for (const fn of this.listeners) {
                try { fn(entry); } catch {}
            }
            return entry;
        }

        getEntries(categoryFilter = 'all') {
            const all = this.ring.toArray();
            if (!categoryFilter || categoryFilter === 'all') return all;
            return all.filter(e => e.category === categoryFilter);
        }

        clear() {
            this.ring.clear();
            for (const fn of this.listeners) {
                try { fn(null); } catch {}
            }
        }

        exportText(categoryFilter = 'all') {
            return this.getEntries(categoryFilter)
                .map(e => `[${e.time}] [${e.category.toUpperCase()}] ${e.message}`)
                .join('\n');
        }

        subscribe(fn) {
            this.listeners.add(fn);
            return () => this.listeners.delete(fn);
        }
    }

    class ConfigStore {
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

    class ByteReader {
        constructor(data) {
            if (data instanceof Uint8Array) {
                this.bytes = data;
                this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
            } else if (data instanceof ArrayBuffer) {
                this.bytes = new Uint8Array(data);
                this.view = new DataView(data);
            } else if (ArrayBuffer.isView(data)) {
                this.bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
                this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
            } else {
                throw new TypeError('ByteReader espera Uint8Array ou ArrayBuffer');
            }
            this.pos = 0;
        }

        remaining() {
            return this.bytes.byteLength - this.pos;
        }

        canRead(n) {
            return this.remaining() >= n;
        }

        readByte() {
            if (!this.canRead(1)) throw new Error('EOF byte');
            return this.bytes[this.pos++];
        }

        readBool() {
            return this.readByte() === 1;
        }

        readShort() {
            if (!this.canRead(2)) throw new Error('EOF short');
            const v = this.view.getInt16(this.pos, false);
            this.pos += 2;
            return v;
        }

        readInt() {
            if (!this.canRead(4)) throw new Error('EOF int');
            const v = this.view.getInt32(this.pos, false);
            this.pos += 4;
            return v;
        }

        readString() {
            if (!this.canRead(2)) throw new Error('EOF str len');
            const len = this.view.getUint16(this.pos, false);
            this.pos += 2;
            if (len === 0) return '';
            if (!this.canRead(len)) throw new Error('EOF str body');
            const s = textDecoder.decode(this.bytes.subarray(this.pos, this.pos + len));
            this.pos += len;
            return s;
        }
    }

    class PacketWriter {
        constructor(initialCap = 256) {
            this.buf = new Uint8Array(initialCap);
            this.view = new DataView(this.buf.buffer);
            this.pos = 6; // reserva 4B length + 2B headerId
        }

        _ensure(extra) {
            const needed = this.pos + extra;
            if (needed <= this.buf.byteLength) return;
            let nextCap = this.buf.byteLength * 2;
            while (nextCap < needed) nextCap *= 2;
            const next = new Uint8Array(nextCap);
            next.set(this.buf.subarray(0, this.pos), 0);
            this.buf = next;
            this.view = new DataView(this.buf.buffer);
        }

        writeByte(v) {
            this._ensure(1);
            this.buf[this.pos++] = v & 0xff;
            return this;
        }

        writeBool(v) {
            return this.writeByte(v ? 1 : 0);
        }

        writeShort(v) {
            this._ensure(2);
            this.view.setInt16(this.pos, v | 0, false);
            this.pos += 2;
            return this;
        }

        writeInt(v) {
            this._ensure(4);
            this.view.setInt32(this.pos, v | 0, false);
            this.pos += 4;
            return this;
        }

        writeString(str) {
            const bytes = textEncoder.encode(str || '');
            this._ensure(2 + bytes.byteLength);
            this.view.setUint16(this.pos, bytes.byteLength, false);
            this.pos += 2;
            if (bytes.byteLength > 0) {
                this.buf.set(bytes, this.pos);
                this.pos += bytes.byteLength;
            }
            return this;
        }

        toArrayBuffer(headerId) {
            const payloadLen = this.pos - 4;
            this.view.setInt32(0, payloadLen, false);
            this.view.setInt16(4, headerId | 0, false);
            return this.buf.slice(0, this.pos).buffer;
        }
    }

    class RxStreamBuffer {
        constructor(initialCap = 65536, onError = null) {
            this.buf = new Uint8Array(initialCap);
            this.view = new DataView(this.buf.buffer);
            this.head = 0;
            this.tail = 0;
            this.onError = onError;
        }

        get length() {
            return this.tail - this.head;
        }

        reset() {
            this.head = 0;
            this.tail = 0;
        }

        push(chunk) {
            if (!chunk || chunk.byteLength === 0) return;
            const needed = this.tail + chunk.byteLength;
            if (needed > this.buf.byteLength) {
                if (this.head > 0 && (this.length + chunk.byteLength) <= this.buf.byteLength) {
                    this.buf.copyWithin(0, this.head, this.tail);
                    this.tail -= this.head;
                    this.head = 0;
                } else {
                    let newCap = this.buf.byteLength * 2;
                    while (newCap < this.length + chunk.byteLength) newCap *= 2;
                    const next = new Uint8Array(newCap);
                    next.set(this.buf.subarray(this.head, this.tail), 0);
                    this.buf = next;
                    this.view = new DataView(this.buf.buffer);
                    this.tail -= this.head;
                    this.head = 0;
                }
            }
            this.buf.set(chunk, this.tail);
            this.tail += chunk.byteLength;
        }

        drainPackets(interestingSet, onPacket) {
            while (this.length >= 4) {
                const len = this.view.getInt32(this.head, false);
                if (len < 2 || len > 15 * 1024 * 1024) {
                    if (this.onError) this.onError(len);
                    this.reset();
                    return;
                }
                if (this.length < 4 + len) break;

                const headerId = this.view.getInt16(this.head + 4, false);
                if (!interestingSet || interestingSet.has(headerId)) {
                    const bodyView = this.buf.subarray(this.head + 6, this.head + 4 + len);
                    onPacket(headerId, bodyView);
                }
                this.head += 4 + len;
            }

            if (this.head === this.tail) {
                this.reset();
            } else if (this.head > 8192) {
                this.buf.copyWithin(0, this.head, this.tail);
                this.tail -= this.head;
                this.head = 0;
            }
        }
    }

    class NitroHeaderManager {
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

    function buildTalkPacket(headerId, text, bubbleId = 0) {
        const clean = limitarBytesUTF8(text, MAX_CHAT_BYTES);
        return new PacketWriter(128)
            .writeString(clean)
            .writeInt(bubbleId | 0)
            .toArrayBuffer(headerId);
    }

    function buildWhisperPacket(headerId, nick, text, bubbleId = 0) {
        const prefix = `${String(nick || '').trim()} `;
        const prefixBytes = new TextEncoder().encode(prefix).byteLength;
        const maxBody = Math.max(8, MAX_CHAT_BYTES - prefixBytes);
        const body = limitarBytesUTF8(text, maxBody);
        return new PacketWriter(128)
            .writeString(`${prefix}${body}`)
            .writeInt(bubbleId | 0)
            .toArrayBuffer(headerId);
    }

    function buildRoomEnterPacket(headerId, roomId, password = '') {
        return new PacketWriter(64)
            .writeInt(roomId | 0)
            .writeString(password || '')
            .toArrayBuffer(headerId);
    }

    function buildDesktopViewPacket(headerId) {
        return new PacketWriter(16).toArrayBuffer(headerId);
    }

    function buildUserFigurePacket(headerId, figure, gender = 'M') {
        const cleanGender = (gender && gender.toUpperCase() === 'F') ? 'F' : 'M';
        return new PacketWriter(160)
            .writeString(cleanGender)
            .writeString((figure || '').trim())
            .toArrayBuffer(headerId);
    }

    function parseOutgoingPackets(u8, headers) {
        const events = [];
        if (!u8 || u8.byteLength < 6) return events;
        const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        let offset = 0;

        while (offset + 6 <= u8.byteLength) {
            const payloadLen = view.getInt32(offset, false);
            if (payloadLen < 2 || offset + 4 + payloadLen > u8.byteLength) break;

            const headerId = view.getInt16(offset + 4, false);

            if (headerId === headers.OUT_ROOM_ENTER && payloadLen >= 8) {
                const roomId = view.getInt32(offset + 6, false);
                const passLen = view.getUint16(offset + 10, false);
                let password = '';
                if (passLen > 0 && offset + 12 + passLen <= offset + 4 + payloadLen) {
                    password = textDecoder.decode(u8.subarray(offset + 12, offset + 12 + passLen));
                }
                if (roomId > 0) events.push({ type: 'room_enter', roomId, password });
            } else if (
                (headerId === headers.OUT_TALK || headerId === headers.OUT_SHOUT || headerId === headers.OUT_WHISPER) &&
                payloadLen >= 4
            ) {
                const strLen = view.getUint16(offset + 6, false);
                if (strLen > 0 && offset + 8 + strLen <= offset + 4 + payloadLen) {
                    const text = textDecoder.decode(u8.subarray(offset + 8, offset + 8 + strLen)).trim();
                    if (text) {
                        events.push({
                            type: 'chat_out',
                            isWhisper: headerId === headers.OUT_WHISPER,
                            text
                        });
                    }
                }
            } else if (
                (headerId === headers.OUT_CLICK_1 ||
                    headerId === headers.OUT_CLICK_2 ||
                    headerId === headers.OUT_CLICK_3 ||
                    headerId === headers.OUT_USER_PROFILE) &&
                payloadLen >= 6
            ) {
                const id = view.getInt32(offset + 6, false);
                if (id > 0) events.push({ type: 'click', id });
            }

            offset += 4 + payloadLen;
        }

        return events;
    }

    function parseRoomReady(body) {
        const reader = new ByteReader(body);
        const model = reader.readString();
        const roomId = reader.readInt();
        return { model, roomId };
    }

    function parseUserInfo(body) {
        const reader = new ByteReader(body);
        const id = reader.readInt();
        const name = reader.readString();
        return { id, name };
    }

    function parseFloodControl(body) {
        const reader = new ByteReader(body);
        return reader.readInt();
    }

    function parseUsersPacket(body) {
        const reader = new ByteReader(body);
        const players = [];
        let partialError = null;

        try {
            if (!reader.canRead(4)) return { players, partialError: null };
            const count = reader.readInt();
            if (count < 0 || count > 2000) {
                return { players, partialError: `count invalido (${count})` };
            }

            for (let i = 0; i < count; i++) {
                if (!reader.canRead(10)) {
                    partialError = `EOF cabecalho entidade ${i + 1}/${count} (rem=${reader.remaining()})`;
                    break;
                }
                let entityType = -1;
                try {
                    const id = reader.readInt();
                    const name = reader.readString();
                    const motto = reader.readString();
                    const figure = reader.readString();
                    const roomIndex = reader.readInt();
                    reader.readInt(); // x
                    reader.readInt(); // y
                    reader.readString(); // z
                    reader.readInt(); // dir
                    entityType = reader.readInt();

                    if (entityType === 1) {
                        const gender = reader.readString() || 'M';
                        reader.readInt(); // groupId
                        reader.readInt(); // groupStatus
                        reader.readString(); // groupName
                        reader.readString(); // swimFigure
                        reader.readInt(); // activityPoints
                        if (reader.canRead(1)) reader.readBool(); // isModerator
                        players.push({ id, name, motto, figure, roomIndex, gender });
                    } else if (entityType === 2) {
                        reader.readInt(); reader.readInt(); reader.readString();
                        reader.readInt(); reader.readBool(); reader.readBool();
                        reader.readBool(); reader.readBool(); reader.readBool();
                        reader.readBool(); reader.readInt();
                        if (reader.canRead(2)) reader.readString();
                    } else if (entityType === 3) {
                        continue;
                    } else if (entityType === 4) {
                        reader.readString();
                        reader.readInt();
                        reader.readString();
                        const sCount = reader.readInt();
                        for (let s = 0; s < sCount; s++) reader.readShort();
                    } else {
                        partialError = `entityType desconhecido (${entityType}) na entidade ${i + 1}/${count}`;
                        break;
                    }
                } catch (err) {
                    partialError = `${err.message} (entidade ${i + 1}/${count}, tipo=${entityType}, rem=${reader.remaining()})`;
                    break;
                }
            }
        } catch (err) {
            partialError = err.message;
        }

        return { players, partialError };
    }

    function parseUserChange(body) {
        const reader = new ByteReader(body);
        const roomIndex = reader.readInt();
        const figure = reader.readString();
        const gender = reader.readString() || 'M';
        const motto = reader.canRead(2) ? reader.readString() : '';
        const score = reader.canRead(4) ? reader.readInt() : 0;
        return { roomIndex, figure, gender, motto, score };
    }

    function parseUserRemove(body) {
        const reader = new ByteReader(body);
        const idx = parseInt(reader.readString(), 10);
        return Number.isNaN(idx) ? null : idx;
    }

    function parseChatPacket(body) {
        const reader = new ByteReader(body);
        if (!reader.canRead(6)) return null;
        const userIndex = reader.readInt();
        const text = reader.readString();
        let gesture = 0;
        let bubbleStyle = 0;
        if (reader.canRead(8)) {
            gesture = reader.readInt();
            bubbleStyle = reader.readInt();
        }
        return { userIndex, text, gesture, bubbleStyle };
    }

    class AdaptiveAntiMuteShield {
        constructor(configStore, logger = null, nowFn = () => Date.now(), perfNowFn = () => performance.now()) {
            this.configStore = configStore;
            this.logger = logger;
            this.now = nowFn;
            this.perfNow = perfNowFn;

            this.timestampsEnviados = [];
            this.janelaThroughput = [];
            this.adaptiveGapScale = 1.0;
            this.ultimoFloodTs = 0;
            this.ultimoDecayTs = 0;

            this.rttMsAtual = 0;
            this.rttEmaMs = 0;
            this.muteAteTs = 0;
            this.ultimoChatManualTs = 0;

            this.ecosPendentes = new Map();
            this.ecosSemRetornoConsecutivos = 0;
            this.falhasPorBalao = new Map();
            this.baloesRestritos = new Set();

            this.onMuteTriggered = null;
            this.onMuteEnded = null;
        }

        getProfile() {
            const cfg = this.configStore.cfg;
            if (cfg.perfilAntiMute === 'custom') {
                return {
                    nome: 'Personalizado',
                    minGapMs: clamp(cfg.customMinGapMs ?? 380, 100, 5000),
                    maxCurta: clamp(cfg.customMaxCurta ?? 5, 1, 30),
                    janelaCurtaMs: clamp(cfg.customJanelaCurtaMs ?? 3200, 500, 20000),
                    maxLonga: clamp(cfg.customMaxLonga ?? 10, 1, 60),
                    janelaLongaMs: clamp(cfg.customJanelaLongaMs ?? 8500, 1000, 60000)
                };
            }
            return ANTI_MUTE_PERFIS[cfg.perfilAntiMute] || ANTI_MUTE_PERFIS.turbo;
        }

        limparTimestampsAntigos(agora = this.now()) {
            const p = this.getProfile();
            const janelaMax = Math.max(p.janelaCurtaMs, p.janelaLongaMs) + 1000;
            while (this.timestampsEnviados.length > 0 && (agora - this.timestampsEnviados[0]) > janelaMax) {
                this.timestampsEnviados.shift();
            }
        }

        registrarBackoffFlood() {
            const agora = this.now();
            this.adaptiveGapScale = Math.min(2.5, Number((this.adaptiveGapScale * 1.25).toFixed(3)));
            this.ultimoFloodTs = agora;
            this.ultimoDecayTs = agora;
        }

        aplicarDecaySeElegivel(agora = this.now()) {
            if (this.adaptiveGapScale <= 1.0) return;
            const ref = Math.max(this.ultimoFloodTs, this.ultimoDecayTs);
            if ((agora - ref) >= 10000) {
                this.adaptiveGapScale = Math.max(1.0, Number((this.adaptiveGapScale * 0.90).toFixed(3)));
                this.ultimoDecayTs = agora;
            }
        }

        obterGapEfetivoMs(baseMinGapMs, agora = this.now()) {
            this.aplicarDecaySeElegivel(agora);
            return Math.ceil(baseMinGapMs * this.adaptiveGapScale);
        }

        registrarTimestampEnvio(agora = this.now()) {
            this.timestampsEnviados.push(agora);
            this.limparTimestampsAntigos(agora);
        }

        registrarChatManual(agora = this.now()) {
            this.ultimoChatManualTs = agora;
            this.registrarTimestampEnvio(agora);
        }

        registrarMedicaoThroughput(agora = this.now()) {
            this.janelaThroughput.push(agora);
            while (this.janelaThroughput.length > 0 && (agora - this.janelaThroughput[0]) > 5000) {
                this.janelaThroughput.shift();
            }
        }

        getMsgPerSecond(agora = this.now()) {
            while (this.janelaThroughput.length > 0 && (agora - this.janelaThroughput[0]) > 5000) {
                this.janelaThroughput.shift();
            }
            return (this.janelaThroughput.length / 5.0).toFixed(1);
        }

        getQuotaState(agora = this.now()) {
            this.limparTimestampsAntigos(agora);
            const p = this.getProfile();
            const naCurta = this.timestampsEnviados.filter(t => (agora - t) < p.janelaCurtaMs).length;
            const naLonga = this.timestampsEnviados.filter(t => (agora - t) < p.janelaLongaMs).length;
            return {
                naCurta,
                maxCurta: p.maxCurta,
                naLonga,
                maxLonga: p.maxLonga,
                scale: this.adaptiveGapScale
            };
        }

        isMuted(agora = this.now()) {
            return agora < this.muteAteTs;
        }

        getRemainingMuteMs(agora = this.now()) {
            return Math.max(0, this.muteAteTs - agora);
        }

        getWaitMs(agora = this.now()) {
            if (agora < this.muteAteTs) return (this.muteAteTs - agora) + 100;

            const desdeManual = agora - this.ultimoChatManualTs;
            let espera = desdeManual < 700 ? (700 - desdeManual) : 0;

            this.limparTimestampsAntigos(agora);
            const p = this.getProfile();
            const gapEfetivo = this.obterGapEfetivoMs(p.minGapMs, agora);

            if (this.timestampsEnviados.length > 0) {
                const ultimo = this.timestampsEnviados[this.timestampsEnviados.length - 1];
                const faltaGap = gapEfetivo - (agora - ultimo);
                if (faltaGap > espera) espera = faltaGap;
            }

            const naCurta = this.timestampsEnviados.filter(t => (agora - t) < p.janelaCurtaMs);
            if (naCurta.length >= p.maxCurta) {
                const faltaCurta = (naCurta[0] + p.janelaCurtaMs + 80) - agora;
                if (faltaCurta > espera) espera = faltaCurta;
            }

            const naLonga = this.timestampsEnviados.filter(t => (agora - t) < p.janelaLongaMs);
            if (naLonga.length >= p.maxLonga) {
                const faltaLonga = (naLonga[0] + p.janelaLongaMs + 100) - agora;
                if (faltaLonga > espera) espera = faltaLonga;
            }

            return Math.max(0, Math.ceil(espera));
        }

        ativarPausaMute(segundos, motivo) {
            this.registrarBackoffFlood();
            const ate = this.now() + (segundos + 1) * 1000;
            if (ate > this.muteAteTs) this.muteAteTs = ate;
            this.logger?.log('shield', `Mute/Cooldown (${segundos}s): ${motivo} | Backoff ${this.adaptiveGapScale.toFixed(2)}x`, 'warn');

            if (this.onMuteTriggered) this.onMuteTriggered(segundos, motivo);

            setTimeout(() => {
                if (this.now() < this.muteAteTs) return;
                if (this.onMuteEnded) this.onMuteEnded();
            }, (segundos + 1.5) * 1000);
        }

        registrarEcoPendente(textoLower, bubbleId, origem) {
            if (origem === 'hopper') return;
            const token = {
                texto: textoLower,
                bubble: bubbleId,
                origem,
                sentAt: this.perfNow(),
                cancelled: false
            };

            let lista = this.ecosPendentes.get(textoLower);
            if (!lista) {
                lista = [];
                this.ecosPendentes.set(textoLower, lista);
            }
            lista.push(token);

            setTimeout(() => {
                if (token.cancelled) return;
                const fila = this.ecosPendentes.get(textoLower);
                if (!fila) return;
                const idx = fila.indexOf(token);
                if (idx === -1) return;

                fila.splice(idx, 1);
                if (fila.length === 0) this.ecosPendentes.delete(textoLower);

                this.ecosSemRetornoConsecutivos++;
                const fallback = parseInt(this.configStore.cfg.estiloBalaoFallback, 10) || 0;
                if (origem === 'mimic' && this.configStore.cfg.copiarBalao && bubbleId !== fallback) {
                    const n = (this.falhasPorBalao.get(bubbleId) || 0) + 1;
                    this.falhasPorBalao.set(bubbleId, n);
                    if (n >= 3) {
                        this.baloesRestritos.add(bubbleId);
                        this.logger?.log('shield', `Balao B${bubbleId} marcado como restrito apos ${n} falhas`, 'warn');
                    }
                }
                if (this.ecosSemRetornoConsecutivos >= 4) {
                    this.ecosSemRetornoConsecutivos = 0;
                    this.ativarPausaMute(8, 'Mute silencioso detectado');
                }
            }, 2200);
        }

        confirmarEcoServidor(textoLower, bubbleRecebido = null, confirmadoPorRoomIndex = false) {
            this.ecosSemRetornoConsecutivos = 0;
            let token = null;
            const fila = this.ecosPendentes.get(textoLower);

            if (fila && fila.length > 0) {
                token = fila.shift();
                if (fila.length === 0) this.ecosPendentes.delete(textoLower);
            } else if (confirmadoPorRoomIndex && this.ecosPendentes.size > 0) {
                const firstKey = this.ecosPendentes.keys().next().value;
                const oldestFila = this.ecosPendentes.get(firstKey);
                if (oldestFila && oldestFila.length > 0) {
                    token = oldestFila.shift();
                    if (oldestFila.length === 0) this.ecosPendentes.delete(firstKey);
                }
            }

            if (token) {
                token.cancelled = true;
                if (token.sentAt) {
                    const sample = Math.max(1, Math.round(this.perfNow() - token.sentAt));
                    this.rttMsAtual = sample;
                    this.rttEmaMs = this.rttEmaMs === 0
                        ? sample
                        : Math.round(this.rttEmaMs * 0.7 + sample * 0.3);
                }

                const fallback = parseInt(this.configStore.cfg.estiloBalaoFallback, 10) || 0;
                if (
                    bubbleRecebido !== null &&
                    token.origem === 'mimic' &&
                    this.configStore.cfg.copiarBalao &&
                    token.bubble > 0 &&
                    token.bubble !== fallback &&
                    bubbleRecebido !== token.bubble
                ) {
                    this.baloesRestritos.add(token.bubble);
                    this.falhasPorBalao.delete(token.bubble);
                    this.logger?.log('shield', `Balao B${token.bubble} rebaixado pelo servidor p/ B${bubbleRecebido} — bloqueado`, 'warn');
                } else {
                    this.falhasPorBalao.delete(token.bubble);
                }
            }
        }

        onRoomExit() {
            for (const fila of this.ecosPendentes.values()) {
                for (const token of fila) token.cancelled = true;
            }
            this.ecosPendentes.clear();
            this.ecosSemRetornoConsecutivos = 0;
        }

        limparBaloesRestritos() {
            this.baloesRestritos.clear();
            this.falhasPorBalao.clear();
        }
    }

    class AntiRepeatEngine {
        constructor(configStore, nowFn = () => Date.now()) {
            this.configStore = configStore;
            this.now = nowFn;
            this.ultimasEnviadas = [];
            this.fallbackCounter = 0;
        }

        normalizarBaseRep(str) {
            return String(str || '').trim().toLowerCase().replace(/[\s.,!?;:\-~*]+$/g, '').trim();
        }

        registrarNoHistorico(texto) {
            const agora = this.now();
            const raw = String(texto || '').trim();
            this.ultimasEnviadas.push({
                exactRaw: raw,
                rawLower: raw.toLowerCase(),
                normBase: this.normalizarBaseRep(raw),
                hora: agora
            });
            while (this.ultimasEnviadas.length > 8) this.ultimasEnviadas.shift();
        }

        garantirSemRepeticao3x(texto, maxBytes = MAX_CHAT_BYTES, permitirInversaoSarcasmo = true, forcarAtivo = false) {
            const cfg = this.configStore.cfg;
            if (!forcarAtivo && !cfg.variarRepetida) {
                return limitarBytesUTF8(texto, maxBytes);
            }

            const agora = this.now();
            const recentes = this.ultimasEnviadas.filter(u => (agora - u.hora) < 25000);
            const jaUsadasExatas = new Set(recentes.map(u => u.exactRaw));
            const jaUsadasLower = new Set(recentes.map(u => u.rawLower));
            const baseAtual = this.normalizarBaseRep(texto);
            const repMesmaBase = recentes.filter(u => u.normBase === baseAtual).length;

            const candidato = limitarBytesUTF8(String(texto || '').trim(), maxBytes);

            if (!jaUsadasLower.has(candidato.toLowerCase()) && repMesmaBase < 2) {
                return candidato;
            }

            if (permitirInversaoSarcasmo && cfg.modoTexto === 'sarcasmo') {
                const invertCase = Array.from(candidato).map(c =>
                    c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()
                ).join('');
                if (invertCase !== candidato && !jaUsadasExatas.has(invertCase) && repMesmaBase < 2) {
                    return limitarBytesUTF8(invertCase, maxBytes);
                }
            }

            const baseLimpa = candidato.replace(/[\s.,!?;:\-~*]+$/g, '') || candidato;
            for (const suf of VARIACOES_ANTI_REP) {
                const sufBytes = textEncoder.encode(suf).byteLength;
                if (sufBytes >= maxBytes) continue;
                const corpo = limitarBytesUTF8(baseLimpa, maxBytes - sufBytes);
                const teste = `${corpo}${suf}`;
                if (!jaUsadasLower.has(teste.toLowerCase())) {
                    return teste;
                }
            }

            this.fallbackCounter = (this.fallbackCounter % 99) + 1;
            const tag = ` (${this.fallbackCounter})`;
            const tagBytes = textEncoder.encode(tag).byteLength;
            const corpo = limitarBytesUTF8(baseLimpa, Math.max(1, maxBytes - tagBytes));
            return `${corpo}${tag}`;
        }

        limpar() {
            this.ultimasEnviadas.length = 0;
            this.fallbackCounter = 0;
        }
    }

    function ehFalaEmCaps(texto) {
        const limpo = String(texto || '').trim();
        const letras = limpo.match(/[a-zA-ZÀ-ÿ]/g);
        if (!letras || letras.length < 5) return false;
        const soLetras = letras.join('');
        if (/^[kjhars]+$/i.test(soLetras)) return false;
        const distintas = new Set(soLetras.toLowerCase().split(''));
        if (distintas.size < 2) return false;
        const maiusculas = letras.filter(c => c === c.toUpperCase() && c !== c.toLowerCase()).length;
        return (maiusculas / letras.length) >= 0.75;
    }

    function obterTermosMencao(meuUsername, palavrasChaveRaw) {
        const termos = [];
        if (meuUsername) {
            const uLow = meuUsername.toLowerCase();
            termos.push(uLow);
            const parte = uLow.split(/[._-]/)[0];
            if (parte && parte.length >= 4 && parte !== uLow) termos.push(parte);
        }
        for (const p of parseList(palavrasChaveRaw)) {
            const clean = p.toLowerCase();
            if (clean.length >= 2) termos.push(clean);
        }
        return termos;
    }

    function contemMencaoOuPalavraChave(texto, meuUsername, palavrasChaveRaw) {
        const low = String(texto || '').toLowerCase();
        const termos = obterTermosMencao(meuUsername, palavrasChaveRaw);
        return termos.some(t => low.includes(t));
    }

    function pontuarPortugues(str, termosMencao = []) {
        const limpo = String(str || '').trim();
        if (!limpo) return 0;
        let score = 0;

        if (/[?!.,;]$/.test(limpo) && !/^[?!.,;]/.test(limpo)) score += 3.5;
        if (/^[?!.,;]/.test(limpo) && !/[?!.,;]$/.test(limpo)) score -= 4.5;

        if (limpo.length >= 3) {
            const first = limpo[0];
            const last = limpo[limpo.length - 1];
            const firstUp = first === first.toUpperCase() && first !== first.toLowerCase();
            const lastUp = last === last.toUpperCase() && last !== last.toLowerCase();
            const firstLow = first === first.toLowerCase() && first !== first.toUpperCase();
            const lastLow = last === last.toLowerCase() && last !== last.toUpperCase();
            if (firstUp && lastLow) score += 2.5;
            if (firstLow && lastUp) score -= 3.5;
        }

        const low = limpo.toLowerCase();
        const tokens = low.match(/[a-zà-ÿ0-9]+/g) || [];
        for (const tk of tokens) {
            if (tk.length >= 2 && PT_PALAVRAS_COMUNS.has(tk)) score += tk.length >= 4 ? 7 : 5;
            if (/^(pr|tr|br|cr|dr|fr|gr|pl|bl|cl|fl|gl|ch|qu|des|con|com|pre|pro|tra|est)/.test(tk)) score += 2;
            if (/(ão|ões|ães|ado|ada|ido|ida|ndo|nte|ção|são|inho|inha|eiro|eira|mento|oso|osa|gem|mos|ram|vam|ria|sse|que|vel|ais|eis|ois)$/.test(tk)) score += 3;
            if (/^(ç|ã|õ|rr|ss|nh|lh|nd|nt|mp|mb|nc|ng|rt|rd|rs|rp|rb|rc|rf|rg)/.test(tk)) score -= 4.5;
            if (/(ç|qu|nh|lh|ch|pr|tr|br|cr|dr|fr|gr|pl|bl|cl|fl|gl)$/.test(tk)) score -= 4.5;
        }
        const bons = low.match(/(qu|nh|lh|ch|ão|õe|ãe|ça|ço|çu|çã|çõ|de|do|da|em|en|es|ar|er|ir|or|ra|re|ri|ro|ta|te|ti|to|ca|co|pa|pe|po|ma|me|mo|na|ne|no|sa|se|so|la|le|lo|va|ve|vo|nt|nd|st)/g);
        if (bons) score += bons.length * 0.9;
        const ruins = low.match(/(uq|hn|hl|hc|oã|eõ|eã|aç\b|oç\b|uç\b|q[^u])/g);
        if (ruins) score -= ruins.length * 4;
        if (termosMencao.some(t => low.includes(t))) score += 5;
        return score;
    }

    function pareceJaInvertido(texto, termosMencao = []) {
        const limpo = String(texto || '').trim();
        const letras = limpo.match(/[a-zA-ZÀ-ÿ]/g);
        if (!letras || letras.length < 3) return false;

        const revFrase = [...limpo].reverse().join('');
        const revPalavras = limpo.split(/(\s+)/).map(part =>
            /\s+/.test(part) ? part : [...part].reverse().join('')
        ).join('');
        if (limpo.toLowerCase() === revFrase.toLowerCase()) return false;

        return Math.max(
            pontuarPortugues(revFrase, termosMencao),
            pontuarPortugues(revPalavras, termosMencao)
        ) > (pontuarPortugues(limpo, termosMencao) + 1.4);
    }

    function ehComandoOuLinkBloqueado(txt, cfg) {
        const sanitizado = limparInvisiveis(String(txt || '')).trim();
        if (!sanitizado) return null;
        if (cfg.bloquearComandos && /^[:\/!]/.test(sanitizado)) return 'cmd';
        if (
            cfg.bloquearLinks &&
            /(https?:\/\/|www\.|discord\.gg|t\.me\/|bit\.ly\/|wa\.me\/|youtu\.be\/|\.[a-z]{2,4}(?:\/|\b)(?<![0-9]\.[0-9]))/i.test(sanitizado) &&
            /\.(com|br|net|org|gg|io|xyz|me|tv|co|ly|be|app)\b|https?:\/\/|www\.|discord\.gg|t\.me\/|bit\.ly\/|wa\.me\/|youtu\.be\//i.test(sanitizado)
        ) {
            return 'link';
        }
        return null;
    }

    const ESTILOS_ALEATORIOS = ['sarcasmo', 'gago', 'caps', 'invertido', 'inv_palavras', 'uwu', 'l33t', 'vaporwave'];

    function transformarTexto(original, cfg, termosMencao = []) {
        let txt = String(original || '');
        let manteveInvertido = false;
        let modo = cfg.modoTexto;
        if (modo === 'aleatorio') {
            modo = ESTILOS_ALEATORIOS[Math.floor(Math.random() * ESTILOS_ALEATORIOS.length)];
        }

        switch (modo) {
            case 'sarcasmo': {
                let alt = false;
                txt = Array.from(txt).map(c => {
                    if (/[a-zA-ZÀ-ÿ]/.test(c)) {
                        alt = !alt;
                        return alt ? c.toLowerCase() : c.toUpperCase();
                    }
                    return c;
                }).join('');
                break;
            }
            case 'gago': {
                txt = txt.split(/(\s+)/).map(p => {
                    if (!/\s+/.test(p) && p.length >= 3 && /^[a-zA-ZÀ-ÿ]/.test(p)) return `${p[0]}-${p[0]}-${p}`;
                    return p;
                }).join('');
                break;
            }
            case 'espacado':
                txt = Array.from(txt).join(' ');
                break;
            case 'invertido':
                if (cfg.antiReverso && pareceJaInvertido(txt, termosMencao)) manteveInvertido = true;
                else txt = [...txt].reverse().join('');
                break;
            case 'inv_palavras':
                txt = txt.split(/(\s+)/).map(p => /\s+/.test(p) ? p : [...p].reverse().join('')).join('');
                break;
            case 'caps':
                txt = txt.toUpperCase();
                break;
            case 'uwu':
                txt = txt.replace(/[rl]/g, 'w').replace(/[RL]/g, 'W').replace(/n([aeiouáéíóú])/gi, 'ny$1') + ' ~';
                break;
            case 'glitch': {
                const marks = ['\u0301', '\u0303', '\u0307', '\u0323'];
                txt = Array.from(txt).map((c, idx) =>
                    (/[a-zA-ZÀ-ÿ]/.test(c) && idx % 2 === 0) ? c + marks[idx % marks.length] : c
                ).join('');
                break;
            }
            case 'l33t': {
                const mapa = { a: '4', A: '4', e: '3', E: '3', i: '1', I: '1', o: '0', O: '0', s: '5', S: '5', t: '7', T: '7' };
                txt = Array.from(txt).map(c => mapa[c] || c).join('');
                break;
            }
            case 'vaporwave': {
                txt = Array.from(txt).map(c => {
                    const code = c.charCodeAt(0);
                    if (code === 32) return '\u3000';
                    if (code >= 33 && code <= 126) return String.fromCharCode(code + 0xFEE0);
                    return c;
                }).join('');
                break;
            }
            case 'eco_final': {
                const trimmed = txt.trim();
                const m = trimmed.match(/([a-zA-ZÀ-ÿ]+)$/);
                if (m && m[1].length >= 2) {
                    const last = m[1];
                    txt = `${trimmed}... ${last.toLowerCase()}... ${last.slice(-2).toLowerCase()}`;
                }
                break;
            }
            default:
                break;
        }

        const pref = (cfg.prefixo || '').trim();
        const suf = (cfg.sufixo || '').trim();
        if (pref) txt = `${pref} ${txt}`;
        if (suf) txt = `${txt} ${suf}`;

        return { text: limitarBytesUTF8(txt, MAX_CHAT_BYTES), manteveInvertido };
    }

    let _seqCounter = 0;
    const _startedAt = Date.now();

    function expandirTemplateMensagem(texto, ctx = {}) {
        _seqCounter++;
        const agora = new Date().toLocaleTimeString('pt-BR', { hour12: false });
        const upSeg = Math.floor((Date.now() - _startedAt) / 1000);
        const upStr = `${Math.floor(upSeg / 60)}m${upSeg % 60}s`;
        const alvo = ctx.alvo || '';
        const nick = ctx.whisperNick || ctx.nick || alvo;

        return String(texto || '')
            .replace(/\{nick\}/gi, nick)
            .replace(/\{alvo\}/gi, alvo)
            .replace(/\{msg\}/gi, ctx.msg || '')
            .replace(/\{seq\}/gi, String(ctx.seq ?? _seqCounter))
            .replace(/\{time\}/gi, agora)
            .replace(/\{uptime\}/gi, upStr)
            .replace(/\{room\}/gi, String(ctx.roomId || ''))
            .replace(/\{rand(?::(\d+))?\}/gi, (_, lenStr) => {
                const len = Math.min(12, Math.max(2, parseInt(lenStr || '4', 10)));
                const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
                let out = '';
                for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
                return out;
            });
    }

    function avaliarAutoReply(texto, senderNick, cfg, cooldownMap, now = Date.now()) {
        if (!cfg.autoReplyAtivo || !cfg.autoReplyRegras) return null;
        const low = String(texto || '').toLowerCase();
        const cdMs = Math.max(1000, parseInt(cfg.autoReplyCooldownMs, 10) || 4000);
        const keyUser = (senderNick || 'anon').toLowerCase();
        const last = cooldownMap.get(keyUser);
        if (last !== undefined && (now - last) < cdMs) return null;

        const linhas = String(cfg.autoReplyRegras).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        for (const linha of linhas) {
            const sepIdx = linha.indexOf('=>');
            if (sepIdx === -1) continue;
            const gatilhoRaw = linha.slice(0, sepIdx).trim();
            const respostaRaw = linha.slice(sepIdx + 2).trim();
            if (!gatilhoRaw || !respostaRaw) continue;

            const gatilhos = gatilhoRaw.split('|').map(g => g.trim().toLowerCase()).filter(Boolean);
            if (gatilhos.some(g => low.includes(g))) {
                cooldownMap.set(keyUser, now);
                return respostaRaw;
            }
        }
        return null;
    }

    class TargetManager {
        constructor(configStore, logger = null, nowFn = () => Date.now()) {
            this.configStore = configStore;
            this.logger = logger;
            this.now = nowFn;

            this.usuariosPorIndex = new Map();
            this.usuariosPorId = new Map();
            this.usuariosPorNick = new Map();
            this.alvosMap = new Map();

            this.recemChegados = new Map();
            this.radarFalantes = new Map();
            this.sentinelaFake = null;

            this.meuUserId = null;
            this.meuUsername = null;
            this.meuRoomIndex = null;
            this.meuVisualOriginal = null;
            this.mimicAtivo = false;

            this.totalFakesPegos = 0;

            this.falasManuaisRecentes = [];
            this.minhasFalasRecentes = [];

            this.restoreSavedTargets();
        }

        restoreSavedTargets() {
            const cfg = this.configStore.cfg;
            if (cfg.persistirAlvos && Array.isArray(cfg.alvosSalvos) && cfg.alvosSalvos.length > 0) {
                for (const item of cfg.alvosSalvos) {
                    if (item && (item.nick || item.userId)) {
                        const key = item.nick ? `nick:${item.nick.toLowerCase()}` : `id:${item.userId}`;
                        this.alvosMap.set(key, {
                            key,
                            userId: item.userId || null,
                            nick: item.nick || `ID:${item.userId}`,
                            roomIndex: null,
                            figure: '',
                            gender: 'M',
                            bubble: 0,
                            inRoom: false,
                            paused: false,
                            lastSpokeAt: 0,
                            autoPokedAt: 0,
                            leftAt: 0,
                            isPrimary: true,
                            motivo: 'Salvo'
                        });
                    }
                }
                if (this.alvosMap.size > 0) this.mimicAtivo = true;
            }
        }

        registrarMinhaFala(texto) {
            const agora = this.now();
            this.minhasFalasRecentes.push({ texto: String(texto || '').trim().toLowerCase(), hora: agora });
            while (this.minhasFalasRecentes.length > 0 && (agora - this.minhasFalasRecentes[0].hora) > 10000) {
                this.minhasFalasRecentes.shift();
            }
        }

        registrarFalaManual(texto) {
            this.falasManuaisRecentes.push({ texto: String(texto || '').trim().toLowerCase(), hora: this.now() });
            if (this.falasManuaisRecentes.length > 6) this.falasManuaisRecentes.shift();
        }

        identificarMinhaFala(userIndex, texto, onEcoConfirmado) {
            const limpo = String(texto || '').trim().toLowerCase();
            if (this.meuRoomIndex !== null && userIndex === this.meuRoomIndex) {
                onEcoConfirmado(limpo, true);
                return true;
            }
            const u = this.usuariosPorIndex.get(userIndex);
            if (u && this.meuUsername && u.name.toLowerCase() === this.meuUsername.toLowerCase()) {
                this.meuRoomIndex = userIndex;
                onEcoConfirmado(limpo, true);
                return true;
            }

            const agora = this.now();
            const idxManual = this.falasManuaisRecentes.findIndex(f => (agora - f.hora <= 2500) && f.texto === limpo);
            if (idxManual !== -1) {
                this.meuRoomIndex = userIndex;
                this.falasManuaisRecentes.splice(idxManual, 1);
                return true;
            }

            const idxMimic = this.minhasFalasRecentes.findIndex(f => (agora - f.hora <= 10000) && f.texto === limpo);
            if (idxMimic !== -1) {
                if (this.meuRoomIndex === null) this.meuRoomIndex = userIndex;
                onEcoConfirmado(limpo, false);
                return true;
            }
            return false;
        }

        encontrarAlvoParaUsuario(roomIndex, userId = null, nick = null) {
            const lowNick = nick ? nick.trim().toLowerCase() : null;
            for (const alvo of this.alvosMap.values()) {
                if (roomIndex !== null && roomIndex !== undefined && alvo.roomIndex === roomIndex) return alvo;
                if (userId && alvo.userId && alvo.userId === userId) return alvo;
                if (lowNick && alvo.nick && alvo.nick.toLowerCase() === lowNick) return alvo;
            }
            return null;
        }

        _resolverChave(finalNick, finalId, finalIdx) {
            if (finalNick && !finalNick.startsWith('Boneco #') && !finalNick.startsWith('ID:')) {
                return `nick:${finalNick.toLowerCase()}`;
            }
            if (finalId) return `id:${finalId}`;
            return `idx:${finalIdx}`;
        }

        adicionarOuAtualizarAlvo({ roomIndex = null, userId = null, nick = null, figure = '', gender = 'M', bubble = 0, isPrimary = true, motivo = 'Manual' }) {
            const u = (roomIndex !== null ? this.usuariosPorIndex.get(roomIndex) : null)
                || (userId ? this.usuariosPorId.get(userId) : null)
                || (nick ? this.usuariosPorNick.get(nick.toLowerCase()) : null);

            const finalId = userId || u?.id || null;
            const finalNick = (nick && !nick.startsWith('Boneco #'))
                ? nick
                : (u?.name || (roomIndex !== null ? `Boneco #${roomIndex}` : (finalId ? `ID:${finalId}` : '')));
            const finalIdx = roomIndex !== null ? roomIndex : (u ? u.roomIndex : null);
            const finalFig = figure || u?.figure || '';
            const finalGender = gender || u?.gender || 'M';

            if (!finalNick && !finalId && finalIdx === null) return null;
            if (this.configStore.estaNaWhitelist(finalNick)) return null;
            if (finalIdx !== null && this.meuRoomIndex !== null && finalIdx === this.meuRoomIndex) return null;
            if (finalId && this.meuUserId && finalId === this.meuUserId) return null;
            if (this.meuUsername && finalNick && finalNick.toLowerCase() === this.meuUsername.toLowerCase()) return null;

            const existente = this.encontrarAlvoParaUsuario(finalIdx, finalId, finalNick);
            if (existente) {
                if (finalId) existente.userId = finalId;
                if (finalNick && !finalNick.startsWith('Boneco #') && !finalNick.startsWith('ID:')) existente.nick = finalNick;
                if (finalIdx !== null) existente.roomIndex = finalIdx;
                if (finalFig) existente.figure = finalFig;
                if (finalGender) existente.gender = finalGender;
                if (bubble > 0) existente.bubble = bubble;
                existente.inRoom = finalIdx !== null && this.usuariosPorIndex.has(finalIdx);
                if (isPrimary) existente.isPrimary = true;
                if (motivo && isPrimary) existente.motivo = motivo;

                const desiredKey = this._resolverChave(existente.nick, existente.userId, existente.roomIndex);
                if (desiredKey !== existente.key) {
                    this.alvosMap.delete(existente.key);
                    existente.key = desiredKey;
                    this.alvosMap.set(desiredKey, existente);
                }

                this.mimicAtivo = true;
                this.configStore.save(this.alvosMap);
                return existente;
            }

            if (!isPrimary) {
                const autos = [...this.alvosMap.values()].filter(a => !a.isPrimary);
                if (autos.length >= 2) {
                    autos.sort((a, b) => (a.lastSpokeAt || 0) - (b.lastSpokeAt || 0));
                    this.alvosMap.delete(autos[0].key);
                }
            }

            const key = this._resolverChave(finalNick, finalId, finalIdx);
            const novo = {
                key,
                userId: finalId,
                nick: finalNick,
                roomIndex: finalIdx,
                figure: finalFig,
                gender: finalGender,
                bubble: bubble || 0,
                inRoom: finalIdx !== null && this.usuariosPorIndex.has(finalIdx),
                paused: false,
                lastSpokeAt: this.now(),
                autoPokedAt: 0,
                leftAt: 0,
                isPrimary,
                motivo
            };
            this.alvosMap.set(key, novo);
            this.mimicAtivo = true;
            this.configStore.save(this.alvosMap);
            return novo;
        }

        removerAlvoPorKey(key) {
            this.alvosMap.delete(key);
            const cfg = this.configStore.cfg;
            if (this.alvosMap.size === 0 && !cfg.mimicGeral && !cfg.autoCacaAtivo) {
                this.mimicAtivo = false;
            }
            this.configStore.save(this.alvosMap);
        }

        removerAlvoPorNickOuIdx(roomIndex, nick) {
            const alvo = this.encontrarAlvoParaUsuario(roomIndex, null, nick);
            if (alvo) this.removerAlvoPorKey(alvo.key);
        }

        togglePauseAlvo(key) {
            const alvo = this.alvosMap.get(key);
            if (!alvo) return null;
            alvo.paused = !alvo.paused;
            return alvo;
        }

        alvosPrincipaisEstaoInativos() {
            const primarios = [...this.alvosMap.values()].filter(a => a.isPrimary);
            if (primarios.length === 0) return true;
            if (!this.configStore.cfg.trocarSeCalar) return false;

            const agora = this.now();
            const limiteMs = Math.max(5, Number(this.configStore.cfg.tempoCaladoSeg) || 20) * 1000;
            const algumAtivo = primarios.some(a => !a.paused && a.inRoom && a.lastSpokeAt > 0 && (agora - a.lastSpokeAt) < limiteMs);
            return !algumAtivo;
        }

        limparEstadoDoQuarto() {
            this.usuariosPorIndex.clear();
            this.usuariosPorId.clear();
            this.usuariosPorNick.clear();
            this.radarFalantes.clear();
            this.recemChegados.clear();
            this.sentinelaFake = null;
            this.meuRoomIndex = null;

            for (const [key, alvo] of [...this.alvosMap.entries()]) {
                if (!alvo.isPrimary || (!alvo.userId && (!alvo.nick || alvo.nick.startsWith('Boneco #')))) {
                    this.alvosMap.delete(key);
                } else {
                    alvo.roomIndex = null;
                    alvo.inRoom = false;
                }
            }

            const cfg = this.configStore.cfg;
            if (this.alvosMap.size === 0 && !cfg.mimicGeral && !cfg.autoCacaAtivo) {
                this.mimicAtivo = false;
            }
        }

        onUsersBatch(players) {
            const agora = this.now();
            const salaJaCarregada = this.usuariosPorIndex.size > 0;
            let meuAvatarEntrouAgora = false;
            const eventos = [];

            for (const p of players) {
                const userObj = {
                    id: p.id,
                    name: p.name,
                    roomIndex: p.roomIndex,
                    figure: p.figure,
                    gender: p.gender,
                    enteredAt: agora
                };
                this.usuariosPorIndex.set(p.roomIndex, userObj);
                this.usuariosPorId.set(p.id, userObj);
                this.usuariosPorNick.set(p.name.toLowerCase(), userObj);

                if ((this.meuUserId && p.id === this.meuUserId) || (this.meuUsername && p.name.toLowerCase() === this.meuUsername.toLowerCase())) {
                    this.meuRoomIndex = p.roomIndex;
                    if (p.figure && !this.meuVisualOriginal) {
                        this.meuVisualOriginal = { figure: p.figure, gender: p.gender || 'M' };
                    }
                    meuAvatarEntrouAgora = true;
                    continue;
                }

                const alvoExistente = this.encontrarAlvoParaUsuario(null, p.id, p.name);
                if (alvoExistente) {
                    alvoExistente.roomIndex = p.roomIndex;
                    alvoExistente.userId = p.id;
                    alvoExistente.nick = p.name;
                    alvoExistente.figure = p.figure;
                    alvoExistente.gender = p.gender;
                    alvoExistente.inRoom = true;
                    alvoExistente.leftAt = 0;
                    alvoExistente.lastSpokeAt = agora;
                    this.mimicAtivo = true;
                    eventos.push({ type: 'reacquired', alvo: alvoExistente });
                } else if (salaJaCarregada && this.configStore.cfg.antiFake && !this.configStore.estaNaWhitelist(p.name)) {
                    this.recemChegados.set(p.roomIndex, userObj);
                    if (this.sentinelaFake && agora < this.sentinelaFake.ate) {
                        if (this.sentinelaFake.refFigure && p.figure && p.figure === this.sentinelaFake.refFigure) {
                            const fake = this.adicionarOuAtualizarAlvo({
                                roomIndex: p.roomIndex,
                                userId: p.id,
                                nick: p.name,
                                figure: p.figure,
                                gender: p.gender,
                                isPrimary: false,
                                motivo: 'Fake (Visual)'
                            });
                            if (fake) {
                                this.totalFakesPegos++;
                                eventos.push({ type: 'fake_visual', alvo: fake });
                            }
                        }
                    }
                }
            }

            return { meuAvatarEntrouAgora, salaJaCarregada, eventos };
        }

        onUserChange({ roomIndex, figure, gender }) {
            const u = this.usuariosPorIndex.get(roomIndex);
            if (u) {
                if (figure) u.figure = figure;
                if (gender) u.gender = gender;
            }
            const alvo = this.encontrarAlvoParaUsuario(roomIndex, u?.id, u?.name);
            if (alvo) {
                if (figure) alvo.figure = figure;
                if (gender) alvo.gender = gender;
                return alvo;
            }
            return null;
        }

        onUserRemove(roomIndex) {
            const u = this.usuariosPorIndex.get(roomIndex);
            if (u) {
                this.usuariosPorId.delete(u.id);
                this.usuariosPorNick.delete(u.name.toLowerCase());
            }
            this.usuariosPorIndex.delete(roomIndex);
            this.recemChegados.delete(roomIndex);

            const alvo = this.encontrarAlvoParaUsuario(roomIndex, u?.id, u?.name);
            if (alvo) {
                alvo.inRoom = false;
                alvo.roomIndex = null;
                alvo.leftAt = this.now();

                if (this.configStore.cfg.antiFake) {
                    this.sentinelaFake = {
                        ate: this.now() + 45000,
                        refNick: alvo.nick,
                        refBubble: alvo.bubble,
                        refFigure: alvo.figure
                    };
                }
            }
            return alvo;
        }

        registrarNoRadar(userIndex, userObj, texto, bubbleStyle, isShout) {
            const nome = userObj ? userObj.name : `Boneco #${userIndex}`;
            this.radarFalantes.delete(userIndex);
            this.radarFalantes.set(userIndex, {
                name: nome,
                userId: userObj?.id || null,
                texto,
                bubble: bubbleStyle,
                isShout,
                hora: new Date(this.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
            });
            while (this.radarFalantes.size > 10) {
                this.radarFalantes.delete(this.radarFalantes.keys().next().value);
            }
        }

        avaliarAutoCacaEAntiFake(userIndex, userObj, texto, bubbleStyle, isShout, baitInfo) {
            const nome = userObj ? userObj.name : `Boneco #${userIndex}`;
            if (this.configStore.estaNaWhitelist(nome)) return null;

            const cfg = this.configStore.cfg;
            const agora = this.now();
            const revTexto = [...texto].reverse().join('');
            const citouVc = contemMencaoOuPalavraChave(texto, this.meuUsername, cfg.palavrasChave) ||
                contemMencaoOuPalavraChave(revTexto, this.meuUsername, cfg.palavrasChave);

            if (cfg.antiFake && this.sentinelaFake && agora < this.sentinelaFake.ate) {
                const novo = this.recemChegados.get(userIndex);
                if (novo && (agora - novo.enteredAt) <= 60000) {
                    let pontos = 1;
                    const motivos = [];
                    if (this.sentinelaFake.refBubble > 0 && bubbleStyle === this.sentinelaFake.refBubble) { pontos += 2; motivos.push('balao'); }
                    if (ehFalaEmCaps(texto)) { pontos += 2; motivos.push('CAPS'); }
                    if (citouVc) { pontos += 3; motivos.push('mencao'); }
                    if (isShout) { pontos += 1; motivos.push('grito'); }
                    if (baitInfo.emBait) { pontos += 2; motivos.push('flood'); }

                    if (pontos >= 2) {
                        const fake = this.adicionarOuAtualizarAlvo({
                            roomIndex: userIndex,
                            userId: userObj?.id,
                            nick: userObj?.name,
                            figure: userObj?.figure,
                            gender: userObj?.gender,
                            bubble: bubbleStyle,
                            isPrimary: false,
                            motivo: `Fake (${motivos[0] || 'Alt'})`
                        });
                        if (fake) {
                            this.totalFakesPegos++;
                            this.logger?.log('mimic', `Conta fake travada: ${fake.nick} (${motivos.join('+')})`, 'warn');
                            return { alvo: fake, tipo: 'fake', motivos };
                        }
                    }
                }
            }

            if (!cfg.autoCacaAtivo) return null;
            if (!this.alvosPrincipaisEstaoInativos()) return null;

            let motivo = null;
            if (cfg.cacaMencao && citouVc) motivo = 'Citou vc';
            else if (cfg.cacaCaps && ehFalaEmCaps(texto)) motivo = 'CAPS';
            else if (cfg.cacaGrito && isShout) motivo = 'Grito';
            else if (cfg.cacaFlood && baitInfo.emBait) motivo = 'Flood';

            if (!motivo) return null;

            const alvo = this.adicionarOuAtualizarAlvo({
                roomIndex: userIndex,
                userId: userObj?.id,
                nick: userObj?.name,
                figure: userObj?.figure,
                gender: userObj?.gender,
                bubble: bubbleStyle,
                isPrimary: false,
                motivo
            });
            if (alvo) {
                this.logger?.log('mimic', `Auto-Caca travou em ${alvo.nick} (${motivo})`);
                return { alvo, tipo: 'caca', motivos: [motivo] };
            }
            return null;
        }
    }

    class MimicEngine {
        constructor({ configStore, headerManager, shield, antiRepeat, targetManager, logger, sendRaw, onStatus, onUIUpdate, nowFn = () => Date.now() }) {
            this.configStore = configStore;
            this.headerManager = headerManager;
            this.shield = shield;
            this.antiRepeat = antiRepeat;
            this.targets = targetManager;
            this.logger = logger;
            this.sendRaw = sendRaw;
            this.onStatus = onStatus || (() => {});
            this.onUIUpdate = onUIUpdate || (() => {});
            this.now = nowFn;

            this.filaInteligente = [];
            this.historicoRajadaAlvo = new Map();
            this.autoReplyCooldowns = new Map();
            this.timerDisparo = null;

            this.selecionandoAlvo = false;
            this.totalCopiadas = 0;
            this.totalBaitsBloqueados = 0;
            this.totalDisparadas = 0;

            this.ultimoVisualAplicado = '';
            this.ultimoVisualTs = 0;

            this.ultimoRoomIdCapturado = null;
            this.disparadorHook = null;
            this.hopperFalasHook = () => 0;
        }

        limparFilaPorOrigem(origem) {
            for (let i = this.filaInteligente.length - 1; i >= 0; i--) {
                if (this.filaInteligente[i].origem === origem) {
                    this.filaInteligente.splice(i, 1);
                }
            }
        }

        limparTudo() {
            this.filaInteligente.length = 0;
            if (this.timerDisparo) {
                clearTimeout(this.timerDisparo);
                this.timerDisparo = null;
            }
        }

        onRoomExit() {
            this.historicoRajadaAlvo.clear();
            this.limparFilaPorOrigem('mimic');
            this.limparFilaPorOrigem('poke');
            this.limparFilaPorOrigem('autoreply');
        }

        escolherBalao(bubbleDoAlvo) {
            const cfg = this.configStore.cfg;
            const fallback = Math.max(0, parseInt(cfg.estiloBalaoFallback, 10) || 0);
            if (!cfg.copiarBalao) return fallback;
            if (!Number.isInteger(bubbleDoAlvo) || bubbleDoAlvo < 0 || bubbleDoAlvo > 99999) return fallback;
            if (this.shield.baloesRestritos.has(bubbleDoAlvo)) return fallback;
            return bubbleDoAlvo;
        }

        verificarFloodBait(userIndex, texto) {
            const agora = this.now();
            let h = this.historicoRajadaAlvo.get(userIndex);
            if (!h) {
                h = { ts: [], ultimaTexto: '', repeticoes: 0, baitAte: 0 };
                this.historicoRajadaAlvo.set(userIndex, h);
            }

            h.ts.push(agora);
            while (h.ts.length > 0 && (agora - h.ts[0]) > 2200) h.ts.shift();

            const norm = String(texto || '').toLowerCase().replace(/\s+/g, '');
            if (norm === h.ultimaTexto && (agora - (h.ts[h.ts.length - 2] || 0)) < 2500) {
                h.repeticoes++;
            } else {
                h.ultimaTexto = norm;
                h.repeticoes = 0;
            }

            if (h.ts.length >= 5 || h.repeticoes >= 3) h.baitAte = agora + 3000;

            return {
                emBait: agora < h.baitAte,
                ehLixoCurto: norm.length <= 2 || /^(.)\1+$/.test(norm),
                ehRepeticaoSpam: h.repeticoes >= 3
            };
        }

        enviarPacoteVisual(figure, gender = 'M', forceImmediate = false) {
            const cfg = this.configStore.cfg;
            if ((!cfg.copiarVisual && !forceImmediate) || !figure) return false;
            const cleanFig = figure.trim();
            const cleanGender = (gender && gender.toUpperCase() === 'F') ? 'F' : 'M';
            if (!cleanFig) return false;

            const chaveVisu = `${cleanGender}:${cleanFig}`;
            const agora = this.now();
            const cooldown = Math.max(200, parseInt(cfg.visualCooldownMs, 10) || 450);
            if (!forceImmediate) {
                if (chaveVisu === this.ultimoVisualAplicado) return false;
                if ((agora - this.ultimoVisualTs) < cooldown) return false;
            }

            const buf = buildUserFigurePacket(this.headerManager.headers.OUT_USER_FIGURE, cleanFig, cleanGender);
            if (!this.sendRaw(buf)) return false;

            this.ultimoVisualAplicado = chaveVisu;
            this.ultimoVisualTs = agora;
            this.logger?.log('mimic', `Visual aplicado (${cleanGender}): ${cleanFig.slice(0, 32)}...`);
            return true;
        }

        restaurarMeuVisual() {
            const orig = this.targets.meuVisualOriginal;
            if (!orig || !orig.figure) {
                this.onStatus('Visual original ainda nao capturado neste quarto.', '#f0b232');
                return false;
            }
            const ok = this.enviarPacoteVisual(orig.figure, orig.gender, true);
            if (ok) this.onStatus('Visual original restaurado!', '#23a55a');
            return ok;
        }

        receberParaMimic(userIndex, textoOriginal, bubbleStyle, isShout, isPrimary, baitPre = null, figure = '', gender = 'M', canalForcado = null, senderNick = null) {
            const cfg = this.configStore.cfg;
            const bloqOrig = ehComandoOuLinkBloqueado(textoOriginal, cfg);
            if (bloqOrig === 'cmd') return this.onStatus(`Comando bloqueado: "${textoOriginal.slice(0, 20)}"`, '#f0b232');
            if (bloqOrig === 'link') return this.onStatus('Link bloqueado por seguranca.', '#f0b232');

            const bait = baitPre || this.verificarFloodBait(userIndex, textoOriginal);
            if (cfg.antiBait && bait.emBait && bait.ehLixoCurto) {
                this.totalBaitsBloqueados++;
                this.onStatus(`Flood-Bait ignorado (${this.totalBaitsBloqueados})`, '#f0b232');
                this.onUIUpdate();
                return;
            }

            const termos = obterTermosMencao(this.targets.meuUsername, cfg.palavrasChave);
            const transf = transformarTexto(textoOriginal, cfg, termos);
            if (!transf.text) return;

            const bloqFinal = ehComandoOuLinkBloqueado(transf.text, cfg);
            if (bloqFinal) return this.onStatus(`Bait bloqueado (${bloqFinal})`, '#f0b232');

            const bubbleEscolhido = this.escolherBalao(bubbleStyle);
            if (cfg.copiarVisual && figure) {
                this.enviarPacoteVisual(figure, gender);
            }
            const modoEnvio = canalForcado === 'whisper'
                ? 'whisper'
                : ((isShout && cfg.copiarGrito) ? 'shout' : 'talk');
            const whisperNick = modoEnvio === 'whisper' ? senderNick : null;

            const key = String(userIndex);
            const idxExistente = this.filaInteligente.findIndex(item => item.origem === 'mimic' && item.key === key && !item.isEco);

            if (idxExistente !== -1) {
                const existente = this.filaInteligente[idxExistente];
                if (cfg.agruparRajada && !bait.ehRepeticaoSpam && modoEnvio !== 'whisper') {
                    const combinadoBruto = `${existente.rawBase} ${textoOriginal}`;
                    const combTransf = transformarTexto(combinadoBruto, cfg, termos);
                    const bloqComb = ehComandoOuLinkBloqueado(combTransf.text, cfg);
                    if (!bloqComb && textEncoder.encode(combTransf.text).byteLength <= MAX_CHAT_BYTES && combinadoBruto.length <= 115) {
                        existente.rawBase = combinadoBruto;
                        existente.text = combTransf.text;
                        existente.manteveInvertido = combTransf.manteveInvertido;
                        existente.bubble = bubbleEscolhido;
                        existente.modoEnvio = modoEnvio;
                        existente.figure = figure || existente.figure;
                        existente.gender = gender || existente.gender;
                    } else {
                        existente.rawBase = textoOriginal;
                        existente.text = transf.text;
                        existente.manteveInvertido = transf.manteveInvertido;
                        existente.bubble = bubbleEscolhido;
                        existente.modoEnvio = modoEnvio;
                        existente.figure = figure || existente.figure;
                        existente.gender = gender || existente.gender;
                    }
                } else {
                    existente.rawBase = textoOriginal;
                    existente.text = transf.text;
                    existente.manteveInvertido = transf.manteveInvertido;
                    existente.bubble = bubbleEscolhido;
                    existente.modoEnvio = modoEnvio;
                    existente.whisperNick = whisperNick;
                    existente.figure = figure || existente.figure;
                    existente.gender = gender || existente.gender;
                }
            } else {
                if (this.filaInteligente.length >= 3) {
                    const idxSec = this.filaInteligente.findIndex(i => !i.isPrimary && i.origem === 'mimic');
                    if (isPrimary && idxSec !== -1) this.filaInteligente.splice(idxSec, 1);
                    else if (this.filaInteligente[0].origem === 'mimic') this.filaInteligente.shift();
                }

                const novoItem = {
                    key,
                    origem: 'mimic',
                    modoEnvio,
                    whisperNick,
                    rawBase: textoOriginal,
                    text: transf.text,
                    manteveInvertido: transf.manteveInvertido,
                    bubble: bubbleEscolhido,
                    figure: figure || '',
                    gender: gender || 'M',
                    permitirInversaoSarcasmo: true,
                    usarAntiRep: cfg.variarRepetida,
                    isPrimary: Boolean(isPrimary),
                    isEco: false,
                    createdAt: this.now()
                };

                if (isPrimary) {
                    const afterPoke = this.filaInteligente.findIndex(i => i.origem !== 'poke');
                    if (afterPoke === -1) this.filaInteligente.push(novoItem);
                    else this.filaInteligente.splice(afterPoke, 0, novoItem);
                } else {
                    this.filaInteligente.push(novoItem);
                }

                if (cfg.modoEco && !bait.emBait && modoEnvio !== 'whisper') {
                    this.filaInteligente.push({
                        key: `${key}_eco`,
                        origem: 'mimic',
                        modoEnvio,
                        whisperNick: null,
                        rawBase: textoOriginal,
                        text: transf.text,
                        manteveInvertido: transf.manteveInvertido,
                        bubble: bubbleEscolhido,
                        figure: figure || '',
                        gender: gender || 'M',
                        permitirInversaoSarcasmo: true,
                        usarAntiRep: cfg.variarRepetida,
                        isPrimary: false,
                        isEco: true,
                        createdAt: this.now()
                    });
                }
            }

            this.agendarProximoEnvio();
        }

        processarFalaRecebida(userIndex, fala, bubbleStyle, isShout, isWhisper = false) {
            const textoLimpo = String(fala || '').trim();
            if (!textoLimpo) return;

            if (
                !isWhisper &&
                this.targets.identificarMinhaFala(userIndex, textoLimpo, (low, byRoomIdx) =>
                    this.shield.confirmarEcoServidor(low, bubbleStyle, byRoomIdx)
                )
            ) {
                return;
            }

            const userObj = this.targets.usuariosPorIndex.get(userIndex);
            const nome = userObj ? userObj.name : `Boneco #${userIndex}`;
            const cfg = this.configStore.cfg;

            if (isWhisper) {
                const low = textoLimpo.toLowerCase();
                if (low.includes('mutad') || low.includes('silenciad') || low.includes('flood')) {
                    const mSeg = low.match(/(\d+)\s*(seg|s\b)/);
                    const seg = mSeg ? Math.min(120, Math.max(5, parseInt(mSeg[1], 10))) : 15;
                    this.shield.ativarPausaMute(seg, 'Aviso de flood/mute');
                    return;
                }
                if (!cfg.imitarSussurro) return;
            }

            this.targets.registrarNoRadar(userIndex, userObj, textoLimpo, bubbleStyle, isShout);
            this.onUIUpdate();

            if (this.selecionandoAlvo && !isWhisper) {
                const alvo = this.targets.adicionarOuAtualizarAlvo({
                    roomIndex: userIndex,
                    userId: userObj?.id,
                    nick: userObj?.name,
                    figure: userObj?.figure,
                    gender: userObj?.gender,
                    bubble: bubbleStyle,
                    isPrimary: true,
                    motivo: 'Fala'
                });
                this.selecionandoAlvo = false;
                if (alvo) {
                    if (cfg.copiarVisual && alvo.figure) {
                        this.enviarPacoteVisual(alvo.figure, alvo.gender, true);
                    }
                    this.onStatus(`Travado em ${alvo.nick} (B${bubbleStyle})`, '#23a55a');
                    this.logger?.log('mimic', `Alvo travado por fala: ${alvo.nick} (B${bubbleStyle})`);
                    this.onUIUpdate();
                    this.receberParaMimic(userIndex, textoLimpo, bubbleStyle, isShout, true, null, alvo.figure, alvo.gender);
                }
                return;
            }

            const baitInfo = this.verificarFloodBait(userIndex, textoLimpo);

            if (cfg.autoReplyAtivo && !this.configStore.estaNaWhitelist(nome)) {
                const resp = avaliarAutoReply(textoLimpo, nome, cfg, this.autoReplyCooldowns, this.now());
                if (resp) {
                    const expandida = expandirTemplateMensagem(resp, {
                        nick: nome,
                        alvo: nome,
                        msg: textoLimpo,
                        roomId: this.ultimoRoomIdCapturado
                    });
                    this.enfileirarAutoReply(expandida, bubbleStyle, isWhisper ? nome : null);
                }
            }

            const alvo = this.targets.encontrarAlvoParaUsuario(userIndex, userObj?.id, userObj?.name);
            if (alvo) {
                alvo.roomIndex = userIndex;
                alvo.inRoom = true;
                alvo.lastSpokeAt = this.now();
                if (bubbleStyle > 0) alvo.bubble = bubbleStyle;
                if (userObj) {
                    alvo.userId = userObj.id;
                    alvo.nick = userObj.name;
                    alvo.figure = userObj.figure;
                    alvo.gender = userObj.gender;
                }
                if (this.targets.mimicAtivo && !alvo.paused) {
                    this.receberParaMimic(
                        userIndex,
                        textoLimpo,
                        bubbleStyle,
                        isShout,
                        alvo.isPrimary,
                        baitInfo,
                        alvo.figure,
                        alvo.gender,
                        isWhisper ? 'whisper' : null,
                        nome
                    );
                }
                return;
            }

            if (cfg.mimicGeral && this.targets.mimicAtivo) {
                if (!this.configStore.estaNaWhitelist(nome)) {
                    this.receberParaMimic(
                        userIndex,
                        textoLimpo,
                        bubbleStyle,
                        isShout,
                        false,
                        baitInfo,
                        userObj?.figure,
                        userObj?.gender,
                        isWhisper ? 'whisper' : null,
                        nome
                    );
                }
                return;
            }

            if (!isWhisper) {
                const res = this.targets.avaliarAutoCacaEAntiFake(userIndex, userObj, textoLimpo, bubbleStyle, isShout, baitInfo);
                if (res && res.alvo) {
                    this.onStatus(
                        res.tipo === 'fake'
                            ? `Conta fake travada: ${res.alvo.nick} (${res.motivos.join('+')})`
                            : `Auto-Caca travou em ${res.alvo.nick} (${res.motivos[0]})`,
                        res.tipo === 'fake' ? '#f97316' : '#a855f7'
                    );
                    this.onUIUpdate();
                    if (this.targets.mimicAtivo) {
                        this.receberParaMimic(userIndex, textoLimpo, bubbleStyle, isShout, false, baitInfo, res.alvo.figure, res.alvo.gender);
                    }
                }
            }
        }

        enfileirarAutoReply(texto, bubbleStyle, whisperNick = null) {
            const clean = limitarBytesUTF8(texto, MAX_CHAT_BYTES);
            if (!clean) return;
            this.filaInteligente.push({
                key: `ar_${this.now()}`,
                origem: 'autoreply',
                modoEnvio: whisperNick ? 'whisper' : 'talk',
                whisperNick,
                rawBase: clean,
                text: clean,
                manteveInvertido: false,
                bubble: this.escolherBalao(bubbleStyle),
                permitirInversaoSarcasmo: false,
                usarAntiRep: true,
                isPrimary: false,
                isEco: false,
                createdAt: this.now()
            });
            this.agendarProximoEnvio();
        }

        enviarCutucada(alvo, auto = false) {
            const msg = (this.configStore.cfg.textoCutucada || '').trim();
            if (!msg) {
                if (!auto) this.onStatus('Defina o texto de cutucada no painel.', '#f0b232');
                return false;
            }
            const textoFinal = limitarBytesUTF8(msg.replace(/\{nick\}/gi, alvo.nick), MAX_CHAT_BYTES);
            const bubble = this.escolherBalao(alvo.bubble);

            this.filaInteligente.unshift({
                key: `poke_${this.now()}`,
                origem: 'poke',
                modoEnvio: 'talk',
                whisperNick: null,
                rawBase: textoFinal,
                text: textoFinal,
                manteveInvertido: false,
                bubble,
                permitirInversaoSarcasmo: false,
                usarAntiRep: this.configStore.cfg.variarRepetida,
                isPrimary: true,
                isEco: false,
                createdAt: this.now()
            });
            alvo.autoPokedAt = this.now();
            this.agendarProximoEnvio();
            this.onStatus(`${auto ? 'Auto-cutucada' : 'Cutucada'} agendada p/ ${alvo.nick}`, '#38bdf8');
            return true;
        }

        verificarAutoCutucada() {
            const cfg = this.configStore.cfg;
            if (!cfg.autoCutucarCalado || !this.targets.mimicAtivo) return;
            const agora = this.now();
            const limMs = Math.max(5, Number(cfg.tempoCaladoSeg) || 20) * 1000;
            for (const alvo of this.targets.alvosMap.values()) {
                if (!alvo.isPrimary || alvo.paused || !alvo.inRoom || !alvo.lastSpokeAt) continue;
                if ((agora - alvo.lastSpokeAt) >= limMs && (agora - (alvo.autoPokedAt || 0)) >= limMs * 1.5) {
                    this.enviarCutucada(alvo, true);
                    break;
                }
            }
        }

        agendarProximoEnvio() {
            if (this.timerDisparo || this.filaInteligente.length === 0) return;

            const cfg = this.configStore.cfg;
            const esperaAntiMute = this.shield.getWaitMs();
            const jitter = Math.floor(Math.random() * 35);
            const primeiro = this.filaInteligente[0];
            const delayBase = (primeiro && primeiro.origem === 'disparador')
                ? Math.min(cfg.delayMs, 40)
                : cfg.delayMs;
            const esperaTotal = Math.max(delayBase, esperaAntiMute) + jitter;

            this.onUIUpdate();

            this.timerDisparo = setTimeout(() => {
                this.timerDisparo = null;
                if (this.filaInteligente.length === 0) {
                    this.onUIUpdate();
                    return;
                }

                const recheck = this.shield.getWaitMs();
                if (recheck > 25) {
                    this.agendarProximoEnvio();
                    return;
                }

                const item = this.filaInteligente.shift();
                if (item && item.text) {
                    const permitido =
                        item.origem === 'poke' ||
                        item.origem === 'autoreply' ||
                        (item.origem === 'disparador' && this.disparadorHook?.ativo) ||
                        (item.origem === 'mimic' && this.targets.mimicAtivo);

                    if (permitido) {
                        if (item.origem === 'mimic' && cfg.copiarVisual && item.figure) {
                            this.enviarPacoteVisual(item.figure, item.gender);
                        }

                        const maxBytesMsg = item.modoEnvio === 'whisper' && item.whisperNick
                            ? Math.max(12, MAX_CHAT_BYTES - textEncoder.encode(`${item.whisperNick} `).byteLength)
                            : MAX_CHAT_BYTES;
                        const textoEnvio = item.usarAntiRep !== false
                            ? this.antiRepeat.garantirSemRepeticao3x(item.text, maxBytesMsg, item.permitirInversaoSarcasmo)
                            : limitarBytesUTF8(item.text, maxBytesMsg);

                        const bloquear = item.origem === 'mimic' && ehComandoOuLinkBloqueado(textoEnvio, cfg);
                        if (!bloquear) {
                            this.enviarPacoteFala(
                                textoEnvio,
                                item.bubble,
                                item.modoEnvio,
                                item.manteveInvertido,
                                item.whisperNick,
                                item.origem
                            );
                        }
                    }
                }

                if (this.disparadorHook?.ativo && !this.filaInteligente.some(i => i.origem === 'disparador')) {
                    this.disparadorHook.alimentarFila();
                }

                if (this.filaInteligente.length > 0) this.agendarProximoEnvio();
                else this.onUIUpdate();
            }, esperaTotal);
        }

        enviarPacoteFala(textoFinal, bubbleId, modoEnvio = 'talk', manteveInvertido = false, whisperNick = null, origem = 'mimic') {
            const h = this.headerManager.headers;
            let buffer;

            if (modoEnvio === 'whisper') {
                if (!whisperNick) return false;
                buffer = buildWhisperPacket(h.OUT_WHISPER, whisperNick, textoFinal, bubbleId);
            } else if (modoEnvio === 'shout') {
                buffer = buildTalkPacket(h.OUT_SHOUT, textoFinal, bubbleId);
            } else {
                buffer = buildTalkPacket(h.OUT_TALK, textoFinal, bubbleId);
            }

            if (!this.sendRaw(buffer)) {
                this.onStatus('WebSocket desconectado ou buffer cheio.', '#da373c');
                return false;
            }

            this.shield.registrarTimestampEnvio();
            this.shield.registrarMedicaoThroughput();
            this.antiRepeat.registrarNoHistorico(textoFinal);
            this.targets.registrarMinhaFala(textoFinal);

            if (modoEnvio !== 'whisper') {
                this.shield.registrarEcoPendente(textoFinal.trim().toLowerCase(), bubbleId, origem);
            }

            if (origem === 'disparador') {
                if (this.disparadorHook) this.disparadorHook.enviadasNaSessao++;
                this.totalDisparadas++;
            } else if (origem === 'hopper') {
                this.totalDisparadas++;
            } else {
                this.totalCopiadas++;
            }

            const hopCount = this.hopperFalasHook();
            const prefixTag = origem === 'hopper' ? `F${hopCount} ` : (manteveInvertido ? '[REV] ' : '');
            const icone = modoEnvio === 'whisper'
                ? `W->${whisperNick}`
                : (modoEnvio === 'shout' ? `G:B${bubbleId}` : `T:B${bubbleId}`);

            this.onStatus(
                `${prefixTag}${icone}: "${textoFinal.slice(0, 22)}${textoFinal.length > 22 ? '...' : ''}"`,
                origem === 'hopper' ? '#f59e0b' : (modoEnvio === 'whisper' ? '#38bdf8' : '#7289da')
            );
            this.onUIUpdate();
            return true;
        }
    }

    class DisparadorEngine {
        constructor({ configStore, targetManager, mimicEngine, logger, onStatus, onUIUpdate, nowFn = () => Date.now() }) {
            this.configStore = configStore;
            this.targets = targetManager;
            this.mimic = mimicEngine;
            this.logger = logger;
            this.onStatus = onStatus || (() => {});
            this.onUIUpdate = onUIUpdate || (() => {});
            this.now = nowFn;

            this.ativo = false;
            this.linhaIdx = 0;
            this.ultimoIdxRand = -1;
            this.nickIdx = 0;
            this.enviadasNaSessao = 0;

            this.mimic.disparadorHook = this;
        }

        obterLinhas() {
            return String(this.configStore.cfg.dispMensagens || '')
                .split(/\r?\n/)
                .map(l => l.trim())
                .filter(Boolean);
        }

        obterNicksSussurro() {
            const cfg = this.configStore.cfg;
            const digitados = parseList(cfg.dispNick).map(s => s.split(/\s+/)[0]).filter(Boolean);
            if (digitados.length > 0) {
                if (cfg.dispApenasNaSala && this.targets.usuariosPorNick.size > 0) {
                    const presentes = digitados.filter(n => this.targets.usuariosPorNick.has(n.toLowerCase()));
                    if (presentes.length > 0) return presentes;
                }
                return digitados;
            }

            return [...this.targets.alvosMap.values()]
                .filter(a => a.inRoom && a.nick && !a.nick.startsWith('Boneco #'))
                .map(a => a.nick);
        }

        iniciar() {
            const cfg = this.configStore.cfg;
            const linhas = this.obterLinhas();
            if (linhas.length === 0) {
                this.onStatus('Escreva pelo menos 1 mensagem no Disparador.', '#f0b232');
                return false;
            }
            if (cfg.dispCanal === 'whisper' && this.obterNicksSussurro().length === 0) {
                this.onStatus('Digite o nick (ou clique num nome) p/ Sussurro.', '#f0b232');
                return false;
            }

            this.ativo = true;
            this.linhaIdx = 0;
            this.ultimoIdxRand = -1;
            this.nickIdx = 0;
            this.enviadasNaSessao = 0;
            this.mimic.limparFilaPorOrigem('disparador');

            this.onUIUpdate();
            this.alimentarFila();
            const nomeCanal = cfg.dispCanal === 'whisper' ? 'Sussurro' : (cfg.dispCanal === 'shout' ? 'Grito' : 'Normal');
            this.logger?.log('disp', `Disparador iniciado (${nomeCanal}, ${linhas.length} linhas)`);
            this.onStatus(`Disparador ON (${nomeCanal})`, '#23a55a');
            return true;
        }

        parar(silencioso = false) {
            this.ativo = false;
            this.mimic.limparFilaPorOrigem('disparador');
            this.onUIUpdate();
            if (!silencioso) {
                this.logger?.log('disp', 'Disparador parado');
                this.onStatus('Disparador parado.', '#da373c');
            }
        }

        escolherLinha(linhas) {
            if (linhas.length === 1) return linhas[0];
            if (this.configStore.cfg.dispOrdem === 'rand') {
                let idx = Math.floor(Math.random() * linhas.length);
                if (idx === this.ultimoIdxRand) {
                    idx = (idx + 1 + Math.floor(Math.random() * (linhas.length - 1))) % linhas.length;
                }
                this.ultimoIdxRand = idx;
                return linhas[idx];
            }
            const linha = linhas[this.linhaIdx % linhas.length];
            this.linhaIdx++;
            return linha;
        }

        alimentarFila() {
            if (!this.ativo) return;
            if (this.mimic.filaInteligente.some(i => i.origem === 'disparador')) return;

            const cfg = this.configStore.cfg;
            const linhas = this.obterLinhas();
            if (linhas.length === 0) {
                this.parar(true);
                this.onStatus('Disparador sem mensagens — parado.', '#f0b232');
                return;
            }

            if (!cfg.dispLoop) {
                const limite = Math.max(1, parseInt(cfg.dispQtd, 10) || 1);
                if (this.enviadasNaSessao >= limite) {
                    this.parar(true);
                    this.onStatus(`Disparador concluiu ${this.enviadasNaSessao}/${limite} envios.`, '#23a55a');
                    return;
                }
            }

            const linhaEscolhida = this.escolherLinha(linhas);

            let whisperNick = null;
            if (cfg.dispCanal === 'whisper') {
                const nicks = this.obterNicksSussurro();
                if (nicks.length === 0) {
                    this.parar(true);
                    this.onStatus('Nenhum nick disponivel p/ sussurro.', '#f0b232');
                    return;
                }
                whisperNick = nicks[this.nickIdx % nicks.length];
                this.nickIdx++;
            }

            const primeiroAlvo = [...this.targets.alvosMap.values()][0]?.nick || '';
            const baseMsg = expandirTemplateMensagem(linhaEscolhida, {
                whisperNick,
                alvo: primeiroAlvo,
                roomId: this.mimic.ultimoRoomIdCapturado
            });

            let textoFinal = baseMsg;
            let manteveInvertido = false;
            if (cfg.dispAplicarEstilo) {
                const termos = obterTermosMencao(this.targets.meuUsername, cfg.palavrasChave);
                const t = transformarTexto(baseMsg, cfg, termos);
                textoFinal = t.text;
                manteveInvertido = t.manteveInvertido;
            }

            const bubbleId = Math.max(0, parseInt(cfg.dispBalao, 10) || 0);

            this.mimic.filaInteligente.push({
                key: `disp_${this.now()}`,
                origem: 'disparador',
                modoEnvio: cfg.dispCanal,
                whisperNick,
                rawBase: baseMsg,
                text: textoFinal,
                manteveInvertido,
                bubble: bubbleId,
                permitirInversaoSarcasmo: cfg.dispAplicarEstilo,
                usarAntiRep: cfg.variarRepetida,
                isPrimary: false,
                isEco: false,
                createdAt: this.now()
            });

            this.mimic.agendarProximoEnvio();
        }

        salvarPack(nome) {
            const cleanName = String(nome || '').trim();
            if (!cleanName) return false;
            if (!this.configStore.cfg.dispPacks || typeof this.configStore.cfg.dispPacks !== 'object') {
                this.configStore.cfg.dispPacks = {};
            }
            this.configStore.cfg.dispPacks[cleanName] = this.configStore.cfg.dispMensagens || '';
            this.configStore.save(this.targets.alvosMap, true);
            return true;
        }

        carregarPack(nome) {
            const packs = this.configStore.cfg.dispPacks || {};
            if (!Object.prototype.hasOwnProperty.call(packs, nome)) return false;
            this.configStore.cfg.dispMensagens = packs[nome];
            this.configStore.save(this.targets.alvosMap, true);
            return true;
        }

        removerPack(nome) {
            const packs = this.configStore.cfg.dispPacks || {};
            if (!Object.prototype.hasOwnProperty.call(packs, nome)) return false;
            delete packs[nome];
            this.configStore.save(this.targets.alvosMap, true);
            return true;
        }
    }

    class HopperFSM {
        constructor({ configStore, headerManager, shield, antiRepeat, targetManager, mimicEngine, disparador, logger, sendRaw, canWrite, onStatus, onUIUpdate, nowFn = () => Date.now() }) {
            this.configStore = configStore;
            this.headerManager = headerManager;
            this.shield = shield;
            this.antiRepeat = antiRepeat;
            this.targets = targetManager;
            this.mimic = mimicEngine;
            this.disparador = disparador;
            this.logger = logger;
            this.sendRaw = sendRaw;
            this.canWrite = canWrite;
            this.onStatus = onStatus || (() => {});
            this.onUIUpdate = onUIUpdate || (() => {});
            this.now = nowFn;

            this.ativo = false;
            this.estado = 'idle';
            this.gen = 0;

            this.alvoRoomId = null;
            this.alvoRoomPass = '';
            this.ultimoRoomIdCapturado = null;
            this.ultimaRoomPassCapturada = '';
            this.estaEmQuarto = false;

            this.ciclosFeitos = 0;
            this.falasFeitas = 0;
            this.ultimaFalaTs = 0;
            this.linhaIdx = 0;
            this.ultimoIdxRand = -1;
            this.nickIdx = 0;
            this.jaProcessouEntrada = false;
            this.errosConsecutivos = 0;

            this.timerAcao = null;
            this.timerWatchdog = null;

            this.mimic.hopperFalasHook = () => this.falasFeitas;
        }

        registrarQuartoCapturado(roomId, passOpcional = null) {
            if (!Number.isInteger(roomId) || roomId <= 0) return;
            this.ultimoRoomIdCapturado = roomId;
            this.mimic.ultimoRoomIdCapturado = roomId;
            if (passOpcional !== null) this.ultimaRoomPassCapturada = passOpcional;

            if (!this.ativo) {
                this.configStore.cfg.hopRoomId = String(roomId);
                if (passOpcional !== null) this.configStore.cfg.hopRoomPass = passOpcional;
            }
        }

        obterLinhas() {
            const proprias = String(this.configStore.cfg.hopMensagens || '')
                .split(/\r?\n/)
                .map(l => l.trim())
                .filter(Boolean);
            if (proprias.length > 0) return proprias;
            return this.disparador.obterLinhas();
        }

        tempoRestanteFalaMs() {
            const cfg = this.configStore.cfg;
            const agora = this.now();
            let espera = 0;
            const intervalo = Math.max(250, parseInt(cfg.hopIntervaloFalaMs, 10) || 1600);
            if (this.ultimaFalaTs > 0) {
                const falta = intervalo - (agora - this.ultimaFalaTs);
                if (falta > espera) espera = falta;
            }
            if (this.shield.isMuted(agora)) {
                const faltaMute = this.shield.getRemainingMuteMs(agora) + 150;
                if (faltaMute > espera) espera = faltaMute;
            }
            if (cfg.hopAntiMute) {
                const faltaShield = this.shield.getWaitMs(agora);
                if (faltaShield > espera) espera = faltaShield;
            }
            return Math.max(0, Math.ceil(espera));
        }

        getPreviewProximaFrase() {
            const linhas = this.obterLinhas();
            if (linhas.length === 0) return 'Adicione 2+ linhas p/ alternar automaticamente';
            if (this.configStore.cfg.hopOrdem === 'rand') {
                return `${linhas.length} frase(s) em rotacao aleatoria`;
            }
            const proxIdx = this.linhaIdx % linhas.length;
            const prev = linhas[proxIdx].slice(0, 26) + (linhas[proxIdx].length > 26 ? '...' : '');
            return `Prox [${proxIdx + 1}/${linhas.length}]: "${prev}"`;
        }

        pegarProximaFrase() {
            const linhas = this.obterLinhas();
            if (linhas.length === 0) return '';
            if (linhas.length === 1) return linhas[0];

            if (this.configStore.cfg.hopOrdem === 'rand') {
                let idx = Math.floor(Math.random() * linhas.length);
                if (idx === this.ultimoIdxRand) {
                    idx = (idx + 1 + Math.floor(Math.random() * (linhas.length - 1))) % linhas.length;
                }
                this.ultimoIdxRand = idx;
                return linhas[idx];
            }

            const idx = this.linhaIdx % linhas.length;
            this.linhaIdx++;
            return linhas[idx];
        }

        limparTimers() {
            if (this.timerAcao) { clearTimeout(this.timerAcao); this.timerAcao = null; }
            if (this.timerWatchdog) { clearTimeout(this.timerWatchdog); this.timerWatchdog = null; }
        }

        aplicarPreset(nome) {
            const p = HOP_PRESETS[nome];
            if (!p) return false;
            const cfg = this.configStore.cfg;
            cfg.hopDelayFalarMs = p.dfalar;
            cfg.hopDelaySairMs = p.dsair;
            cfg.hopDelayForaMs = p.dfora;
            this.configStore.save(this.targets.alvosMap);
            this.onStatus(`Preset "${nome.toUpperCase()}" (${p.dfalar}ms / ${p.dsair}ms / ${p.dfora}ms)`, '#f59e0b');
            return true;
        }

        enviarSairDoQuarto() {
            const buf = buildDesktopViewPacket(this.headerManager.headers.OUT_DESKTOP_VIEW);
            return this.sendRaw(buf);
        }

        enviarEntrarNoQuarto(roomId, password = '') {
            const buf = buildRoomEnterPacket(this.headerManager.headers.OUT_ROOM_ENTER, roomId, password);
            return this.sendRaw(buf);
        }

        iniciar() {
            if (!this.canWrite()) {
                this.onStatus('WebSocket desconectado ou buffer cheio.', '#da373c');
                return false;
            }

            const cfg = this.configStore.cfg;
            const ridInput = parseInt(String(cfg.hopRoomId || '').trim(), 10);
            const roomId = (Number.isInteger(ridInput) && ridInput > 0) ? ridInput : this.ultimoRoomIdCapturado;
            if (!roomId) {
                this.onStatus('Entre no quarto primeiro ou digite o ID do quarto.', '#f0b232');
                return false;
            }

            if (cfg.hopFalarAoEntrar && this.obterLinhas().length === 0) {
                this.onStatus('Escreva ao menos 1 frase ou desmarque Falar.', '#f0b232');
                return false;
            }
            if (cfg.hopFalarAoEntrar && cfg.hopCanal === 'whisper') {
                const nicks = parseList(cfg.hopNick);
                if (nicks.length === 0) {
                    this.onStatus('Digite o nick destino para sussurrar.', '#f0b232');
                    return false;
                }
            }

            this.gen++;
            this.ativo = true;
            this.alvoRoomId = roomId;
            this.alvoRoomPass = cfg.hopRoomPass || this.ultimaRoomPassCapturada || '';
            this.ciclosFeitos = 0;
            this.falasFeitas = 0;
            this.ultimaFalaTs = 0;
            this.linhaIdx = 0;
            this.ultimoIdxRand = -1;
            this.nickIdx = 0;
            this.jaProcessouEntrada = false;
            this.errosConsecutivos = 0;
            this.limparTimers();

            this.logger?.log('hop', `Anti-Kick iniciado no quarto #${roomId}`);
            this.onUIUpdate();

            if (this.estaEmQuarto) {
                this.executarSaida(false);
            } else {
                this.executarEntrada();
            }
            return true;
        }

        parar(silencioso = false, motivo = 'Loop Entra/Sai parado.') {
            this.gen++;
            this.ativo = false;
            this.estado = 'idle';
            this.jaProcessouEntrada = false;
            this.limparTimers();
            this.onUIUpdate();
            if (!silencioso) {
                this.logger?.log('hop', motivo);
                this.onStatus(motivo, '#da373c');
            }
        }

        executarSaida(contarCiclo = true) {
            if (!this.ativo) return;
            const myGen = this.gen;
            this.limparTimers();

            const cfg = this.configStore.cfg;
            if (contarCiclo) {
                this.ciclosFeitos++;
                if (!cfg.hopLoop) {
                    const limite = Math.max(1, parseInt(cfg.hopQtd, 10) || 1);
                    const atingiuLimite = cfg.hopFalarAoEntrar
                        ? (this.falasFeitas >= limite)
                        : (this.ciclosFeitos >= limite);
                    if (atingiuLimite) {
                        this.enviarSairDoQuarto();
                        this.shield.onRoomExit();
                        const concluiu = cfg.hopFalarAoEntrar
                            ? `Entra/Sai enviou ${this.falasFeitas}/${limite} falas (${this.ciclosFeitos} pulos).`
                            : `Entra/Sai concluiu ${this.ciclosFeitos}/${limite} pulos.`;
                        this.parar(true);
                        this.onStatus(concluiu, '#23a55a');
                        return;
                    }
                }
            }

            this.estado = 'saindo';
            this.enviarSairDoQuarto();
            this.shield.onRoomExit();

            const esperaBase = Math.max(0, parseInt(cfg.hopDelayForaMs, 10) || 0);
            const esperaExtra = (cfg.hopModoEspera === 'aguardar_fora' && cfg.hopFalarAoEntrar)
                ? Math.max(esperaBase, this.tempoRestanteFalaMs())
                : esperaBase;

            this.timerAcao = setTimeout(() => {
                if (this.ativo && this.gen === myGen && (this.estado === 'saindo' || this.estado === 'aguardando_fora')) {
                    this.executarEntrada();
                }
            }, esperaExtra + 140);
        }

        onConfirmouSaida() {
            if (!this.ativo) return;
            if (this.estado !== 'saindo' && this.estado !== 'no_quarto') return;
            const myGen = this.gen;
            this.limparTimers();
            this.shield.onRoomExit();

            const cfg = this.configStore.cfg;
            const esperaBase = Math.max(0, parseInt(cfg.hopDelayForaMs, 10) || 0);
            const esperaFora = (cfg.hopModoEspera === 'aguardar_fora' && cfg.hopFalarAoEntrar)
                ? Math.max(esperaBase, this.tempoRestanteFalaMs())
                : esperaBase;

            if (esperaFora === 0) {
                this.executarEntrada();
            } else {
                this.estado = 'aguardando_fora';
                this.timerAcao = setTimeout(() => {
                    if (this.ativo && this.gen === myGen && this.estado === 'aguardando_fora') {
                        this.executarEntrada();
                    }
                }, esperaFora);
            }
        }

        executarEntrada() {
            if (!this.ativo) return;
            const myGen = this.gen;
            this.limparTimers();
            this.estado = 'entrando';
            this.jaProcessouEntrada = false;

            this.enviarEntrarNoQuarto(this.alvoRoomId, this.alvoRoomPass);

            this.timerWatchdog = setTimeout(() => {
                if (this.ativo && this.gen === myGen && this.estado === 'entrando') {
                    this.onStatus(`Reenviando entrada no #${this.alvoRoomId}...`, '#f0b232');
                    this.executarEntrada();
                }
            }, 2200);
        }

        onRoomReady() {
            if (!this.ativo) return;
            const myGen = this.gen;
            this.limparTimers();
            this.estado = 'no_quarto';
            this.jaProcessouEntrada = false;
            this.errosConsecutivos = 0;

            const delayFalar = Math.max(0, parseInt(this.configStore.cfg.hopDelayFalarMs, 10) || 0);
            this.timerAcao = setTimeout(() => {
                if (this.ativo && this.gen === myGen && !this.jaProcessouEntrada) {
                    this.onAvatarNoQuarto();
                }
            }, delayFalar + 180);
        }

        onAvatarNoQuarto() {
            if (!this.ativo || this.jaProcessouEntrada) return;
            const myGen = this.gen;
            this.jaProcessouEntrada = true;
            this.errosConsecutivos = 0;
            this.limparTimers();

            const cfg = this.configStore.cfg;
            const delayFalar = Math.max(0, parseInt(cfg.hopDelayFalarMs, 10) || 0);
            const delaySair = Math.max(0, parseInt(cfg.hopDelaySairMs, 10) || 0);

            const podeFalarAgora = cfg.hopFalarAoEntrar && this.tempoRestanteFalaMs() === 0 && this.canWrite();

            if (!podeFalarAgora) {
                const saidaRapida = Math.min(delaySair, 15);
                if (saidaRapida <= 0) this.executarSaida(true);
                else {
                    this.timerAcao = setTimeout(() => {
                        if (this.ativo && this.gen === myGen) this.executarSaida(true);
                    }, saidaRapida);
                }
                return;
            }

            const falarESair = () => {
                if (!this.ativo || this.gen !== myGen) return;

                const frase = this.pegarProximaFrase();
                if (frase && this.tempoRestanteFalaMs() === 0 && this.canWrite()) {
                    let whisperNick = null;
                    if (cfg.hopCanal === 'whisper') {
                        const nicks = parseList(cfg.hopNick).map(s => s.split(/\s+/)[0]).filter(Boolean);
                        if (nicks.length > 0) {
                            whisperNick = nicks[this.nickIdx % nicks.length];
                            this.nickIdx++;
                        }
                    }

                    const primeiroAlvo = [...this.targets.alvosMap.values()][0]?.nick || '';
                    const msgExpandida = expandirTemplateMensagem(frase, {
                        whisperNick,
                        alvo: primeiroAlvo,
                        roomId: this.alvoRoomId
                    });
                    const bubbleId = Math.max(0, parseInt(cfg.hopBalao, 10) || 0);
                    const maxB = whisperNick
                        ? Math.max(12, MAX_CHAT_BYTES - textEncoder.encode(`${whisperNick} `).byteLength)
                        : MAX_CHAT_BYTES;
                    const textoPronto = cfg.hopAntiRep
                        ? this.antiRepeat.garantirSemRepeticao3x(msgExpandida, maxB, false, true)
                        : limitarBytesUTF8(msgExpandida, maxB);

                    if (this.mimic.enviarPacoteFala(textoPronto, bubbleId, cfg.hopCanal, false, whisperNick, 'hopper')) {
                        this.ultimaFalaTs = this.now();
                        this.falasFeitas++;
                    }
                }

                const tempoSaida = Math.max(20, delaySair);
                this.timerAcao = setTimeout(() => {
                    if (this.ativo && this.gen === myGen) this.executarSaida(true);
                }, tempoSaida);
            };

            if (delayFalar <= 0) falarESair();
            else {
                this.timerAcao = setTimeout(falarESair, delayFalar);
            }
        }

        onRoomError(motivo = 'Erro/Kick ao entrar no quarto') {
            if (!this.ativo) return;
            const myGen = this.gen;
            this.errosConsecutivos++;
            this.limparTimers();
            this.shield.onRoomExit();

            if (this.errosConsecutivos >= 5) {
                this.parar(false, `Anti-Kick pausado apos 5 erros (${motivo}).`);
                return;
            }

            const backoffMs = Math.min(12000, 1500 * Math.pow(2, this.errosConsecutivos - 1));
            this.estado = 'aguardando_fora';
            this.logger?.log('hop', `${motivo} — tentando novamente em ${(backoffMs / 1000).toFixed(1)}s (${this.errosConsecutivos}/5)`, 'warn');
            this.onStatus(`Erro quarto (${this.errosConsecutivos}/5) — retry ${(backoffMs / 1000).toFixed(1)}s`, '#f0b232');

            this.timerAcao = setTimeout(() => {
                if (this.ativo && this.gen === myGen) this.executarEntrada();
            }, backoffMs);
        }
    }

    function installWebSocketHook({ configStore, headerManager, logger, onOutgoingBytes, onPacket, onSocketOpen, onSocketClose }) {
        const NativeWebSocket = window.WebSocket;
        let jogoSocket = null;
        let rawSend = null;

        function vincularSocket(ws, originalSend) {
            if (jogoSocket === ws) return;
            jogoSocket = ws;
            rawSend = originalSend.bind(ws);
            logger?.log('proto', `WebSocket de jogo vinculado (${ws.url || 'ws'})`);
            if (onSocketOpen) onSocketOpen(ws);
        }

        function podeEscrever() {
            return Boolean(jogoSocket && jogoSocket.readyState === NativeWebSocket.OPEN && jogoSocket.bufferedAmount <= 8192);
        }

        function sendRaw(buffer) {
            if (!podeEscrever() || !rawSend) return false;
            rawSend(buffer);
            return true;
        }

        const HookedWebSocket = new Proxy(NativeWebSocket, {
            construct(target, args, newTarget) {
                const ws = Reflect.construct(target, args, newTarget);
                const url = args[0] ? String(args[0]) : '';
                const filterKey = (configStore.cfg.wsUrlFilter || 'game').trim().toLowerCase();
                const matchesFilter = !filterKey || url.toLowerCase().includes(filterKey);

                if (matchesFilter) {
                    const originalSend = ws.send;
                    const rxStream = new RxStreamBuffer(65536, (badLen) => {
                        logger?.log('err', `Frame RX invalido (len=${badLen}), buffer resetado`, 'err');
                    });

                    let blobQueue = Promise.resolve();

                    const processChunkBytes = (chunk) => {
                        if (!chunk || chunk.byteLength === 0) return;
                        rxStream.push(chunk);
                        rxStream.drainPackets(headerManager.interestingInSet, (headerId, bodyView) => {
                            const h = headerManager.headers;
                            if (
                                headerId === h.IN_ROOM_READY ||
                                headerId === h.IN_USERS ||
                                headerId === h.IN_TALK ||
                                headerId === h.IN_USER_INFO
                            ) {
                                if (jogoSocket !== ws) vincularSocket(ws, originalSend);
                            }
                            onPacket(headerId, bodyView);
                        });
                    };

                    ws.send = function (data) {
                        const u8 = toUint8Array(data);
                        if (u8 && u8.byteLength >= 6 && onOutgoingBytes) {
                            onOutgoingBytes(u8);
                        }
                        return originalSend.apply(this, arguments);
                    };

                    ws.addEventListener('open', () => {
                        if (matchesFilter) vincularSocket(ws, originalSend);
                    });

                    ws.addEventListener('close', () => {
                        rxStream.reset();
                        if (jogoSocket === ws) {
                            jogoSocket = null;
                            rawSend = null;
                            logger?.log('proto', 'WebSocket desconectado', 'warn');
                            if (onSocketClose) onSocketClose();
                        }
                    });

                    ws.addEventListener('message', (event) => {
                        const direct = toUint8Array(event.data);
                        if (direct) {
                            processChunkBytes(direct);
                            return;
                        }
                        if (typeof Blob !== 'undefined' && event.data instanceof Blob) {
                            blobQueue = blobQueue
                                .then(() => event.data.arrayBuffer())
                                .then((ab) => processChunkBytes(new Uint8Array(ab)))
                                .catch(() => {});
                        }
                    });
                }

                return ws;
            }
        });

        try {
            window.WebSocket = HookedWebSocket;
        } catch {}

        return {
            getSocket: () => jogoSocket,
            podeEscrever,
            sendRaw
        };
    }

    function injetarEstilos() {
        if (typeof document === 'undefined' || document.getElementById('hm-styles-v150')) return;
        const style = document.createElement('style');
        style.id = 'hm-styles-v150';
        style.textContent = `
            #hm-ball {
                position: fixed; bottom: 24px; right: 24px; width: 44px; height: 44px;
                background: linear-gradient(135deg, #5865f2, #8b5cf6);
                border: 2px solid rgba(255,255,255,0.22); border-radius: 50%;
                display: flex; align-items: center; justify-content: center;
                font-size: 12px; font-weight: 800; color: #fff; cursor: grab; z-index: 2147483646;
                box-shadow: 0 6px 20px rgba(88, 101, 242, 0.55); user-select: none; touch-action: none;
            }
            #hm-ball.hm-ativo { background: linear-gradient(135deg, #23a55a, #10b981); }
            #hm-ball.hm-disp { background: linear-gradient(135deg, #0284c7, #2563eb); }
            #hm-ball.hm-hop { background: linear-gradient(135deg, #d97706, #f59e0b); color: #111; }
            #hm-ball.hm-caca { background: linear-gradient(135deg, #9333ea, #ec4899); }
            #hm-ball.hm-selecionando { background: linear-gradient(135deg, #f0b232, #f97316); color: #111; }

            #hm-panel {
                position: fixed; top: 20px; right: 20px; width: 356px; max-height: 90vh; overflow-y: auto;
                background: rgba(13, 15, 22, 0.97); backdrop-filter: blur(12px);
                border: 1px solid rgba(139, 92, 246, 0.55); border-radius: 12px; padding: 10px;
                color: #f2f3f5; font-family: 'Segoe UI', system-ui, sans-serif;
                font-size: 11.5px; z-index: 2147483647; box-shadow: 0 14px 42px rgba(0,0,0,0.85);
                user-select: none; box-sizing: border-box;
            }
            #hm-panel * { box-sizing: border-box; }
            #hm-panel::-webkit-scrollbar { width: 5px; }
            #hm-panel::-webkit-scrollbar-thumb { background: #383a46; border-radius: 4px; }

            .hm-header {
                display: flex; justify-content: space-between; align-items: center;
                padding-bottom: 6px; margin-bottom: 6px;
                border-bottom: 1px solid rgba(255,255,255,0.08); cursor: grab;
            }
            .hm-title { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 12px; color: #fff; }
            .hm-dot { width: 9px; height: 9px; border-radius: 50%; background: #da373c; display: inline-block; }
            .hm-dot.online { background: #23a55a; box-shadow: 0 0 8px #23a55a; }
            .hm-head-actions { display: flex; align-items: center; gap: 4px; }
            .hm-close { cursor: pointer; color: #949ba4; font-size: 13px; padding: 2px 6px; border-radius: 5px; font-weight: 700; }
            .hm-close:hover { background: rgba(255,255,255,0.1); color: #fff; }

            .hm-shield-bar {
                position: relative; overflow: hidden;
                display: flex; justify-content: space-between; align-items: center; gap: 6px;
                background: rgba(35, 165, 90, 0.14); border: 1px solid rgba(35, 165, 90, 0.4);
                border-radius: 7px; padding: 5px 8px; margin-bottom: 6px; font-size: 10.5px; color: #86efac;
            }
            .hm-shield-bar.warn { background: rgba(240, 178, 50, 0.14); border-color: rgba(240, 178, 50, 0.5); color: #fde047; }
            .hm-shield-bar.danger { background: rgba(218, 55, 60, 0.18); border-color: rgba(218, 55, 60, 0.55); color: #fca5a5; }
            .hm-shield-bar.hop { background: rgba(245, 158, 11, 0.16); border-color: rgba(245, 158, 11, 0.55); color: #fcd34d; }
            .hm-shield-fill {
                position: absolute; left: 0; bottom: 0; height: 2px; background: currentColor; opacity: 0.7;
                transition: width 0.2s ease;
            }

            .hm-tabs { display: flex; gap: 3px; margin-bottom: 7px; background: #101218; padding: 3px; border-radius: 8px; }
            .hm-tab {
                flex: 1; padding: 6px 2px; border: none; border-radius: 6px; cursor: pointer;
                background: transparent; color: #94a3b8; font-weight: 700; font-size: 10px;
            }
            .hm-tab.active { background: #5865f2; color: #fff; }
            .hm-tab.active-disp { background: #0284c7; color: #fff; }
            .hm-tab.active-hop { background: #f59e0b; color: #111; }
            .hm-tab.active-logs { background: #475569; color: #fff; }

            .hm-btn-row { display: flex; gap: 5px; margin-bottom: 7px; }
            .hm-btn {
                flex: 1; padding: 7px 6px; border: none; border-radius: 7px; color: #fff;
                font-weight: 700; font-size: 11px; cursor: pointer;
            }
            .hm-btn-primary { background: #5865f2; }
            .hm-btn-blue { background: #0284c7; }
            .hm-btn-amber { background: #f59e0b; color: #111; }
            .hm-btn-purple { background: #9333ea; }
            .hm-btn-warn { background: #f0b232; color: #111; }
            .hm-btn-success { background: #23a55a; }
            .hm-btn-danger { background: #da373c; }
            .hm-btn-panic { background: #991b1b; color: #fecaca; font-size: 9.5px; padding: 3px 6px; border-radius: 5px; border: 1px solid #ef4444; font-weight: 800; cursor: pointer; flex: 0; }
            .hm-btn-ghost { background: #2b2d31; color: #dbdee1; font-weight: 600; padding: 3px 7px; font-size: 10px; border: none; border-radius: 5px; cursor: pointer; }

            .hm-card { background: rgba(30, 33, 42, 0.9); border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 8px; margin-bottom: 7px; }
            .hm-card-title { display: flex; justify-content: space-between; align-items: center; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #949ba4; margin-bottom: 5px; }

            .hm-targets-list, .hm-radar-list { display: flex; flex-direction: column; gap: 4px; max-height: 104px; overflow-y: auto; }
            .hm-target-chip, .hm-radar-item {
                display: flex; justify-content: space-between; align-items: center; gap: 5px;
                background: #171920; border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; padding: 4px 6px;
            }
            .hm-target-chip { border-color: rgba(35,165,90,0.45); }
            .hm-target-chip.silent { border-color: rgba(240,178,50,0.55); }
            .hm-target-chip.away { border-color: rgba(218,55,60,0.5); opacity: 0.85; }
            .hm-target-chip.paused { border-color: rgba(148,163,184,0.45); opacity: 0.72; }
            .hm-target-chip.auto { border-color: rgba(168,85,247,0.55); }
            .hm-radar-item.travado { border-color: #23a55a; background: rgba(35,165,90,0.14); }
            .hm-radar-item.amigo { border-color: #0284c7; background: rgba(2,132,199,0.12); }

            .hm-chip-info, .hm-radar-main { flex: 1; min-width: 0; cursor: pointer; }
            .hm-chip-name, .hm-radar-nick { font-weight: 700; font-size: 11px; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .hm-chip-sub, .hm-radar-text { font-size: 10px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .hm-chip-actions { display: flex; gap: 3px; flex-shrink: 0; }
            .hm-mini-btn { border: none; border-radius: 5px; padding: 3px 5px; font-size: 9.5px; cursor: pointer; background: #2b2d31; color: #e2e8f0; font-weight: 700; }
            .hm-mini-btn.poke { background: #0284c7; color: #fff; }
            .hm-mini-btn.whisp { background: #6d28d9; color: #fff; }
            .hm-mini-btn.vis { background: #b45309; color: #fef3c7; }
            .hm-mini-btn.pause { background: #334155; color: #f8fafc; }
            .hm-mini-btn.del { background: #7f1d1d; color: #fecaca; }

            .hm-badge { font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 4px; background: #313338; color: #cbd5e1; }
            .hm-room-pills { display: flex; flex-wrap: wrap; gap: 4px; max-height: 68px; overflow-y: auto; margin-top: 5px; }
            .hm-pill { background: #171920; border: 1px solid #3c3f4c; color: #cbd5e1; border-radius: 10px; padding: 2px 7px; font-size: 10px; cursor: pointer; }
            .hm-pill.sel { background: #0369a1; border-color: #38bdf8; color: #fff; font-weight: 700; }

            .hm-preset-row { display: flex; gap: 4px; margin-bottom: 6px; }
            .hm-preset-btn { flex: 1; border: 1px solid #475569; border-radius: 6px; padding: 4px 3px; background: #171920; color: #e2e8f0; font-size: 10px; font-weight: 700; cursor: pointer; }
            .hm-field { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 5px; }
            .hm-field label { color: #c4c9ce; font-size: 10.5px; }
            .hm-select, .hm-input, .hm-textarea { background: #12141a; color: #fff; border: 1px solid #3c3f4c; border-radius: 6px; padding: 4px 6px; font-size: 10.5px; outline: none; font-family: inherit; }
            .hm-textarea { width: 100%; min-height: 70px; resize: vertical; line-height: 1.4; }
            .hm-grid-checks { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 6px; margin-top: 5px; }
            .hm-check { display: flex; align-items: center; gap: 5px; cursor: pointer; font-size: 10.5px; color: #dbdee1; }
            .hm-preview-meta { font-size: 9.5px; color: #94a3b8; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .hm-logs-box {
                background: #0b0d12; border: 1px solid #262936; border-radius: 6px; padding: 6px;
                max-height: 165px; overflow-y: auto; font-family: Consolas, monospace; font-size: 10px; line-height: 1.35;
            }
            .hm-log-line { margin-bottom: 2px; word-break: break-word; }
            .hm-log-line.warn { color: #fde047; }
            .hm-log-line.err { color: #fca5a5; }
            .hm-log-line.info { color: #cbd5e1; }
            .hm-headers-grid { display: grid; grid-template-columns: 1fr 72px 46px; gap: 4px; max-height: 140px; overflow-y: auto; align-items: center; font-size: 10px; }
            .hm-footer { background: #0f1015; border-radius: 6px; padding: 6px 8px; text-align: center; font-size: 10.5px; color: #949ba4; }
            .hm-shortcuts { display: flex; justify-content: space-between; margin-top: 5px; font-size: 9px; color: #72767d; }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    function buildPanelHtml() {
        return `
            <div class="hm-header" id="hm-drag">
                <div class="hm-title">
                    <span class="hm-dot" id="hm-ws-dot"></span>
                    <span>MIMIC v${SUITE_VERSION}</span>
                </div>
                <div class="hm-head-actions">
                    <button class="hm-btn-panic" id="hm-btn-panic" title="Parar TUDO (Shift+Esc)">STOP</button>
                    <button class="hm-btn-ghost" id="hm-btn-export" title="Exportar JSON">Exp</button>
                    <button class="hm-btn-ghost" id="hm-btn-import" title="Importar JSON">Imp</button>
                    <input type="file" id="hm-import-file" accept=".json,application/json" style="display:none;">
                    <span class="hm-close" id="hm-close" title="Ocultar (F2)">X</span>
                </div>
            </div>

            <div class="hm-shield-bar" id="hm-shield-bar">
                <span id="hm-shield-txt">Anti-Mute & Anti-Rep 3x: Livre</span>
                <b id="hm-shield-quota">0/5</b>
                <div class="hm-shield-fill" id="hm-shield-fill" style="width:0%"></div>
            </div>

            <div class="hm-field" style="margin-bottom:7px;">
                <label for="hm-perfil" style="font-weight:700; color:#cbd5e1;">Velocidade Chat:</label>
                <select class="hm-select" id="hm-perfil" style="width:196px;">
                    <option value="ultra">Ultra-Rapido (260ms)</option>
                    <option value="turbo">Rapido Padrao (420ms)</option>
                    <option value="seguro">Seguro (750ms)</option>
                    <option value="custom">Personalizado (Logs/Cfg)</option>
                </select>
            </div>

            <div class="hm-tabs">
                <button class="hm-tab" id="hm-tab-mimic">Mimic</button>
                <button class="hm-tab" id="hm-tab-disp">Disparador</button>
                <button class="hm-tab" id="hm-tab-hop">Entra/Sai</button>
                <button class="hm-tab" id="hm-tab-logs">Logs/Cfg</button>
            </div>

            <div id="hm-view-mimic">
                <div class="hm-btn-row">
                    <button class="hm-btn hm-btn-primary" id="hm-btn-alvo">Travar</button>
                    <button class="hm-btn hm-btn-ghost" id="hm-btn-caca" style="flex:1.1; font-size:11px;">Auto-Caca: OFF</button>
                    <button class="hm-btn hm-btn-danger" id="hm-btn-parar" style="flex:0.65;">Parar</button>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title">
                        <span>Alvos Travados</span>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <button class="hm-btn-ghost" id="hm-btn-restore-vis" title="Restaurar meu visual original">Rest. Vis</button>
                            <label style="display:flex; align-items:center; gap:3px; cursor:pointer; text-transform:none; color:#cbd5e1;">
                                <input type="checkbox" id="hm-chk-persist"> F5
                            </label>
                        </div>
                    </div>
                    <div style="display:flex; gap:4px; margin-bottom:5px;">
                        <input class="hm-input" id="hm-manual-nick" type="text" placeholder="Travar nick direto (Enter)..." style="flex:1;">
                        <button class="hm-mini-btn poke" id="hm-btn-add-nick">+</button>
                    </div>
                    <div class="hm-targets-list" id="hm-targets-list"></div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title">
                        <span>Radar (Trava | Sussurro | Amigo)</span>
                        <button class="hm-btn-ghost" id="hm-btn-limpar-radar">Limpar</button>
                    </div>
                    <div class="hm-radar-list" id="hm-radar-list"></div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title"><span>Auto-Cacador & Anti-Fake</span></div>
                    <div class="hm-grid-checks" style="margin-top:0; margin-bottom:6px;">
                        <label class="hm-check"><input type="checkbox" id="hm-chk-caps"> Pegar CAPS</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-fake"> Anti-Fake (Alt)</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-mencao"> Citou meu nick</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-cgrito"> Quem gritar</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-cflood"> Quem floodar</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-trocar"> Se calar->cacar</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-autopoke"> Auto-cutucar</label>
                    </div>
                    <div class="hm-field">
                        <label for="hm-kw">Palavras gatilho:</label>
                        <input class="hm-input" id="hm-kw" type="text" placeholder="Ex: termo1, termo2" style="width:176px;">
                    </div>
                    <div class="hm-field">
                        <label for="hm-poke">Cutucada / Calado(s):</label>
                        <div style="display:flex; gap:4px; width:176px;">
                            <input class="hm-input" id="hm-poke" type="text" maxlength="40" style="flex:1;">
                            <input class="hm-input" id="hm-calado" type="number" min="5" max="180" style="width:48px;">
                        </div>
                    </div>
                    <div class="hm-field">
                        <label for="hm-whitelist">Amigos (ignorar):</label>
                        <input class="hm-input" id="hm-whitelist" type="text" placeholder="nick1, nick2" style="width:176px;">
                    </div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title"><span>Balao, Visual, Texto & Protecao</span></div>
                    <div class="hm-field">
                        <label for="hm-modo">Texto / Delay:</label>
                        <div style="display:flex; gap:4px; width:182px;">
                            <select class="hm-select" id="hm-modo" style="flex:1;">
                                <option value="normal">Fiel</option>
                                <option value="sarcasmo">aLtErNaDo</option>
                                <option value="gago">G-g-gago</option>
                                <option value="caps">CAPS</option>
                                <option value="espacado">E s p a c o</option>
                                <option value="invertido">Invertido</option>
                                <option value="inv_palavras">Inv. Palavras</option>
                                <option value="uwu">UwU</option>
                                <option value="glitch">Glitch</option>
                                <option value="l33t">L33t</option>
                                <option value="vaporwave">Vaporwave</option>
                                <option value="eco_final">Eco final...</option>
                                <option value="aleatorio">Aleatorio</option>
                            </select>
                            <select class="hm-select" id="hm-delay" style="width:64px;">
                                <option value="50">50ms</option>
                                <option value="80">80ms</option>
                                <option value="150">150ms</option>
                                <option value="300">300ms</option>
                                <option value="600">600ms</option>
                            </select>
                        </div>
                    </div>
                    <div class="hm-field">
                        <label for="hm-pref">Pref / Suf / Balao:</label>
                        <div style="display:flex; gap:4px; width:182px;">
                            <input class="hm-input" id="hm-pref" type="text" maxlength="20" placeholder="Pref" style="width:62px;">
                            <input class="hm-input" id="hm-suf" type="text" maxlength="20" placeholder="Suf" style="width:62px;">
                            <input class="hm-input" id="hm-balao" type="number" min="0" max="99999" style="width:50px;">
                        </div>
                    </div>
                    <div class="hm-grid-checks">
                        <label class="hm-check"><input type="checkbox" id="hm-chk-antirev"> Anti-Reverso</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-balao"> Copiar balao</label>
                        <label class="hm-check" style="color:#fcd34d; font-weight:700;"><input type="checkbox" id="hm-chk-visual"> Copiar visual</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-grito"> Copiar grito</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-imitar-whisp"> Copiar sussurro</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-var"> Anti-Rep 3x</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-bait"> Anti-Bait</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-merge"> Agrupar rajada</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-cmd"> Sem comandos</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-link"> Sem links</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-eco"> Eco (2x)</label>
                        <label class="hm-check"><input type="checkbox" id="hm-chk-geral"> Imitar TODOS</label>
                    </div>
                </div>
            </div>

            <div id="hm-view-disp" style="display:none;">
                <div class="hm-btn-row">
                    <button class="hm-btn hm-btn-blue" id="hm-btn-disp-toggle">Disparar (F8)</button>
                    <button class="hm-btn hm-btn-danger" id="hm-btn-disp-stop" style="flex:0.55;">Parar</button>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title"><span>Canal & Destino</span></div>
                    <div class="hm-field">
                        <label for="hm-disp-canal">Enviar como:</label>
                        <select class="hm-select" id="hm-disp-canal" style="width:190px;">
                            <option value="talk">Chat Normal</option>
                            <option value="shout">Grito</option>
                            <option value="whisper">Sussurro</option>
                        </select>
                    </div>
                    <div id="hm-disp-whisper-box" style="display:none; margin-top:6px;">
                        <div class="hm-field">
                            <label for="hm-disp-nick">Nick(s) sussurro:</label>
                            <div style="display:flex; gap:4px; width:190px;">
                                <input class="hm-input" id="hm-disp-nick" type="text" placeholder="nick1, nick2..." style="flex:1;">
                                <button class="hm-mini-btn poke" id="hm-btn-pull-target">Alvo</button>
                            </div>
                        </div>
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:4px;">
                            <input class="hm-input" id="hm-disp-room-search" type="text" placeholder="Filtrar jogador na sala..." style="flex:1;">
                            <label class="hm-check" style="font-size:10px;"><input type="checkbox" id="hm-disp-only-room"> So sala</label>
                        </div>
                        <div class="hm-room-pills" id="hm-disp-room-pills"></div>
                    </div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title">
                        <span>Mensagens (1 por linha)</span>
                        <span style="font-size:9px; color:#38bdf8; text-transform:none;">{nick} {seq} {rand:4} {time}</span>
                    </div>
                    <div style="display:flex; gap:4px; margin-bottom:5px;">
                        <select class="hm-select" id="hm-disp-packs" style="flex:1;"></select>
                        <button class="hm-btn-ghost" id="hm-btn-pack-load">Carregar</button>
                        <button class="hm-btn-ghost" id="hm-btn-pack-save">Salvar</button>
                        <button class="hm-btn-ghost" id="hm-btn-pack-del">Del</button>
                    </div>
                    <textarea class="hm-textarea" id="hm-disp-msgs" placeholder="Uma mensagem por linha..."></textarea>
                    <div class="hm-preview-meta" id="hm-disp-preview">Preview: aguardando texto</div>

                    <div class="hm-field" style="margin-top:6px;">
                        <label for="hm-disp-ordem">Ordem / Balao:</label>
                        <div style="display:flex; gap:4px; width:190px;">
                            <select class="hm-select" id="hm-disp-ordem" style="flex:1;">
                                <option value="seq">Sequencial</option>
                                <option value="rand">Aleatorio (sem rep)</option>
                            </select>
                            <input class="hm-input" id="hm-disp-balao" type="number" min="0" max="99999" style="width:50px;">
                        </div>
                    </div>

                    <div class="hm-field">
                        <label class="hm-check"><input type="checkbox" id="hm-disp-loop"> Loop continuo</label>
                        <div style="display:flex; align-items:center; gap:4px;">
                            <span style="font-size:10px; color:#94a3b8;">ou Qtd:</span>
                            <input class="hm-input" id="hm-disp-qtd" type="number" min="1" max="500" style="width:56px;">
                        </div>
                    </div>

                    <div class="hm-grid-checks">
                        <label class="hm-check"><input type="checkbox" id="hm-disp-estilo"> Estilo Mimic</label>
                        <label class="hm-check"><input type="checkbox" id="hm-disp-antirep"> Anti-Rep 3x</label>
                    </div>
                </div>
            </div>

            <div id="hm-view-hop" style="display:none;">
                <div class="hm-btn-row">
                    <button class="hm-btn hm-btn-amber" id="hm-btn-hop-toggle">Iniciar Anti-Kick (F9)</button>
                    <button class="hm-btn hm-btn-danger" id="hm-btn-hop-stop" style="flex:0.55;">Parar</button>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title"><span>Quarto Alvo</span></div>
                    <div class="hm-field">
                        <label for="hm-hop-roomid">ID do Quarto:</label>
                        <div style="display:flex; gap:4px; width:190px;">
                            <input class="hm-input" id="hm-hop-roomid" type="text" placeholder="Entre num quarto..." style="flex:1;">
                            <button class="hm-mini-btn poke" id="hm-btn-hop-pull">ID</button>
                        </div>
                    </div>
                    <div class="hm-field">
                        <label for="hm-hop-pass">Senha (opcional):</label>
                        <input class="hm-input" id="hm-hop-pass" type="text" placeholder="Opcional" style="width:190px;">
                    </div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title">
                        <span>Frases Alternadas</span>
                        <label style="display:flex; align-items:center; gap:3px; cursor:pointer; text-transform:none; color:#cbd5e1;">
                            <input type="checkbox" id="hm-hop-falar"> Falar
                        </label>
                    </div>
                    <div id="hm-hop-next-preview" style="font-size:10px; color:#fcd34d; margin-bottom:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></div>
                    <textarea class="hm-textarea" id="hm-hop-msgs" placeholder="Uma frase por linha..."></textarea>

                    <div class="hm-field" style="margin-top:6px;">
                        <label for="hm-hop-canal">Canal / Balao:</label>
                        <div style="display:flex; gap:4px; width:190px;">
                            <select class="hm-select" id="hm-hop-canal" style="flex:1;">
                                <option value="talk">Normal</option>
                                <option value="shout">Grito</option>
                                <option value="whisper">Sussurro</option>
                            </select>
                            <input class="hm-input" id="hm-hop-balao" type="number" min="0" max="99999" style="width:50px;">
                        </div>
                    </div>

                    <div class="hm-field" id="hm-hop-whisper-box" style="display:none;">
                        <label for="hm-hop-nick">Nick(s) sussurro:</label>
                        <input class="hm-input" id="hm-hop-nick" type="text" placeholder="nick1, nick2..." style="width:190px;">
                    </div>

                    <div class="hm-field">
                        <label for="hm-hop-ordem">Rotacao de frases:</label>
                        <select class="hm-select" id="hm-hop-ordem" style="width:190px;">
                            <option value="seq">Sequencial</option>
                            <option value="rand">Aleatorio (sem repetir)</option>
                        </select>
                    </div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title"><span>Velocidade Entra/Sai vs Fala</span></div>
                    <div class="hm-preset-row">
                        <button class="hm-preset-btn" id="hm-preset-insano">Insano</button>
                        <button class="hm-preset-btn" id="hm-preset-antikick">Anti-Kick</button>
                        <button class="hm-preset-btn" id="hm-preset-estavel">Estavel</button>
                    </div>
                    <div class="hm-field">
                        <label for="hm-hop-modo-espera">Modo de espera:</label>
                        <select class="hm-select" id="hm-hop-modo-espera" style="width:165px;">
                            <option value="continuo">Pulo continuo (Anti-Kick)</option>
                            <option value="aguardar_fora">Aguardar fora p/ falar</option>
                        </select>
                    </div>
                    <div class="hm-field">
                        <label for="hm-hop-intfala" style="color:#86efac; font-weight:700;">Intervalo fala (ms):</label>
                        <input class="hm-input" id="hm-hop-intfala" type="number" min="300" max="15000" step="100" style="width:74px; border-color:#23a55a;">
                    </div>
                    <div class="hm-field">
                        <label for="hm-hop-dfalar">Falar apos entrar (ms):</label>
                        <input class="hm-input" id="hm-hop-dfalar" type="number" min="0" max="5000" step="5" style="width:74px;">
                    </div>
                    <div class="hm-field">
                        <label for="hm-hop-dsair">Sair apos falar (ms):</label>
                        <input class="hm-input" id="hm-hop-dsair" type="number" min="15" max="5000" step="5" style="width:74px;">
                    </div>
                    <div class="hm-field">
                        <label for="hm-hop-dfora">Reentrar apos sair (ms):</label>
                        <input class="hm-input" id="hm-hop-dfora" type="number" min="0" max="5000" step="5" style="width:74px;">
                    </div>
                    <div class="hm-field" style="margin-top:4px;">
                        <label class="hm-check"><input type="checkbox" id="hm-hop-loop"> Full-Time</label>
                        <div style="display:flex; align-items:center; gap:4px;">
                            <span style="font-size:10px; color:#94a3b8;">ou Qtd:</span>
                            <input class="hm-input" id="hm-hop-qtd" type="number" min="1" max="500" style="width:54px;">
                        </div>
                    </div>
                    <div class="hm-grid-checks">
                        <label class="hm-check"><input type="checkbox" id="hm-hop-antimute"> Anti-Mute</label>
                        <label class="hm-check"><input type="checkbox" id="hm-hop-antirep"> Anti-Rep 3x</label>
                    </div>
                </div>
            </div>

            <div id="hm-view-logs" style="display:none;">
                <div class="hm-card">
                    <div class="hm-card-title">
                        <span>Auto-Reply (gatilho =&gt; resposta)</span>
                        <label class="hm-check" style="text-transform:none;"><input type="checkbox" id="hm-ar-ativo"> Ativo</label>
                    </div>
                    <textarea class="hm-textarea" id="hm-ar-regras" style="min-height:54px;" placeholder="oi|ola => salve {nick}!&#10;mimic => sou eu nao {rand:3}"></textarea>
                    <div class="hm-field" style="margin-top:4px;">
                        <label for="hm-ar-cd">Cooldown p/ usuario (ms):</label>
                        <input class="hm-input" id="hm-ar-cd" type="number" min="1000" max="60000" step="500" style="width:78px;">
                    </div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title"><span>Rede & Perfil Customizado</span></div>
                    <div class="hm-field">
                        <label for="hm-ws-filter">Filtro WebSocket URL:</label>
                        <input class="hm-input" id="hm-ws-filter" type="text" placeholder="game" style="width:155px;">
                    </div>
                    <div class="hm-field">
                        <label>Gap / Curta / Longa:</label>
                        <div style="display:flex; gap:3px; width:175px;">
                            <input class="hm-input" id="hm-cust-gap" type="number" min="100" max="5000" title="MinGap ms" style="width:56px;">
                            <input class="hm-input" id="hm-cust-curta" type="number" min="1" max="30" title="MaxCurta" style="width:56px;">
                            <input class="hm-input" id="hm-cust-longa" type="number" min="1" max="60" title="MaxLonga" style="width:56px;">
                        </div>
                    </div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title">
                        <span id="hm-headers-status">Headers Nitro</span>
                        <div style="display:flex; gap:4px;">
                            <button class="hm-btn-ghost" id="hm-btn-rescan-headers">Re-escanear</button>
                            <button class="hm-btn-ghost" id="hm-btn-reset-cfg">Reset Cfg</button>
                        </div>
                    </div>
                    <div class="hm-headers-grid" id="hm-headers-grid"></div>
                </div>

                <div class="hm-card">
                    <div class="hm-card-title">
                        <span>Logs em Tempo Real</span>
                        <div style="display:flex; gap:4px; align-items:center;">
                            <select class="hm-select" id="hm-log-filter" style="padding:2px 4px; font-size:9.5px;">
                                <option value="all">Todos</option>
                                <option value="proto">Proto</option>
                                <option value="mimic">Mimic</option>
                                <option value="shield">Shield</option>
                                <option value="hop">Hop</option>
                                <option value="disp">Disp</option>
                                <option value="err">Erros</option>
                            </select>
                            <button class="hm-btn-ghost" id="hm-btn-log-copy">Copiar</button>
                            <button class="hm-btn-ghost" id="hm-btn-log-clear">Limpar</button>
                        </div>
                    </div>
                    <div class="hm-logs-box" id="hm-logs-box"></div>
                </div>
            </div>

            <div class="hm-footer" id="hm-status">Pronto.</div>
            <div class="hm-shortcuts">
                <span>F2:Menu F4:Mimic F8:Disp F9:Hop Shift+Esc:STOP</span>
                <span id="hm-count">Cop:0 Disp:0 | 0.0/s RTT:0ms</span>
            </div>
        `;
    }

    class UIController {
        constructor({ configStore, headerManager, shield, targetManager, mimicEngine, disparador, hopper, logger, getSocketConnected, onRescanHeaders }) {
            this.configStore = configStore;
            this.headerManager = headerManager;
            this.shield = shield;
            this.targets = targetManager;
            this.mimic = mimicEngine;
            this.disparador = disparador;
            this.hopper = hopper;
            this.logger = logger;
            this.getSocketConnected = getSocketConnected;
            this.onRescanHeaders = onRescanHeaders;

            this.mounted = false;
            this.timerHUD = null;
            this.roomSearchFilter = '';
            this.logFilter = 'all';

            this.logger.subscribe(() => {
                if (this.mounted && this.configStore.cfg.abaAtiva === 'logs') {
                    this.renderizarLogs();
                }
            });
        }

        $(id) {
            return typeof document !== 'undefined' ? document.getElementById(id) : null;
        }

        clampElementToViewport(el) {
            if (!el || typeof window === 'undefined') return;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) return;
            const maxL = Math.max(6, window.innerWidth - el.offsetWidth - 6);
            const maxT = Math.max(6, window.innerHeight - el.offsetHeight - 6);
            if (el.style.left && el.style.left !== 'auto') {
                el.style.left = `${Math.max(6, Math.min(parseFloat(el.style.left) || 6, maxL))}px`;
            }
            if (el.style.top && el.style.top !== 'auto') {
                el.style.top = `${Math.max(6, Math.min(parseFloat(el.style.top) || 6, maxT))}px`;
            }
        }

        tornarArrastavel(elemento, alca, onClickSemArrastar, onSalvarPos) {
            let arrastou = false;
            let startX = 0;
            let startY = 0;
            let initLeft = 0;
            let initTop = 0;

            alca.addEventListener('pointerdown', (e) => {
                if (e.target.id === 'hm-close' || e.target.tagName === 'BUTTON') return;
                arrastou = false;
                startX = e.clientX;
                startY = e.clientY;
                const rect = elemento.getBoundingClientRect();
                initLeft = rect.left;
                initTop = rect.top;

                const onMove = (ev) => {
                    const dx = ev.clientX - startX;
                    const dy = ev.clientY - startY;
                    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
                        arrastou = true;
                        const maxL = Math.max(6, window.innerWidth - elemento.offsetWidth - 6);
                        const maxT = Math.max(6, window.innerHeight - elemento.offsetHeight - 6);
                        elemento.style.left = `${Math.max(6, Math.min(initLeft + dx, maxL))}px`;
                        elemento.style.top = `${Math.max(6, Math.min(initTop + dy, maxT))}px`;
                        elemento.style.right = 'auto';
                        elemento.style.bottom = 'auto';
                    }
                };

                const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    if (arrastou) {
                        if (onSalvarPos) onSalvarPos({ left: elemento.style.left, top: elemento.style.top });
                    } else if (onClickSemArrastar) {
                        onClickSemArrastar();
                    }
                };

                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
            });
        }

        mount() {
            if (typeof document === 'undefined' || !document.body || this.$('hm-panel')) return;
            const cfg = this.configStore.cfg;
            try {
                injetarEstilos();

                const ball = document.createElement('div');
                ball.id = 'hm-ball';
                ball.textContent = 'WS';
                ball.title = 'Arrastar | Clique: abrir/fechar (F2)';
                if (cfg.ballPos) {
                    ball.style.left = cfg.ballPos.left;
                    ball.style.top = cfg.ballPos.top;
                    ball.style.right = 'auto';
                    ball.style.bottom = 'auto';
                }
                document.body.appendChild(ball);

                const panel = document.createElement('div');
                panel.id = 'hm-panel';
                if (cfg.panelPos) {
                    panel.style.left = cfg.panelPos.left;
                    panel.style.top = cfg.panelPos.top;
                    panel.style.right = 'auto';
                }
                panel.style.display = cfg.panelVisible ? 'block' : 'none';
                panel.innerHTML = buildPanelHtml();
                document.body.appendChild(panel);

                this.mounted = true;
                this.clampElementToViewport(ball);
                this.clampElementToViewport(panel);

                this.syncInputsFromConfig();
                this.bindEvents(ball, panel);

                this.atualizarIndicadorConexao(this.getSocketConnected());
                this.renderizarAlvosAtivos();
                this.renderizarRadar();
                this.renderizarUsuariosSalaDisparador();
                this.renderizarPacksDisparador();
                this.renderizarHeadersInspector();
                this.renderizarLogs();
                this.atualizarPreviewDisparador();
                this.atualizarPreviewProximaFraseHop();
                this.atualizarVisibilidadeCampoNick();
                this.trocarAba(['mimic', 'disp', 'hop', 'logs'].includes(cfg.abaAtiva) ? cfg.abaAtiva : 'mimic');
                this.atualizarUIEstado();
                this.atualizarHUDShield();

                if (!this.timerHUD) {
                    this.timerHUD = setInterval(() => {
                        if (typeof document !== 'undefined' && document.hidden) return;
                        const p = this.$('hm-panel');
                        if (!p || p.style.display === 'none') return;
                        this.atualizarHUDShield();
                        this.atualizarStatusSilencioChips();
                        this.mimic.verificarAutoCutucada();
                    }, 300);
                }
            } catch (err) {
                this.logger?.log('err', `Erro ao montar interface: ${err.message}`, 'err');
            }
        }

        syncInputsFromConfig() {
            const cfg = this.configStore.cfg;
            const setVal = (id, v) => { const el = this.$(id); if (el) el.value = v; };
            const setChk = (id, v) => { const el = this.$(id); if (el) el.checked = Boolean(v); };

            setVal('hm-perfil', ANTI_MUTE_PERFIS[cfg.perfilAntiMute] ? cfg.perfilAntiMute : 'turbo');
            setChk('hm-chk-persist', cfg.persistirAlvos);
            setChk('hm-chk-caps', cfg.cacaCaps);
            setChk('hm-chk-fake', cfg.antiFake);
            setChk('hm-chk-mencao', cfg.cacaMencao);
            setChk('hm-chk-cgrito', cfg.cacaGrito);
            setChk('hm-chk-cflood', cfg.cacaFlood);
            setChk('hm-chk-trocar', cfg.trocarSeCalar);
            setChk('hm-chk-autopoke', cfg.autoCutucarCalado);
            setVal('hm-kw', cfg.palavrasChave || '');
            setVal('hm-poke', cfg.textoCutucada || '');
            setVal('hm-calado', String(cfg.tempoCaladoSeg || 20));
            setVal('hm-whitelist', cfg.whitelist || '');

            setVal('hm-modo', cfg.modoTexto || 'sarcasmo');
            setVal('hm-delay', String(cfg.delayMs || 80));
            if (this.$('hm-delay') && !this.$('hm-delay').value) this.$('hm-delay').value = '80';
            setVal('hm-pref', cfg.prefixo || '');
            setVal('hm-suf', cfg.sufixo || '');
            setVal('hm-balao', String(cfg.estiloBalaoFallback || 0));
            setChk('hm-chk-antirev', cfg.antiReverso);
            setChk('hm-chk-balao', cfg.copiarBalao);
            setChk('hm-chk-visual', cfg.copiarVisual);
            setChk('hm-chk-grito', cfg.copiarGrito);
            setChk('hm-chk-imitar-whisp', cfg.imitarSussurro);
            setChk('hm-chk-bait', cfg.antiBait);
            setChk('hm-chk-merge', cfg.agruparRajada);
            setChk('hm-chk-cmd', cfg.bloquearComandos);
            setChk('hm-chk-link', cfg.bloquearLinks);
            setChk('hm-chk-var', cfg.variarRepetida);
            setChk('hm-chk-eco', cfg.modoEco);
            setChk('hm-chk-geral', cfg.mimicGeral);

            setVal('hm-disp-canal', cfg.dispCanal || 'talk');
            setVal('hm-disp-nick', cfg.dispNick || '');
            setChk('hm-disp-only-room', cfg.dispApenasNaSala !== false);
            setVal('hm-disp-msgs', cfg.dispMensagens || '');
            setVal('hm-disp-ordem', cfg.dispOrdem || 'seq');
            setVal('hm-disp-balao', String(cfg.dispBalao || 0));
            setChk('hm-disp-loop', cfg.dispLoop !== false);
            setVal('hm-disp-qtd', String(cfg.dispQtd || 10));
            setChk('hm-disp-estilo', cfg.dispAplicarEstilo);
            setChk('hm-disp-antirep', cfg.variarRepetida);

            setVal('hm-hop-roomid', this.hopper.ultimoRoomIdCapturado ? String(this.hopper.ultimoRoomIdCapturado) : (cfg.hopRoomId || ''));
            setVal('hm-hop-pass', cfg.hopRoomPass || '');
            setChk('hm-hop-falar', cfg.hopFalarAoEntrar !== false);
            setVal('hm-hop-msgs', cfg.hopMensagens || '');
            setVal('hm-hop-canal', cfg.hopCanal || 'talk');
            setVal('hm-hop-balao', String(cfg.hopBalao || 0));
            setVal('hm-hop-nick', cfg.hopNick || '');
            setVal('hm-hop-ordem', cfg.hopOrdem || 'seq');
            setVal('hm-hop-modo-espera', cfg.hopModoEspera || 'continuo');
            setVal('hm-hop-intfala', String(cfg.hopIntervaloFalaMs || 1600));
            setVal('hm-hop-dfalar', String(cfg.hopDelayFalarMs ?? 10));
            setVal('hm-hop-dsair', String(cfg.hopDelaySairMs ?? 35));
            setVal('hm-hop-dfora', String(cfg.hopDelayForaMs ?? 60));
            setChk('hm-hop-loop', cfg.hopLoop !== false);
            setVal('hm-hop-qtd', String(cfg.hopQtd || 50));
            setChk('hm-hop-antimute', cfg.hopAntiMute !== false);
            setChk('hm-hop-antirep', cfg.hopAntiRep !== false);

            setChk('hm-ar-ativo', cfg.autoReplyAtivo);
            setVal('hm-ar-regras', cfg.autoReplyRegras || '');
            setVal('hm-ar-cd', String(cfg.autoReplyCooldownMs || 4000));
            setVal('hm-ws-filter', cfg.wsUrlFilter || 'game');
            setVal('hm-cust-gap', String(cfg.customMinGapMs || 380));
            setVal('hm-cust-curta', String(cfg.customMaxCurta || 5));
            setVal('hm-cust-longa', String(cfg.customMaxLonga || 10));
        }

        stopAll() {
            this.targets.alvosMap.clear();
            this.targets.sentinelaFake = null;
            this.targets.mimicAtivo = false;
            this.mimic.selecionandoAlvo = false;
            this.mimic.limparTudo();
            this.configStore.cfg.mimicGeral = false;
            this.configStore.cfg.autoCacaAtivo = false;
            if (this.disparador.ativo) this.disparador.parar(true);
            if (this.hopper.ativo) this.hopper.parar(true);
            const chkGeral = this.$('hm-chk-geral');
            if (chkGeral) chkGeral.checked = false;
            this.configStore.save(this.targets.alvosMap, true);
            this.atualizarUIEstado();
            this.renderizarAlvosAtivos();
            this.renderizarRadar();
            this.atualizarHUDShield();
            this.atualizarStatus('PARADA TOTAL (STOP ALL) executada.', '#da373c');
            this.logger?.log('sys', 'STOP ALL acionado pelo usuario', 'warn');
        }

        alternarMenu() {
            const panel = this.$('hm-panel');
            if (!panel) return;
            const cfg = this.configStore.cfg;
            cfg.panelVisible = panel.style.display === 'none';
            panel.style.display = cfg.panelVisible ? 'block' : 'none';
            if (cfg.panelVisible) this.clampElementToViewport(panel);
            this.configStore.save(this.targets.alvosMap);
        }

        bindEvents(ball, panel) {
            const cfg = this.configStore.cfg;
            const $ = (id) => this.$(id);

            const syncAntiRepChat = (val) => {
                cfg.variarRepetida = val;
                if ($('hm-chk-var')) $('hm-chk-var').checked = val;
                if ($('hm-disp-antirep')) $('hm-disp-antirep').checked = val;
                this.configStore.save(this.targets.alvosMap);
            };

            $('hm-close').onclick = () => this.alternarMenu();
            $('hm-btn-panic').onclick = () => this.stopAll();
            $('hm-btn-export').onclick = () => {
                const json = this.configStore.exportJson(this.targets.alvosMap);
                const blob = new Blob([json], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `ws_suite_v15_cfg_${Date.now()}.json`;
                a.click();
                URL.revokeObjectURL(url);
                this.atualizarStatus('Config exportada em JSON.', '#23a55a');
            };
            $('hm-btn-import').onclick = () => $('hm-import-file').click();
            $('hm-import-file').onchange = async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                    this.configStore.importJson(await file.text());
                    this.headerManager.applyOverrides(this.configStore.cfg.headerOverrides);
                    this.syncInputsFromConfig();
                    this.atualizarVisibilidadeCampoNick();
                    this.renderizarPacksDisparador();
                    this.renderizarHeadersInspector();
                    this.renderizarAlvosAtivos();
                    this.renderizarRadar();
                    this.atualizarUIEstado();
                    this.atualizarStatus('Config importada AO VIVO (sem reload)!', '#23a55a');
                    this.logger?.log('sys', 'Config JSON importada em tempo real');
                } catch {
                    this.atualizarStatus('Falha ao importar JSON.', '#da373c');
                }
                e.target.value = '';
            };

            $('hm-tab-mimic').onclick = () => this.trocarAba('mimic');
            $('hm-tab-disp').onclick = () => this.trocarAba('disp');
            $('hm-tab-hop').onclick = () => this.trocarAba('hop');
            $('hm-tab-logs').onclick = () => this.trocarAba('logs');

            // Hopper
            $('hm-btn-hop-toggle').onclick = () => { if (this.hopper.ativo) this.hopper.parar(); else this.hopper.iniciar(); };
            $('hm-btn-hop-stop').onclick = () => this.hopper.parar();
            $('hm-preset-insano').onclick = () => { this.hopper.aplicarPreset('insano'); this.syncInputsFromConfig(); };
            $('hm-preset-antikick').onclick = () => { this.hopper.aplicarPreset('antikick'); this.syncInputsFromConfig(); };
            $('hm-preset-estavel').onclick = () => { this.hopper.aplicarPreset('estavel'); this.syncInputsFromConfig(); };
            $('hm-btn-hop-pull').onclick = () => {
                if (!this.hopper.ultimoRoomIdCapturado) return this.atualizarStatus('Entre num quarto primeiro.', '#f0b232');
                cfg.hopRoomId = String(this.hopper.ultimoRoomIdCapturado);
                cfg.hopRoomPass = this.hopper.ultimaRoomPassCapturada || '';
                $('hm-hop-roomid').value = cfg.hopRoomId;
                $('hm-hop-pass').value = cfg.hopRoomPass;
                this.configStore.save(this.targets.alvosMap);
                this.atualizarStatus(`Quarto atual capturado: #${cfg.hopRoomId}`, '#38bdf8');
            };
            $('hm-hop-roomid').oninput = (e) => { cfg.hopRoomId = e.target.value.replace(/\D/g, ''); e.target.value = cfg.hopRoomId; this.configStore.save(); };
            $('hm-hop-pass').oninput = (e) => { cfg.hopRoomPass = e.target.value; this.configStore.save(); };
            $('hm-hop-falar').onchange = (e) => { cfg.hopFalarAoEntrar = e.target.checked; this.configStore.save(); };
            $('hm-hop-msgs').oninput = (e) => { cfg.hopMensagens = e.target.value; this.configStore.save(); this.atualizarPreviewProximaFraseHop(); };
            $('hm-hop-canal').onchange = (e) => { cfg.hopCanal = e.target.value; this.configStore.save(); this.atualizarVisibilidadeCampoNick(); };
            $('hm-hop-balao').oninput = (e) => { cfg.hopBalao = Math.max(0, parseInt(e.target.value, 10) || 0); this.configStore.save(); };
            $('hm-hop-nick').oninput = (e) => { cfg.hopNick = e.target.value; this.configStore.save(); };
            $('hm-hop-ordem').onchange = (e) => { cfg.hopOrdem = e.target.value; this.configStore.save(); this.atualizarPreviewProximaFraseHop(); };
            $('hm-hop-modo-espera').onchange = (e) => { cfg.hopModoEspera = e.target.value; this.configStore.save(); };
            $('hm-hop-intfala').oninput = (e) => { const v = parseInt(e.target.value, 10); cfg.hopIntervaloFalaMs = Number.isNaN(v) ? 1600 : Math.max(250, v); this.configStore.save(); };
            $('hm-hop-dfalar').oninput = (e) => { const v = parseInt(e.target.value, 10); cfg.hopDelayFalarMs = Number.isNaN(v) ? 0 : Math.max(0, v); this.configStore.save(); };
            $('hm-hop-dsair').oninput = (e) => { const v = parseInt(e.target.value, 10); cfg.hopDelaySairMs = Number.isNaN(v) ? 20 : Math.max(15, v); this.configStore.save(); };
            $('hm-hop-dfora').oninput = (e) => { const v = parseInt(e.target.value, 10); cfg.hopDelayForaMs = Number.isNaN(v) ? 0 : Math.max(0, v); this.configStore.save(); };
            $('hm-hop-loop').onchange = (e) => { cfg.hopLoop = e.target.checked; this.configStore.save(); };
            $('hm-hop-qtd').oninput = (e) => { cfg.hopQtd = Math.max(1, parseInt(e.target.value, 10) || 50); this.configStore.save(); };
            $('hm-hop-antimute').onchange = (e) => { cfg.hopAntiMute = e.target.checked; this.configStore.save(); };
            $('hm-hop-antirep').onchange = (e) => { cfg.hopAntiRep = e.target.checked; this.configStore.save(); };

            // Mimic alvos
            const travarNickDigitado = () => {
                const inp = $('hm-manual-nick');
                const nick = (inp?.value || '').trim().split(/\s+/)[0];
                if (!nick) return;
                const novo = this.targets.adicionarOuAtualizarAlvo({ nick, isPrimary: true, motivo: 'Nick' });
                if (novo) {
                    inp.value = '';
                    if (cfg.copiarVisual && novo.figure) {
                        this.mimic.enviarPacoteVisual(novo.figure, novo.gender, true);
                    }
                    this.atualizarStatus(`Nick travado: ${novo.nick}`, '#23a55a');
                    this.renderizarAlvosAtivos();
                    this.renderizarRadar();
                    this.atualizarUIEstado();
                } else {
                    this.atualizarStatus(`Nao foi possivel travar "${nick}".`, '#f0b232');
                }
            };
            $('hm-btn-add-nick').onclick = travarNickDigitado;
            $('hm-manual-nick').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); travarNickDigitado(); } });
            $('hm-btn-restore-vis').onclick = () => this.mimic.restaurarMeuVisual();

            $('hm-btn-alvo').onclick = () => {
                this.mimic.selecionandoAlvo = !this.mimic.selecionandoAlvo;
                this.atualizarStatus(
                    this.mimic.selecionandoAlvo ? 'Clique no boneco ou espere falar (Esc cancela).' : 'Selecao cancelada.',
                    this.mimic.selecionandoAlvo ? '#f0b232' : '#949ba4'
                );
                this.atualizarUIEstado();
            };

            $('hm-btn-caca').onclick = () => {
                cfg.autoCacaAtivo = !cfg.autoCacaAtivo;
                if (cfg.autoCacaAtivo) this.targets.mimicAtivo = true;
                this.configStore.save(this.targets.alvosMap);
                this.atualizarUIEstado();
                this.atualizarStatus(cfg.autoCacaAtivo ? 'Auto-Caca LIGADO.' : 'Auto-Caca desligado.', cfg.autoCacaAtivo ? '#c084fc' : '#949ba4');
            };

            $('hm-btn-parar').onclick = () => {
                this.targets.alvosMap.clear();
                this.mimic.limparFilaPorOrigem('mimic');
                this.targets.sentinelaFake = null;
                this.mimic.selecionandoAlvo = false;
                this.targets.mimicAtivo = false;
                cfg.mimicGeral = false;
                cfg.autoCacaAtivo = false;
                $('hm-chk-geral').checked = false;
                this.configStore.save(this.targets.alvosMap, true);
                this.atualizarUIEstado();
                this.renderizarAlvosAtivos();
                this.renderizarRadar();
                this.atualizarHUDShield();
                this.atualizarStatus('Mimic parado e alvos limpos.', '#da373c');
            };

            $('hm-btn-limpar-radar').onclick = () => { this.targets.radarFalantes.clear(); this.renderizarRadar(); };
            $('hm-perfil').onchange = (e) => { cfg.perfilAntiMute = e.target.value; this.configStore.save(); this.atualizarHUDShield(); };
            $('hm-chk-persist').onchange = (e) => { cfg.persistirAlvos = e.target.checked; this.configStore.save(this.targets.alvosMap, true); };
            $('hm-chk-caps').onchange = (e) => { cfg.cacaCaps = e.target.checked; this.configStore.save(); };
            $('hm-chk-fake').onchange = (e) => { cfg.antiFake = e.target.checked; this.configStore.save(); };
            $('hm-chk-mencao').onchange = (e) => { cfg.cacaMencao = e.target.checked; this.configStore.save(); };
            $('hm-chk-cgrito').onchange = (e) => { cfg.cacaGrito = e.target.checked; this.configStore.save(); };
            $('hm-chk-cflood').onchange = (e) => { cfg.cacaFlood = e.target.checked; this.configStore.save(); };
            $('hm-chk-trocar').onchange = (e) => { cfg.trocarSeCalar = e.target.checked; this.configStore.save(); };
            $('hm-chk-autopoke').onchange = (e) => { cfg.autoCutucarCalado = e.target.checked; this.configStore.save(); };
            $('hm-kw').oninput = (e) => { cfg.palavrasChave = e.target.value; this.configStore.save(); };
            $('hm-poke').oninput = (e) => { cfg.textoCutucada = e.target.value; this.configStore.save(); };
            $('hm-calado').oninput = (e) => { cfg.tempoCaladoSeg = Math.max(5, parseInt(e.target.value, 10) || 20); this.configStore.save(); };
            $('hm-whitelist').oninput = (e) => { cfg.whitelist = e.target.value; this.configStore.save(); this.renderizarRadar(); };

            $('hm-modo').onchange = (e) => { cfg.modoTexto = e.target.value; this.configStore.save(); };
            $('hm-delay').onchange = (e) => { cfg.delayMs = parseInt(e.target.value, 10); this.configStore.save(); };
            $('hm-pref').oninput = (e) => { cfg.prefixo = e.target.value; this.configStore.save(); };
            $('hm-suf').oninput = (e) => { cfg.sufixo = e.target.value; this.configStore.save(); };
            $('hm-balao').oninput = (e) => { cfg.estiloBalaoFallback = Math.max(0, parseInt(e.target.value, 10) || 0); this.configStore.save(); };
            $('hm-chk-antirev').onchange = (e) => { cfg.antiReverso = e.target.checked; this.configStore.save(); };
            $('hm-chk-balao').onchange = (e) => { cfg.copiarBalao = e.target.checked; this.shield.limparBaloesRestritos(); this.configStore.save(); };
            $('hm-chk-visual').onchange = (e) => {
                cfg.copiarVisual = e.target.checked;
                this.configStore.save();
                if (cfg.copiarVisual) {
                    const primeiro = [...this.targets.alvosMap.values()].find(a => !a.paused && a.figure);
                    if (primeiro) {
                        this.mimic.enviarPacoteVisual(primeiro.figure, primeiro.gender, true);
                    }
                }
            };
            $('hm-chk-grito').onchange = (e) => { cfg.copiarGrito = e.target.checked; this.configStore.save(); };
            $('hm-chk-imitar-whisp').onchange = (e) => { cfg.imitarSussurro = e.target.checked; this.configStore.save(); };
            $('hm-chk-bait').onchange = (e) => { cfg.antiBait = e.target.checked; this.configStore.save(); };
            $('hm-chk-merge').onchange = (e) => { cfg.agruparRajada = e.target.checked; this.configStore.save(); };
            $('hm-chk-cmd').onchange = (e) => { cfg.bloquearComandos = e.target.checked; this.configStore.save(); };
            $('hm-chk-link').onchange = (e) => { cfg.bloquearLinks = e.target.checked; this.configStore.save(); };
            $('hm-chk-var').onchange = (e) => syncAntiRepChat(e.target.checked);
            $('hm-chk-eco').onchange = (e) => { cfg.modoEco = e.target.checked; this.configStore.save(); };
            $('hm-chk-geral').onchange = (e) => {
                cfg.mimicGeral = e.target.checked;
                if (cfg.mimicGeral) this.targets.mimicAtivo = true;
                this.configStore.save();
                this.atualizarUIEstado();
                this.atualizarStatus(cfg.mimicGeral ? 'Imitando TODOS (amigos protegidos).' : 'Modo Geral desligado.', '#7289da');
            };

            // Disparador
            $('hm-btn-disp-toggle').onclick = () => { if (this.disparador.ativo) this.disparador.parar(); else this.disparador.iniciar(); };
            $('hm-btn-disp-stop').onclick = () => this.disparador.parar();
            $('hm-disp-canal').onchange = (e) => { cfg.dispCanal = e.target.value; this.configStore.save(); this.atualizarVisibilidadeCampoNick(); this.atualizarPreviewDisparador(); };
            $('hm-disp-nick').oninput = (e) => { cfg.dispNick = e.target.value; this.configStore.save(); this.renderizarUsuariosSalaDisparador(); this.atualizarPreviewDisparador(); };
            $('hm-disp-room-search').oninput = (e) => { this.roomSearchFilter = e.target.value.trim().toLowerCase(); this.renderizarUsuariosSalaDisparador(); };
            $('hm-disp-only-room').onchange = (e) => { cfg.dispApenasNaSala = e.target.checked; this.configStore.save(); };
            $('hm-disp-msgs').oninput = (e) => { cfg.dispMensagens = e.target.value; this.configStore.save(); this.atualizarPreviewDisparador(); };
            $('hm-disp-ordem').onchange = (e) => { cfg.dispOrdem = e.target.value; this.configStore.save(); };
            $('hm-disp-balao').oninput = (e) => { cfg.dispBalao = Math.max(0, parseInt(e.target.value, 10) || 0); this.configStore.save(); };
            $('hm-disp-loop').onchange = (e) => { cfg.dispLoop = e.target.checked; this.configStore.save(); };
            $('hm-disp-qtd').oninput = (e) => { cfg.dispQtd = Math.max(1, parseInt(e.target.value, 10) || 10); this.configStore.save(); };
            $('hm-disp-estilo').onchange = (e) => { cfg.dispAplicarEstilo = e.target.checked; this.configStore.save(); };
            $('hm-disp-antirep').onchange = (e) => syncAntiRepChat(e.target.checked);
            $('hm-btn-pull-target').onclick = () => {
                const nicksAlvos = [...this.targets.alvosMap.values()].filter(a => a.nick && !a.nick.startsWith('Boneco #')).map(a => a.nick);
                if (nicksAlvos.length === 0) return this.atualizarStatus('Nenhum alvo travado para puxar.', '#f0b232');
                cfg.dispNick = nicksAlvos.join(', ');
                $('hm-disp-nick').value = cfg.dispNick;
                this.configStore.save();
                this.renderizarUsuariosSalaDisparador();
                this.atualizarStatus(`Puxado: ${cfg.dispNick}`, '#38bdf8');
            };
            $('hm-btn-pack-save').onclick = () => {
                const nome = prompt('Nome do pack de mensagens:');
                if (nome && this.disparador.salvarPack(nome)) {
                    this.renderizarPacksDisparador();
                    this.atualizarStatus(`Pack "${nome.trim()}" salvo.`, '#23a55a');
                }
            };
            $('hm-btn-pack-load').onclick = () => {
                const sel = $('hm-disp-packs').value;
                if (sel && this.disparador.carregarPack(sel)) {
                    $('hm-disp-msgs').value = cfg.dispMensagens;
                    this.atualizarPreviewDisparador();
                    this.atualizarStatus(`Pack "${sel}" carregado.`, '#38bdf8');
                }
            };
            $('hm-btn-pack-del').onclick = () => {
                const sel = $('hm-disp-packs').value;
                if (sel && this.disparador.removerPack(sel)) {
                    this.renderizarPacksDisparador();
                    this.atualizarStatus(`Pack "${sel}" removido.`, '#949ba4');
                }
            };

            // Logs & Config
            $('hm-ar-ativo').onchange = (e) => { cfg.autoReplyAtivo = e.target.checked; this.configStore.save(); };
            $('hm-ar-regras').oninput = (e) => { cfg.autoReplyRegras = e.target.value; this.configStore.save(); };
            $('hm-ar-cd').oninput = (e) => { cfg.autoReplyCooldownMs = Math.max(1000, parseInt(e.target.value, 10) || 4000); this.configStore.save(); };
            $('hm-ws-filter').oninput = (e) => { cfg.wsUrlFilter = e.target.value.trim(); this.configStore.save(); };
            $('hm-cust-gap').oninput = (e) => { cfg.customMinGapMs = Math.max(100, parseInt(e.target.value, 10) || 380); this.configStore.save(); };
            $('hm-cust-curta').oninput = (e) => { cfg.customMaxCurta = Math.max(1, parseInt(e.target.value, 10) || 5); this.configStore.save(); };
            $('hm-cust-longa').oninput = (e) => { cfg.customMaxLonga = Math.max(1, parseInt(e.target.value, 10) || 10); this.configStore.save(); };

            $('hm-log-filter').onchange = (e) => { this.logFilter = e.target.value; this.renderizarLogs(); };
            $('hm-btn-log-clear').onclick = () => { this.logger.clear(); this.renderizarLogs(); };
            $('hm-btn-log-copy').onclick = async () => {
                const txt = this.logger.exportText(this.logFilter);
                try {
                    await navigator.clipboard.writeText(txt);
                    this.atualizarStatus('Logs copiados para clipboard.', '#23a55a');
                } catch {
                    this.atualizarStatus('Clipboard indisponivel neste navegador.', '#f0b232');
                }
            };
            $('hm-btn-rescan-headers').onclick = async () => {
                if (!this.onRescanHeaders) return;
                const ok = await this.onRescanHeaders();
                this.renderizarHeadersInspector();
                this.atualizarStatus(ok ? 'Headers Nitro re-escaneados!' : 'Nenhum chunk Nitro novo encontrado.', ok ? '#23a55a' : '#f0b232');
            };
            $('hm-btn-reset-cfg').onclick = () => {
                this.configStore.reset();
                this.syncInputsFromConfig();
                this.renderizarPacksDisparador();
                this.renderizarHeadersInspector();
                this.atualizarStatus('Configuracoes restauradas ao padrao.', '#f0b232');
            };

            window.addEventListener('resize', () => {
                this.clampElementToViewport(ball);
                this.clampElementToViewport(panel);
            });

            this.tornarArrastavel(ball, ball, () => this.alternarMenu(), (pos) => { cfg.ballPos = pos; this.configStore.save(); });
            this.tornarArrastavel(panel, $('hm-drag'), null, (pos) => { cfg.panelPos = pos; this.configStore.save(); });
        }

        trocarAba(aba) {
            this.configStore.cfg.abaAtiva = aba;
            this.configStore.save();
            const vMimic = this.$('hm-view-mimic');
            const vDisp = this.$('hm-view-disp');
            const vHop = this.$('hm-view-hop');
            const vLogs = this.$('hm-view-logs');
            if (!vMimic || !vDisp || !vHop || !vLogs) return;

            vMimic.style.display = aba === 'mimic' ? 'block' : 'none';
            vDisp.style.display = aba === 'disp' ? 'block' : 'none';
            vHop.style.display = aba === 'hop' ? 'block' : 'none';
            vLogs.style.display = aba === 'logs' ? 'block' : 'none';

            this.$('hm-tab-mimic').className = `hm-tab ${aba === 'mimic' ? 'active' : ''}`;
            this.$('hm-tab-disp').className = `hm-tab ${aba === 'disp' ? 'active-disp' : ''}`;
            this.$('hm-tab-hop').className = `hm-tab ${aba === 'hop' ? 'active-hop' : ''}`;
            this.$('hm-tab-logs').className = `hm-tab ${aba === 'logs' ? 'active-logs' : ''}`;

            if (aba === 'disp') this.renderizarUsuariosSalaDisparador();
            if (aba === 'hop') this.atualizarPreviewProximaFraseHop();
            if (aba === 'logs') {
                this.renderizarHeadersInspector();
                this.renderizarLogs();
            }
        }

        atualizarVisibilidadeCampoNick() {
            const cfg = this.configStore.cfg;
            const boxDisp = this.$('hm-disp-whisper-box');
            if (boxDisp) boxDisp.style.display = cfg.dispCanal === 'whisper' ? 'block' : 'none';
            const boxHop = this.$('hm-hop-whisper-box');
            if (boxHop) boxHop.style.display = cfg.hopCanal === 'whisper' ? 'flex' : 'none';
        }

        selecionarNickParaSussurro(nick, irParaAba = true) {
            if (!nick || nick.startsWith('Boneco #')) return;
            const cfg = this.configStore.cfg;
            cfg.dispCanal = 'whisper';
            cfg.dispNick = nick.trim();
            this.configStore.save();

            const selCanal = this.$('hm-disp-canal');
            const inpNick = this.$('hm-disp-nick');
            if (selCanal) selCanal.value = 'whisper';
            if (inpNick) inpNick.value = cfg.dispNick;
            this.atualizarVisibilidadeCampoNick();

            if (irParaAba) this.trocarAba('disp');
            this.atualizarStatus(`Sussurro mirado em ${cfg.dispNick}.`, '#38bdf8');
        }

        toggleWhitelistNick(nick) {
            if (!nick || nick.startsWith('Boneco #')) return;
            const cfg = this.configStore.cfg;
            const low = nick.trim().toLowerCase();
            const lista = parseList(cfg.whitelist);
            const idx = lista.findIndex(x => x.toLowerCase() === low);
            if (idx !== -1) {
                lista.splice(idx, 1);
                this.atualizarStatus(`${nick} removido dos amigos.`, '#949ba4');
            } else {
                lista.push(nick.trim());
                this.targets.removerAlvoPorNickOuIdx(null, nick);
                this.atualizarStatus(`${nick} protegido (Amigo).`, '#38bdf8');
            }
            cfg.whitelist = lista.join(', ');
            const inp = this.$('hm-whitelist');
            if (inp) inp.value = cfg.whitelist;
            this.configStore.save(this.targets.alvosMap);
            this.renderizarAlvosAtivos();
            this.renderizarRadar();
        }

        renderizarPacksDisparador() {
            const sel = this.$('hm-disp-packs');
            if (!sel) return;
            sel.innerHTML = '';
            const packs = this.configStore.cfg.dispPacks || {};
            const names = Object.keys(packs);
            const def = document.createElement('option');
            def.value = '';
            def.textContent = names.length ? '-- Packs salvos --' : 'Nenhum pack salvo';
            sel.appendChild(def);
            for (const name of names) {
                const opt = document.createElement('option');
                opt.value = name;
                opt.textContent = name;
                sel.appendChild(opt);
            }
        }

        atualizarPreviewDisparador() {
            const el = this.$('hm-disp-preview');
            if (!el) return;
            const linhas = this.disparador.obterLinhas();
            if (linhas.length === 0) {
                el.textContent = 'Preview: escreva mensagens (0/98B)';
                return;
            }
            const cfg = this.configStore.cfg;
            const sample = expandirTemplateMensagem(linhas[0], {
                whisperNick: parseList(cfg.dispNick)[0] || 'nick',
                alvo: [...this.targets.alvosMap.values()][0]?.nick || 'alvo',
                roomId: this.hopper.ultimoRoomIdCapturado || ''
            });
            const bytes = textEncoder.encode(sample).byteLength;
            el.textContent = `${linhas.length}L | ${bytes}/${MAX_CHAT_BYTES}B: "${sample.slice(0, 32)}${sample.length > 32 ? '...' : ''}"`;
            el.style.color = bytes > MAX_CHAT_BYTES ? '#fca5a5' : '#94a3b8';
        }

        atualizarPreviewProximaFraseHop() {
            const el = this.$('hm-hop-next-preview');
            if (el) el.textContent = this.hopper.getPreviewProximaFrase();
        }

        renderizarUsuariosSalaDisparador() {
            const box = this.$('hm-disp-room-pills');
            if (!box) return;
            box.innerHTML = '';

            const selecionados = new Set(parseList(this.configStore.cfg.dispNick).map(s => s.toLowerCase()));
            const lista = [...this.targets.usuariosPorIndex.values()]
                .filter(u => u.roomIndex !== this.targets.meuRoomIndex && (!this.targets.meuUsername || u.name.toLowerCase() !== this.targets.meuUsername.toLowerCase()))
                .filter(u => !this.roomSearchFilter || u.name.toLowerCase().includes(this.roomSearchFilter))
                .sort((a, b) => a.name.localeCompare(b.name));

            if (lista.length === 0) {
                const empty = document.createElement('span');
                empty.style.cssText = 'color:#64748b; font-size:10px;';
                empty.textContent = this.roomSearchFilter ? 'Nenhum jogador com esse filtro.' : 'Nenhum jogador detectado na sala.';
                box.appendChild(empty);
                return;
            }

            lista.forEach(u => {
                const pill = document.createElement('span');
                const ativo = selecionados.has(u.name.toLowerCase());
                pill.className = `hm-pill ${ativo ? 'sel' : ''}`;
                pill.textContent = u.name;
                pill.title = 'Clique: sussurrar | Shift+Clique: multi-nick | Alt+Clique: travar no Mimic';
                pill.onclick = (e) => {
                    if (e.altKey) {
                        const novo = this.targets.adicionarOuAtualizarAlvo({
                            roomIndex: u.roomIndex, userId: u.id, nick: u.name, figure: u.figure, gender: u.gender,
                            isPrimary: true, motivo: 'Sala'
                        });
                        if (novo) {
                            if (this.configStore.cfg.copiarVisual && novo.figure) {
                                this.mimic.enviarPacoteVisual(novo.figure, novo.gender, true);
                            }
                            this.renderizarAlvosAtivos();
                            this.atualizarUIEstado();
                            this.atualizarStatus(`Travado da sala: ${novo.nick}`, '#23a55a');
                        }
                        return;
                    }
                    if (e.shiftKey) {
                        const atuais = parseList(this.configStore.cfg.dispNick);
                        const idx = atuais.findIndex(x => x.toLowerCase() === u.name.toLowerCase());
                        if (idx !== -1) atuais.splice(idx, 1);
                        else atuais.push(u.name);
                        this.configStore.cfg.dispNick = atuais.join(', ');
                    } else {
                        this.configStore.cfg.dispNick = u.name;
                    }
                    const inp = this.$('hm-disp-nick');
                    if (inp) inp.value = this.configStore.cfg.dispNick;
                    this.configStore.save();
                    this.renderizarUsuariosSalaDisparador();
                    this.atualizarPreviewDisparador();
                };
                box.appendChild(pill);
            });
        }

        formatarSubtextoAlvo(alvo) {
            const agora = Date.now();
            if (alvo.paused) return `Pausado (${alvo.motivo})`;
            if (!alvo.inRoom) {
                const vigia = this.targets.sentinelaFake && agora < this.targets.sentinelaFake.ate
                    ? ` | Anti-Fake ${Math.ceil((this.targets.sentinelaFake.ate - agora) / 1000)}s`
                    : ' | aguardando';
                return `Fora${vigia}`;
            }
            const segCalado = alvo.lastSpokeAt > 0 ? Math.floor((agora - alvo.lastSpokeAt) / 1000) : 0;
            const lim = Math.max(5, Number(this.configStore.cfg.tempoCaladoSeg) || 20);
            if (segCalado >= lim) return `Calado ${segCalado}s (${alvo.motivo})`;
            return `No quarto (${alvo.motivo})`;
        }

        renderizarAlvosAtivos() {
            const box = this.$('hm-targets-list');
            if (!box) return;
            box.innerHTML = '';

            if (this.targets.alvosMap.size === 0) {
                const empty = document.createElement('div');
                empty.style.cssText = 'color:#72767d; font-size:10.5px; text-align:center; padding:5px 0;';
                empty.textContent = this.configStore.cfg.autoCacaAtivo ? 'Auto-Caca vigiando...' : 'Nenhum alvo travado.';
                box.appendChild(empty);
                return;
            }

            const ordenados = [...this.targets.alvosMap.values()].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
            ordenados.forEach(alvo => {
                const chip = document.createElement('div');
                chip.className = `hm-target-chip ${alvo.paused ? 'paused' : (!alvo.inRoom ? 'away' : (!alvo.isPrimary ? 'auto' : ''))}`;
                chip.dataset.key = alvo.key;

                const info = document.createElement('div');
                info.className = 'hm-chip-info';
                const name = document.createElement('div');
                name.className = 'hm-chip-name';
                name.textContent = `${alvo.isPrimary ? '[P]' : '[A]'} ${alvo.nick} ${alvo.bubble ? `(B${alvo.bubble})` : ''}`;
                const sub = document.createElement('div');
                sub.className = 'hm-chip-sub';
                sub.textContent = this.formatarSubtextoAlvo(alvo);
                info.appendChild(name);
                info.appendChild(sub);

                const actions = document.createElement('div');
                actions.className = 'hm-chip-actions';

                const btnPause = document.createElement('button');
                btnPause.className = 'hm-mini-btn pause';
                btnPause.textContent = alvo.paused ? '>' : '||';
                btnPause.title = alvo.paused ? 'Retomar alvo' : 'Pausar alvo';
                btnPause.onclick = () => {
                    this.targets.togglePauseAlvo(alvo.key);
                    this.renderizarAlvosAtivos();
                };
                actions.appendChild(btnPause);

                if (alvo.figure) {
                    const btnVis = document.createElement('button');
                    btnVis.className = 'hm-mini-btn vis';
                    btnVis.textContent = 'V';
                    btnVis.title = 'Copiar visual agora';
                    btnVis.onclick = () => {
                        if (this.mimic.enviarPacoteVisual(alvo.figure, alvo.gender, true)) {
                            this.atualizarStatus(`Visual de ${alvo.nick} copiado!`, '#fcd34d');
                        }
                    };
                    actions.appendChild(btnVis);
                }

                if (alvo.nick && !alvo.nick.startsWith('Boneco #')) {
                    const btnWhisp = document.createElement('button');
                    btnWhisp.className = 'hm-mini-btn whisp';
                    btnWhisp.textContent = 'W';
                    btnWhisp.title = 'Sussurrar no Disparador';
                    btnWhisp.onclick = () => this.selecionarNickParaSussurro(alvo.nick, true);
                    actions.appendChild(btnWhisp);
                }
                if (alvo.inRoom) {
                    const btnPoke = document.createElement('button');
                    btnPoke.className = 'hm-mini-btn poke';
                    btnPoke.textContent = 'P';
                    btnPoke.title = 'Cutucar';
                    btnPoke.onclick = () => this.mimic.enviarCutucada(alvo, false);
                    actions.appendChild(btnPoke);
                }
                const btnDel = document.createElement('button');
                btnDel.className = 'hm-mini-btn del';
                btnDel.textContent = 'X';
                btnDel.title = 'Remover alvo';
                btnDel.onclick = () => {
                    this.targets.removerAlvoPorKey(alvo.key);
                    this.renderizarAlvosAtivos();
                    this.renderizarRadar();
                    this.atualizarUIEstado();
                };
                actions.appendChild(btnDel);

                chip.appendChild(info);
                chip.appendChild(actions);
                box.appendChild(chip);
            });
        }

        atualizarStatusSilencioChips() {
            const box = this.$('hm-targets-list');
            if (!box) return;
            const agora = Date.now();
            const lim = Math.max(5, Number(this.configStore.cfg.tempoCaladoSeg) || 20);

            box.querySelectorAll('.hm-target-chip').forEach(chip => {
                const alvo = this.targets.alvosMap.get(chip.dataset.key);
                if (!alvo) return;
                const sub = chip.querySelector('.hm-chip-sub');
                if (sub) sub.textContent = this.formatarSubtextoAlvo(alvo);
                chip.classList.toggle('away', !alvo.inRoom);
                chip.classList.toggle('paused', Boolean(alvo.paused));
                const seg = alvo.lastSpokeAt > 0 ? Math.floor((agora - alvo.lastSpokeAt) / 1000) : 0;
                chip.classList.toggle('silent', !alvo.paused && alvo.inRoom && seg >= lim);
            });
        }

        atualizarHUDShield() {
            const bar = this.$('hm-shield-bar');
            const txt = this.$('hm-shield-txt');
            const quota = this.$('hm-shield-quota');
            const fill = this.$('hm-shield-fill');
            if (!bar || !txt || !quota) return;

            const agora = Date.now();
            const q = this.shield.getQuotaState(agora);
            const pct = Math.min(100, Math.round((q.naCurta / Math.max(1, q.maxCurta)) * 100));

            bar.classList.remove('warn', 'danger', 'hop');
            quota.textContent = `${q.naCurta}/${q.maxCurta} (${q.scale.toFixed(1)}x)`;
            if (fill) fill.style.width = `${pct}%`;

            if (this.hopper.ativo) {
                const faltaFala = this.hopper.tempoRestanteFalaMs();
                if (this.shield.isMuted(agora)) {
                    bar.classList.add('danger');
                    txt.textContent = `Pulando (${this.hopper.ciclosFeitos}x) | Mute ${Math.ceil(this.shield.getRemainingMuteMs(agora) / 1000)}s`;
                } else {
                    bar.classList.add('hop');
                    const falaTxt = faltaFala > 0 ? `${(faltaFala / 1000).toFixed(1)}s` : 'Pronta';
                    txt.textContent = `Pulos:${this.hopper.ciclosFeitos} Falas:${this.hopper.falasFeitas} | ${falaTxt}`;
                }
                this.atualizarContador();
                return;
            }

            if (this.shield.isMuted(agora)) {
                bar.classList.add('danger');
                txt.textContent = `Cooldown servidor: ${Math.ceil(this.shield.getRemainingMuteMs(agora) / 1000)}s`;
                this.atualizarContador();
                return;
            }

            const espera = this.shield.getWaitMs(agora);
            if (espera > 0) {
                bar.classList.add('warn');
                const seg = (espera / 1000).toFixed(1);
                txt.textContent = this.mimic.filaInteligente.length > 0 ? `Segurando rajada (${seg}s)` : `Resfriando (${seg}s)`;
            } else if (this.disparador.ativo) {
                const cfg = this.configStore.cfg;
                txt.textContent = `Disparador ATIVO (${this.disparador.enviadasNaSessao}${cfg.dispLoop ? ' inf' : '/' + cfg.dispQtd})`;
            } else if (this.targets.sentinelaFake && agora < this.targets.sentinelaFake.ate) {
                txt.textContent = `Sentinela Anti-Fake (${Math.ceil((this.targets.sentinelaFake.ate - agora) / 1000)}s)`;
            } else {
                txt.textContent = 'Anti-Mute & Anti-Rep 3x: Livre';
            }
            this.atualizarContador();
        }

        renderizarRadar() {
            const container = this.$('hm-radar-list');
            if (!container) return;
            container.innerHTML = '';

            const entradas = [...this.targets.radarFalantes.entries()].reverse();
            if (entradas.length === 0) {
                const vazio = document.createElement('div');
                vazio.style.cssText = 'color:#72767d; font-size:10.5px; text-align:center; padding:6px 0;';
                vazio.textContent = 'Aguardando falas no quarto...';
                container.appendChild(vazio);
                return;
            }

            entradas.forEach(([idx, info]) => {
                const alvo = this.targets.encontrarAlvoParaUsuario(idx, info.userId, info.name);
                const amigo = this.configStore.estaNaWhitelist(info.name);

                const item = document.createElement('div');
                item.className = `hm-radar-item ${alvo ? 'travado' : (amigo ? 'amigo' : '')}`;

                const main = document.createElement('div');
                main.className = 'hm-radar-main';
                const top = document.createElement('div');
                top.className = 'hm-radar-top';

                const nick = document.createElement('span');
                nick.className = 'hm-radar-nick';
                nick.textContent = `${alvo ? '[ALVO] ' : (amigo ? '[AMIGO] ' : '')}${info.name}`;

                const badges = document.createElement('div');
                badges.style.cssText = 'display:flex; gap:3px; flex-shrink:0;';
                const bBubble = document.createElement('span');
                bBubble.className = 'hm-badge';
                bBubble.textContent = `B${info.bubble}`;
                const bIdx = document.createElement('span');
                bIdx.className = 'hm-badge';
                bIdx.textContent = `#${idx}`;
                badges.appendChild(bBubble);
                badges.appendChild(bIdx);

                top.appendChild(nick);
                top.appendChild(badges);

                const txt = document.createElement('div');
                txt.className = 'hm-radar-text';
                txt.textContent = `${info.isShout ? '[GRITO] ' : ''}${info.texto}`;
                txt.title = info.texto;

                main.appendChild(top);
                main.appendChild(txt);
                main.onclick = () => {
                    if (amigo) return this.atualizarStatus(`${info.name} esta nos Amigos.`, '#38bdf8');
                    if (alvo) {
                        this.targets.removerAlvoPorKey(alvo.key);
                        this.atualizarStatus(`Alvo ${info.name} removido.`, '#949ba4');
                    } else {
                        const u = this.targets.usuariosPorIndex.get(idx);
                        const novo = this.targets.adicionarOuAtualizarAlvo({
                            roomIndex: idx,
                            userId: info.userId,
                            nick: info.name,
                            figure: u?.figure || '',
                            gender: u?.gender || 'M',
                            bubble: info.bubble,
                            isPrimary: true,
                            motivo: 'Radar'
                        });
                        this.mimic.selecionandoAlvo = false;
                        if (novo) {
                            if (this.configStore.cfg.copiarVisual && novo.figure) {
                                this.mimic.enviarPacoteVisual(novo.figure, novo.gender, true);
                            }
                            this.atualizarStatus(`Travado em ${novo.nick} (B${info.bubble})`, '#23a55a');
                        }
                    }
                    this.atualizarUIEstado();
                    this.renderizarAlvosAtivos();
                    this.renderizarRadar();
                };

                const btnWhisp = document.createElement('button');
                btnWhisp.className = 'hm-mini-btn whisp';
                btnWhisp.textContent = 'W';
                btnWhisp.onclick = (e) => { e.stopPropagation(); this.selecionarNickParaSussurro(info.name, true); };

                const btnFriend = document.createElement('button');
                btnFriend.className = 'hm-mini-btn';
                btnFriend.style.background = amigo ? '#0284c7' : '#2b2d31';
                btnFriend.textContent = 'A';
                btnFriend.onclick = (e) => { e.stopPropagation(); this.toggleWhitelistNick(info.name); };

                item.appendChild(main);
                if (!info.name.startsWith('Boneco #')) item.appendChild(btnWhisp);
                item.appendChild(btnFriend);
                container.appendChild(item);
            });
        }

        renderizarHeadersInspector() {
            const grid = this.$('hm-headers-grid');
            const st = this.$('hm-headers-status');
            if (!grid || !st) return;

            st.textContent = `Headers (${this.headerManager.nitroDetectado ? 'Nitro OK' : 'Fallback'})`;
            grid.innerHTML = '';

            const keys = [
                'IN_ROOM_READY', 'IN_DESKTOP_VIEW', 'IN_USER_INFO', 'IN_USERS', 'IN_USER_CHANGE',
                'IN_USER_REMOVE', 'IN_TALK', 'IN_SHOUT', 'IN_WHISPER', 'IN_FLOOD_CONTROL',
                'OUT_TALK', 'OUT_SHOUT', 'OUT_WHISPER', 'OUT_ROOM_ENTER', 'OUT_DESKTOP_VIEW', 'OUT_USER_FIGURE'
            ];
            for (const k of keys) {
                const lbl = document.createElement('span');
                lbl.textContent = k;
                lbl.style.color = '#cbd5e1';

                const inp = document.createElement('input');
                inp.type = 'number';
                inp.className = 'hm-input';
                inp.style.padding = '2px 4px';
                inp.value = String(this.headerManager.headers[k]);
                inp.onchange = (e) => {
                    const v = parseInt(e.target.value, 10);
                    if (this.headerManager.setHeader(k, v, 'override')) {
                        this.configStore.cfg.headerOverrides[k] = v;
                        this.configStore.save(this.targets.alvosMap, true);
                        this.renderizarHeadersInspector();
                    }
                };

                const src = document.createElement('span');
                src.className = 'hm-badge';
                src.textContent = this.headerManager.sources[k] || 'def';
                src.style.textAlign = 'center';

                grid.appendChild(lbl);
                grid.appendChild(inp);
                grid.appendChild(src);
            }
        }

        renderizarLogs() {
            const box = this.$('hm-logs-box');
            if (!box) return;
            box.innerHTML = '';
            const entries = this.logger.getEntries(this.logFilter).slice(-80);
            if (entries.length === 0) {
                const empty = document.createElement('div');
                empty.style.color = '#64748b';
                empty.textContent = 'Nenhum evento registrado.';
                box.appendChild(empty);
                return;
            }
            for (const e of entries) {
                const line = document.createElement('div');
                line.className = `hm-log-line ${e.level || 'info'}`;
                line.textContent = `[${e.time}] [${e.category}] ${e.message}`;
                box.appendChild(line);
            }
            box.scrollTop = box.scrollHeight;
        }

        atualizarUIEstado() {
            const btn = this.$('hm-btn-alvo');
            const btnCaca = this.$('hm-btn-caca');
            const btnDisp = this.$('hm-btn-disp-toggle');
            const btnHop = this.$('hm-btn-hop-toggle');
            const ball = this.$('hm-ball');
            if (!btn || !ball || !btnCaca) return;

            const cfg = this.configStore.cfg;
            ball.classList.remove('hm-ativo', 'hm-selecionando', 'hm-caca', 'hm-disp', 'hm-hop');
            btn.className = 'hm-btn';
            btnCaca.className = cfg.autoCacaAtivo ? 'hm-btn hm-btn-purple' : 'hm-btn hm-btn-ghost';
            btnCaca.textContent = cfg.autoCacaAtivo ? 'Auto-Caca: ON' : 'Auto-Caca: OFF';

            if (btnDisp) {
                btnDisp.className = this.disparador.ativo ? 'hm-btn hm-btn-success' : 'hm-btn hm-btn-blue';
                btnDisp.textContent = this.disparador.ativo ? 'Disparando (F8)' : 'Disparar (F8)';
            }
            if (btnHop) {
                btnHop.className = this.hopper.ativo ? 'hm-btn hm-btn-success' : 'hm-btn hm-btn-amber';
                btnHop.textContent = this.hopper.ativo ? 'Pulando (F9)' : 'Iniciar Anti-Kick (F9)';
            }

            if (this.mimic.selecionandoAlvo) {
                btn.classList.add('hm-btn-warn');
                btn.textContent = 'Clique...';
                ball.classList.add('hm-selecionando');
            } else if (this.hopper.ativo) {
                ball.classList.add('hm-hop');
                btn.classList.add(this.targets.mimicAtivo && this.targets.alvosMap.size > 0 ? 'hm-btn-success' : 'hm-btn-primary');
                btn.textContent = this.targets.mimicAtivo && this.targets.alvosMap.size > 0 ? `Alvos (${this.targets.alvosMap.size})` : 'Travar';
            } else if (this.disparador.ativo) {
                ball.classList.add('hm-disp');
                btn.classList.add(this.targets.mimicAtivo && (this.targets.alvosMap.size > 0 || cfg.mimicGeral) ? 'hm-btn-success' : 'hm-btn-primary');
                btn.textContent = this.targets.mimicAtivo && this.targets.alvosMap.size > 0 ? `Alvos (${this.targets.alvosMap.size})` : 'Travar';
            } else if (this.targets.mimicAtivo && (this.targets.alvosMap.size > 0 || cfg.mimicGeral)) {
                btn.classList.add('hm-btn-success');
                btn.textContent = cfg.mimicGeral ? 'Geral ON' : `Alvos (${this.targets.alvosMap.size})`;
                ball.classList.add('hm-ativo');
            } else {
                btn.classList.add('hm-btn-primary');
                btn.textContent = 'Travar';
                if (cfg.autoCacaAtivo) ball.classList.add('hm-caca');
            }
        }

        atualizarIndicadorConexao(conectado) {
            const dot = this.$('hm-ws-dot');
            if (dot) {
                dot.classList.toggle('online', Boolean(conectado));
                dot.title = conectado ? 'WebSocket Conectado' : 'Aguardando conexao';
            }
        }

        atualizarStatus(texto, cor = '#949ba4') {
            const st = this.$('hm-status');
            if (st) {
                st.textContent = texto;
                st.style.color = cor;
            }
        }

        atualizarContador() {
            const el = this.$('hm-count');
            if (el) {
                el.textContent = `Cop:${this.mimic.totalCopiadas} Disp:${this.mimic.totalDisparadas} | ${this.shield.getMsgPerSecond()}/s RTT:${this.shield.rttMsAtual}ms`;
            }
        }
    }

    function bootstrapSuite() {
        if (window.__wsMimicSuiteV150) return null;
        window.__wsMimicSuiteV150 = true;

        const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
        const logger = new TelemetryLogger(250);
        const configStore = new ConfigStore();
        const headerManager = new NitroHeaderManager(logger);
        headerManager.applyOverrides(configStore.cfg.headerOverrides);

        const shield = new AdaptiveAntiMuteShield(configStore, logger);
        const antiRepeat = new AntiRepeatEngine(configStore);
        const targetManager = new TargetManager(configStore, logger);

        let ui = null;
        let wsHook = null;

        const onStatus = (msg, col) => ui?.atualizarStatus(msg, col);
        const onUIUpdate = () => {
            if (!ui || !ui.mounted) return;
            ui.atualizarUIEstado();
            ui.atualizarHUDShield();
        };

        const mimicEngine = new MimicEngine({
            configStore,
            headerManager,
            shield,
            antiRepeat,
            targetManager,
            logger,
            sendRaw: (buf) => (wsHook ? wsHook.sendRaw(buf) : false),
            onStatus,
            onUIUpdate
        });

        const disparador = new DisparadorEngine({
            configStore,
            targetManager,
            mimicEngine,
            logger,
            onStatus,
            onUIUpdate
        });

        const hopper = new HopperFSM({
            configStore,
            headerManager,
            shield,
            antiRepeat,
            targetManager,
            mimicEngine,
            disparador,
            logger,
            sendRaw: (buf) => (wsHook ? wsHook.sendRaw(buf) : false),
            canWrite: () => (wsHook ? wsHook.podeEscrever() : false),
            onStatus,
            onUIUpdate
        });

        shield.onMuteTriggered = () => {
            mimicEngine.limparTudo();
            ui?.atualizarHUDShield();
        };
        shield.onMuteEnded = () => {
            if (disparador.ativo) disparador.alimentarFila();
        };

        ui = new UIController({
            configStore,
            headerManager,
            shield,
            targetManager,
            mimicEngine,
            disparador,
            hopper,
            logger,
            getSocketConnected: () => Boolean(wsHook && wsHook.podeEscrever()),
            onRescanHeaders: () => headerManager.autoDetect(nativeFetch, { force: true, overrides: configStore.cfg.headerOverrides })
        });

        function shouldMountUI() {
            const host = (typeof location !== 'undefined' ? location.hostname : '').toLowerCase();
            if (host.includes('habblet') || host.includes('habbo') || host.includes('nitro') || host.includes('localhost')) {
                return true;
            }
            if (typeof document !== 'undefined') {
                if (document.querySelector('nitro-root, app-root, canvas.pixi-canvas, #nitro-client')) return true;
                const scripts = [...document.querySelectorAll('script[src]')].some(s => /nitro|habblet/i.test(s.src));
                if (scripts) return true;
            }
            return false;
        }

        function ensureMountedUI() {
            if (typeof document !== 'undefined' && document.body && !ui.mounted) {
                ui.mount();
            }
        }

        function handleOutgoingBytes(u8) {
            const events = parseOutgoingPackets(u8, headerManager.headers);
            for (const ev of events) {
                if (ev.type === 'room_enter') {
                    hopper.registrarQuartoCapturado(ev.roomId, ev.password);
                    const inpId = ui?.$('hm-hop-roomid');
                    const inpPass = ui?.$('hm-hop-pass');
                    if (!hopper.ativo && inpId) inpId.value = String(ev.roomId);
                    if (!hopper.ativo && inpPass) inpPass.value = ev.password;
                } else if (ev.type === 'chat_out') {
                    shield.registrarChatManual();
                    const bodyMsg = ev.isWhisper ? ev.text.replace(/^\S+\s+/, '').trim() : ev.text;
                    if (bodyMsg) antiRepeat.registrarNoHistorico(bodyMsg);
                    if (!ev.isWhisper) targetManager.registrarFalaManual(ev.text);
                    ui?.atualizarHUDShield();
                } else if (ev.type === 'click' && mimicEngine.selecionandoAlvo) {
                    const u = targetManager.usuariosPorId.get(ev.id) || targetManager.usuariosPorIndex.get(ev.id);
                    if (u && (u.roomIndex === targetManager.meuRoomIndex || (targetManager.meuUserId && u.id === targetManager.meuUserId))) {
                        onStatus('Voce clicou no seu proprio boneco.', '#f0b232');
                    } else if (u) {
                        const alvo = targetManager.adicionarOuAtualizarAlvo({
                            roomIndex: u.roomIndex,
                            userId: u.id,
                            nick: u.name,
                            figure: u.figure,
                            gender: u.gender,
                            isPrimary: true,
                            motivo: 'Clique'
                        });
                        mimicEngine.selecionandoAlvo = false;
                        if (alvo) {
                            if (configStore.cfg.copiarVisual && alvo.figure) {
                                mimicEngine.enviarPacoteVisual(alvo.figure, alvo.gender, true);
                            }
                            onStatus(`Travado em ${alvo.nick} (ID + Nick)`, '#23a55a');
                        }
                    } else {
                        targetManager.adicionarOuAtualizarAlvo({
                            roomIndex: ev.id < 5000 ? ev.id : null,
                            userId: ev.id >= 5000 ? ev.id : null,
                            isPrimary: true,
                            motivo: 'Clique'
                        });
                        mimicEngine.selecionandoAlvo = false;
                        onStatus(`Alvo travado pelo clique (ID: ${ev.id})`, '#23a55a');
                    }
                    ui?.atualizarUIEstado();
                    ui?.renderizarAlvosAtivos();
                    ui?.renderizarRadar();
                }
            }
        }

        function handleIncomingPacket(headerId, bodyView) {
            const h = headerManager.headers;
            try {
                if (headerId === h.IN_DESKTOP_VIEW) {
                    hopper.estaEmQuarto = false;
                    shield.onRoomExit();
                    mimicEngine.onRoomExit();
                    if (hopper.ativo) hopper.onConfirmouSaida();
                    return;
                }

                if (headerId === h.IN_ROOM_READY) {
                    hopper.estaEmQuarto = true;
                    try {
                        const { roomId } = parseRoomReady(bodyView);
                        if (roomId > 0) hopper.registrarQuartoCapturado(roomId, null);
                    } catch {}
                    targetManager.limparEstadoDoQuarto();
                    mimicEngine.onRoomExit();
                    shield.onRoomExit();
                    ui?.renderizarAlvosAtivos();
                    ui?.renderizarRadar();
                    ui?.renderizarUsuariosSalaDisparador();
                    ui?.atualizarUIEstado();
                    if (hopper.ativo) hopper.onRoomReady();
                    return;
                }

                if (headerId === h.IN_USER_INFO) {
                    const info = parseUserInfo(bodyView);
                    targetManager.meuUserId = info.id;
                    targetManager.meuUsername = info.name;
                    logger.log('proto', `Usuario logado: ${info.name} (#${info.id})`);
                    return;
                }

                if (headerId === h.IN_FLOOD_CONTROL) {
                    const seg = parseFloodControl(bodyView);
                    if (seg > 0) shield.ativarPausaMute(seg, 'FloodControl do servidor');
                    return;
                }

                if (headerId === h.IN_KICK || headerId === h.IN_CANT_CONNECT || (headerId === h.IN_GENERIC_ERROR && hopper.estado === 'entrando')) {
                    if (hopper.ativo) {
                        hopper.onRoomError(`Pacote ${headerId}`);
                    }
                    return;
                }

                if (headerId === h.IN_USERS) {
                    const { players, partialError } = parseUsersPacket(bodyView);
                    if (partialError) {
                        logger.log('proto', `IN_USERS parcial (${players.length} lidos): ${partialError}`, 'warn');
                    }
                    const { meuAvatarEntrouAgora, salaJaCarregada, eventos } = targetManager.onUsersBatch(players);
                    if (meuAvatarEntrouAgora && targetManager.meuVisualOriginal?.figure && !mimicEngine.ultimoVisualAplicado) {
                        const g = (targetManager.meuVisualOriginal.gender || 'M').toUpperCase() === 'F' ? 'F' : 'M';
                        mimicEngine.ultimoVisualAplicado = `${g}:${targetManager.meuVisualOriginal.figure.trim()}`;
                    }

                    for (const ev of eventos) {
                        if (ev.type === 'reacquired') {
                            if (configStore.cfg.copiarVisual && ev.alvo.figure) {
                                mimicEngine.enviarPacoteVisual(ev.alvo.figure, ev.alvo.gender, true);
                            }
                            onStatus(`${ev.alvo.nick} no quarto — retravado (#${ev.alvo.roomIndex})`, '#23a55a');
                        } else if (ev.type === 'fake_visual') {
                            onStatus(`Fake detectado pelo visual: ${ev.alvo.nick}`, '#f97316');
                        }
                    }

                    ui?.renderizarAlvosAtivos();
                    ui?.renderizarRadar();
                    ui?.renderizarUsuariosSalaDisparador();
                    ui?.atualizarUIEstado();

                    if (hopper.ativo && !hopper.jaProcessouEntrada) {
                        if (meuAvatarEntrouAgora) {
                            hopper.onAvatarNoQuarto();
                        } else if (!targetManager.meuUserId && !targetManager.meuUsername && !salaJaCarregada) {
                            setTimeout(() => {
                                if (hopper.ativo && !hopper.jaProcessouEntrada) hopper.onAvatarNoQuarto();
                            }, 30);
                        }
                    }
                    return;
                }

                if (headerId === h.IN_USER_CHANGE) {
                    const ch = parseUserChange(bodyView);
                    if (targetManager.meuRoomIndex !== null && ch.roomIndex === targetManager.meuRoomIndex && ch.figure) {
                        const g = (ch.gender || 'M').toUpperCase() === 'F' ? 'F' : 'M';
                        mimicEngine.ultimoVisualAplicado = `${g}:${ch.figure.trim()}`;
                        if (!targetManager.meuVisualOriginal) {
                            targetManager.meuVisualOriginal = { figure: ch.figure, gender: g };
                        }
                    }
                    const alvoAtualizado = targetManager.onUserChange(ch);
                    if (alvoAtualizado) {
                        if (configStore.cfg.copiarVisual && targetManager.mimicAtivo && !alvoAtualizado.paused && alvoAtualizado.figure) {
                            mimicEngine.enviarPacoteVisual(alvoAtualizado.figure, alvoAtualizado.gender, false);
                        }
                        ui?.renderizarAlvosAtivos();
                    }
                    return;
                }

                if (headerId === h.IN_USER_REMOVE) {
                    const idx = parseUserRemove(bodyView);
                    if (idx !== null) {
                        const alvo = targetManager.onUserRemove(idx);
                        if (alvo) {
                            onStatus(
                                configStore.cfg.antiFake
                                    ? `${alvo.nick} saiu — vigiando volta/fake (45s)`
                                    : `${alvo.nick} saiu — aguardando voltar`,
                                '#f0b232'
                            );
                            ui?.renderizarAlvosAtivos();
                        }
                        ui?.renderizarUsuariosSalaDisparador();
                    }
                    return;
                }

                if (headerId === h.IN_TALK || headerId === h.IN_SHOUT || headerId === h.IN_WHISPER) {
                    const chat = parseChatPacket(bodyView);
                    if (!chat) return;
                    mimicEngine.processarFalaRecebida(
                        chat.userIndex,
                        chat.text,
                        chat.bubbleStyle,
                        headerId === h.IN_SHOUT,
                        headerId === h.IN_WHISPER
                    );
                }
            } catch (err) {
                logger.log('err', `Erro parser H=${headerId}: ${err.message}`, 'err');
            }
        }

        wsHook = installWebSocketHook({
            configStore,
            headerManager,
            logger,
            onOutgoingBytes: handleOutgoingBytes,
            onPacket: handleIncomingPacket,
            onSocketOpen: () => {
                ensureMountedUI();
                ui?.atualizarIndicadorConexao(true);
                headerManager.autoDetect(nativeFetch, { overrides: configStore.cfg.headerOverrides });
            },
            onSocketClose: () => {
                ui?.atualizarIndicadorConexao(false);
                if (hopper.ativo) hopper.parar(false, 'WebSocket desconectado.');
            }
        });

        if (typeof window !== 'undefined') {
            window.addEventListener('keydown', (e) => {
                if (e.altKey && e.shiftKey && e.key.toUpperCase() === 'M') {
                    e.preventDefault();
                    if (!ui.mounted) ui.mount();
                    else ui.alternarMenu();
                    return;
                }
                if (!ui.mounted) return;
                if (e.shiftKey && e.key === 'Escape') {
                    e.preventDefault();
                    ui.stopAll();
                } else if (e.key === 'Escape' && mimicEngine.selecionandoAlvo) {
                    e.preventDefault();
                    mimicEngine.selecionandoAlvo = false;
                    onStatus('Selecao cancelada (Esc).', '#949ba4');
                    ui.atualizarUIEstado();
                } else if (e.key === 'F2') {
                    e.preventDefault();
                    ui.alternarMenu();
                } else if (e.key === 'F4') {
                    e.preventDefault();
                    if (targetManager.alvosMap.size > 0 || configStore.cfg.mimicGeral || configStore.cfg.autoCacaAtivo) {
                        targetManager.mimicAtivo = !targetManager.mimicAtivo;
                        if (!targetManager.mimicAtivo) mimicEngine.limparFilaPorOrigem('mimic');
                        ui.atualizarUIEstado();
                        ui.atualizarHUDShield();
                        onStatus(
                            targetManager.mimicAtivo ? 'Mimic retomado (F4)' : 'Mimic pausado (F4)',
                            targetManager.mimicAtivo ? '#23a55a' : '#f0b232'
                        );
                    }
                } else if (e.key === 'F8') {
                    e.preventDefault();
                    if (disparador.ativo) disparador.parar();
                    else disparador.iniciar();
                } else if (e.key === 'F9') {
                    e.preventDefault();
                    if (hopper.ativo) hopper.parar();
                    else hopper.iniciar();
                }
            });

            const tryAutoMount = () => {
                if (ui.mounted) return true;
                if (shouldMountUI()) {
                    ui.mount();
                    return true;
                }
                return false;
            };

            window.addEventListener('DOMContentLoaded', tryAutoMount);
            window.addEventListener('load', tryAutoMount);
            const initTimer = setInterval(() => {
                if (tryAutoMount()) clearInterval(initTimer);
            }, 400);
            setTimeout(() => clearInterval(initTimer), 15000);
        }

        return { configStore, headerManager, shield, antiRepeat, targetManager, mimicEngine, disparador, hopper, logger, ui };
    }

    bootstrapSuite();
})();
