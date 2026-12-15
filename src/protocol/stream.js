export class RxStreamBuffer {
    constructor(initialCap = 65536, onError = null) {
        this.buf = new Uint8Array(initialCap);
        this.view = new DataView(this.buf.buffer);
        this.head = 0;
        this.tail = 0;
        this.onError = onError;
    }

    get length() {
        return this.tail - this.head;
    }

    reset() {
        this.head = 0;
        this.tail = 0;
    }

    push(chunk) {
        if (!chunk || chunk.byteLength === 0) return;
        const needed = this.tail + chunk.byteLength;
        if (needed > this.buf.byteLength) {
            if (this.head > 0 && (this.length + chunk.byteLength) <= this.buf.byteLength) {
                this.buf.copyWithin(0, this.head, this.tail);
                this.tail -= this.head;
                this.head = 0;
            } else {
                let newCap = this.buf.byteLength * 2;
                while (newCap < this.length + chunk.byteLength) newCap *= 2;
                const next = new Uint8Array(newCap);
                next.set(this.buf.subarray(this.head, this.tail), 0);
                this.buf = next;
                this.view = new DataView(this.buf.buffer);
                this.tail -= this.head;
                this.head = 0;
            }
        }
        this.buf.set(chunk, this.tail);
        this.tail += chunk.byteLength;
    }

    drainPackets(interestingSet, onPacket) {
        while (this.length >= 4) {
            const len = this.view.getInt32(this.head, false);
            if (len < 2 || len > 15 * 1024 * 1024) {
                if (this.onError) this.onError(len);
                this.reset();
                return;
            }
            if (this.length < 4 + len) break;

            const headerId = this.view.getInt16(this.head + 4, false);
            if (!interestingSet || interestingSet.has(headerId)) {
                const bodyView = this.buf.subarray(this.head + 6, this.head + 4 + len);
                onPacket(headerId, bodyView);
            }
            this.head += 4 + len;
        }

        if (this.head === this.tail) {
            this.reset();
        } else if (this.head > 8192) {
            this.buf.copyWithin(0, this.head, this.tail);
            this.tail -= this.head;
            this.head = 0;
        }
    }
}
