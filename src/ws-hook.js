import { RxStreamBuffer } from './protocol/stream.js';
import { toUint8Array } from './utils.js';

export function installWebSocketHook({ configStore, headerManager, logger, onOutgoingBytes, onPacket, onSocketOpen, onSocketClose }) {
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
