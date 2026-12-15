import { textDecoder, textEncoder } from '../utils.js';

export class ByteReader {
    constructor(data) {
        if (data instanceof Uint8Array) {
            this.bytes = data;
            this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        } else if (data instanceof ArrayBuffer) {
            this.bytes = new Uint8Array(data);
            this.view = new DataView(data);
        } else if (ArrayBuffer.isView(data)) {
            this.bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
            this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        } else {
            throw new TypeError('ByteReader espera Uint8Array ou ArrayBuffer');
        }
        this.pos = 0;
    }

    remaining() {
        return this.bytes.byteLength - this.pos;
    }

    canRead(n) {
        return this.remaining() >= n;
    }

    readByte() {
        if (!this.canRead(1)) throw new Error('EOF byte');
        return this.bytes[this.pos++];
    }

    readBool() {
        return this.readByte() === 1;
    }

    readShort() {
        if (!this.canRead(2)) throw new Error('EOF short');
        const v = this.view.getInt16(this.pos, false);
        this.pos += 2;
        return v;
    }

    readInt() {
        if (!this.canRead(4)) throw new Error('EOF int');
        const v = this.view.getInt32(this.pos, false);
        this.pos += 4;
        return v;
    }

    readString() {
        if (!this.canRead(2)) throw new Error('EOF str len');
        const len = this.view.getUint16(this.pos, false);
        this.pos += 2;
        if (len === 0) return '';
        if (!this.canRead(len)) throw new Error('EOF str body');
        const s = textDecoder.decode(this.bytes.subarray(this.pos, this.pos + len));
        this.pos += len;
        return s;
    }
}

export class PacketWriter {
    constructor(initialCap = 256) {
        this.buf = new Uint8Array(initialCap);
        this.view = new DataView(this.buf.buffer);
        this.pos = 6; // reserva 4B length + 2B headerId
    }

    _ensure(extra) {
        const needed = this.pos + extra;
        if (needed <= this.buf.byteLength) return;
        let nextCap = this.buf.byteLength * 2;
        while (nextCap < needed) nextCap *= 2;
        const next = new Uint8Array(nextCap);
        next.set(this.buf.subarray(0, this.pos), 0);
        this.buf = next;
        this.view = new DataView(this.buf.buffer);
    }

    writeByte(v) {
        this._ensure(1);
        this.buf[this.pos++] = v & 0xff;
        return this;
    }

    writeBool(v) {
        return this.writeByte(v ? 1 : 0);
    }

    writeShort(v) {
        this._ensure(2);
        this.view.setInt16(this.pos, v | 0, false);
        this.pos += 2;
        return this;
    }

    writeInt(v) {
        this._ensure(4);
        this.view.setInt32(this.pos, v | 0, false);
        this.pos += 4;
        return this;
    }

    writeString(str) {
        const bytes = textEncoder.encode(str || '');
        this._ensure(2 + bytes.byteLength);
        this.view.setUint16(this.pos, bytes.byteLength, false);
        this.pos += 2;
        if (bytes.byteLength > 0) {
            this.buf.set(bytes, this.pos);
            this.pos += bytes.byteLength;
        }
        return this;
    }

    toArrayBuffer(headerId) {
        const payloadLen = this.pos - 4;
        this.view.setInt32(0, payloadLen, false);
        this.view.setInt16(4, headerId | 0, false);
        return this.buf.slice(0, this.pos).buffer;
    }
}
