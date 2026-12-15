import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_HEADERS } from '../src/constants.js';
import { ByteReader, PacketWriter } from '../src/protocol/codec.js';
import { NitroHeaderManager } from '../src/protocol/headers.js';
import {
    buildRoomEnterPacket,
    buildTalkPacket,
    buildWhisperPacket,
    parseChatPacket,
    parseOutgoingPackets,
    parseUserChange,
    parseUsersPacket
} from '../src/protocol/packets.js';
import { RxStreamBuffer } from '../src/protocol/stream.js';

test('ByteReader & PacketWriter round-trip UTF-8 com acentos e emojis', () => {
    const ab = new PacketWriter()
        .writeInt(42)
        .writeShort(-12)
        .writeBool(true)
        .writeByte(250)
        .writeString('Olá Habblet 🔥🚀')
        .toArrayBuffer(1314);

    const view = new DataView(ab);
    const len = view.getInt32(0, false);
    const header = view.getInt16(4, false);
    assert.equal(header, 1314);
    assert.equal(len, ab.byteLength - 4);

    const reader = new ByteReader(new Uint8Array(ab, 6));
    assert.equal(reader.readInt(), 42);
    assert.equal(reader.readShort(), -12);
    assert.equal(reader.readBool(), true);
    assert.equal(reader.readByte(), 250);
    assert.equal(reader.readString(), 'Olá Habblet 🔥🚀');
    assert.equal(reader.remaining(), 0);
});

test('RxStreamBuffer remonta pacotes fragmentados, coalescidos e filtra headers nao monitorados', () => {
    const p1 = new Uint8Array(new PacketWriter().writeInt(7).writeString('oi mundo').writeInt(0).writeInt(3).toArrayBuffer(1446));
    const pIgnored = new Uint8Array(new PacketWriter().writeInt(999).toArrayBuffer(7777));
    const p2 = new Uint8Array(new PacketWriter().writeInt(8).writeString('grito aqui').writeInt(0).writeInt(12).toArrayBuffer(1036));

    const combined = new Uint8Array(p1.length + pIgnored.length + p2.length);
    combined.set(p1, 0);
    combined.set(pIgnored, p1.length);
    combined.set(p2, p1.length + pIgnored.length);

    const interesting = new Set([1446, 1036]);
    const received = [];
    const stream = new RxStreamBuffer(32);

    // Envia em chunks pequenos (7 bytes por vez)
    for (let i = 0; i < combined.length; i += 7) {
        stream.push(combined.subarray(i, Math.min(combined.length, i + 7)));
        stream.drainPackets(interesting, (headerId, bodyView) => {
            received.push({ headerId, body: new Uint8Array(bodyView) });
        });
    }

    assert.equal(received.length, 2);
    assert.equal(received[0].headerId, 1446);
    assert.equal(received[1].headerId, 1036);

    const c1 = parseChatPacket(received[0].body);
    assert.deepEqual(c1, { userIndex: 7, text: 'oi mundo', gesture: 0, bubbleStyle: 3 });
    const c2 = parseChatPacket(received[1].body);
    assert.deepEqual(c2, { userIndex: 8, text: 'grito aqui', gesture: 0, bubbleStyle: 12 });
});

test('RxStreamBuffer reseta com callback quando recebe frame corrompido', () => {
    let errorLen = null;
    const stream = new RxStreamBuffer(64, (bad) => { errorLen = bad; });
    const bad = new Uint8Array(8);
    new DataView(bad.buffer).setInt32(0, 99999999, false);
    stream.push(bad);
    stream.drainPackets(null, () => {});
    assert.equal(errorLen, 99999999);
    assert.equal(stream.length, 0);
});

test('parseUsersPacket suporta entityType 1, 2, 3 (old bot) e 4 sem desync', () => {
    const w = new PacketWriter();
    w.writeInt(4); // 4 entidades

    // Entidade 1: Player A
    w.writeInt(1001).writeString('PlayerA').writeString('motto').writeString('hr-1').writeInt(1)
        .writeInt(5).writeInt(6).writeString('0.0').writeInt(2).writeInt(1)
        .writeString('M').writeInt(0).writeInt(0).writeString('').writeString('').writeInt(10).writeBool(false);

    // Entidade 2: Pet (type 2)
    w.writeInt(2001).writeString('Doggo').writeString('').writeString('pet').writeInt(2)
        .writeInt(1).writeInt(1).writeString('0.0').writeInt(0).writeInt(2)
        .writeInt(1).writeInt(1001).writeString('PlayerA')
        .writeInt(0).writeBool(false).writeBool(false).writeBool(false).writeBool(false).writeBool(false)
        .writeBool(false).writeInt(0).writeString('');

    // Entidade 3: Old Bot (type 3 - antes causava quebra!)
    w.writeInt(3001).writeString('OldBot').writeString('').writeString('bot').writeInt(3)
        .writeInt(2).writeInt(2).writeString('0.0').writeInt(0).writeInt(3);

    // Entidade 4: Player B depois do bot antigo e antes de um rentable bot
    w.writeInt(1002).writeString('PlayerB').writeString('ok').writeString('hr-2').writeInt(4)
        .writeInt(8).writeInt(9).writeString('0.0').writeInt(4).writeInt(1)
        .writeString('F').writeInt(0).writeInt(0).writeString('').writeString('').writeInt(20).writeBool(true);

    const ab = w.toArrayBuffer(374);
    const { players, partialError } = parseUsersPacket(new Uint8Array(ab, 6));
    assert.equal(partialError, null);
    assert.equal(players.length, 2);
    assert.deepEqual(players.map(p => p.name), ['PlayerA', 'PlayerB']);
    assert.equal(players[1].gender, 'F');
    assert.equal(players[1].roomIndex, 4);
});

test('parseUsersPacket preserva jogadores validos mesmo com truncamento/erro parcial no final', () => {
    const w = new PacketWriter();
    w.writeInt(2);
    // Jogador valido
    w.writeInt(777).writeString('Valido').writeString('').writeString('hr-1').writeInt(5)
        .writeInt(1).writeInt(1).writeString('0.0').writeInt(0).writeInt(1)
        .writeString('M').writeInt(0).writeInt(0).writeString('').writeString('').writeInt(0).writeBool(false);
    // Entidade 2 truncada no meio da string
    w.writeInt(888).writeShort(500);

    const ab = w.toArrayBuffer(374);
    const { players, partialError } = parseUsersPacket(new Uint8Array(ab, 6));
    assert.equal(players.length, 1);
    assert.equal(players[0].name, 'Valido');
    assert.ok(partialError && partialError.includes('EOF'));
});

test('parseUserChange e parseOutgoingPackets extraem dados corretamente', () => {
    const chBuf = new PacketWriter()
        .writeInt(7)
        .writeString('hd-180-1.ch-210-66')
        .writeString('F')
        .writeString('novo visual')
        .writeInt(150)
        .toArrayBuffer(3920);
    const ch = parseUserChange(new Uint8Array(chBuf, 6));
    assert.equal(ch.roomIndex, 7);
    assert.equal(ch.figure, 'hd-180-1.ch-210-66');
    assert.equal(ch.gender, 'F');

    const enterAb = buildRoomEnterPacket(DEFAULT_HEADERS.OUT_ROOM_ENTER, 554433, 'segredo');
    const talkAb = buildTalkPacket(DEFAULT_HEADERS.OUT_TALK, 'ola pessoal', 5);
    const merged = new Uint8Array(enterAb.byteLength + talkAb.byteLength);
    merged.set(new Uint8Array(enterAb), 0);
    merged.set(new Uint8Array(talkAb), enterAb.byteLength);

    const events = parseOutgoingPackets(merged, DEFAULT_HEADERS);
    assert.equal(events.length, 2);
    assert.deepEqual(events[0], { type: 'room_enter', roomId: 554433, password: 'segredo' });
    assert.deepEqual(events[1], { type: 'chat_out', isWhisper: false, text: 'ola pessoal' });
});

test('buildWhisperPacket respeita limite total de 98 bytes UTF-8', () => {
    const longMsg = '🔥'.repeat(40);
    const ab = buildWhisperPacket(DEFAULT_HEADERS.OUT_WHISPER, 'FulanoVIP', longMsg, 0);
    const reader = new ByteReader(new Uint8Array(ab, 6));
    const fullStr = reader.readString();
    assert.ok(fullStr.startsWith('FulanoVIP '));
    assert.ok(new TextEncoder().encode(fullStr).byteLength <= 98);
});

test('NitroHeaderManager extrai sintaxe enum e literal', () => {
    const mgr = new NitroHeaderManager(null, null, 'test.habblet.city');
    const jsEnum = `var Inc={};Inc.WIRED_TRIGGER=9001;Inc.ROOM_READY=2031;Inc.UNIT_CHAT=1446;Inc.UNIT_INFO=3920;Inc.UNIT=374;Inc.USER_INFO=2725;
                    var Out={};Out.WIRED_TRIGGER_SAVE=9002;Out.UNIT_CHAT=1314;Out.ROOM_ENTER=2312;Out.USER_FIGURE=2730;Out.DESKTOP_VIEW=105;`;
    const inc = mgr.extractMapFromSource(jsEnum, 'WIRED_TRIGGER');
    const out = mgr.extractMapFromSource(jsEnum, 'WIRED_TRIGGER_SAVE');
    assert.equal(inc.UNIT_INFO, 3920);
    assert.equal(out.UNIT_CHAT, 1314);

    const jsLit = `const A={WIRED_TRIGGER:9100,ROOM_READY:2111,UNIT_CHAT:1555,UNIT_INFO:3999,UNIT:380,USER_INFO:2799};
                   const B={WIRED_TRIGGER_SAVE:9101,UNIT_CHAT:1399,ROOM_ENTER:2399,USER_FIGURE:2750,DESKTOP_VIEW:110};`;
    const incLit = mgr.extractMapFromSource(jsLit, 'WIRED_TRIGGER');
    const outLit = mgr.extractMapFromSource(jsLit, 'WIRED_TRIGGER_SAVE');
    assert.equal(incLit.UNIT_CHAT, 1555);
    assert.equal(outLit.ROOM_ENTER, 2399);

    mgr.applyNitroMaps(incLit, outLit);
    assert.equal(mgr.headers.IN_TALK, 1555);
    assert.equal(mgr.headers.IN_USER_CHANGE, 3999);
    assert.equal(mgr.headers.OUT_TALK, 1399);
    assert.ok(mgr.interestingInSet.has(1555));
    assert.ok(mgr.interestingInSet.has(3999));
});
