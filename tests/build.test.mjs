import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildBundle } from '../scripts/build.mjs';
import { DEFAULT_HEADERS } from '../src/constants.js';
import { ByteReader, PacketWriter } from '../src/protocol/codec.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('tampermonkey.user.js executa em sandbox VM e imita fala recebida via WebSocket', async () => {
    const info = buildBundle();
    assert.ok(info.bytes > 10000);
    const code = fs.readFileSync(path.join(ROOT, 'tampermonkey.user.js'), 'utf8');

    const sentFrames = [];
    const listeners = new Map();

    class MockWebSocket {
        static CONNECTING = 0;
        static OPEN = 1;
        static CLOSING = 2;
        static CLOSED = 3;

        constructor(url) {
            this.url = url;
            this.readyState = 1;
            this.bufferedAmount = 0;
            this._listeners = {};
            MockWebSocket.lastInstance = this;
        }
        addEventListener(ev, fn) {
            if (!this._listeners[ev]) this._listeners[ev] = [];
            this._listeners[ev].push(fn);
        }
        emit(ev, payload) {
            (this._listeners[ev] || []).forEach(fn => fn(payload));
        }
        send(data) {
            sentFrames.push(new Uint8Array(data));
        }
    }

    const storageMap = new Map();
    const elements = new Map();
    const makeEl = (tag) => ({
        tagName: tag.toUpperCase(),
        id: '',
        className: '',
        style: {},
        dataset: {},
        children: [],
        _text: '',
        set innerHTML(html) {
            if (!html) { this.children = []; return; }
            for (const m of String(html).matchAll(/id="([^"]+)"/g)) {
                const child = makeEl('div');
                child.id = m[1];
                elements.set(child.id, child);
            }
        },
        set textContent(v) { this._text = v; },
        get textContent() { return this._text; },
        appendChild(c) {
            this.children.push(c);
            if (c.id) elements.set(c.id, c);
            return c;
        },
        addEventListener() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
        getBoundingClientRect() { return { left: 10, top: 10, width: 350, height: 400 }; },
        classList: {
            add() {},
            remove() {},
            toggle() {}
        }
    });

    const doc = {
        hidden: false,
        body: makeEl('body'),
        head: makeEl('head'),
        documentElement: makeEl('html'),
        createElement: (tag) => makeEl(tag),
        getElementById: (id) => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };

    const win = {
        WebSocket: MockWebSocket,
        location: { hostname: 'game.habblet.city', origin: 'https://game.habblet.city' },
        localStorage: {
            getItem: (k) => storageMap.get(k) || null,
            setItem: (k, v) => storageMap.set(k, String(v))
        },
        document: doc,
        performance: { now: () => Date.now(), getEntriesByType: () => [] },
        innerWidth: 1280,
        innerHeight: 720,
        addEventListener: (ev, fn) => {
            if (!listeners.has(ev)) listeners.set(ev, []);
            listeners.get(ev).push(fn);
        },
        removeEventListener: () => {}
    };
    win.window = win;

    const sandbox = {
        window: win,
        document: doc,
        location: win.location,
        localStorage: win.localStorage,
        performance: win.performance,
        TextDecoder,
        TextEncoder,
        DataView,
        Uint8Array,
        ArrayBuffer,
        Blob: undefined,
        setTimeout,
        clearTimeout,
        setInterval: () => 1,
        clearInterval: () => {},
        console,
        prompt: () => 'pack1',
        navigator: { clipboard: { writeText: async () => {} } }
    };

    vm.runInNewContext(code, sandbox);
    assert.equal(win.__wsMimicSuiteV150, true);
    (listeners.get('DOMContentLoaded') || []).forEach(fn => fn());

    const ws = new win.WebSocket('wss://ws.habblet.city/game');
    ws.emit('open', {});

    // 1. IN_USER_INFO (meu usuario)
    const pInfo = new PacketWriter().writeInt(999).writeString('MeuNick').toArrayBuffer(DEFAULT_HEADERS.IN_USER_INFO);
    ws.emit('message', { data: pInfo });

    // 2. IN_ROOM_READY
    const pReady = new PacketWriter().writeString('model_a').writeInt(777).toArrayBuffer(DEFAULT_HEADERS.IN_ROOM_READY);
    ws.emit('message', { data: pReady });

    // 3. IN_USERS com alvo "Inimigo"
    const pUsers = new PacketWriter()
        .writeInt(2)
        .writeInt(999).writeString('MeuNick').writeString('').writeString('hr-1').writeInt(1)
        .writeInt(0).writeInt(0).writeString('0').writeInt(0).writeInt(1)
        .writeString('M').writeInt(0).writeInt(0).writeString('').writeString('').writeInt(0).writeBool(false)
        .writeInt(555).writeString('Inimigo').writeString('').writeString('hr-2').writeInt(2)
        .writeInt(1).writeInt(1).writeString('0').writeInt(0).writeInt(1)
        .writeString('M').writeInt(0).writeInt(0).writeString('').writeString('').writeInt(0).writeBool(false)
        .toArrayBuffer(DEFAULT_HEADERS.IN_USERS);
    ws.emit('message', { data: pUsers });

    // 4. Simula usuario travando alvo via clique (OUT_CLICK_1 + selecionandoAlvo nao esta exposto, entao envia fala com CAPS para Auto-Caca ou trava via click)
    // Como Auto-Caca pode ser ativado por config salva ou verificamos click via UI:
    // Vamos simular clique no botao Travar e um pacote de fala de Inimigo!
    const btnAlvo = doc.getElementById('hm-btn-alvo');
    assert.ok(btnAlvo, 'Interface montada em game.habblet.city');
    btnAlvo.onclick();

    const pTalk = new PacketWriter()
        .writeInt(2) // roomIndex do Inimigo
        .writeString('ola mundo teste')
        .writeInt(0)
        .writeInt(15)
        .toArrayBuffer(DEFAULT_HEADERS.IN_TALK);
    ws.emit('message', { data: pTalk });

    // Aguarda envio assincrono (delay padrao 80ms + jitter max 35ms)
    await new Promise(r => setTimeout(r, 200));

    assert.equal(sentFrames.length, 1, 'Deve enviar 1 pacote OUT_TALK imitando o alvo');
    const outView = new DataView(sentFrames[0].buffer);
    assert.equal(outView.getInt16(4, false), DEFAULT_HEADERS.OUT_TALK);
    const outReader = new ByteReader(sentFrames[0].subarray(6));
    const saida = outReader.readString();
    const balao = outReader.readInt();
    assert.equal(saida.toLowerCase(), 'ola mundo teste');
    assert.equal(balao, 15);
});

test('tampermonkey.user.js executa Disparador e Entra/Sai no bundle final', async () => {
    const code = fs.readFileSync(path.join(ROOT, 'tampermonkey.user.js'), 'utf8');
    const sentFrames = [];
    const listeners = new Map();

    class MockWebSocket {
        static OPEN = 1;
        constructor(url) {
            this.url = url;
            this.readyState = 1;
            this.bufferedAmount = 0;
            this._listeners = {};
        }
        addEventListener(ev, fn) {
            if (!this._listeners[ev]) this._listeners[ev] = [];
            this._listeners[ev].push(fn);
        }
        emit(ev, payload) {
            (this._listeners[ev] || []).forEach(fn => fn(payload));
        }
        send(data) {
            sentFrames.push(new Uint8Array(data));
        }
    }

    const storageMap = new Map();
    const elements = new Map();
    const makeEl = (tag) => ({
        tagName: tag.toUpperCase(),
        id: '',
        className: '',
        style: {},
        dataset: {},
        children: [],
        value: '',
        checked: false,
        set innerHTML(html) {
            if (!html) { this.children = []; return; }
            for (const m of String(html).matchAll(/id="([^"]+)"/g)) {
                const child = makeEl('div');
                child.id = m[1];
                elements.set(child.id, child);
            }
        },
        appendChild(c) {
            this.children.push(c);
            if (c.id) elements.set(c.id, c);
            return c;
        },
        addEventListener() {},
        querySelector() { return null; },
        querySelectorAll() { return []; },
        getBoundingClientRect() { return { left: 10, top: 10, width: 350, height: 400 }; },
        classList: { add() {}, remove() {}, toggle() {} }
    });

    const doc = {
        hidden: false,
        body: makeEl('body'),
        head: makeEl('head'),
        documentElement: makeEl('html'),
        createElement: (tag) => makeEl(tag),
        getElementById: (id) => elements.get(id) || null,
        querySelector: () => null,
        querySelectorAll: () => []
    };

    const win = {
        WebSocket: MockWebSocket,
        location: { hostname: 'game.habblet.city', origin: 'https://game.habblet.city' },
        localStorage: {
            getItem: (k) => storageMap.get(k) || null,
            setItem: (k, v) => storageMap.set(k, String(v))
        },
        document: doc,
        performance: { now: () => Date.now(), getEntriesByType: () => [] },
        innerWidth: 1280,
        innerHeight: 720,
        addEventListener: (ev, fn) => {
            if (!listeners.has(ev)) listeners.set(ev, []);
            listeners.get(ev).push(fn);
        },
        removeEventListener: () => {}
    };
    win.window = win;

    const sandbox = {
        window: win,
        document: doc,
        location: win.location,
        localStorage: win.localStorage,
        performance: win.performance,
        TextDecoder, TextEncoder, DataView, Uint8Array, ArrayBuffer,
        Blob: undefined, setTimeout, clearTimeout,
        setInterval: () => 1, clearInterval: () => {},
        console, prompt: () => 'p', navigator: { clipboard: { writeText: async () => {} } }
    };

    vm.runInNewContext(code, sandbox);
    (listeners.get('DOMContentLoaded') || []).forEach(fn => fn());

    const ws = new win.WebSocket('wss://ws.habblet.city/game');
    ws.emit('open', {});
    ws.emit('message', { data: new PacketWriter().writeInt(10).writeString('Eu').toArrayBuffer(DEFAULT_HEADERS.IN_USER_INFO) });
    ws.emit('message', { data: new PacketWriter().writeString('m').writeInt(888).toArrayBuffer(DEFAULT_HEADERS.IN_ROOM_READY) });

    // Testa Disparador via UI
    const dispMsgs = doc.getElementById('hm-disp-msgs');
    dispMsgs.oninput({ target: { value: 'salve disparo' } });
    doc.getElementById('hm-disp-loop').onchange({ target: { checked: false } });
    doc.getElementById('hm-disp-qtd').oninput({ target: { value: '1' } });
    doc.getElementById('hm-btn-disp-toggle').onclick();

    await new Promise(r => setTimeout(r, 120));
    assert.ok(sentFrames.some(f => new DataView(f.buffer).getInt16(4, false) === DEFAULT_HEADERS.OUT_TALK), 'Disparador enviou OUT_TALK');

    // Testa Hopper (Entra/Sai) via UI
    sentFrames.length = 0;
    doc.getElementById('hm-hop-falar').onchange({ target: { checked: false } });
    doc.getElementById('hm-hop-loop').onchange({ target: { checked: false } });
    doc.getElementById('hm-hop-qtd').oninput({ target: { value: '1' } });
    doc.getElementById('hm-btn-hop-toggle').onclick();

    assert.ok(sentFrames.some(f => new DataView(f.buffer).getInt16(4, false) === DEFAULT_HEADERS.OUT_DESKTOP_VIEW), 'Hopper enviou saida');
    ws.emit('message', { data: new PacketWriter().toArrayBuffer(DEFAULT_HEADERS.IN_DESKTOP_VIEW) });
    await new Promise(r => setTimeout(r, 100));
    assert.ok(sentFrames.some(f => new DataView(f.buffer).getInt16(4, false) === DEFAULT_HEADERS.OUT_ROOM_ENTER), 'Hopper enviou reentrada');
    doc.getElementById('hm-btn-hop-stop').onclick();
});
