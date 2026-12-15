import { ConfigStore } from './config.js';
import { AntiRepeatEngine } from './engines/antirep.js';
import { DisparadorEngine } from './engines/disparador.js';
import { HopperFSM } from './engines/hopper.js';
import { MimicEngine } from './engines/mimic.js';
import { AdaptiveAntiMuteShield } from './engines/shield.js';
import { TargetManager } from './engines/targets.js';
import { TelemetryLogger } from './logger.js';
import { NitroHeaderManager } from './protocol/headers.js';
import {
    parseChatPacket,
    parseFloodControl,
    parseOutgoingPackets,
    parseRoomReady,
    parseUserChange,
    parseUserInfo,
    parseUserRemove,
    parseUsersPacket
} from './protocol/packets.js';
import { UIController } from './ui/controller.js';
import { installWebSocketHook } from './ws-hook.js';

export function bootstrapSuite() {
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
