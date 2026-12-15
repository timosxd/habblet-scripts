import { HOP_PRESETS, MAX_CHAT_BYTES } from '../constants.js';
import { buildDesktopViewPacket, buildRoomEnterPacket } from '../protocol/packets.js';
import { limitarBytesUTF8, parseList, textEncoder } from '../utils.js';
import { expandirTemplateMensagem } from './text.js';

export class HopperFSM {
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
