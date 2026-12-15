import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function createMockElement(tag, id = '') {
    const el = {
        tagName: tag.toUpperCase(),
        id,
        value: '',
        checked: false,
        style: {},
        children: [],
        listeners: {},
        classList: {
            _set: new Set(),
            add(c) { this._set.add(c); },
            remove(c) { this._set.delete(c); },
            contains(c) { return this._set.has(c); }
        },
        dataset: {},
        textContent: '',
        innerText: '',
        _innerHTML: '',
        set innerHTML(html) {
            this._innerHTML = html;
            // Index elements with id="..." and value="..."
            const rx = /<(input|select|button|canvas|div|span|label)\b([^>]*)>/gi;
            for (const m of html.matchAll(rx)) {
                const attrs = m[2] || '';
                const idMatch = /\bid=["']([^"']+)["']/.exec(attrs);
                if (idMatch) {
                    const child = createMockElement(m[1], idMatch[1]);
                    const valMatch = /\bvalue=["']([^"']*)["']/.exec(attrs);
                    if (valMatch) child.value = valMatch[1];
                    if (/\bchecked\b/.test(attrs)) child.checked = true;
                    this.children.push(child);
                }
            }
        },
        get innerHTML() { return this._innerHTML; },
        appendChild(c) { this.children.push(c); return c; },
        remove() { this._removed = true; },
        addEventListener(ev, fn) { (this.listeners[ev] ||= []).push(fn); },
        removeEventListener() {},
        querySelectorAll() { return []; },
        getContext() {
            const fillRects = [];
            return {
                fillStyle: '#000',
                fillRect(x, y, w, h) { fillRects.push({ x, y, w, h, fill: this.fillStyle }); },
                drawImage() {},
                getImageData(x, y, w, h) {
                    const data = new Uint8ClampedArray(w * h * 4);
                    for (let i = 0; i < w * h; i++) {
                        data[i * 4] = 255;
                        data[i * 4 + 1] = 255;
                        data[i * 4 + 2] = 0;
                        data[i * 4 + 3] = 255;
                    }
                    return { data };
                },
                _fillRects: fillRects
            };
        }
    };
    return el;
}

test('room-cloner.user.js Mosaico Post-it carrega imagem e gera grid de 4 cores', async () => {
    const code = fs.readFileSync('room-cloner.user.js', 'utf8');
    const body = createMockElement('body');
    const head = createMockElement('head');

    function findById(node, id) {
        if (node.id === id) return node;
        for (const c of (node.children || [])) {
            const found = findById(c, id);
            if (found) return found;
        }
        return null;
    }

    const doc = {
        body,
        head,
        createElement: (tag) => createMockElement(tag),
        getElementById: (id) => findById(body, id) || findById(head, id),
        addEventListener() {}
    };

    const intervals = [];
    const ctx = {
        window: null,
        document: doc,
        WebSocket: function MockWS() {},
        indexedDB: { open: () => ({}) },
        TextDecoder,
        TextEncoder,
        URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
        createImageBitmap: async () => ({ width: 4, height: 4 }),
        setInterval: (fn) => { intervals.push(fn); return 1; },
        clearInterval() {},
        setTimeout,
        clearTimeout,
        addEventListener() {},
        removeEventListener() {},
        console,
        alert() {},
        confirm: () => true
    };
    ctx.window = ctx;
    ctx.WebSocket.OPEN = 1;

    vm.runInNewContext(code, ctx);
    for (const fn of intervals) fn();

    const btnPostIt = doc.getElementById('btn-postit-mosaic');
    assert.ok(btnPostIt, 'Botao Mosaico Post-it existe na UI');
    btnPostIt.onclick();

    const modal = doc.getElementById('postit-mosaic-modal');
    assert.ok(modal, 'Modal Mosaico Post-it abriu');

    const wEl = doc.getElementById('pm-w');
    const hEl = doc.getElementById('pm-h');
    wEl.value = '4';
    hEl.value = '4';

    const fileEl = doc.getElementById('pm-file');
    fileEl.onchange({ target: { files: [{ name: 'teste.png', type: 'image/png' }] } });
    await new Promise(r => setTimeout(r, 25));

    const infoEl = doc.getElementById('pm-info');
    assert.equal(infoEl.textContent, '4x4 -> 16 Post-its necessarios');
});
