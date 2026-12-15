import { MAX_CHAT_BYTES, VARIACOES_ANTI_REP } from '../constants.js';
import { limitarBytesUTF8, textEncoder } from '../utils.js';

export class AntiRepeatEngine {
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
