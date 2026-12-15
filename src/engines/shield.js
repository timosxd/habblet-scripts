import { ANTI_MUTE_PERFIS } from '../constants.js';
import { clamp } from '../utils.js';

export class AdaptiveAntiMuteShield {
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
