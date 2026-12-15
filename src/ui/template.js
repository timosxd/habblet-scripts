import { SUITE_VERSION } from '../constants.js';

export function buildPanelHtml() {
    return `
        <div class="hm-header" id="hm-drag">
            <div class="hm-title">
                <span class="hm-dot" id="hm-ws-dot"></span>
                <span>MIMIC v${SUITE_VERSION}</span>
            </div>
            <div class="hm-head-actions">
                <button class="hm-btn-panic" id="hm-btn-panic" title="Parar TUDO (Shift+Esc)">STOP</button>
                <button class="hm-btn-ghost" id="hm-btn-export" title="Exportar JSON">Exp</button>
                <button class="hm-btn-ghost" id="hm-btn-import" title="Importar JSON">Imp</button>
                <input type="file" id="hm-import-file" accept=".json,application/json" style="display:none;">
                <span class="hm-close" id="hm-close" title="Ocultar (F2)">X</span>
            </div>
        </div>

        <div class="hm-shield-bar" id="hm-shield-bar">
            <span id="hm-shield-txt">Anti-Mute & Anti-Rep 3x: Livre</span>
            <b id="hm-shield-quota">0/5</b>
            <div class="hm-shield-fill" id="hm-shield-fill" style="width:0%"></div>
        </div>

        <div class="hm-field" style="margin-bottom:7px;">
            <label for="hm-perfil" style="font-weight:700; color:#cbd5e1;">Velocidade Chat:</label>
            <select class="hm-select" id="hm-perfil" style="width:196px;">
                <option value="ultra">Ultra-Rapido (260ms)</option>
                <option value="turbo">Rapido Padrao (420ms)</option>
                <option value="seguro">Seguro (750ms)</option>
                <option value="custom">Personalizado (Logs/Cfg)</option>
            </select>
        </div>

        <div class="hm-tabs">
            <button class="hm-tab" id="hm-tab-mimic">Mimic</button>
            <button class="hm-tab" id="hm-tab-disp">Disparador</button>
            <button class="hm-tab" id="hm-tab-hop">Entra/Sai</button>
            <button class="hm-tab" id="hm-tab-logs">Logs/Cfg</button>
        </div>

        <div id="hm-view-mimic">
            <div class="hm-btn-row">
                <button class="hm-btn hm-btn-primary" id="hm-btn-alvo">Travar</button>
                <button class="hm-btn hm-btn-ghost" id="hm-btn-caca" style="flex:1.1; font-size:11px;">Auto-Caca: OFF</button>
                <button class="hm-btn hm-btn-danger" id="hm-btn-parar" style="flex:0.65;">Parar</button>
            </div>

            <div class="hm-card">
                <div class="hm-card-title">
                    <span>Alvos Travados</span>
                    <div style="display:flex; gap:6px; align-items:center;">
                        <button class="hm-btn-ghost" id="hm-btn-restore-vis" title="Restaurar meu visual original">Rest. Vis</button>
                        <label style="display:flex; align-items:center; gap:3px; cursor:pointer; text-transform:none; color:#cbd5e1;">
                            <input type="checkbox" id="hm-chk-persist"> F5
                        </label>
                    </div>
                </div>
                <div style="display:flex; gap:4px; margin-bottom:5px;">
                    <input class="hm-input" id="hm-manual-nick" type="text" placeholder="Travar nick direto (Enter)..." style="flex:1;">
                    <button class="hm-mini-btn poke" id="hm-btn-add-nick">+</button>
                </div>
                <div class="hm-targets-list" id="hm-targets-list"></div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title">
                    <span>Radar (Trava | Sussurro | Amigo)</span>
                    <button class="hm-btn-ghost" id="hm-btn-limpar-radar">Limpar</button>
                </div>
                <div class="hm-radar-list" id="hm-radar-list"></div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title"><span>Auto-Cacador & Anti-Fake</span></div>
                <div class="hm-grid-checks" style="margin-top:0; margin-bottom:6px;">
                    <label class="hm-check"><input type="checkbox" id="hm-chk-caps"> Pegar CAPS</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-fake"> Anti-Fake (Alt)</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-mencao"> Citou meu nick</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-cgrito"> Quem gritar</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-cflood"> Quem floodar</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-trocar"> Se calar->cacar</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-autopoke"> Auto-cutucar</label>
                </div>
                <div class="hm-field">
                    <label for="hm-kw">Palavras gatilho:</label>
                    <input class="hm-input" id="hm-kw" type="text" placeholder="Ex: termo1, termo2" style="width:176px;">
                </div>
                <div class="hm-field">
                    <label for="hm-poke">Cutucada / Calado(s):</label>
                    <div style="display:flex; gap:4px; width:176px;">
                        <input class="hm-input" id="hm-poke" type="text" maxlength="40" style="flex:1;">
                        <input class="hm-input" id="hm-calado" type="number" min="5" max="180" style="width:48px;">
                    </div>
                </div>
                <div class="hm-field">
                    <label for="hm-whitelist">Amigos (ignorar):</label>
                    <input class="hm-input" id="hm-whitelist" type="text" placeholder="nick1, nick2" style="width:176px;">
                </div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title"><span>Balao, Visual, Texto & Protecao</span></div>
                <div class="hm-field">
                    <label for="hm-modo">Texto / Delay:</label>
                    <div style="display:flex; gap:4px; width:182px;">
                        <select class="hm-select" id="hm-modo" style="flex:1;">
                            <option value="normal">Fiel</option>
                            <option value="sarcasmo">aLtErNaDo</option>
                            <option value="gago">G-g-gago</option>
                            <option value="caps">CAPS</option>
                            <option value="espacado">E s p a c o</option>
                            <option value="invertido">Invertido</option>
                            <option value="inv_palavras">Inv. Palavras</option>
                            <option value="uwu">UwU</option>
                            <option value="glitch">Glitch</option>
                            <option value="l33t">L33t</option>
                            <option value="vaporwave">Vaporwave</option>
                            <option value="eco_final">Eco final...</option>
                            <option value="aleatorio">Aleatorio</option>
                        </select>
                        <select class="hm-select" id="hm-delay" style="width:64px;">
                            <option value="50">50ms</option>
                            <option value="80">80ms</option>
                            <option value="150">150ms</option>
                            <option value="300">300ms</option>
                            <option value="600">600ms</option>
                        </select>
                    </div>
                </div>
                <div class="hm-field">
                    <label for="hm-pref">Pref / Suf / Balao:</label>
                    <div style="display:flex; gap:4px; width:182px;">
                        <input class="hm-input" id="hm-pref" type="text" maxlength="20" placeholder="Pref" style="width:62px;">
                        <input class="hm-input" id="hm-suf" type="text" maxlength="20" placeholder="Suf" style="width:62px;">
                        <input class="hm-input" id="hm-balao" type="number" min="0" max="99999" style="width:50px;">
                    </div>
                </div>
                <div class="hm-grid-checks">
                    <label class="hm-check"><input type="checkbox" id="hm-chk-antirev"> Anti-Reverso</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-balao"> Copiar balao</label>
                    <label class="hm-check" style="color:#fcd34d; font-weight:700;"><input type="checkbox" id="hm-chk-visual"> Copiar visual</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-grito"> Copiar grito</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-imitar-whisp"> Copiar sussurro</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-var"> Anti-Rep 3x</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-bait"> Anti-Bait</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-merge"> Agrupar rajada</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-cmd"> Sem comandos</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-link"> Sem links</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-eco"> Eco (2x)</label>
                    <label class="hm-check"><input type="checkbox" id="hm-chk-geral"> Imitar TODOS</label>
                </div>
            </div>
        </div>

        <div id="hm-view-disp" style="display:none;">
            <div class="hm-btn-row">
                <button class="hm-btn hm-btn-blue" id="hm-btn-disp-toggle">Disparar (F8)</button>
                <button class="hm-btn hm-btn-danger" id="hm-btn-disp-stop" style="flex:0.55;">Parar</button>
            </div>

            <div class="hm-card">
                <div class="hm-card-title"><span>Canal & Destino</span></div>
                <div class="hm-field">
                    <label for="hm-disp-canal">Enviar como:</label>
                    <select class="hm-select" id="hm-disp-canal" style="width:190px;">
                        <option value="talk">Chat Normal</option>
                        <option value="shout">Grito</option>
                        <option value="whisper">Sussurro</option>
                    </select>
                </div>
                <div id="hm-disp-whisper-box" style="display:none; margin-top:6px;">
                    <div class="hm-field">
                        <label for="hm-disp-nick">Nick(s) sussurro:</label>
                        <div style="display:flex; gap:4px; width:190px;">
                            <input class="hm-input" id="hm-disp-nick" type="text" placeholder="nick1, nick2..." style="flex:1;">
                            <button class="hm-mini-btn poke" id="hm-btn-pull-target">Alvo</button>
                        </div>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:4px;">
                        <input class="hm-input" id="hm-disp-room-search" type="text" placeholder="Filtrar jogador na sala..." style="flex:1;">
                        <label class="hm-check" style="font-size:10px;"><input type="checkbox" id="hm-disp-only-room"> So sala</label>
                    </div>
                    <div class="hm-room-pills" id="hm-disp-room-pills"></div>
                </div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title">
                    <span>Mensagens (1 por linha)</span>
                    <span style="font-size:9px; color:#38bdf8; text-transform:none;">{nick} {seq} {rand:4} {time}</span>
                </div>
                <div style="display:flex; gap:4px; margin-bottom:5px;">
                    <select class="hm-select" id="hm-disp-packs" style="flex:1;"></select>
                    <button class="hm-btn-ghost" id="hm-btn-pack-load">Carregar</button>
                    <button class="hm-btn-ghost" id="hm-btn-pack-save">Salvar</button>
                    <button class="hm-btn-ghost" id="hm-btn-pack-del">Del</button>
                </div>
                <textarea class="hm-textarea" id="hm-disp-msgs" placeholder="Uma mensagem por linha..."></textarea>
                <div class="hm-preview-meta" id="hm-disp-preview">Preview: aguardando texto</div>

                <div class="hm-field" style="margin-top:6px;">
                    <label for="hm-disp-ordem">Ordem / Balao:</label>
                    <div style="display:flex; gap:4px; width:190px;">
                        <select class="hm-select" id="hm-disp-ordem" style="flex:1;">
                            <option value="seq">Sequencial</option>
                            <option value="rand">Aleatorio (sem rep)</option>
                        </select>
                        <input class="hm-input" id="hm-disp-balao" type="number" min="0" max="99999" style="width:50px;">
                    </div>
                </div>

                <div class="hm-field">
                    <label class="hm-check"><input type="checkbox" id="hm-disp-loop"> Loop continuo</label>
                    <div style="display:flex; align-items:center; gap:4px;">
                        <span style="font-size:10px; color:#94a3b8;">ou Qtd:</span>
                        <input class="hm-input" id="hm-disp-qtd" type="number" min="1" max="500" style="width:56px;">
                    </div>
                </div>

                <div class="hm-grid-checks">
                    <label class="hm-check"><input type="checkbox" id="hm-disp-estilo"> Estilo Mimic</label>
                    <label class="hm-check"><input type="checkbox" id="hm-disp-antirep"> Anti-Rep 3x</label>
                </div>
            </div>
        </div>

        <div id="hm-view-hop" style="display:none;">
            <div class="hm-btn-row">
                <button class="hm-btn hm-btn-amber" id="hm-btn-hop-toggle">Iniciar Anti-Kick (F9)</button>
                <button class="hm-btn hm-btn-danger" id="hm-btn-hop-stop" style="flex:0.55;">Parar</button>
            </div>

            <div class="hm-card">
                <div class="hm-card-title"><span>Quarto Alvo</span></div>
                <div class="hm-field">
                    <label for="hm-hop-roomid">ID do Quarto:</label>
                    <div style="display:flex; gap:4px; width:190px;">
                        <input class="hm-input" id="hm-hop-roomid" type="text" placeholder="Entre num quarto..." style="flex:1;">
                        <button class="hm-mini-btn poke" id="hm-btn-hop-pull">ID</button>
                    </div>
                </div>
                <div class="hm-field">
                    <label for="hm-hop-pass">Senha (opcional):</label>
                    <input class="hm-input" id="hm-hop-pass" type="text" placeholder="Opcional" style="width:190px;">
                </div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title">
                    <span>Frases Alternadas</span>
                    <label style="display:flex; align-items:center; gap:3px; cursor:pointer; text-transform:none; color:#cbd5e1;">
                        <input type="checkbox" id="hm-hop-falar"> Falar
                    </label>
                </div>
                <div id="hm-hop-next-preview" style="font-size:10px; color:#fcd34d; margin-bottom:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></div>
                <textarea class="hm-textarea" id="hm-hop-msgs" placeholder="Uma frase por linha..."></textarea>

                <div class="hm-field" style="margin-top:6px;">
                    <label for="hm-hop-canal">Canal / Balao:</label>
                    <div style="display:flex; gap:4px; width:190px;">
                        <select class="hm-select" id="hm-hop-canal" style="flex:1;">
                            <option value="talk">Normal</option>
                            <option value="shout">Grito</option>
                            <option value="whisper">Sussurro</option>
                        </select>
                        <input class="hm-input" id="hm-hop-balao" type="number" min="0" max="99999" style="width:50px;">
                    </div>
                </div>

                <div class="hm-field" id="hm-hop-whisper-box" style="display:none;">
                    <label for="hm-hop-nick">Nick(s) sussurro:</label>
                    <input class="hm-input" id="hm-hop-nick" type="text" placeholder="nick1, nick2..." style="width:190px;">
                </div>

                <div class="hm-field">
                    <label for="hm-hop-ordem">Rotacao de frases:</label>
                    <select class="hm-select" id="hm-hop-ordem" style="width:190px;">
                        <option value="seq">Sequencial</option>
                        <option value="rand">Aleatorio (sem repetir)</option>
                    </select>
                </div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title"><span>Velocidade Entra/Sai vs Fala</span></div>
                <div class="hm-preset-row">
                    <button class="hm-preset-btn" id="hm-preset-insano">Insano</button>
                    <button class="hm-preset-btn" id="hm-preset-antikick">Anti-Kick</button>
                    <button class="hm-preset-btn" id="hm-preset-estavel">Estavel</button>
                </div>
                <div class="hm-field">
                    <label for="hm-hop-modo-espera">Modo de espera:</label>
                    <select class="hm-select" id="hm-hop-modo-espera" style="width:165px;">
                        <option value="continuo">Pulo continuo (Anti-Kick)</option>
                        <option value="aguardar_fora">Aguardar fora p/ falar</option>
                    </select>
                </div>
                <div class="hm-field">
                    <label for="hm-hop-intfala" style="color:#86efac; font-weight:700;">Intervalo fala (ms):</label>
                    <input class="hm-input" id="hm-hop-intfala" type="number" min="300" max="15000" step="100" style="width:74px; border-color:#23a55a;">
                </div>
                <div class="hm-field">
                    <label for="hm-hop-dfalar">Falar apos entrar (ms):</label>
                    <input class="hm-input" id="hm-hop-dfalar" type="number" min="0" max="5000" step="5" style="width:74px;">
                </div>
                <div class="hm-field">
                    <label for="hm-hop-dsair">Sair apos falar (ms):</label>
                    <input class="hm-input" id="hm-hop-dsair" type="number" min="15" max="5000" step="5" style="width:74px;">
                </div>
                <div class="hm-field">
                    <label for="hm-hop-dfora">Reentrar apos sair (ms):</label>
                    <input class="hm-input" id="hm-hop-dfora" type="number" min="0" max="5000" step="5" style="width:74px;">
                </div>
                <div class="hm-field" style="margin-top:4px;">
                    <label class="hm-check"><input type="checkbox" id="hm-hop-loop"> Full-Time</label>
                    <div style="display:flex; align-items:center; gap:4px;">
                        <span style="font-size:10px; color:#94a3b8;">ou Qtd:</span>
                        <input class="hm-input" id="hm-hop-qtd" type="number" min="1" max="500" style="width:54px;">
                    </div>
                </div>
                <div class="hm-grid-checks">
                    <label class="hm-check"><input type="checkbox" id="hm-hop-antimute"> Anti-Mute</label>
                    <label class="hm-check"><input type="checkbox" id="hm-hop-antirep"> Anti-Rep 3x</label>
                </div>
            </div>
        </div>

        <div id="hm-view-logs" style="display:none;">
            <div class="hm-card">
                <div class="hm-card-title">
                    <span>Auto-Reply (gatilho =&gt; resposta)</span>
                    <label class="hm-check" style="text-transform:none;"><input type="checkbox" id="hm-ar-ativo"> Ativo</label>
                </div>
                <textarea class="hm-textarea" id="hm-ar-regras" style="min-height:54px;" placeholder="oi|ola => salve {nick}!&#10;mimic => sou eu nao {rand:3}"></textarea>
                <div class="hm-field" style="margin-top:4px;">
                    <label for="hm-ar-cd">Cooldown p/ usuario (ms):</label>
                    <input class="hm-input" id="hm-ar-cd" type="number" min="1000" max="60000" step="500" style="width:78px;">
                </div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title"><span>Rede & Perfil Customizado</span></div>
                <div class="hm-field">
                    <label for="hm-ws-filter">Filtro WebSocket URL:</label>
                    <input class="hm-input" id="hm-ws-filter" type="text" placeholder="game" style="width:155px;">
                </div>
                <div class="hm-field">
                    <label>Gap / Curta / Longa:</label>
                    <div style="display:flex; gap:3px; width:175px;">
                        <input class="hm-input" id="hm-cust-gap" type="number" min="100" max="5000" title="MinGap ms" style="width:56px;">
                        <input class="hm-input" id="hm-cust-curta" type="number" min="1" max="30" title="MaxCurta" style="width:56px;">
                        <input class="hm-input" id="hm-cust-longa" type="number" min="1" max="60" title="MaxLonga" style="width:56px;">
                    </div>
                </div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title">
                    <span id="hm-headers-status">Headers Nitro</span>
                    <div style="display:flex; gap:4px;">
                        <button class="hm-btn-ghost" id="hm-btn-rescan-headers">Re-escanear</button>
                        <button class="hm-btn-ghost" id="hm-btn-reset-cfg">Reset Cfg</button>
                    </div>
                </div>
                <div class="hm-headers-grid" id="hm-headers-grid"></div>
            </div>

            <div class="hm-card">
                <div class="hm-card-title">
                    <span>Logs em Tempo Real</span>
                    <div style="display:flex; gap:4px; align-items:center;">
                        <select class="hm-select" id="hm-log-filter" style="padding:2px 4px; font-size:9.5px;">
                            <option value="all">Todos</option>
                            <option value="proto">Proto</option>
                            <option value="mimic">Mimic</option>
                            <option value="shield">Shield</option>
                            <option value="hop">Hop</option>
                            <option value="disp">Disp</option>
                            <option value="err">Erros</option>
                        </select>
                        <button class="hm-btn-ghost" id="hm-btn-log-copy">Copiar</button>
                        <button class="hm-btn-ghost" id="hm-btn-log-clear">Limpar</button>
                    </div>
                </div>
                <div class="hm-logs-box" id="hm-logs-box"></div>
            </div>
        </div>

        <div class="hm-footer" id="hm-status">Pronto.</div>
        <div class="hm-shortcuts">
            <span>F2:Menu F4:Mimic F8:Disp F9:Hop Shift+Esc:STOP</span>
            <span id="hm-count">Cop:0 Disp:0 | 0.0/s RTT:0ms</span>
        </div>
    `;
}
