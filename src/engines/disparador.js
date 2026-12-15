import { parseList } from '../utils.js';
import { expandirTemplateMensagem, obterTermosMencao, transformarTexto } from './text.js';

export class DisparadorEngine {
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
