import { MAX_CHAT_BYTES } from '../constants.js';
import { limitarBytesUTF8, textDecoder } from '../utils.js';
import { ByteReader, PacketWriter } from './codec.js';

export function buildTalkPacket(headerId, text, bubbleId = 0) {
    const clean = limitarBytesUTF8(text, MAX_CHAT_BYTES);
    return new PacketWriter(128)
        .writeString(clean)
        .writeInt(bubbleId | 0)
        .toArrayBuffer(headerId);
}

export function buildWhisperPacket(headerId, nick, text, bubbleId = 0) {
    const prefix = `${String(nick || '').trim()} `;
    const prefixBytes = new TextEncoder().encode(prefix).byteLength;
    const maxBody = Math.max(8, MAX_CHAT_BYTES - prefixBytes);
    const body = limitarBytesUTF8(text, maxBody);
    return new PacketWriter(128)
        .writeString(`${prefix}${body}`)
        .writeInt(bubbleId | 0)
        .toArrayBuffer(headerId);
}

export function buildRoomEnterPacket(headerId, roomId, password = '') {
    return new PacketWriter(64)
        .writeInt(roomId | 0)
        .writeString(password || '')
        .toArrayBuffer(headerId);
}

export function buildDesktopViewPacket(headerId) {
    return new PacketWriter(16).toArrayBuffer(headerId);
}

export function buildUserFigurePacket(headerId, figure, gender = 'M') {
    const cleanGender = (gender && gender.toUpperCase() === 'F') ? 'F' : 'M';
    return new PacketWriter(160)
        .writeString(cleanGender)
        .writeString((figure || '').trim())
        .toArrayBuffer(headerId);
}

export function parseOutgoingPackets(u8, headers) {
    const events = [];
    if (!u8 || u8.byteLength < 6) return events;
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let offset = 0;

    while (offset + 6 <= u8.byteLength) {
        const payloadLen = view.getInt32(offset, false);
        if (payloadLen < 2 || offset + 4 + payloadLen > u8.byteLength) break;

        const headerId = view.getInt16(offset + 4, false);

        if (headerId === headers.OUT_ROOM_ENTER && payloadLen >= 8) {
            const roomId = view.getInt32(offset + 6, false);
            const passLen = view.getUint16(offset + 10, false);
            let password = '';
            if (passLen > 0 && offset + 12 + passLen <= offset + 4 + payloadLen) {
                password = textDecoder.decode(u8.subarray(offset + 12, offset + 12 + passLen));
            }
            if (roomId > 0) events.push({ type: 'room_enter', roomId, password });
        } else if (
            (headerId === headers.OUT_TALK || headerId === headers.OUT_SHOUT || headerId === headers.OUT_WHISPER) &&
            payloadLen >= 4
        ) {
            const strLen = view.getUint16(offset + 6, false);
            if (strLen > 0 && offset + 8 + strLen <= offset + 4 + payloadLen) {
                const text = textDecoder.decode(u8.subarray(offset + 8, offset + 8 + strLen)).trim();
                if (text) {
                    events.push({
                        type: 'chat_out',
                        isWhisper: headerId === headers.OUT_WHISPER,
                        text
                    });
                }
            }
        } else if (
            (headerId === headers.OUT_CLICK_1 ||
                headerId === headers.OUT_CLICK_2 ||
                headerId === headers.OUT_CLICK_3 ||
                headerId === headers.OUT_USER_PROFILE) &&
            payloadLen >= 6
        ) {
            const id = view.getInt32(offset + 6, false);
            if (id > 0) events.push({ type: 'click', id });
        }

        offset += 4 + payloadLen;
    }

    return events;
}

export function parseRoomReady(body) {
    const reader = new ByteReader(body);
    const model = reader.readString();
    const roomId = reader.readInt();
    return { model, roomId };
}

export function parseUserInfo(body) {
    const reader = new ByteReader(body);
    const id = reader.readInt();
    const name = reader.readString();
    return { id, name };
}

export function parseFloodControl(body) {
    const reader = new ByteReader(body);
    return reader.readInt();
}

export function parseUsersPacket(body) {
    const reader = new ByteReader(body);
    const players = [];
    let partialError = null;

    try {
        if (!reader.canRead(4)) return { players, partialError: null };
        const count = reader.readInt();
        if (count < 0 || count > 2000) {
            return { players, partialError: `count invalido (${count})` };
        }

        for (let i = 0; i < count; i++) {
            if (!reader.canRead(10)) {
                partialError = `EOF cabecalho entidade ${i + 1}/${count} (rem=${reader.remaining()})`;
                break;
            }
            let entityType = -1;
            try {
                const id = reader.readInt();
                const name = reader.readString();
                const motto = reader.readString();
                const figure = reader.readString();
                const roomIndex = reader.readInt();
                reader.readInt(); // x
                reader.readInt(); // y
                reader.readString(); // z
                reader.readInt(); // dir
                entityType = reader.readInt();

                if (entityType === 1) {
                    const gender = reader.readString() || 'M';
                    reader.readInt(); // groupId
                    reader.readInt(); // groupStatus
                    reader.readString(); // groupName
                    reader.readString(); // swimFigure
                    reader.readInt(); // activityPoints
                    if (reader.canRead(1)) reader.readBool(); // isModerator
                    players.push({ id, name, motto, figure, roomIndex, gender });
                } else if (entityType === 2) {
                    reader.readInt(); reader.readInt(); reader.readString();
                    reader.readInt(); reader.readBool(); reader.readBool();
                    reader.readBool(); reader.readBool(); reader.readBool();
                    reader.readBool(); reader.readInt();
                    if (reader.canRead(2)) reader.readString();
                } else if (entityType === 3) {
                    continue;
                } else if (entityType === 4) {
                    reader.readString();
                    reader.readInt();
                    reader.readString();
                    const sCount = reader.readInt();
                    for (let s = 0; s < sCount; s++) reader.readShort();
                } else {
                    partialError = `entityType desconhecido (${entityType}) na entidade ${i + 1}/${count}`;
                    break;
                }
            } catch (err) {
                partialError = `${err.message} (entidade ${i + 1}/${count}, tipo=${entityType}, rem=${reader.remaining()})`;
                break;
            }
        }
    } catch (err) {
        partialError = err.message;
    }

    return { players, partialError };
}

export function parseUserChange(body) {
    const reader = new ByteReader(body);
    const roomIndex = reader.readInt();
    const figure = reader.readString();
    const gender = reader.readString() || 'M';
    const motto = reader.canRead(2) ? reader.readString() : '';
    const score = reader.canRead(4) ? reader.readInt() : 0;
    return { roomIndex, figure, gender, motto, score };
}

export function parseUserRemove(body) {
    const reader = new ByteReader(body);
    const idx = parseInt(reader.readString(), 10);
    return Number.isNaN(idx) ? null : idx;
}

export function parseChatPacket(body) {
    const reader = new ByteReader(body);
    if (!reader.canRead(6)) return null;
    const userIndex = reader.readInt();
    const text = reader.readString();
    let gesture = 0;
    let bubbleStyle = 0;
    if (reader.canRead(8)) {
        gesture = reader.readInt();
        bubbleStyle = reader.readInt();
    }
    return { userIndex, text, gesture, bubbleStyle };
}
