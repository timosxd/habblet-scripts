import { MAX_CHAT_BYTES } from '../constants.js';
import {
    buildTalkPacket,
    buildUserFigurePacket,
    buildWhisperPacket
} from '../protocol/packets.js';
import { limitarBytesUTF8, textEncoder } from '../utils.js';
import {
    avaliarAutoReply,
    ehComandoOuLinkBloqueado,
    expandirTemplateMensagem,
    obterTermosMencao,
    transformarTexto
} from './text.js';

export class MimicEngine {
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
