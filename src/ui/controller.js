import { ANTI_MUTE_PERFIS, MAX_CHAT_BYTES } from '../constants.js';
import { expandirTemplateMensagem } from '../engines/text.js';
import { parseList, textEncoder } from '../utils.js';
import { injetarEstilos } from './styles.js';
import { buildPanelHtml } from './template.js';

export class UIController {
    constructor({ configStore, headerManager, shield, targetManager, mimicEngine, disparador, hopper, logger, getSocketConnected, onRescanHeaders }) {
        this.configStore = configStore;
        this.headerManager = headerManager;
        this.shield = shield;
        this.targets = targetManager;
        this.mimic = mimicEngine;
        this.disparador = disparador;
        this.hopper = hopper;
        this.logger = logger;
        this.getSocketConnected = getSocketConnected;
        this.onRescanHeaders = onRescanHeaders;

        this.mounted = false;
        this.timerHUD = null;
        this.roomSearchFilter = '';
        this.logFilter = 'all';

        this.logger.subscribe(() => {
            if (this.mounted && this.configStore.cfg.abaAtiva === 'logs') {
                this.renderizarLogs();
            }
        });
    }

    $(id) {
        return typeof document !== 'undefined' ? document.getElementById(id) : null;
    }

    clampElementToViewport(el) {
        if (!el || typeof window === 'undefined') return;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const maxL = Math.max(6, window.innerWidth - el.offsetWidth - 6);
        const maxT = Math.max(6, window.innerHeight - el.offsetHeight - 6);
        if (el.style.left && el.style.left !== 'auto') {
            el.style.left = `${Math.max(6, Math.min(parseFloat(el.style.left) || 6, maxL))}px`;
        }
        if (el.style.top && el.style.top !== 'auto') {
            el.style.top = `${Math.max(6, Math.min(parseFloat(el.style.top) || 6, maxT))}px`;
        }
    }

    tornarArrastavel(elemento, alca, onClickSemArrastar, onSalvarPos) {
        let arrastou = false;
        let startX = 0;
        let startY = 0;
        let initLeft = 0;
        let initTop = 0;

        alca.addEventListener('pointerdown', (e) => {
            if (e.target.id === 'hm-close' || e.target.tagName === 'BUTTON') return;
            arrastou = false;
            startX = e.clientX;
            startY = e.clientY;
            const rect = elemento.getBoundingClientRect();
            initLeft = rect.left;
            initTop = rect.top;

            const onMove = (ev) => {
                const dx = ev.clientX - startX;
                const dy = ev.clientY - startY;
                if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
                    arrastou = true;
                    const maxL = Math.max(6, window.innerWidth - elemento.offsetWidth - 6);
                    const maxT = Math.max(6, window.innerHeight - elemento.offsetHeight - 6);
                    elemento.style.left = `${Math.max(6, Math.min(initLeft + dx, maxL))}px`;
                    elemento.style.top = `${Math.max(6, Math.min(initTop + dy, maxT))}px`;
                    elemento.style.right = 'auto';
                    elemento.style.bottom = 'auto';
                }
            };

            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                if (arrastou) {
                    if (onSalvarPos) onSalvarPos({ left: elemento.style.left, top: elemento.style.top });
                } else if (onClickSemArrastar) {
                    onClickSemArrastar();
                }
            };

            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        });
    }

    mount() {
        if (typeof document === 'undefined' || !document.body || this.$('hm-panel')) return;
        const cfg = this.configStore.cfg;
        try {
            injetarEstilos();

            const ball = document.createElement('div');
            ball.id = 'hm-ball';
            ball.textContent = 'WS';
            ball.title = 'Arrastar | Clique: abrir/fechar (F2)';
            if (cfg.ballPos) {
                ball.style.left = cfg.ballPos.left;
                ball.style.top = cfg.ballPos.top;
                ball.style.right = 'auto';
                ball.style.bottom = 'auto';
            }
            document.body.appendChild(ball);

            const panel = document.createElement('div');
            panel.id = 'hm-panel';
            if (cfg.panelPos) {
                panel.style.left = cfg.panelPos.left;
                panel.style.top = cfg.panelPos.top;
                panel.style.right = 'auto';
            }
            panel.style.display = cfg.panelVisible ? 'block' : 'none';
            panel.innerHTML = buildPanelHtml();
            document.body.appendChild(panel);

            this.mounted = true;
            this.clampElementToViewport(ball);
            this.clampElementToViewport(panel);

            this.syncInputsFromConfig();
            this.bindEvents(ball, panel);

            this.atualizarIndicadorConexao(this.getSocketConnected());
            this.renderizarAlvosAtivos();
            this.renderizarRadar();
            this.renderizarUsuariosSalaDisparador();
            this.renderizarPacksDisparador();
            this.renderizarHeadersInspector();
            this.renderizarLogs();
            this.atualizarPreviewDisparador();
            this.atualizarPreviewProximaFraseHop();
            this.atualizarVisibilidadeCampoNick();
            this.trocarAba(['mimic', 'disp', 'hop', 'logs'].includes(cfg.abaAtiva) ? cfg.abaAtiva : 'mimic');
            this.atualizarUIEstado();
            this.atualizarHUDShield();

            if (!this.timerHUD) {
                this.timerHUD = setInterval(() => {
                    if (typeof document !== 'undefined' && document.hidden) return;
                    const p = this.$('hm-panel');
                    if (!p || p.style.display === 'none') return;
                    this.atualizarHUDShield();
                    this.atualizarStatusSilencioChips();
                    this.mimic.verificarAutoCutucada();
                }, 300);
            }
        } catch (err) {
            this.logger?.log('err', `Erro ao montar interface: ${err.message}`, 'err');
        }
    }

    syncInputsFromConfig() {
        const cfg = this.configStore.cfg;
        const setVal = (id, v) => { const el = this.$(id); if (el) el.value = v; };
        const setChk = (id, v) => { const el = this.$(id); if (el) el.checked = Boolean(v); };

        setVal('hm-perfil', ANTI_MUTE_PERFIS[cfg.perfilAntiMute] ? cfg.perfilAntiMute : 'turbo');
        setChk('hm-chk-persist', cfg.persistirAlvos);
        setChk('hm-chk-caps', cfg.cacaCaps);
        setChk('hm-chk-fake', cfg.antiFake);
        setChk('hm-chk-mencao', cfg.cacaMencao);
        setChk('hm-chk-cgrito', cfg.cacaGrito);
        setChk('hm-chk-cflood', cfg.cacaFlood);
        setChk('hm-chk-trocar', cfg.trocarSeCalar);
        setChk('hm-chk-autopoke', cfg.autoCutucarCalado);
        setVal('hm-kw', cfg.palavrasChave || '');
        setVal('hm-poke', cfg.textoCutucada || '');
        setVal('hm-calado', String(cfg.tempoCaladoSeg || 20));
        setVal('hm-whitelist', cfg.whitelist || '');

        setVal('hm-modo', cfg.modoTexto || 'sarcasmo');
        setVal('hm-delay', String(cfg.delayMs || 80));
        if (this.$('hm-delay') && !this.$('hm-delay').value) this.$('hm-delay').value = '80';
        setVal('hm-pref', cfg.prefixo || '');
        setVal('hm-suf', cfg.sufixo || '');
        setVal('hm-balao', String(cfg.estiloBalaoFallback || 0));
        setChk('hm-chk-antirev', cfg.antiReverso);
        setChk('hm-chk-balao', cfg.copiarBalao);
        setChk('hm-chk-visual', cfg.copiarVisual);
        setChk('hm-chk-grito', cfg.copiarGrito);
        setChk('hm-chk-imitar-whisp', cfg.imitarSussurro);
        setChk('hm-chk-bait', cfg.antiBait);
        setChk('hm-chk-merge', cfg.agruparRajada);
        setChk('hm-chk-cmd', cfg.bloquearComandos);
        setChk('hm-chk-link', cfg.bloquearLinks);
        setChk('hm-chk-var', cfg.variarRepetida);
        setChk('hm-chk-eco', cfg.modoEco);
        setChk('hm-chk-geral', cfg.mimicGeral);

        setVal('hm-disp-canal', cfg.dispCanal || 'talk');
        setVal('hm-disp-nick', cfg.dispNick || '');
        setChk('hm-disp-only-room', cfg.dispApenasNaSala !== false);
        setVal('hm-disp-msgs', cfg.dispMensagens || '');
        setVal('hm-disp-ordem', cfg.dispOrdem || 'seq');
        setVal('hm-disp-balao', String(cfg.dispBalao || 0));
        setChk('hm-disp-loop', cfg.dispLoop !== false);
        setVal('hm-disp-qtd', String(cfg.dispQtd || 10));
        setChk('hm-disp-estilo', cfg.dispAplicarEstilo);
        setChk('hm-disp-antirep', cfg.variarRepetida);

        setVal('hm-hop-roomid', this.hopper.ultimoRoomIdCapturado ? String(this.hopper.ultimoRoomIdCapturado) : (cfg.hopRoomId || ''));
        setVal('hm-hop-pass', cfg.hopRoomPass || '');
        setChk('hm-hop-falar', cfg.hopFalarAoEntrar !== false);
        setVal('hm-hop-msgs', cfg.hopMensagens || '');
        setVal('hm-hop-canal', cfg.hopCanal || 'talk');
        setVal('hm-hop-balao', String(cfg.hopBalao || 0));
        setVal('hm-hop-nick', cfg.hopNick || '');
        setVal('hm-hop-ordem', cfg.hopOrdem || 'seq');
        setVal('hm-hop-modo-espera', cfg.hopModoEspera || 'continuo');
        setVal('hm-hop-intfala', String(cfg.hopIntervaloFalaMs || 1600));
        setVal('hm-hop-dfalar', String(cfg.hopDelayFalarMs ?? 10));
        setVal('hm-hop-dsair', String(cfg.hopDelaySairMs ?? 35));
        setVal('hm-hop-dfora', String(cfg.hopDelayForaMs ?? 60));
        setChk('hm-hop-loop', cfg.hopLoop !== false);
        setVal('hm-hop-qtd', String(cfg.hopQtd || 50));
        setChk('hm-hop-antimute', cfg.hopAntiMute !== false);
        setChk('hm-hop-antirep', cfg.hopAntiRep !== false);

        setChk('hm-ar-ativo', cfg.autoReplyAtivo);
        setVal('hm-ar-regras', cfg.autoReplyRegras || '');
        setVal('hm-ar-cd', String(cfg.autoReplyCooldownMs || 4000));
        setVal('hm-ws-filter', cfg.wsUrlFilter || 'game');
        setVal('hm-cust-gap', String(cfg.customMinGapMs || 380));
        setVal('hm-cust-curta', String(cfg.customMaxCurta || 5));
        setVal('hm-cust-longa', String(cfg.customMaxLonga || 10));
    }

    stopAll() {
        this.targets.alvosMap.clear();
        this.targets.sentinelaFake = null;
        this.targets.mimicAtivo = false;
        this.mimic.selecionandoAlvo = false;
        this.mimic.limparTudo();
        this.configStore.cfg.mimicGeral = false;
        this.configStore.cfg.autoCacaAtivo = false;
        if (this.disparador.ativo) this.disparador.parar(true);
        if (this.hopper.ativo) this.hopper.parar(true);
        const chkGeral = this.$('hm-chk-geral');
        if (chkGeral) chkGeral.checked = false;
        this.configStore.save(this.targets.alvosMap, true);
        this.atualizarUIEstado();
        this.renderizarAlvosAtivos();
        this.renderizarRadar();
        this.atualizarHUDShield();
        this.atualizarStatus('PARADA TOTAL (STOP ALL) executada.', '#da373c');
        this.logger?.log('sys', 'STOP ALL acionado pelo usuario', 'warn');
    }

    alternarMenu() {
        const panel = this.$('hm-panel');
        if (!panel) return;
        const cfg = this.configStore.cfg;
        cfg.panelVisible = panel.style.display === 'none';
        panel.style.display = cfg.panelVisible ? 'block' : 'none';
        if (cfg.panelVisible) this.clampElementToViewport(panel);
        this.configStore.save(this.targets.alvosMap);
    }

    bindEvents(ball, panel) {
        const cfg = this.configStore.cfg;
        const $ = (id) => this.$(id);

        const syncAntiRepChat = (val) => {
            cfg.variarRepetida = val;
            if ($('hm-chk-var')) $('hm-chk-var').checked = val;
            if ($('hm-disp-antirep')) $('hm-disp-antirep').checked = val;
            this.configStore.save(this.targets.alvosMap);
        };

        $('hm-close').onclick = () => this.alternarMenu();
        $('hm-btn-panic').onclick = () => this.stopAll();
        $('hm-btn-export').onclick = () => {
            const json = this.configStore.exportJson(this.targets.alvosMap);
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `ws_suite_v15_cfg_${Date.now()}.json`;
            a.click();
            URL.revokeObjectURL(url);
            this.atualizarStatus('Config exportada em JSON.', '#23a55a');
        };
        $('hm-btn-import').onclick = () => $('hm-import-file').click();
        $('hm-import-file').onchange = async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                this.configStore.importJson(await file.text());
                this.headerManager.applyOverrides(this.configStore.cfg.headerOverrides);
                this.syncInputsFromConfig();
                this.atualizarVisibilidadeCampoNick();
                this.renderizarPacksDisparador();
                this.renderizarHeadersInspector();
                this.renderizarAlvosAtivos();
                this.renderizarRadar();
                this.atualizarUIEstado();
                this.atualizarStatus('Config importada AO VIVO (sem reload)!', '#23a55a');
                this.logger?.log('sys', 'Config JSON importada em tempo real');
            } catch {
                this.atualizarStatus('Falha ao importar JSON.', '#da373c');
            }
            e.target.value = '';
        };

        $('hm-tab-mimic').onclick = () => this.trocarAba('mimic');
        $('hm-tab-disp').onclick = () => this.trocarAba('disp');
        $('hm-tab-hop').onclick = () => this.trocarAba('hop');
        $('hm-tab-logs').onclick = () => this.trocarAba('logs');

        // Hopper
        $('hm-btn-hop-toggle').onclick = () => { if (this.hopper.ativo) this.hopper.parar(); else this.hopper.iniciar(); };
        $('hm-btn-hop-stop').onclick = () => this.hopper.parar();
        $('hm-preset-insano').onclick = () => { this.hopper.aplicarPreset('insano'); this.syncInputsFromConfig(); };
        $('hm-preset-antikick').onclick = () => { this.hopper.aplicarPreset('antikick'); this.syncInputsFromConfig(); };
        $('hm-preset-estavel').onclick = () => { this.hopper.aplicarPreset('estavel'); this.syncInputsFromConfig(); };
        $('hm-btn-hop-pull').onclick = () => {
            if (!this.hopper.ultimoRoomIdCapturado) return this.atualizarStatus('Entre num quarto primeiro.', '#f0b232');
            cfg.hopRoomId = String(this.hopper.ultimoRoomIdCapturado);
            cfg.hopRoomPass = this.hopper.ultimaRoomPassCapturada || '';
            $('hm-hop-roomid').value = cfg.hopRoomId;
            $('hm-hop-pass').value = cfg.hopRoomPass;
            this.configStore.save(this.targets.alvosMap);
            this.atualizarStatus(`Quarto atual capturado: #${cfg.hopRoomId}`, '#38bdf8');
        };
        $('hm-hop-roomid').oninput = (e) => { cfg.hopRoomId = e.target.value.replace(/\D/g, ''); e.target.value = cfg.hopRoomId; this.configStore.save(); };
        $('hm-hop-pass').oninput = (e) => { cfg.hopRoomPass = e.target.value; this.configStore.save(); };
        $('hm-hop-falar').onchange = (e) => { cfg.hopFalarAoEntrar = e.target.checked; this.configStore.save(); };
        $('hm-hop-msgs').oninput = (e) => { cfg.hopMensagens = e.target.value; this.configStore.save(); this.atualizarPreviewProximaFraseHop(); };
        $('hm-hop-canal').onchange = (e) => { cfg.hopCanal = e.target.value; this.configStore.save(); this.atualizarVisibilidadeCampoNick(); };
        $('hm-hop-balao').oninput = (e) => { cfg.hopBalao = Math.max(0, parseInt(e.target.value, 10) || 0); this.configStore.save(); };
        $('hm-hop-nick').oninput = (e) => { cfg.hopNick = e.target.value; this.configStore.save(); };
        $('hm-hop-ordem').onchange = (e) => { cfg.hopOrdem = e.target.value; this.configStore.save(); this.atualizarPreviewProximaFraseHop(); };
        $('hm-hop-modo-espera').onchange = (e) => { cfg.hopModoEspera = e.target.value; this.configStore.save(); };
        $('hm-hop-intfala').oninput = (e) => { const v = parseInt(e.target.value, 10); cfg.hopIntervaloFalaMs = Number.isNaN(v) ? 1600 : Math.max(250, v); this.configStore.save(); };
        $('hm-hop-dfalar').oninput = (e) => { const v = parseInt(e.target.value, 10); cfg.hopDelayFalarMs = Number.isNaN(v) ? 0 : Math.max(0, v); this.configStore.save(); };
        $('hm-hop-dsair').oninput = (e) => { const v = parseInt(e.target.value, 10); cfg.hopDelaySairMs = Number.isNaN(v) ? 20 : Math.max(15, v); this.configStore.save(); };
        $('hm-hop-dfora').oninput = (e) => { const v = parseInt(e.target.value, 10); cfg.hopDelayForaMs = Number.isNaN(v) ? 0 : Math.max(0, v); this.configStore.save(); };
        $('hm-hop-loop').onchange = (e) => { cfg.hopLoop = e.target.checked; this.configStore.save(); };
        $('hm-hop-qtd').oninput = (e) => { cfg.hopQtd = Math.max(1, parseInt(e.target.value, 10) || 50); this.configStore.save(); };
        $('hm-hop-antimute').onchange = (e) => { cfg.hopAntiMute = e.target.checked; this.configStore.save(); };
        $('hm-hop-antirep').onchange = (e) => { cfg.hopAntiRep = e.target.checked; this.configStore.save(); };

        // Mimic alvos
        const travarNickDigitado = () => {
            const inp = $('hm-manual-nick');
            const nick = (inp?.value || '').trim().split(/\s+/)[0];
            if (!nick) return;
            const novo = this.targets.adicionarOuAtualizarAlvo({ nick, isPrimary: true, motivo: 'Nick' });
            if (novo) {
                inp.value = '';
                if (cfg.copiarVisual && novo.figure) {
                    this.mimic.enviarPacoteVisual(novo.figure, novo.gender, true);
                }
                this.atualizarStatus(`Nick travado: ${novo.nick}`, '#23a55a');
                this.renderizarAlvosAtivos();
                this.renderizarRadar();
                this.atualizarUIEstado();
            } else {
                this.atualizarStatus(`Nao foi possivel travar "${nick}".`, '#f0b232');
            }
        };
        $('hm-btn-add-nick').onclick = travarNickDigitado;
        $('hm-manual-nick').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); travarNickDigitado(); } });
        $('hm-btn-restore-vis').onclick = () => this.mimic.restaurarMeuVisual();

        $('hm-btn-alvo').onclick = () => {
            this.mimic.selecionandoAlvo = !this.mimic.selecionandoAlvo;
            this.atualizarStatus(
                this.mimic.selecionandoAlvo ? 'Clique no boneco ou espere falar (Esc cancela).' : 'Selecao cancelada.',
                this.mimic.selecionandoAlvo ? '#f0b232' : '#949ba4'
            );
            this.atualizarUIEstado();
        };

        $('hm-btn-caca').onclick = () => {
            cfg.autoCacaAtivo = !cfg.autoCacaAtivo;
            if (cfg.autoCacaAtivo) this.targets.mimicAtivo = true;
            this.configStore.save(this.targets.alvosMap);
            this.atualizarUIEstado();
            this.atualizarStatus(cfg.autoCacaAtivo ? 'Auto-Caca LIGADO.' : 'Auto-Caca desligado.', cfg.autoCacaAtivo ? '#c084fc' : '#949ba4');
        };

        $('hm-btn-parar').onclick = () => {
            this.targets.alvosMap.clear();
            this.mimic.limparFilaPorOrigem('mimic');
            this.targets.sentinelaFake = null;
            this.mimic.selecionandoAlvo = false;
            this.targets.mimicAtivo = false;
            cfg.mimicGeral = false;
            cfg.autoCacaAtivo = false;
            $('hm-chk-geral').checked = false;
            this.configStore.save(this.targets.alvosMap, true);
            this.atualizarUIEstado();
            this.renderizarAlvosAtivos();
            this.renderizarRadar();
            this.atualizarHUDShield();
            this.atualizarStatus('Mimic parado e alvos limpos.', '#da373c');
        };

        $('hm-btn-limpar-radar').onclick = () => { this.targets.radarFalantes.clear(); this.renderizarRadar(); };
        $('hm-perfil').onchange = (e) => { cfg.perfilAntiMute = e.target.value; this.configStore.save(); this.atualizarHUDShield(); };
        $('hm-chk-persist').onchange = (e) => { cfg.persistirAlvos = e.target.checked; this.configStore.save(this.targets.alvosMap, true); };
        $('hm-chk-caps').onchange = (e) => { cfg.cacaCaps = e.target.checked; this.configStore.save(); };
        $('hm-chk-fake').onchange = (e) => { cfg.antiFake = e.target.checked; this.configStore.save(); };
        $('hm-chk-mencao').onchange = (e) => { cfg.cacaMencao = e.target.checked; this.configStore.save(); };
        $('hm-chk-cgrito').onchange = (e) => { cfg.cacaGrito = e.target.checked; this.configStore.save(); };
        $('hm-chk-cflood').onchange = (e) => { cfg.cacaFlood = e.target.checked; this.configStore.save(); };
        $('hm-chk-trocar').onchange = (e) => { cfg.trocarSeCalar = e.target.checked; this.configStore.save(); };
        $('hm-chk-autopoke').onchange = (e) => { cfg.autoCutucarCalado = e.target.checked; this.configStore.save(); };
        $('hm-kw').oninput = (e) => { cfg.palavrasChave = e.target.value; this.configStore.save(); };
        $('hm-poke').oninput = (e) => { cfg.textoCutucada = e.target.value; this.configStore.save(); };
        $('hm-calado').oninput = (e) => { cfg.tempoCaladoSeg = Math.max(5, parseInt(e.target.value, 10) || 20); this.configStore.save(); };
        $('hm-whitelist').oninput = (e) => { cfg.whitelist = e.target.value; this.configStore.save(); this.renderizarRadar(); };

        $('hm-modo').onchange = (e) => { cfg.modoTexto = e.target.value; this.configStore.save(); };
        $('hm-delay').onchange = (e) => { cfg.delayMs = parseInt(e.target.value, 10); this.configStore.save(); };
        $('hm-pref').oninput = (e) => { cfg.prefixo = e.target.value; this.configStore.save(); };
        $('hm-suf').oninput = (e) => { cfg.sufixo = e.target.value; this.configStore.save(); };
        $('hm-balao').oninput = (e) => { cfg.estiloBalaoFallback = Math.max(0, parseInt(e.target.value, 10) || 0); this.configStore.save(); };
        $('hm-chk-antirev').onchange = (e) => { cfg.antiReverso = e.target.checked; this.configStore.save(); };
        $('hm-chk-balao').onchange = (e) => { cfg.copiarBalao = e.target.checked; this.shield.limparBaloesRestritos(); this.configStore.save(); };
        $('hm-chk-visual').onchange = (e) => {
            cfg.copiarVisual = e.target.checked;
            this.configStore.save();
            if (cfg.copiarVisual) {
                const primeiro = [...this.targets.alvosMap.values()].find(a => !a.paused && a.figure);
                if (primeiro) {
                    this.mimic.enviarPacoteVisual(primeiro.figure, primeiro.gender, true);
                }
            }
        };
        $('hm-chk-grito').onchange = (e) => { cfg.copiarGrito = e.target.checked; this.configStore.save(); };
        $('hm-chk-imitar-whisp').onchange = (e) => { cfg.imitarSussurro = e.target.checked; this.configStore.save(); };
        $('hm-chk-bait').onchange = (e) => { cfg.antiBait = e.target.checked; this.configStore.save(); };
        $('hm-chk-merge').onchange = (e) => { cfg.agruparRajada = e.target.checked; this.configStore.save(); };
        $('hm-chk-cmd').onchange = (e) => { cfg.bloquearComandos = e.target.checked; this.configStore.save(); };
        $('hm-chk-link').onchange = (e) => { cfg.bloquearLinks = e.target.checked; this.configStore.save(); };
        $('hm-chk-var').onchange = (e) => syncAntiRepChat(e.target.checked);
        $('hm-chk-eco').onchange = (e) => { cfg.modoEco = e.target.checked; this.configStore.save(); };
        $('hm-chk-geral').onchange = (e) => {
            cfg.mimicGeral = e.target.checked;
            if (cfg.mimicGeral) this.targets.mimicAtivo = true;
            this.configStore.save();
            this.atualizarUIEstado();
            this.atualizarStatus(cfg.mimicGeral ? 'Imitando TODOS (amigos protegidos).' : 'Modo Geral desligado.', '#7289da');
        };

        // Disparador
        $('hm-btn-disp-toggle').onclick = () => { if (this.disparador.ativo) this.disparador.parar(); else this.disparador.iniciar(); };
        $('hm-btn-disp-stop').onclick = () => this.disparador.parar();
        $('hm-disp-canal').onchange = (e) => { cfg.dispCanal = e.target.value; this.configStore.save(); this.atualizarVisibilidadeCampoNick(); this.atualizarPreviewDisparador(); };
        $('hm-disp-nick').oninput = (e) => { cfg.dispNick = e.target.value; this.configStore.save(); this.renderizarUsuariosSalaDisparador(); this.atualizarPreviewDisparador(); };
        $('hm-disp-room-search').oninput = (e) => { this.roomSearchFilter = e.target.value.trim().toLowerCase(); this.renderizarUsuariosSalaDisparador(); };
        $('hm-disp-only-room').onchange = (e) => { cfg.dispApenasNaSala = e.target.checked; this.configStore.save(); };
        $('hm-disp-msgs').oninput = (e) => { cfg.dispMensagens = e.target.value; this.configStore.save(); this.atualizarPreviewDisparador(); };
        $('hm-disp-ordem').onchange = (e) => { cfg.dispOrdem = e.target.value; this.configStore.save(); };
        $('hm-disp-balao').oninput = (e) => { cfg.dispBalao = Math.max(0, parseInt(e.target.value, 10) || 0); this.configStore.save(); };
        $('hm-disp-loop').onchange = (e) => { cfg.dispLoop = e.target.checked; this.configStore.save(); };
        $('hm-disp-qtd').oninput = (e) => { cfg.dispQtd = Math.max(1, parseInt(e.target.value, 10) || 10); this.configStore.save(); };
        $('hm-disp-estilo').onchange = (e) => { cfg.dispAplicarEstilo = e.target.checked; this.configStore.save(); };
        $('hm-disp-antirep').onchange = (e) => syncAntiRepChat(e.target.checked);
        $('hm-btn-pull-target').onclick = () => {
            const nicksAlvos = [...this.targets.alvosMap.values()].filter(a => a.nick && !a.nick.startsWith('Boneco #')).map(a => a.nick);
            if (nicksAlvos.length === 0) return this.atualizarStatus('Nenhum alvo travado para puxar.', '#f0b232');
            cfg.dispNick = nicksAlvos.join(', ');
            $('hm-disp-nick').value = cfg.dispNick;
            this.configStore.save();
            this.renderizarUsuariosSalaDisparador();
            this.atualizarStatus(`Puxado: ${cfg.dispNick}`, '#38bdf8');
        };
        $('hm-btn-pack-save').onclick = () => {
            const nome = prompt('Nome do pack de mensagens:');
            if (nome && this.disparador.salvarPack(nome)) {
                this.renderizarPacksDisparador();
                this.atualizarStatus(`Pack "${nome.trim()}" salvo.`, '#23a55a');
            }
        };
        $('hm-btn-pack-load').onclick = () => {
            const sel = $('hm-disp-packs').value;
            if (sel && this.disparador.carregarPack(sel)) {
                $('hm-disp-msgs').value = cfg.dispMensagens;
                this.atualizarPreviewDisparador();
                this.atualizarStatus(`Pack "${sel}" carregado.`, '#38bdf8');
            }
        };
        $('hm-btn-pack-del').onclick = () => {
            const sel = $('hm-disp-packs').value;
            if (sel && this.disparador.removerPack(sel)) {
                this.renderizarPacksDisparador();
                this.atualizarStatus(`Pack "${sel}" removido.`, '#949ba4');
            }
        };

        // Logs & Config
        $('hm-ar-ativo').onchange = (e) => { cfg.autoReplyAtivo = e.target.checked; this.configStore.save(); };
        $('hm-ar-regras').oninput = (e) => { cfg.autoReplyRegras = e.target.value; this.configStore.save(); };
        $('hm-ar-cd').oninput = (e) => { cfg.autoReplyCooldownMs = Math.max(1000, parseInt(e.target.value, 10) || 4000); this.configStore.save(); };
        $('hm-ws-filter').oninput = (e) => { cfg.wsUrlFilter = e.target.value.trim(); this.configStore.save(); };
        $('hm-cust-gap').oninput = (e) => { cfg.customMinGapMs = Math.max(100, parseInt(e.target.value, 10) || 380); this.configStore.save(); };
        $('hm-cust-curta').oninput = (e) => { cfg.customMaxCurta = Math.max(1, parseInt(e.target.value, 10) || 5); this.configStore.save(); };
        $('hm-cust-longa').oninput = (e) => { cfg.customMaxLonga = Math.max(1, parseInt(e.target.value, 10) || 10); this.configStore.save(); };

        $('hm-log-filter').onchange = (e) => { this.logFilter = e.target.value; this.renderizarLogs(); };
        $('hm-btn-log-clear').onclick = () => { this.logger.clear(); this.renderizarLogs(); };
        $('hm-btn-log-copy').onclick = async () => {
            const txt = this.logger.exportText(this.logFilter);
            try {
                await navigator.clipboard.writeText(txt);
                this.atualizarStatus('Logs copiados para clipboard.', '#23a55a');
            } catch {
                this.atualizarStatus('Clipboard indisponivel neste navegador.', '#f0b232');
            }
        };
        $('hm-btn-rescan-headers').onclick = async () => {
            if (!this.onRescanHeaders) return;
            const ok = await this.onRescanHeaders();
            this.renderizarHeadersInspector();
            this.atualizarStatus(ok ? 'Headers Nitro re-escaneados!' : 'Nenhum chunk Nitro novo encontrado.', ok ? '#23a55a' : '#f0b232');
        };
        $('hm-btn-reset-cfg').onclick = () => {
            this.configStore.reset();
            this.syncInputsFromConfig();
            this.renderizarPacksDisparador();
            this.renderizarHeadersInspector();
            this.atualizarStatus('Configuracoes restauradas ao padrao.', '#f0b232');
        };

        window.addEventListener('resize', () => {
            this.clampElementToViewport(ball);
            this.clampElementToViewport(panel);
        });

        this.tornarArrastavel(ball, ball, () => this.alternarMenu(), (pos) => { cfg.ballPos = pos; this.configStore.save(); });
        this.tornarArrastavel(panel, $('hm-drag'), null, (pos) => { cfg.panelPos = pos; this.configStore.save(); });
    }

    trocarAba(aba) {
        this.configStore.cfg.abaAtiva = aba;
        this.configStore.save();
        const vMimic = this.$('hm-view-mimic');
        const vDisp = this.$('hm-view-disp');
        const vHop = this.$('hm-view-hop');
        const vLogs = this.$('hm-view-logs');
        if (!vMimic || !vDisp || !vHop || !vLogs) return;

        vMimic.style.display = aba === 'mimic' ? 'block' : 'none';
        vDisp.style.display = aba === 'disp' ? 'block' : 'none';
        vHop.style.display = aba === 'hop' ? 'block' : 'none';
        vLogs.style.display = aba === 'logs' ? 'block' : 'none';

        this.$('hm-tab-mimic').className = `hm-tab ${aba === 'mimic' ? 'active' : ''}`;
        this.$('hm-tab-disp').className = `hm-tab ${aba === 'disp' ? 'active-disp' : ''}`;
        this.$('hm-tab-hop').className = `hm-tab ${aba === 'hop' ? 'active-hop' : ''}`;
        this.$('hm-tab-logs').className = `hm-tab ${aba === 'logs' ? 'active-logs' : ''}`;

        if (aba === 'disp') this.renderizarUsuariosSalaDisparador();
        if (aba === 'hop') this.atualizarPreviewProximaFraseHop();
        if (aba === 'logs') {
            this.renderizarHeadersInspector();
            this.renderizarLogs();
        }
    }

    atualizarVisibilidadeCampoNick() {
        const cfg = this.configStore.cfg;
        const boxDisp = this.$('hm-disp-whisper-box');
        if (boxDisp) boxDisp.style.display = cfg.dispCanal === 'whisper' ? 'block' : 'none';
        const boxHop = this.$('hm-hop-whisper-box');
        if (boxHop) boxHop.style.display = cfg.hopCanal === 'whisper' ? 'flex' : 'none';
    }

    selecionarNickParaSussurro(nick, irParaAba = true) {
        if (!nick || nick.startsWith('Boneco #')) return;
        const cfg = this.configStore.cfg;
        cfg.dispCanal = 'whisper';
        cfg.dispNick = nick.trim();
        this.configStore.save();

        const selCanal = this.$('hm-disp-canal');
        const inpNick = this.$('hm-disp-nick');
        if (selCanal) selCanal.value = 'whisper';
        if (inpNick) inpNick.value = cfg.dispNick;
        this.atualizarVisibilidadeCampoNick();

        if (irParaAba) this.trocarAba('disp');
        this.atualizarStatus(`Sussurro mirado em ${cfg.dispNick}.`, '#38bdf8');
    }

    toggleWhitelistNick(nick) {
        if (!nick || nick.startsWith('Boneco #')) return;
        const cfg = this.configStore.cfg;
        const low = nick.trim().toLowerCase();
        const lista = parseList(cfg.whitelist);
        const idx = lista.findIndex(x => x.toLowerCase() === low);
        if (idx !== -1) {
            lista.splice(idx, 1);
            this.atualizarStatus(`${nick} removido dos amigos.`, '#949ba4');
        } else {
            lista.push(nick.trim());
            this.targets.removerAlvoPorNickOuIdx(null, nick);
            this.atualizarStatus(`${nick} protegido (Amigo).`, '#38bdf8');
        }
        cfg.whitelist = lista.join(', ');
        const inp = this.$('hm-whitelist');
        if (inp) inp.value = cfg.whitelist;
        this.configStore.save(this.targets.alvosMap);
        this.renderizarAlvosAtivos();
        this.renderizarRadar();
    }

    renderizarPacksDisparador() {
        const sel = this.$('hm-disp-packs');
        if (!sel) return;
        sel.innerHTML = '';
        const packs = this.configStore.cfg.dispPacks || {};
        const names = Object.keys(packs);
        const def = document.createElement('option');
        def.value = '';
        def.textContent = names.length ? '-- Packs salvos --' : 'Nenhum pack salvo';
        sel.appendChild(def);
        for (const name of names) {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            sel.appendChild(opt);
        }
    }

    atualizarPreviewDisparador() {
        const el = this.$('hm-disp-preview');
        if (!el) return;
        const linhas = this.disparador.obterLinhas();
        if (linhas.length === 0) {
            el.textContent = 'Preview: escreva mensagens (0/98B)';
            return;
        }
        const cfg = this.configStore.cfg;
        const sample = expandirTemplateMensagem(linhas[0], {
            whisperNick: parseList(cfg.dispNick)[0] || 'nick',
            alvo: [...this.targets.alvosMap.values()][0]?.nick || 'alvo',
            roomId: this.hopper.ultimoRoomIdCapturado || ''
        });
        const bytes = textEncoder.encode(sample).byteLength;
        el.textContent = `${linhas.length}L | ${bytes}/${MAX_CHAT_BYTES}B: "${sample.slice(0, 32)}${sample.length > 32 ? '...' : ''}"`;
        el.style.color = bytes > MAX_CHAT_BYTES ? '#fca5a5' : '#94a3b8';
    }

    atualizarPreviewProximaFraseHop() {
        const el = this.$('hm-hop-next-preview');
        if (el) el.textContent = this.hopper.getPreviewProximaFrase();
    }

    renderizarUsuariosSalaDisparador() {
        const box = this.$('hm-disp-room-pills');
        if (!box) return;
        box.innerHTML = '';

        const selecionados = new Set(parseList(this.configStore.cfg.dispNick).map(s => s.toLowerCase()));
        const lista = [...this.targets.usuariosPorIndex.values()]
            .filter(u => u.roomIndex !== this.targets.meuRoomIndex && (!this.targets.meuUsername || u.name.toLowerCase() !== this.targets.meuUsername.toLowerCase()))
            .filter(u => !this.roomSearchFilter || u.name.toLowerCase().includes(this.roomSearchFilter))
            .sort((a, b) => a.name.localeCompare(b.name));

        if (lista.length === 0) {
            const empty = document.createElement('span');
            empty.style.cssText = 'color:#64748b; font-size:10px;';
            empty.textContent = this.roomSearchFilter ? 'Nenhum jogador com esse filtro.' : 'Nenhum jogador detectado na sala.';
            box.appendChild(empty);
            return;
        }

        lista.forEach(u => {
            const pill = document.createElement('span');
            const ativo = selecionados.has(u.name.toLowerCase());
            pill.className = `hm-pill ${ativo ? 'sel' : ''}`;
            pill.textContent = u.name;
            pill.title = 'Clique: sussurrar | Shift+Clique: multi-nick | Alt+Clique: travar no Mimic';
            pill.onclick = (e) => {
                if (e.altKey) {
                    const novo = this.targets.adicionarOuAtualizarAlvo({
                        roomIndex: u.roomIndex, userId: u.id, nick: u.name, figure: u.figure, gender: u.gender,
                        isPrimary: true, motivo: 'Sala'
                    });
                    if (novo) {
                        if (this.configStore.cfg.copiarVisual && novo.figure) {
                            this.mimic.enviarPacoteVisual(novo.figure, novo.gender, true);
                        }
                        this.renderizarAlvosAtivos();
                        this.atualizarUIEstado();
                        this.atualizarStatus(`Travado da sala: ${novo.nick}`, '#23a55a');
                    }
                    return;
                }
                if (e.shiftKey) {
                    const atuais = parseList(this.configStore.cfg.dispNick);
                    const idx = atuais.findIndex(x => x.toLowerCase() === u.name.toLowerCase());
                    if (idx !== -1) atuais.splice(idx, 1);
                    else atuais.push(u.name);
                    this.configStore.cfg.dispNick = atuais.join(', ');
                } else {
                    this.configStore.cfg.dispNick = u.name;
                }
                const inp = this.$('hm-disp-nick');
                if (inp) inp.value = this.configStore.cfg.dispNick;
                this.configStore.save();
                this.renderizarUsuariosSalaDisparador();
                this.atualizarPreviewDisparador();
            };
            box.appendChild(pill);
        });
    }

    formatarSubtextoAlvo(alvo) {
        const agora = Date.now();
        if (alvo.paused) return `Pausado (${alvo.motivo})`;
        if (!alvo.inRoom) {
            const vigia = this.targets.sentinelaFake && agora < this.targets.sentinelaFake.ate
                ? ` | Anti-Fake ${Math.ceil((this.targets.sentinelaFake.ate - agora) / 1000)}s`
                : ' | aguardando';
            return `Fora${vigia}`;
        }
        const segCalado = alvo.lastSpokeAt > 0 ? Math.floor((agora - alvo.lastSpokeAt) / 1000) : 0;
        const lim = Math.max(5, Number(this.configStore.cfg.tempoCaladoSeg) || 20);
        if (segCalado >= lim) return `Calado ${segCalado}s (${alvo.motivo})`;
        return `No quarto (${alvo.motivo})`;
    }

    renderizarAlvosAtivos() {
        const box = this.$('hm-targets-list');
        if (!box) return;
        box.innerHTML = '';

        if (this.targets.alvosMap.size === 0) {
            const empty = document.createElement('div');
            empty.style.cssText = 'color:#72767d; font-size:10.5px; text-align:center; padding:5px 0;';
            empty.textContent = this.configStore.cfg.autoCacaAtivo ? 'Auto-Caca vigiando...' : 'Nenhum alvo travado.';
            box.appendChild(empty);
            return;
        }

        const ordenados = [...this.targets.alvosMap.values()].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
        ordenados.forEach(alvo => {
            const chip = document.createElement('div');
            chip.className = `hm-target-chip ${alvo.paused ? 'paused' : (!alvo.inRoom ? 'away' : (!alvo.isPrimary ? 'auto' : ''))}`;
            chip.dataset.key = alvo.key;

            const info = document.createElement('div');
            info.className = 'hm-chip-info';
            const name = document.createElement('div');
            name.className = 'hm-chip-name';
            name.textContent = `${alvo.isPrimary ? '[P]' : '[A]'} ${alvo.nick} ${alvo.bubble ? `(B${alvo.bubble})` : ''}`;
            const sub = document.createElement('div');
            sub.className = 'hm-chip-sub';
            sub.textContent = this.formatarSubtextoAlvo(alvo);
            info.appendChild(name);
            info.appendChild(sub);

            const actions = document.createElement('div');
            actions.className = 'hm-chip-actions';

            const btnPause = document.createElement('button');
            btnPause.className = 'hm-mini-btn pause';
            btnPause.textContent = alvo.paused ? '>' : '||';
            btnPause.title = alvo.paused ? 'Retomar alvo' : 'Pausar alvo';
            btnPause.onclick = () => {
                this.targets.togglePauseAlvo(alvo.key);
                this.renderizarAlvosAtivos();
            };
            actions.appendChild(btnPause);

            if (alvo.figure) {
                const btnVis = document.createElement('button');
                btnVis.className = 'hm-mini-btn vis';
                btnVis.textContent = 'V';
                btnVis.title = 'Copiar visual agora';
                btnVis.onclick = () => {
                    if (this.mimic.enviarPacoteVisual(alvo.figure, alvo.gender, true)) {
                        this.atualizarStatus(`Visual de ${alvo.nick} copiado!`, '#fcd34d');
                    }
                };
                actions.appendChild(btnVis);
            }

            if (alvo.nick && !alvo.nick.startsWith('Boneco #')) {
                const btnWhisp = document.createElement('button');
                btnWhisp.className = 'hm-mini-btn whisp';
                btnWhisp.textContent = 'W';
                btnWhisp.title = 'Sussurrar no Disparador';
                btnWhisp.onclick = () => this.selecionarNickParaSussurro(alvo.nick, true);
                actions.appendChild(btnWhisp);
            }
            if (alvo.inRoom) {
                const btnPoke = document.createElement('button');
                btnPoke.className = 'hm-mini-btn poke';
                btnPoke.textContent = 'P';
                btnPoke.title = 'Cutucar';
                btnPoke.onclick = () => this.mimic.enviarCutucada(alvo, false);
                actions.appendChild(btnPoke);
            }
            const btnDel = document.createElement('button');
            btnDel.className = 'hm-mini-btn del';
            btnDel.textContent = 'X';
            btnDel.title = 'Remover alvo';
            btnDel.onclick = () => {
                this.targets.removerAlvoPorKey(alvo.key);
                this.renderizarAlvosAtivos();
                this.renderizarRadar();
                this.atualizarUIEstado();
            };
            actions.appendChild(btnDel);

            chip.appendChild(info);
            chip.appendChild(actions);
            box.appendChild(chip);
        });
    }

    atualizarStatusSilencioChips() {
        const box = this.$('hm-targets-list');
        if (!box) return;
        const agora = Date.now();
        const lim = Math.max(5, Number(this.configStore.cfg.tempoCaladoSeg) || 20);

        box.querySelectorAll('.hm-target-chip').forEach(chip => {
            const alvo = this.targets.alvosMap.get(chip.dataset.key);
            if (!alvo) return;
            const sub = chip.querySelector('.hm-chip-sub');
            if (sub) sub.textContent = this.formatarSubtextoAlvo(alvo);
            chip.classList.toggle('away', !alvo.inRoom);
            chip.classList.toggle('paused', Boolean(alvo.paused));
            const seg = alvo.lastSpokeAt > 0 ? Math.floor((agora - alvo.lastSpokeAt) / 1000) : 0;
            chip.classList.toggle('silent', !alvo.paused && alvo.inRoom && seg >= lim);
        });
    }

    atualizarHUDShield() {
        const bar = this.$('hm-shield-bar');
        const txt = this.$('hm-shield-txt');
        const quota = this.$('hm-shield-quota');
        const fill = this.$('hm-shield-fill');
        if (!bar || !txt || !quota) return;

        const agora = Date.now();
        const q = this.shield.getQuotaState(agora);
        const pct = Math.min(100, Math.round((q.naCurta / Math.max(1, q.maxCurta)) * 100));

        bar.classList.remove('warn', 'danger', 'hop');
        quota.textContent = `${q.naCurta}/${q.maxCurta} (${q.scale.toFixed(1)}x)`;
        if (fill) fill.style.width = `${pct}%`;

        if (this.hopper.ativo) {
            const faltaFala = this.hopper.tempoRestanteFalaMs();
            if (this.shield.isMuted(agora)) {
                bar.classList.add('danger');
                txt.textContent = `Pulando (${this.hopper.ciclosFeitos}x) | Mute ${Math.ceil(this.shield.getRemainingMuteMs(agora) / 1000)}s`;
            } else {
                bar.classList.add('hop');
                const falaTxt = faltaFala > 0 ? `${(faltaFala / 1000).toFixed(1)}s` : 'Pronta';
                txt.textContent = `Pulos:${this.hopper.ciclosFeitos} Falas:${this.hopper.falasFeitas} | ${falaTxt}`;
            }
            this.atualizarContador();
            return;
        }

        if (this.shield.isMuted(agora)) {
            bar.classList.add('danger');
            txt.textContent = `Cooldown servidor: ${Math.ceil(this.shield.getRemainingMuteMs(agora) / 1000)}s`;
            this.atualizarContador();
            return;
        }

        const espera = this.shield.getWaitMs(agora);
        if (espera > 0) {
            bar.classList.add('warn');
            const seg = (espera / 1000).toFixed(1);
            txt.textContent = this.mimic.filaInteligente.length > 0 ? `Segurando rajada (${seg}s)` : `Resfriando (${seg}s)`;
        } else if (this.disparador.ativo) {
            const cfg = this.configStore.cfg;
            txt.textContent = `Disparador ATIVO (${this.disparador.enviadasNaSessao}${cfg.dispLoop ? ' inf' : '/' + cfg.dispQtd})`;
        } else if (this.targets.sentinelaFake && agora < this.targets.sentinelaFake.ate) {
            txt.textContent = `Sentinela Anti-Fake (${Math.ceil((this.targets.sentinelaFake.ate - agora) / 1000)}s)`;
        } else {
            txt.textContent = 'Anti-Mute & Anti-Rep 3x: Livre';
        }
        this.atualizarContador();
    }

    renderizarRadar() {
        const container = this.$('hm-radar-list');
        if (!container) return;
        container.innerHTML = '';

        const entradas = [...this.targets.radarFalantes.entries()].reverse();
        if (entradas.length === 0) {
            const vazio = document.createElement('div');
            vazio.style.cssText = 'color:#72767d; font-size:10.5px; text-align:center; padding:6px 0;';
            vazio.textContent = 'Aguardando falas no quarto...';
            container.appendChild(vazio);
            return;
        }

        entradas.forEach(([idx, info]) => {
            const alvo = this.targets.encontrarAlvoParaUsuario(idx, info.userId, info.name);
            const amigo = this.configStore.estaNaWhitelist(info.name);

            const item = document.createElement('div');
            item.className = `hm-radar-item ${alvo ? 'travado' : (amigo ? 'amigo' : '')}`;

            const main = document.createElement('div');
            main.className = 'hm-radar-main';
            const top = document.createElement('div');
            top.className = 'hm-radar-top';

            const nick = document.createElement('span');
            nick.className = 'hm-radar-nick';
            nick.textContent = `${alvo ? '[ALVO] ' : (amigo ? '[AMIGO] ' : '')}${info.name}`;

            const badges = document.createElement('div');
            badges.style.cssText = 'display:flex; gap:3px; flex-shrink:0;';
            const bBubble = document.createElement('span');
            bBubble.className = 'hm-badge';
            bBubble.textContent = `B${info.bubble}`;
            const bIdx = document.createElement('span');
            bIdx.className = 'hm-badge';
            bIdx.textContent = `#${idx}`;
            badges.appendChild(bBubble);
            badges.appendChild(bIdx);

            top.appendChild(nick);
            top.appendChild(badges);

            const txt = document.createElement('div');
            txt.className = 'hm-radar-text';
            txt.textContent = `${info.isShout ? '[GRITO] ' : ''}${info.texto}`;
            txt.title = info.texto;

            main.appendChild(top);
            main.appendChild(txt);
            main.onclick = () => {
                if (amigo) return this.atualizarStatus(`${info.name} esta nos Amigos.`, '#38bdf8');
                if (alvo) {
                    this.targets.removerAlvoPorKey(alvo.key);
                    this.atualizarStatus(`Alvo ${info.name} removido.`, '#949ba4');
                } else {
                    const u = this.targets.usuariosPorIndex.get(idx);
                    const novo = this.targets.adicionarOuAtualizarAlvo({
                        roomIndex: idx,
                        userId: info.userId,
                        nick: info.name,
                        figure: u?.figure || '',
                        gender: u?.gender || 'M',
                        bubble: info.bubble,
                        isPrimary: true,
                        motivo: 'Radar'
                    });
                    this.mimic.selecionandoAlvo = false;
                    if (novo) {
                        if (this.configStore.cfg.copiarVisual && novo.figure) {
                            this.mimic.enviarPacoteVisual(novo.figure, novo.gender, true);
                        }
                        this.atualizarStatus(`Travado em ${novo.nick} (B${info.bubble})`, '#23a55a');
                    }
                }
                this.atualizarUIEstado();
                this.renderizarAlvosAtivos();
                this.renderizarRadar();
            };

            const btnWhisp = document.createElement('button');
            btnWhisp.className = 'hm-mini-btn whisp';
            btnWhisp.textContent = 'W';
            btnWhisp.onclick = (e) => { e.stopPropagation(); this.selecionarNickParaSussurro(info.name, true); };

            const btnFriend = document.createElement('button');
            btnFriend.className = 'hm-mini-btn';
            btnFriend.style.background = amigo ? '#0284c7' : '#2b2d31';
            btnFriend.textContent = 'A';
            btnFriend.onclick = (e) => { e.stopPropagation(); this.toggleWhitelistNick(info.name); };

            item.appendChild(main);
            if (!info.name.startsWith('Boneco #')) item.appendChild(btnWhisp);
            item.appendChild(btnFriend);
            container.appendChild(item);
        });
    }

    renderizarHeadersInspector() {
        const grid = this.$('hm-headers-grid');
        const st = this.$('hm-headers-status');
        if (!grid || !st) return;

        st.textContent = `Headers (${this.headerManager.nitroDetectado ? 'Nitro OK' : 'Fallback'})`;
        grid.innerHTML = '';

        const keys = [
            'IN_ROOM_READY', 'IN_DESKTOP_VIEW', 'IN_USER_INFO', 'IN_USERS', 'IN_USER_CHANGE',
            'IN_USER_REMOVE', 'IN_TALK', 'IN_SHOUT', 'IN_WHISPER', 'IN_FLOOD_CONTROL',
            'OUT_TALK', 'OUT_SHOUT', 'OUT_WHISPER', 'OUT_ROOM_ENTER', 'OUT_DESKTOP_VIEW', 'OUT_USER_FIGURE'
        ];
        for (const k of keys) {
            const lbl = document.createElement('span');
            lbl.textContent = k;
            lbl.style.color = '#cbd5e1';

            const inp = document.createElement('input');
            inp.type = 'number';
            inp.className = 'hm-input';
            inp.style.padding = '2px 4px';
            inp.value = String(this.headerManager.headers[k]);
            inp.onchange = (e) => {
                const v = parseInt(e.target.value, 10);
                if (this.headerManager.setHeader(k, v, 'override')) {
                    this.configStore.cfg.headerOverrides[k] = v;
                    this.configStore.save(this.targets.alvosMap, true);
                    this.renderizarHeadersInspector();
                }
            };

            const src = document.createElement('span');
            src.className = 'hm-badge';
            src.textContent = this.headerManager.sources[k] || 'def';
            src.style.textAlign = 'center';

            grid.appendChild(lbl);
            grid.appendChild(inp);
            grid.appendChild(src);
        }
    }

    renderizarLogs() {
        const box = this.$('hm-logs-box');
        if (!box) return;
        box.innerHTML = '';
        const entries = this.logger.getEntries(this.logFilter).slice(-80);
        if (entries.length === 0) {
            const empty = document.createElement('div');
            empty.style.color = '#64748b';
            empty.textContent = 'Nenhum evento registrado.';
            box.appendChild(empty);
            return;
        }
        for (const e of entries) {
            const line = document.createElement('div');
            line.className = `hm-log-line ${e.level || 'info'}`;
            line.textContent = `[${e.time}] [${e.category}] ${e.message}`;
            box.appendChild(line);
        }
        box.scrollTop = box.scrollHeight;
    }

    atualizarUIEstado() {
        const btn = this.$('hm-btn-alvo');
        const btnCaca = this.$('hm-btn-caca');
        const btnDisp = this.$('hm-btn-disp-toggle');
        const btnHop = this.$('hm-btn-hop-toggle');
        const ball = this.$('hm-ball');
        if (!btn || !ball || !btnCaca) return;

        const cfg = this.configStore.cfg;
        ball.classList.remove('hm-ativo', 'hm-selecionando', 'hm-caca', 'hm-disp', 'hm-hop');
        btn.className = 'hm-btn';
        btnCaca.className = cfg.autoCacaAtivo ? 'hm-btn hm-btn-purple' : 'hm-btn hm-btn-ghost';
        btnCaca.textContent = cfg.autoCacaAtivo ? 'Auto-Caca: ON' : 'Auto-Caca: OFF';

        if (btnDisp) {
            btnDisp.className = this.disparador.ativo ? 'hm-btn hm-btn-success' : 'hm-btn hm-btn-blue';
            btnDisp.textContent = this.disparador.ativo ? 'Disparando (F8)' : 'Disparar (F8)';
        }
        if (btnHop) {
            btnHop.className = this.hopper.ativo ? 'hm-btn hm-btn-success' : 'hm-btn hm-btn-amber';
            btnHop.textContent = this.hopper.ativo ? 'Pulando (F9)' : 'Iniciar Anti-Kick (F9)';
        }

        if (this.mimic.selecionandoAlvo) {
            btn.classList.add('hm-btn-warn');
            btn.textContent = 'Clique...';
            ball.classList.add('hm-selecionando');
        } else if (this.hopper.ativo) {
            ball.classList.add('hm-hop');
            btn.classList.add(this.targets.mimicAtivo && this.targets.alvosMap.size > 0 ? 'hm-btn-success' : 'hm-btn-primary');
            btn.textContent = this.targets.mimicAtivo && this.targets.alvosMap.size > 0 ? `Alvos (${this.targets.alvosMap.size})` : 'Travar';
        } else if (this.disparador.ativo) {
            ball.classList.add('hm-disp');
            btn.classList.add(this.targets.mimicAtivo && (this.targets.alvosMap.size > 0 || cfg.mimicGeral) ? 'hm-btn-success' : 'hm-btn-primary');
            btn.textContent = this.targets.mimicAtivo && this.targets.alvosMap.size > 0 ? `Alvos (${this.targets.alvosMap.size})` : 'Travar';
        } else if (this.targets.mimicAtivo && (this.targets.alvosMap.size > 0 || cfg.mimicGeral)) {
            btn.classList.add('hm-btn-success');
            btn.textContent = cfg.mimicGeral ? 'Geral ON' : `Alvos (${this.targets.alvosMap.size})`;
            ball.classList.add('hm-ativo');
        } else {
            btn.classList.add('hm-btn-primary');
            btn.textContent = 'Travar';
            if (cfg.autoCacaAtivo) ball.classList.add('hm-caca');
        }
    }

    atualizarIndicadorConexao(conectado) {
        const dot = this.$('hm-ws-dot');
        if (dot) {
            dot.classList.toggle('online', Boolean(conectado));
            dot.title = conectado ? 'WebSocket Conectado' : 'Aguardando conexao';
        }
    }

    atualizarStatus(texto, cor = '#949ba4') {
        const st = this.$('hm-status');
        if (st) {
            st.textContent = texto;
            st.style.color = cor;
        }
    }

    atualizarContador() {
        const el = this.$('hm-count');
        if (el) {
            el.textContent = `Cop:${this.mimic.totalCopiadas} Disp:${this.mimic.totalDisparadas} | ${this.shield.getMsgPerSecond()}/s RTT:${this.shield.rttMsAtual}ms`;
        }
    }
}
