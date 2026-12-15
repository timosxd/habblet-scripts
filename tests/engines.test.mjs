import assert from 'node:assert/strict';
import test from 'node:test';
import { ConfigStore } from '../src/config.js';
import { AntiRepeatEngine } from '../src/engines/antirep.js';
import { DisparadorEngine } from '../src/engines/disparador.js';
import { HopperFSM } from '../src/engines/hopper.js';
import { MimicEngine } from '../src/engines/mimic.js';
import { AdaptiveAntiMuteShield } from '../src/engines/shield.js';
import { TargetManager } from '../src/engines/targets.js';
import {
    avaliarAutoReply,
    ehComandoOuLinkBloqueado,
    expandirTemplateMensagem,
    pareceJaInvertido,
    transformarTexto
} from '../src/engines/text.js';
import { NitroHeaderManager } from '../src/protocol/headers.js';
import { limitarBytesUTF8, textEncoder } from '../src/utils.js';

function createMemoryStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v))
    };
}

test('limitarBytesUTF8 nao parte surrogate pairs / emojis', () => {
    const s = 'abc🔥🔥🔥🔥🔥';
    const limited = limitarBytesUTF8(s, 9); // 3 bytes ASCII + 1 emoji (4 bytes) = 7 bytes; segundo emoji (11) nao cabe
    assert.equal(limited, 'abc🔥');
    assert.ok(textEncoder.encode(limited).byteLength <= 9);
    assert.ok(!/[\uD800-\uDFFF]/.test(limited.replace(/\p{Emoji}/gu, '')));
});

test('AdaptiveAntiMuteShield nao sofre decay em multiplas leituras de getWaitMs() e respeita backoff', () => {
    let fakeNow = 100000;
    const store = new ConfigStore(createMemoryStorage());
    store.cfg.perfilAntiMute = 'turbo'; // minGapMs = 420
    const shield = new AdaptiveAntiMuteShield(store, null, () => fakeNow, () => fakeNow);

    shield.registrarBackoffFlood();
    assert.equal(shield.adaptiveGapScale, 1.25);

    // Multiplas leituras no tick de HUD (300ms depois) nao devem reduzir adaptiveGapScale
    fakeNow += 300;
    shield.getWaitMs();
    shield.getWaitMs();
    shield.getWaitMs();
    assert.equal(shield.adaptiveGapScale, 1.25);

    // Apos 15s sem flood, um unico decay deve reduzir apenas 10% (1.25 * 0.9 = 1.125)
    fakeNow += 15000;
    shield.getWaitMs();
    assert.equal(shield.adaptiveGapScale, 1.125);
    shield.getWaitMs();
    assert.equal(shield.adaptiveGapScale, 1.125); // nao decai duas vezes seguidas
});

test('AdaptiveAntiMuteShield FIFO de ecos e isencao de hopper/saida de quarto', () => {
    let fakeNow = 5000;
    const store = new ConfigStore(createMemoryStorage());
    const shield = new AdaptiveAntiMuteShield(store, null, () => fakeNow, () => fakeNow);

    shield.registrarEcoPendente('oi', 0, 'mimic');
    fakeNow += 20;
    shield.registrarEcoPendente('oi', 0, 'mimic');
    assert.equal(shield.ecosPendentes.get('oi').length, 2);

    fakeNow += 30;
    shield.confirmarEcoServidor('oi');
    assert.equal(shield.ecosPendentes.get('oi').length, 1);
    assert.equal(shield.rttMsAtual, 50);

    // Hopper nunca cria eco pendente
    shield.registrarEcoPendente('pulo', 0, 'hopper');
    assert.equal(shield.ecosPendentes.has('pulo'), false);

    // onRoomExit cancela pendencias restantes
    shield.onRoomExit();
    assert.equal(shield.ecosPendentes.size, 0);
});

test('AntiRepeatEngine evita repeticao 3x, funciona inversao sarcasmo e nao estoura 98 bytes', () => {
    let fakeNow = 10000;
    const store = new ConfigStore(createMemoryStorage());
    store.cfg.modoTexto = 'sarcasmo';
    const antiRep = new AntiRepeatEngine(store, () => fakeNow);

    const f1 = 'oI gAlErA';
    antiRep.registrarNoHistorico(f1);

    // 2a vez na mesma base: deve inverter o case para 'Oi GaLeRa'
    const f2 = antiRep.garantirSemRepeticao3x(f1, 98, true);
    assert.equal(f2, 'Oi GaLeRa');

    // 3a vez na mesma base: deve adicionar variacao/sufixo
    antiRep.registrarNoHistorico(f2);
    const f3 = antiRep.garantirSemRepeticao3x(f1, 98, true);
    assert.notEqual(f3.toLowerCase(), f1.toLowerCase());

    // Agora testa limite exato de 98 bytes UTF-8 sem truncar sufixo
    const longa = 'a'.repeat(98);
    antiRep.registrarNoHistorico(longa);
    antiRep.registrarNoHistorico(longa);
    const variada = antiRep.garantirSemRepeticao3x(longa, 98, false);
    assert.notEqual(variada, longa);
    assert.ok(textEncoder.encode(variada).byteLength <= 98);
});

test('TextEngine bloqueia comandos/links com zero-width, detecta reverso e avalia auto-reply', () => {
    const store = new ConfigStore(createMemoryStorage());
    const cfg = store.cfg;

    assert.equal(ehComandoOuLinkBloqueado('\u200B:kick fulano', cfg), 'cmd');
    assert.equal(ehComandoOuLinkBloqueado('entra ai discord.gg/abc123', cfg), 'link');
    assert.equal(ehComandoOuLinkBloqueado('oi tudo bem 1.5x', cfg), null);

    assert.equal(pareceJaInvertido('euq ecnahc iav acif odnarohc', ['fulano']), true);
    assert.equal(pareceJaInvertido('voce vai ficar chorando ai?', ['fulano']), false);

    cfg.modoTexto = 'l33t';
    const res = transformarTexto('teste', cfg);
    assert.equal(res.text, '73573');

    const cd = new Map();
    cfg.autoReplyAtivo = true;
    cfg.autoReplyRegras = 'salve|oi => eae {nick}';
    cfg.autoReplyCooldownMs = 4000;
    const hit1 = avaliarAutoReply('salve galera', 'Joao', cfg, cd, 1000);
    assert.equal(hit1, 'eae {nick}');
    const hit2 = avaliarAutoReply('salve de novo', 'Joao', cfg, cd, 2000);
    assert.equal(hit2, null); // em cooldown
    const exp = expandirTemplateMensagem(hit1, { nick: 'Joao' });
    assert.equal(exp, 'eae Joao');
});

test('TargetManager migra chave idx->nick atomicamente e respeita trocarSeCalar', () => {
    let fakeNow = 1000;
    const store = new ConfigStore(createMemoryStorage());
    const tm = new TargetManager(store, null, () => fakeNow);
    tm.meuUserId = 999;
    tm.meuUsername = 'EuMesmo';

    // Travou por clique antes do usuario entrar em usuariosPorIndex
    const a1 = tm.adicionarOuAtualizarAlvo({ roomIndex: 12, isPrimary: true, motivo: 'Clique' });
    assert.equal(a1.key, 'idx:12');

    // Chega IN_USERS revelando o nick real
    tm.onUsersBatch([
        { id: 500, name: 'AlvoReal', motto: '', figure: 'hr-1', roomIndex: 12, gender: 'M' }
    ]);
    const updated = tm.adicionarOuAtualizarAlvo({ roomIndex: 12, userId: 500, nick: 'AlvoReal', isPrimary: true, motivo: 'Fala' });
    assert.equal(updated.key, 'nick:alvoreal');
    assert.equal(tm.alvosMap.has('idx:12'), false);
    assert.equal(tm.alvosMap.size, 1);

    // Apos 30s calado: se trocarSeCalar=true -> inativo; se trocarSeCalar=false -> continua ativo
    fakeNow += 30000;
    store.cfg.tempoCaladoSeg = 20;
    store.cfg.trocarSeCalar = true;
    assert.equal(tm.alvosPrincipaisEstaoInativos(), true);
    store.cfg.trocarSeCalar = false;
    assert.equal(tm.alvosPrincipaisEstaoInativos(), false);
});

test('HopperFSM para em modo silencioso nao-loop e usa geracao para invalidar timers antigos', async () => {
    const sent = [];
    const store = new ConfigStore(createMemoryStorage());
    store.cfg.hopRoomId = '12345';
    store.cfg.hopFalarAoEntrar = false;
    store.cfg.hopLoop = false;
    store.cfg.hopQtd = 2;
    store.cfg.hopDelaySairMs = 15;
    store.cfg.hopDelayForaMs = 0;

    const headerManager = new NitroHeaderManager(null, createMemoryStorage(), 'localhost');
    const shield = new AdaptiveAntiMuteShield(store);
    const antiRepeat = new AntiRepeatEngine(store);
    const targetManager = new TargetManager(store);
    const mimicStub = { hopperFalasHook: () => 0, enviarPacoteFala: () => true };
    const dispStub = { obterLinhas: () => [] };

    const hopper = new HopperFSM({
        configStore: store,
        headerManager,
        shield,
        antiRepeat,
        targetManager,
        mimicEngine: mimicStub,
        disparador: dispStub,
        logger: null,
        sendRaw: (buf) => { sent.push(buf); return true; },
        canWrite: () => true
    });

    assert.equal(hopper.iniciar(), true);
    assert.equal(hopper.estado, 'entrando');
    hopper.onRoomReady();
    hopper.onAvatarNoQuarto();
    await new Promise(r => setTimeout(r, 35));
    assert.equal(hopper.ciclosFeitos, 1);
    assert.equal(hopper.ativo, true);

    hopper.onConfirmouSaida();
    hopper.onRoomReady();
    hopper.onAvatarNoQuarto();
    await new Promise(r => setTimeout(r, 35));
    assert.equal(hopper.ciclosFeitos, 2);
    assert.equal(hopper.ativo, false);
    assert.equal(hopper.estado, 'idle');
});

test('DisparadorEngine aleatorio nao repete a mesma linha consecutivamente', () => {
    const store = new ConfigStore(createMemoryStorage());
    store.cfg.dispOrdem = 'rand';
    const tm = new TargetManager(store);
    const mimicStub = { disparadorHook: null, filaInteligente: [], limparFilaPorOrigem: () => {}, agendarProximoEnvio: () => {} };
    const disp = new DisparadorEngine({
        configStore: store,
        targetManager: tm,
        mimicEngine: mimicStub
    });

    const linhas = ['um', 'dois'];
    let prev = null;
    for (let i = 0; i < 20; i++) {
        const atual = disp.escolherLinha(linhas);
        assert.notEqual(atual, prev);
        prev = atual;
    }
});

test('Shield confirma eco censurado por roomIndex e bloqueia balao rebaixado imediatamente', () => {
    let fakeNow = 1000;
    const store = new ConfigStore(createMemoryStorage());
    store.cfg.copiarBalao = true;
    store.cfg.estiloBalaoFallback = 0;
    const shield = new AdaptiveAntiMuteShield(store, null, () => fakeNow, () => fakeNow);

    shield.registrarEcoPendente('palavra proibida', 52, 'mimic');
    fakeNow += 40;
    // Servidor censurou p/ "bobba" e rebaixou balao 52 -> 0, mas veio do meuRoomIndex
    shield.confirmarEcoServidor('bobba', 0, true);
    assert.equal(shield.ecosPendentes.size, 0);
    assert.ok(shield.baloesRestritos.has(52));
});

test('MimicEngine copia visual imediatamente sem esperar chat e evita reenvio duplicado', () => {
    let fakeNow = 2000;
    const sent = [];
    const store = new ConfigStore(createMemoryStorage());
    store.cfg.copiarVisual = true;
    store.cfg.visualCooldownMs = 450;
    store.cfg.delayMs = 300;
    const headerManager = new NitroHeaderManager(null, createMemoryStorage(), 'localhost');
    const shield = new AdaptiveAntiMuteShield(store, null, () => fakeNow, () => fakeNow);
    const antiRepeat = new AntiRepeatEngine(store, () => fakeNow);
    const tm = new TargetManager(store, null, () => fakeNow);

    const mimic = new MimicEngine({
        configStore: store,
        headerManager,
        shield,
        antiRepeat,
        targetManager: tm,
        logger: null,
        sendRaw: (buf) => { sent.push(buf); return true; },
        nowFn: () => fakeNow
    });

    // Fala recebida -> deve enviar OUT_USER_FIGURE na hora (antes do chat)
    mimic.receberParaMimic(3, 'oi teste', 0, false, true, null, 'ch-1.hd-2', 'F');
    assert.equal(sent.length, 1);
    assert.equal(new DataView(sent[0]).getInt16(4, false), headerManager.headers.OUT_USER_FIGURE);

    // Mesmo depois de 10 segundos, nao deve reenviar exatamente o mesmo visual
    fakeNow += 10000;
    mimic.receberParaMimic(3, 'segunda fala', 0, false, true, null, 'ch-1.hd-2', 'F');
    assert.equal(sent.length, 1);

    // Visual diferente apos cooldown -> envia na hora
    assert.equal(mimic.enviarPacoteVisual('ch-9.hd-9', 'M'), true);
    assert.equal(sent.length, 2);

    mimic.limparTudo();
});
