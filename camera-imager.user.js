// ==UserScript==
// @name         Habblet Injetor de Fotos
// @namespace    https://github.com/xitinhodev/habblet-scripts
// @version      1.0.0
// @description  Injeta imagens personalizadas, pixel art e thumbnails na camera do Habblet (Nitro)
// @author       xitinhodev
// @match        https://*.habblet.city/*
// @match        https://habblet.city/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const HEADERS = {
        IN_ROOM_READY: 2031,
        IN_THUMBNAIL_UPDATE_RESULT: 1927,
        IN_CAMERA_PUBLISH_STATUS: 2057,
        IN_CAMERA_PURCHASE_OK: 2783,
        IN_THUMBNAIL_STATUS: 3595,
        IN_CAMERA_STORAGE_URL: 3696,
        IN_INIT_CAMERA: 3878,

        OUT_REQUEST_CAMERA_CONFIG: 796,
        OUT_RENDER_ROOM_THUMBNAIL: 1982,
        OUT_PUBLISH_PHOTO: 2068,
        OUT_PURCHASE_PHOTO: 2408,
        OUT_RENDER_ROOM: 3226
    };

    const INTERESTING_IN = new Set([
        HEADERS.IN_ROOM_READY,
        HEADERS.IN_THUMBNAIL_UPDATE_RESULT,
        HEADERS.IN_CAMERA_PUBLISH_STATUS,
        HEADERS.IN_CAMERA_PURCHASE_OK,
        HEADERS.IN_THUMBNAIL_STATUS,
        HEADERS.IN_CAMERA_STORAGE_URL,
        HEADERS.IN_INIT_CAMERA
    ]);

    const textDecoder = new TextDecoder('utf-8');
    const textEncoder = new TextEncoder();

    function rot13(str) {
        const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
        const shifted = 'NOPQRSTUVWXYZABCDEFGHIJKLMnopqrstuvwxyzabcdefghijklm';
        let out = '';
        for (let i = 0; i < str.length; i++) {
            const ch = str[i];
            const idx = alpha.indexOf(ch);
            out += idx !== -1 ? shifted[idx] : ch;
        }
        return out;
    }

    function toUint8Array(data) {
        if (data instanceof Uint8Array) return data;
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        return null;
    }

    class ByteReader {
        constructor(bytes) {
            this.bytes = bytes;
            this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
            this.pos = 0;
        }
        remaining() { return this.bytes.byteLength - this.pos; }
        readByte() { return this.bytes[this.pos++]; }
        readBool() { return this.readByte() === 1; }
        readInt() {
            const v = this.view.getInt32(this.pos, false);
            this.pos += 4;
            return v;
        }
        readString() {
            if (this.remaining() < 2) return '';
            const len = this.view.getUint16(this.pos, false);
            this.pos += 2;
            if (len === 0 || this.remaining() < len) return '';
            const s = textDecoder.decode(this.bytes.subarray(this.pos, this.pos + len));
            this.pos += len;
            return s;
        }
    }

    class PacketWriter {
        constructor(cap = 4096) {
            this.buf = new Uint8Array(cap);
            this.view = new DataView(this.buf.buffer);
            this.pos = 6;
        }
        _ensure(extra) {
            const need = this.pos + extra;
            if (need <= this.buf.byteLength) return;
            let nextCap = this.buf.byteLength * 2;
            while (nextCap < need) nextCap *= 2;
            const next = new Uint8Array(nextCap);
            next.set(this.buf.subarray(0, this.pos), 0);
            this.buf = next;
            this.view = new DataView(this.buf.buffer);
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
        writeBytes(u8) {
            this._ensure(u8.byteLength);
            this.buf.set(u8, this.pos);
            this.pos += u8.byteLength;
            return this;
        }
        toArrayBuffer(headerId) {
            this.view.setInt32(0, this.pos - 4, false);
            this.view.setInt16(4, headerId | 0, false);
            return this.buf.slice(0, this.pos).buffer;
        }
    }

    class RxStream {
        constructor() {
            this.buf = new Uint8Array(65536);
            this.len = 0;
        }
        push(chunk) {
            if (!chunk || chunk.byteLength === 0) return;
            if (this.len + chunk.byteLength > this.buf.byteLength) {
                let cap = this.buf.byteLength * 2;
                while (cap < this.len + chunk.byteLength) cap *= 2;
                const next = new Uint8Array(cap);
                next.set(this.buf.subarray(0, this.len), 0);
                this.buf = next;
            }
            this.buf.set(chunk, this.len);
            this.len += chunk.byteLength;
        }
        drain(onPacket) {
            let off = 0;
            while (this.len - off >= 6) {
                const view = new DataView(this.buf.buffer, this.buf.byteOffset + off, this.len - off);
                const pktLen = view.getInt32(0, false);
                if (pktLen < 2 || pktLen > 4 * 1024 * 1024) {
                    this.len = 0;
                    return;
                }
                const total = 4 + pktLen;
                if (this.len - off < total) break;
                const headerId = view.getInt16(4, false);
                if (INTERESTING_IN.has(headerId)) {
                    const body = this.buf.subarray(off + 6, off + total);
                    onPacket(headerId, body);
                }
                off += total;
            }
            if (off > 0) {
                const rem = this.len - off;
                if (rem > 0) this.buf.copyWithin(0, off, this.len);
                this.len = rem;
            }
        }
        reset() { this.len = 0; }
    }

    const state = {
        ws: null,
        rawSend: null,
        interceptEnabled: false,
        loadedImage: null,
        mode: 'photo', // 'photo' (320x320) | 'thumb' (110x110)
        fit: 'cover',  // 'cover' | 'contain' | 'stretch'
        pixelated: false,
        bgColor: '#111827',
        brightness: 100,
        contrast: 100,
        saturate: 100,
        overlayText: '',
        overlayColor: '#ffffff',
        overlaySize: 22,
        lastPhotoUrl: '',
        panelOpen: false
    };

    const uiRefs = {
        root: null,
        panel: null,
        canvas: null,
        statusDot: null,
        wsLabel: null,
        sizeLabel: null,
        logBox: null,
        photoUrlLink: null
    };

    function addLog(msg, kind = 'info') {
        const box = uiRefs.logBox;
        if (!box) return;
        const line = document.createElement('div');
        const ts = new Date().toLocaleTimeString('pt-BR', { hour12: false });
        line.className = `hci-log-line hci-log-${kind}`;
        line.textContent = `[${ts}] ${msg}`;
        box.appendChild(line);
        while (box.childNodes.length > 60) box.removeChild(box.firstChild);
        box.scrollTop = box.scrollHeight;
    }

    function updateWsStatus() {
        const open = Boolean(state.ws && state.ws.readyState === window.WebSocket.OPEN);
        if (uiRefs.statusDot) {
            uiRefs.statusDot.style.background = open ? '#22c55e' : '#ef4444';
        }
        if (uiRefs.wsLabel) {
            uiRefs.wsLabel.textContent = open ? 'WS conectado' : 'Aguardando WS';
        }
    }

    function buildRenderPacket(headerId, dataUrl) {
        const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        const scrambled = rot13(b64);
        const payloadBytes = textEncoder.encode(scrambled);
        const w = new PacketWriter(16 + payloadBytes.byteLength);
        w.writeInt(payloadBytes.byteLength);
        w.writeBytes(payloadBytes);
        return w.toArrayBuffer(headerId);
    }

    function sendPacket(buf) {
        if (!state.ws || !state.rawSend || state.ws.readyState !== window.WebSocket.OPEN) {
            addLog('WebSocket desconectado. Entre no hotel/quarto primeiro.', 'err');
            return false;
        }
        state.rawSend(buf);
        return true;
    }

    function handleIncoming(headerId, body) {
        try {
            const r = new ByteReader(body);
            if (headerId === HEADERS.IN_CAMERA_STORAGE_URL) {
                const url = r.readString();
                const fullUrl = url.startsWith('http')
                    ? url
                    : `https://images.habblet.city/habblet-camera/photos/${url.replace(/^\/+/, '')}`;
                state.lastPhotoUrl = fullUrl;
                addLog(`Foto salva no servidor: ${fullUrl}`, 'ok');
                if (uiRefs.photoUrlLink) {
                    uiRefs.photoUrlLink.href = fullUrl;
                    uiRefs.photoUrlLink.textContent = fullUrl;
                    uiRefs.photoUrlLink.style.display = 'inline';
                }
            } else if (headerId === HEADERS.IN_CAMERA_PURCHASE_OK) {
                addLog('Quadro comprado com sucesso (CAMERA_PURCHASE_OK).', 'ok');
            } else if (headerId === HEADERS.IN_THUMBNAIL_UPDATE_RESULT) {
                const ok = r.remaining() > 0 ? r.readBool() : true;
                addLog(`Thumbnail do quarto atualizada (ok=${ok}).`, 'ok');
            } else if (headerId === HEADERS.IN_THUMBNAIL_STATUS) {
                addLog('Thumbnail status recebido.', 'info');
            } else if (headerId === HEADERS.IN_INIT_CAMERA) {
                addLog('Camera inicializada pelo servidor.', 'info');
            }
        } catch (err) {
            addLog(`Erro ao ler pacote ${headerId}: ${err.message}`, 'err');
        }
    }

    // Hook WebSocket before Nitro starts
    const NativeWS = window.WebSocket;
    const HookedWS = new Proxy(NativeWS, {
        construct(target, args, newTarget) {
            const ws = Reflect.construct(target, args, newTarget);
            const url = args[0] ? String(args[0]) : '';
            const rx = new RxStream();
            const originalSend = ws.send;
            let blobQueue = Promise.resolve();

            const bindWs = () => {
                if (state.ws !== ws) {
                    state.ws = ws;
                    state.rawSend = originalSend.bind(ws);
                    updateWsStatus();
                    addLog(`Socket vinculado: ${url || 'ws'}`, 'ok');
                }
            };

            ws.send = function (data) {
                const u8 = toUint8Array(data);
                if (u8 && u8.byteLength >= 6 && state.interceptEnabled && state.loadedImage && uiRefs.canvas) {
                    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
                    const headerId = view.getInt16(4, false);
                    if (headerId === HEADERS.OUT_RENDER_ROOM || headerId === HEADERS.OUT_RENDER_ROOM_THUMBNAIL) {
                        const targetDim = headerId === HEADERS.OUT_RENDER_ROOM_THUMBNAIL ? 110 : 320;
                        const dataUrl = exportCanvasDataUrl(targetDim);
                        const replaced = buildRenderPacket(headerId, dataUrl);
                        addLog(`Pacote ${headerId} interceptado e substituido (${replaced.byteLength} B).`, 'ok');
                        return originalSend.call(this, replaced);
                    }
                }
                return originalSend.apply(this, arguments);
            };

            ws.addEventListener('open', () => {
                if (url.includes('habblet') || url.includes('proxy') || url.includes('game')) bindWs();
            });

            ws.addEventListener('close', () => {
                rx.reset();
                if (state.ws === ws) {
                    state.ws = null;
                    state.rawSend = null;
                    updateWsStatus();
                    addLog('WebSocket fechado.', 'warn');
                }
            });

            const processBytes = (chunk) => {
                rx.push(chunk);
                rx.drain((headerId, body) => {
                    if (headerId === HEADERS.IN_ROOM_READY) bindWs();
                    handleIncoming(headerId, body);
                });
            };

            ws.addEventListener('message', (ev) => {
                const direct = toUint8Array(ev.data);
                if (direct) {
                    processBytes(direct);
                    return;
                }
                if (typeof Blob !== 'undefined' && ev.data instanceof Blob) {
                    blobQueue = blobQueue
                        .then(() => ev.data.arrayBuffer())
                        .then((ab) => processBytes(new Uint8Array(ab)))
                        .catch(() => {});
                }
            });

            return ws;
        }
    });

    try {
        window.WebSocket = HookedWS;
    } catch {}

    function renderCanvas(targetCanvas, dim) {
        if (!targetCanvas) return;
        targetCanvas.width = dim;
        targetCanvas.height = dim;
        const ctx = targetCanvas.getContext('2d');
        ctx.save();
        ctx.fillStyle = state.bgColor;
        ctx.fillRect(0, 0, dim, dim);
        ctx.imageSmoothingEnabled = !state.pixelated;
        ctx.filter = `brightness(${state.brightness}%) contrast(${state.contrast}%) saturate(${state.saturate}%)`;

        if (state.loadedImage) {
            const img = state.loadedImage;
            const iw = img.naturalWidth || img.width;
            const ih = img.naturalHeight || img.height;
            if (state.fit === 'stretch') {
                ctx.drawImage(img, 0, 0, dim, dim);
            } else {
                const scale = state.fit === 'cover'
                    ? Math.max(dim / iw, dim / ih)
                    : Math.min(dim / iw, dim / ih);
                const dw = iw * scale;
                const dh = ih * scale;
                const dx = (dim - dw) / 2;
                const dy = (dim - dh) / 2;
                ctx.drawImage(img, dx, dy, dw, dh);
            }
        } else {
            ctx.fillStyle = '#334155';
            ctx.font = 'bold 14px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('Arraste, cole (Ctrl+V) ou carregue uma imagem', dim / 2, dim / 2);
        }

        ctx.filter = 'none';
        if (state.overlayText.trim()) {
            ctx.font = `bold ${Math.round((state.overlaySize * dim) / 320)}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.lineWidth = Math.max(2, Math.round((4 * dim) / 320));
            ctx.strokeStyle = '#000000';
            ctx.fillStyle = state.overlayColor;
            const y = dim - Math.round((22 * dim) / 320);
            ctx.strokeText(state.overlayText, dim / 2, y);
            ctx.fillText(state.overlayText, dim / 2, y);
        }
        ctx.restore();
    }

    function refreshPreview() {
        const dim = state.mode === 'thumb' ? 110 : 320;
        renderCanvas(uiRefs.canvas, dim);
        if (uiRefs.sizeLabel && uiRefs.canvas) {
            const dataUrl = uiRefs.canvas.toDataURL('image/png');
            const kb = (dataUrl.length * 0.75 / 1024).toFixed(1);
            uiRefs.sizeLabel.textContent = `${dim}x${dim} PNG (~${kb} KB)`;
        }
    }

    function exportCanvasDataUrl(dim) {
        const tmp = document.createElement('canvas');
        renderCanvas(tmp, dim);
        return tmp.toDataURL('image/png');
    }

    function loadImageFile(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                state.loadedImage = img;
                refreshPreview();
                addLog(`Imagem carregada (${img.naturalWidth}x${img.naturalHeight}).`, 'ok');
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    }

    function loadImageUrl(url) {
        if (!url) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            state.loadedImage = img;
            refreshPreview();
            addLog(`Imagem carregada via URL (${img.naturalWidth}x${img.naturalHeight}).`, 'ok');
        };
        img.onerror = () => {
            addLog('Falha ao carregar URL (CORS bloqueado ou URL invalida). Baixe e suba o arquivo.', 'err');
        };
        img.src = url;
    }

    function mountUI() {
        if (document.getElementById('hci-root')) return;

        const style = document.createElement('style');
        style.textContent = `
            #hci-root { position: fixed; top: 14px; right: 14px; z-index: 999999; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #e2e8f0; }
            #hci-toggle { background: #0f172a; color: #38bdf8; border: 1px solid #334155; border-radius: 6px; padding: 6px 10px; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; box-shadow: 0 4px 14px rgba(0,0,0,.45); }
            #hci-dot { width: 8px; height: 8px; border-radius: 50%; background: #ef4444; display: inline-block; }
            #hci-panel { margin-top: 8px; width: 360px; background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 12px; box-shadow: 0 12px 30px rgba(0,0,0,.6); display: none; max-height: 88vh; overflow-y: auto; }
            #hci-panel.open { display: block; }
            .hci-hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; font-size: 13px; font-weight: 700; color: #f8fafc; cursor: move; }
            .hci-row { display: flex; gap: 6px; margin-bottom: 8px; align-items: center; }
            .hci-row label { font-size: 11px; color: #94a3b8; min-width: 74px; }
            .hci-btn { background: #1e293b; color: #e2e8f0; border: 1px solid #475569; border-radius: 4px; padding: 5px 8px; font-size: 11px; cursor: pointer; flex: 1; }
            .hci-btn:hover { background: #334155; }
            .hci-btn-primary { background: #0284c7; border-color: #0ea5e9; color: #fff; font-weight: 600; }
            .hci-btn-primary:hover { background: #0369a1; }
            .hci-btn-warn { background: #b45309; border-color: #d97706; color: #fff; }
            .hci-input, .hci-select { background: #020617; color: #e2e8f0; border: 1px solid #334155; border-radius: 4px; padding: 4px 6px; font-size: 11px; flex: 1; }
            #hci-canvas { width: 100%; max-width: 320px; height: auto; aspect-ratio: 1/1; border: 1px dashed #475569; border-radius: 4px; display: block; margin: 0 auto 6px; background: #111827; image-rendering: pixelated; }
            .hci-meta { font-size: 11px; color: #94a3b8; text-align: center; margin-bottom: 8px; }
            #hci-log { background: #020617; border: 1px solid #1e293b; border-radius: 4px; padding: 6px; height: 96px; overflow-y: auto; font-size: 10px; line-height: 1.4; }
            .hci-log-ok { color: #4ade80; }
            .hci-log-err { color: #f87171; }
            .hci-log-warn { color: #fbbf24; }
            .hci-log-info { color: #94a3b8; }
        `;
        document.head.appendChild(style);

        const root = document.createElement('div');
        root.id = 'hci-root';
        root.innerHTML = `
            <button id="hci-toggle" title="Atalho: F6">
                <span id="hci-dot"></span>
                <span>Injetor de Fotos [F6]</span>
            </button>
            <div id="hci-panel">
                <div class="hci-hdr" id="hci-drag">
                    <span>Habblet Injetor de Fotos</span>
                    <span id="hci-ws-label" style="font-size:10px;color:#94a3b8;">Aguardando WS</span>
                </div>
                <canvas id="hci-canvas" width="320" height="320"></canvas>
                <div class="hci-meta" id="hci-size-label">320x320 PNG</div>
                <div class="hci-row">
                    <input type="file" id="hci-file" accept="image/*" style="display:none">
                    <button class="hci-btn hci-btn-primary" id="hci-pick">Escolher Imagem</button>
                    <select class="hci-select" id="hci-mode">
                        <option value="photo">Foto (320x320)</option>
                        <option value="thumb">Thumb Quarto (110x110)</option>
                    </select>
                </div>
                <div class="hci-row">
                    <input class="hci-input" id="hci-url" placeholder="Ou cole URL de imagem + Enter">
                </div>
                <div class="hci-row">
                    <label>Ajuste</label>
                    <select class="hci-select" id="hci-fit">
                        <option value="cover">Cover (preencher)</option>
                        <option value="contain">Contain (inteira)</option>
                        <option value="stretch">Stretch (esticar)</option>
                    </select>
                    <input type="color" id="hci-bg" value="#111827" title="Cor de fundo" style="width:28px;height:24px;border:none;background:none;cursor:pointer;">
                    <label style="min-width:auto;display:flex;align-items:center;gap:4px;cursor:pointer;">
                        <input type="checkbox" id="hci-pixel"> Pixel
                    </label>
                </div>
                <div class="hci-row">
                    <label>Brilho/Contr</label>
                    <input type="range" id="hci-bright" min="30" max="200" value="100" style="flex:1">
                    <input type="range" id="hci-contrast" min="30" max="200" value="100" style="flex:1">
                </div>
                <div class="hci-row">
                    <label>Texto</label>
                    <input class="hci-input" id="hci-text" placeholder="Texto opcional na foto">
                    <input type="color" id="hci-text-color" value="#ffffff" style="width:28px;height:24px;border:none;background:none;cursor:pointer;">
                </div>
                <div class="hci-row">
                    <label style="min-width:auto;display:flex;align-items:center;gap:6px;cursor:pointer;color:#e2e8f0;font-size:11px;">
                        <input type="checkbox" id="hci-intercept"> Interceptar clique da camera do jogo
                    </label>
                </div>
                <div class="hci-row">
                    <button class="hci-btn hci-btn-primary" id="hci-send-photo">Enviar Foto (3226)</button>
                    <button class="hci-btn" id="hci-buy-photo">Comprar (2408)</button>
                    <button class="hci-btn hci-btn-warn" id="hci-send-thumb">Set Thumb (1982)</button>
                </div>
                <div style="margin-bottom:6px;font-size:10px;word-break:break-all;">
                    <a id="hci-photo-link" href="#" target="_blank" style="color:#38bdf8;display:none;"></a>
                </div>
                <div id="hci-log"></div>
            </div>
        `;
        document.body.appendChild(root);

        uiRefs.root = root;
        uiRefs.panel = document.getElementById('hci-panel');
        uiRefs.canvas = document.getElementById('hci-canvas');
        uiRefs.statusDot = document.getElementById('hci-dot');
        uiRefs.wsLabel = document.getElementById('hci-ws-label');
        uiRefs.sizeLabel = document.getElementById('hci-size-label');
        uiRefs.logBox = document.getElementById('hci-log');
        uiRefs.photoUrlLink = document.getElementById('hci-photo-link');

        const togglePanel = () => {
            state.panelOpen = !state.panelOpen;
            uiRefs.panel.classList.toggle('open', state.panelOpen);
        };
        document.getElementById('hci-toggle').addEventListener('click', togglePanel);
        window.addEventListener('keydown', (e) => {
            if (e.key === 'F6') {
                e.preventDefault();
                togglePanel();
            }
        });

        document.getElementById('hci-pick').addEventListener('click', () => {
            document.getElementById('hci-file').click();
        });
        document.getElementById('hci-file').addEventListener('change', (e) => {
            if (e.target.files?.[0]) loadImageFile(e.target.files[0]);
        });
        document.getElementById('hci-url').addEventListener('keydown', (e) => {
            if (e.key === 'Enter') loadImageUrl(e.target.value.trim());
        });

        uiRefs.canvas.addEventListener('dragover', (e) => e.preventDefault());
        uiRefs.canvas.addEventListener('drop', (e) => {
            e.preventDefault();
            const f = e.dataTransfer?.files?.[0];
            if (f) loadImageFile(f);
        });

        window.addEventListener('paste', (e) => {
            if (!state.panelOpen) return;
            const items = e.clipboardData?.items || [];
            for (const item of items) {
                if (item.type.startsWith('image/')) {
                    loadImageFile(item.getAsFile());
                    break;
                }
            }
        });

        document.getElementById('hci-mode').addEventListener('change', (e) => {
            state.mode = e.target.value;
            refreshPreview();
        });
        document.getElementById('hci-fit').addEventListener('change', (e) => {
            state.fit = e.target.value;
            refreshPreview();
        });
        document.getElementById('hci-bg').addEventListener('input', (e) => {
            state.bgColor = e.target.value;
            refreshPreview();
        });
        document.getElementById('hci-pixel').addEventListener('change', (e) => {
            state.pixelated = e.target.checked;
            refreshPreview();
        });
        document.getElementById('hci-bright').addEventListener('input', (e) => {
            state.brightness = Number(e.target.value);
            refreshPreview();
        });
        document.getElementById('hci-contrast').addEventListener('input', (e) => {
            state.contrast = Number(e.target.value);
            refreshPreview();
        });
        document.getElementById('hci-text').addEventListener('input', (e) => {
            state.overlayText = e.target.value;
            refreshPreview();
        });
        document.getElementById('hci-text-color').addEventListener('input', (e) => {
            state.overlayColor = e.target.value;
            refreshPreview();
        });
        document.getElementById('hci-intercept').addEventListener('change', (e) => {
            state.interceptEnabled = e.target.checked;
            addLog(`Modo interceptacao ${state.interceptEnabled ? 'ATIVADO' : 'desativado'}.`, 'info');
        });

        document.getElementById('hci-send-photo').addEventListener('click', () => {
            const dataUrl = exportCanvasDataUrl(320);
            const buf = buildRenderPacket(HEADERS.OUT_RENDER_ROOM, dataUrl);
            if (sendPacket(buf)) addLog(`RENDER_ROOM (3226) enviado (${buf.byteLength} B).`, 'info');
        });

        document.getElementById('hci-buy-photo').addEventListener('click', () => {
            const w = new PacketWriter(32);
            w.writeString('');
            if (sendPacket(w.toArrayBuffer(HEADERS.OUT_PURCHASE_PHOTO))) {
                addLog('PURCHASE_PHOTO (2408) enviado.', 'info');
            }
        });

        document.getElementById('hci-send-thumb').addEventListener('click', () => {
            const dataUrl = exportCanvasDataUrl(110);
            const buf = buildRenderPacket(HEADERS.OUT_RENDER_ROOM_THUMBNAIL, dataUrl);
            if (sendPacket(buf)) addLog(`RENDER_ROOM_THUMBNAIL (1982) enviado (${buf.byteLength} B).`, 'info');
        });

        updateWsStatus();
        refreshPreview();
        addLog('Injetor de Fotos pronto. Pressione F6 para abrir.', 'info');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountUI, { once: true });
    } else {
        mountUI();
    }
})();
