import { contemMencaoOuPalavraChave, ehFalaEmCaps } from './text.js';

export class TargetManager {
    constructor(configStore, logger = null, nowFn = () => Date.now()) {
        this.configStore = configStore;
        this.logger = logger;
        this.now = nowFn;

        this.usuariosPorIndex = new Map();
        this.usuariosPorId = new Map();
        this.usuariosPorNick = new Map();
        this.alvosMap = new Map();

        this.recemChegados = new Map();
        this.radarFalantes = new Map();
        this.sentinelaFake = null;

        this.meuUserId = null;
        this.meuUsername = null;
        this.meuRoomIndex = null;
        this.meuVisualOriginal = null;
        this.mimicAtivo = false;

        this.totalFakesPegos = 0;

        this.falasManuaisRecentes = [];
        this.minhasFalasRecentes = [];

        this.restoreSavedTargets();
    }

    restoreSavedTargets() {
        const cfg = this.configStore.cfg;
        if (cfg.persistirAlvos && Array.isArray(cfg.alvosSalvos) && cfg.alvosSalvos.length > 0) {
            for (const item of cfg.alvosSalvos) {
                if (item && (item.nick || item.userId)) {
                    const key = item.nick ? `nick:${item.nick.toLowerCase()}` : `id:${item.userId}`;
                    this.alvosMap.set(key, {
                        key,
                        userId: item.userId || null,
                        nick: item.nick || `ID:${item.userId}`,
                        roomIndex: null,
                        figure: '',
                        gender: 'M',
                        bubble: 0,
                        inRoom: false,
                        paused: false,
                        lastSpokeAt: 0,
                        autoPokedAt: 0,
                        leftAt: 0,
                        isPrimary: true,
                        motivo: 'Salvo'
                    });
                }
            }
            if (this.alvosMap.size > 0) this.mimicAtivo = true;
        }
    }

    registrarMinhaFala(texto) {
        const agora = this.now();
        this.minhasFalasRecentes.push({ texto: String(texto || '').trim().toLowerCase(), hora: agora });
        while (this.minhasFalasRecentes.length > 0 && (agora - this.minhasFalasRecentes[0].hora) > 10000) {
            this.minhasFalasRecentes.shift();
        }
    }

    registrarFalaManual(texto) {
        this.falasManuaisRecentes.push({ texto: String(texto || '').trim().toLowerCase(), hora: this.now() });
        if (this.falasManuaisRecentes.length > 6) this.falasManuaisRecentes.shift();
    }

    identificarMinhaFala(userIndex, texto, onEcoConfirmado) {
        const limpo = String(texto || '').trim().toLowerCase();
        if (this.meuRoomIndex !== null && userIndex === this.meuRoomIndex) {
            onEcoConfirmado(limpo, true);
            return true;
        }
        const u = this.usuariosPorIndex.get(userIndex);
        if (u && this.meuUsername && u.name.toLowerCase() === this.meuUsername.toLowerCase()) {
            this.meuRoomIndex = userIndex;
            onEcoConfirmado(limpo, true);
            return true;
        }

        const agora = this.now();
        const idxManual = this.falasManuaisRecentes.findIndex(f => (agora - f.hora <= 2500) && f.texto === limpo);
        if (idxManual !== -1) {
            this.meuRoomIndex = userIndex;
            this.falasManuaisRecentes.splice(idxManual, 1);
            return true;
        }

        const idxMimic = this.minhasFalasRecentes.findIndex(f => (agora - f.hora <= 10000) && f.texto === limpo);
        if (idxMimic !== -1) {
            if (this.meuRoomIndex === null) this.meuRoomIndex = userIndex;
            onEcoConfirmado(limpo, false);
            return true;
        }
        return false;
    }

    encontrarAlvoParaUsuario(roomIndex, userId = null, nick = null) {
        const lowNick = nick ? nick.trim().toLowerCase() : null;
        for (const alvo of this.alvosMap.values()) {
            if (roomIndex !== null && roomIndex !== undefined && alvo.roomIndex === roomIndex) return alvo;
            if (userId && alvo.userId && alvo.userId === userId) return alvo;
            if (lowNick && alvo.nick && alvo.nick.toLowerCase() === lowNick) return alvo;
        }
        return null;
    }

    _resolverChave(finalNick, finalId, finalIdx) {
        if (finalNick && !finalNick.startsWith('Boneco #') && !finalNick.startsWith('ID:')) {
            return `nick:${finalNick.toLowerCase()}`;
        }
        if (finalId) return `id:${finalId}`;
        return `idx:${finalIdx}`;
    }

    adicionarOuAtualizarAlvo({ roomIndex = null, userId = null, nick = null, figure = '', gender = 'M', bubble = 0, isPrimary = true, motivo = 'Manual' }) {
        const u = (roomIndex !== null ? this.usuariosPorIndex.get(roomIndex) : null)
            || (userId ? this.usuariosPorId.get(userId) : null)
            || (nick ? this.usuariosPorNick.get(nick.toLowerCase()) : null);

        const finalId = userId || u?.id || null;
        const finalNick = (nick && !nick.startsWith('Boneco #'))
            ? nick
            : (u?.name || (roomIndex !== null ? `Boneco #${roomIndex}` : (finalId ? `ID:${finalId}` : '')));
        const finalIdx = roomIndex !== null ? roomIndex : (u ? u.roomIndex : null);
        const finalFig = figure || u?.figure || '';
        const finalGender = gender || u?.gender || 'M';

        if (!finalNick && !finalId && finalIdx === null) return null;
        if (this.configStore.estaNaWhitelist(finalNick)) return null;
        if (finalIdx !== null && this.meuRoomIndex !== null && finalIdx === this.meuRoomIndex) return null;
        if (finalId && this.meuUserId && finalId === this.meuUserId) return null;
        if (this.meuUsername && finalNick && finalNick.toLowerCase() === this.meuUsername.toLowerCase()) return null;

        const existente = this.encontrarAlvoParaUsuario(finalIdx, finalId, finalNick);
        if (existente) {
            if (finalId) existente.userId = finalId;
            if (finalNick && !finalNick.startsWith('Boneco #') && !finalNick.startsWith('ID:')) existente.nick = finalNick;
            if (finalIdx !== null) existente.roomIndex = finalIdx;
            if (finalFig) existente.figure = finalFig;
            if (finalGender) existente.gender = finalGender;
            if (bubble > 0) existente.bubble = bubble;
            existente.inRoom = finalIdx !== null && this.usuariosPorIndex.has(finalIdx);
            if (isPrimary) existente.isPrimary = true;
            if (motivo && isPrimary) existente.motivo = motivo;

            const desiredKey = this._resolverChave(existente.nick, existente.userId, existente.roomIndex);
            if (desiredKey !== existente.key) {
                this.alvosMap.delete(existente.key);
                existente.key = desiredKey;
                this.alvosMap.set(desiredKey, existente);
            }

            this.mimicAtivo = true;
            this.configStore.save(this.alvosMap);
            return existente;
        }

        if (!isPrimary) {
            const autos = [...this.alvosMap.values()].filter(a => !a.isPrimary);
            if (autos.length >= 2) {
                autos.sort((a, b) => (a.lastSpokeAt || 0) - (b.lastSpokeAt || 0));
                this.alvosMap.delete(autos[0].key);
            }
        }

        const key = this._resolverChave(finalNick, finalId, finalIdx);
        const novo = {
            key,
            userId: finalId,
            nick: finalNick,
            roomIndex: finalIdx,
            figure: finalFig,
            gender: finalGender,
            bubble: bubble || 0,
            inRoom: finalIdx !== null && this.usuariosPorIndex.has(finalIdx),
            paused: false,
            lastSpokeAt: this.now(),
            autoPokedAt: 0,
            leftAt: 0,
            isPrimary,
            motivo
        };
        this.alvosMap.set(key, novo);
        this.mimicAtivo = true;
        this.configStore.save(this.alvosMap);
        return novo;
    }

    removerAlvoPorKey(key) {
        this.alvosMap.delete(key);
        const cfg = this.configStore.cfg;
        if (this.alvosMap.size === 0 && !cfg.mimicGeral && !cfg.autoCacaAtivo) {
            this.mimicAtivo = false;
        }
        this.configStore.save(this.alvosMap);
    }

    removerAlvoPorNickOuIdx(roomIndex, nick) {
        const alvo = this.encontrarAlvoParaUsuario(roomIndex, null, nick);
        if (alvo) this.removerAlvoPorKey(alvo.key);
    }

    togglePauseAlvo(key) {
        const alvo = this.alvosMap.get(key);
        if (!alvo) return null;
        alvo.paused = !alvo.paused;
        return alvo;
    }

    alvosPrincipaisEstaoInativos() {
        const primarios = [...this.alvosMap.values()].filter(a => a.isPrimary);
        if (primarios.length === 0) return true;
        if (!this.configStore.cfg.trocarSeCalar) return false;

        const agora = this.now();
        const limiteMs = Math.max(5, Number(this.configStore.cfg.tempoCaladoSeg) || 20) * 1000;
        const algumAtivo = primarios.some(a => !a.paused && a.inRoom && a.lastSpokeAt > 0 && (agora - a.lastSpokeAt) < limiteMs);
        return !algumAtivo;
    }

    limparEstadoDoQuarto() {
        this.usuariosPorIndex.clear();
        this.usuariosPorId.clear();
        this.usuariosPorNick.clear();
        this.radarFalantes.clear();
        this.recemChegados.clear();
        this.sentinelaFake = null;
        this.meuRoomIndex = null;

        for (const [key, alvo] of [...this.alvosMap.entries()]) {
            if (!alvo.isPrimary || (!alvo.userId && (!alvo.nick || alvo.nick.startsWith('Boneco #')))) {
                this.alvosMap.delete(key);
            } else {
                alvo.roomIndex = null;
                alvo.inRoom = false;
            }
        }

        const cfg = this.configStore.cfg;
        if (this.alvosMap.size === 0 && !cfg.mimicGeral && !cfg.autoCacaAtivo) {
            this.mimicAtivo = false;
        }
    }

    onUsersBatch(players) {
        const agora = this.now();
        const salaJaCarregada = this.usuariosPorIndex.size > 0;
        let meuAvatarEntrouAgora = false;
        const eventos = [];

        for (const p of players) {
            const userObj = {
                id: p.id,
                name: p.name,
                roomIndex: p.roomIndex,
                figure: p.figure,
                gender: p.gender,
                enteredAt: agora
            };
            this.usuariosPorIndex.set(p.roomIndex, userObj);
            this.usuariosPorId.set(p.id, userObj);
            this.usuariosPorNick.set(p.name.toLowerCase(), userObj);

            if ((this.meuUserId && p.id === this.meuUserId) || (this.meuUsername && p.name.toLowerCase() === this.meuUsername.toLowerCase())) {
                this.meuRoomIndex = p.roomIndex;
                if (p.figure && !this.meuVisualOriginal) {
                    this.meuVisualOriginal = { figure: p.figure, gender: p.gender || 'M' };
                }
                meuAvatarEntrouAgora = true;
                continue;
            }

            const alvoExistente = this.encontrarAlvoParaUsuario(null, p.id, p.name);
            if (alvoExistente) {
                alvoExistente.roomIndex = p.roomIndex;
                alvoExistente.userId = p.id;
                alvoExistente.nick = p.name;
                alvoExistente.figure = p.figure;
                alvoExistente.gender = p.gender;
                alvoExistente.inRoom = true;
                alvoExistente.leftAt = 0;
                alvoExistente.lastSpokeAt = agora;
                this.mimicAtivo = true;
                eventos.push({ type: 'reacquired', alvo: alvoExistente });
            } else if (salaJaCarregada && this.configStore.cfg.antiFake && !this.configStore.estaNaWhitelist(p.name)) {
                this.recemChegados.set(p.roomIndex, userObj);
                if (this.sentinelaFake && agora < this.sentinelaFake.ate) {
                    if (this.sentinelaFake.refFigure && p.figure && p.figure === this.sentinelaFake.refFigure) {
                        const fake = this.adicionarOuAtualizarAlvo({
                            roomIndex: p.roomIndex,
                            userId: p.id,
                            nick: p.name,
                            figure: p.figure,
                            gender: p.gender,
                            isPrimary: false,
                            motivo: 'Fake (Visual)'
                        });
                        if (fake) {
                            this.totalFakesPegos++;
                            eventos.push({ type: 'fake_visual', alvo: fake });
                        }
                    }
                }
            }
        }

        return { meuAvatarEntrouAgora, salaJaCarregada, eventos };
    }

    onUserChange({ roomIndex, figure, gender }) {
        const u = this.usuariosPorIndex.get(roomIndex);
        if (u) {
            if (figure) u.figure = figure;
            if (gender) u.gender = gender;
        }
        const alvo = this.encontrarAlvoParaUsuario(roomIndex, u?.id, u?.name);
        if (alvo) {
            if (figure) alvo.figure = figure;
            if (gender) alvo.gender = gender;
            return alvo;
        }
        return null;
    }

    onUserRemove(roomIndex) {
        const u = this.usuariosPorIndex.get(roomIndex);
        if (u) {
            this.usuariosPorId.delete(u.id);
            this.usuariosPorNick.delete(u.name.toLowerCase());
        }
        this.usuariosPorIndex.delete(roomIndex);
        this.recemChegados.delete(roomIndex);

        const alvo = this.encontrarAlvoParaUsuario(roomIndex, u?.id, u?.name);
        if (alvo) {
            alvo.inRoom = false;
            alvo.roomIndex = null;
            alvo.leftAt = this.now();

            if (this.configStore.cfg.antiFake) {
                this.sentinelaFake = {
                    ate: this.now() + 45000,
                    refNick: alvo.nick,
                    refBubble: alvo.bubble,
                    refFigure: alvo.figure
                };
            }
        }
        return alvo;
    }

    registrarNoRadar(userIndex, userObj, texto, bubbleStyle, isShout) {
        const nome = userObj ? userObj.name : `Boneco #${userIndex}`;
        this.radarFalantes.delete(userIndex);
        this.radarFalantes.set(userIndex, {
            name: nome,
            userId: userObj?.id || null,
            texto,
            bubble: bubbleStyle,
            isShout,
            hora: new Date(this.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        });
        while (this.radarFalantes.size > 10) {
            this.radarFalantes.delete(this.radarFalantes.keys().next().value);
        }
    }

    avaliarAutoCacaEAntiFake(userIndex, userObj, texto, bubbleStyle, isShout, baitInfo) {
        const nome = userObj ? userObj.name : `Boneco #${userIndex}`;
        if (this.configStore.estaNaWhitelist(nome)) return null;

        const cfg = this.configStore.cfg;
        const agora = this.now();
        const revTexto = [...texto].reverse().join('');
        const citouVc = contemMencaoOuPalavraChave(texto, this.meuUsername, cfg.palavrasChave) ||
            contemMencaoOuPalavraChave(revTexto, this.meuUsername, cfg.palavrasChave);

        if (cfg.antiFake && this.sentinelaFake && agora < this.sentinelaFake.ate) {
            const novo = this.recemChegados.get(userIndex);
            if (novo && (agora - novo.enteredAt) <= 60000) {
                let pontos = 1;
                const motivos = [];
                if (this.sentinelaFake.refBubble > 0 && bubbleStyle === this.sentinelaFake.refBubble) { pontos += 2; motivos.push('balao'); }
                if (ehFalaEmCaps(texto)) { pontos += 2; motivos.push('CAPS'); }
                if (citouVc) { pontos += 3; motivos.push('mencao'); }
                if (isShout) { pontos += 1; motivos.push('grito'); }
                if (baitInfo.emBait) { pontos += 2; motivos.push('flood'); }

                if (pontos >= 2) {
                    const fake = this.adicionarOuAtualizarAlvo({
                        roomIndex: userIndex,
                        userId: userObj?.id,
                        nick: userObj?.name,
                        figure: userObj?.figure,
                        gender: userObj?.gender,
                        bubble: bubbleStyle,
                        isPrimary: false,
                        motivo: `Fake (${motivos[0] || 'Alt'})`
                    });
                    if (fake) {
                        this.totalFakesPegos++;
                        this.logger?.log('mimic', `Conta fake travada: ${fake.nick} (${motivos.join('+')})`, 'warn');
                        return { alvo: fake, tipo: 'fake', motivos };
                    }
                }
            }
        }

        if (!cfg.autoCacaAtivo) return null;
        if (!this.alvosPrincipaisEstaoInativos()) return null;

        let motivo = null;
        if (cfg.cacaMencao && citouVc) motivo = 'Citou vc';
        else if (cfg.cacaCaps && ehFalaEmCaps(texto)) motivo = 'CAPS';
        else if (cfg.cacaGrito && isShout) motivo = 'Grito';
        else if (cfg.cacaFlood && baitInfo.emBait) motivo = 'Flood';

        if (!motivo) return null;

        const alvo = this.adicionarOuAtualizarAlvo({
            roomIndex: userIndex,
            userId: userObj?.id,
            nick: userObj?.name,
            figure: userObj?.figure,
            gender: userObj?.gender,
            bubble: bubbleStyle,
            isPrimary: false,
            motivo
        });
        if (alvo) {
            this.logger?.log('mimic', `Auto-Caca travou em ${alvo.nick} (${motivo})`);
            return { alvo, tipo: 'caca', motivos: [motivo] };
        }
        return null;
    }
}
