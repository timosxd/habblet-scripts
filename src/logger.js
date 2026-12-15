import { createRingBuffer, formatClock } from './utils.js';

export class TelemetryLogger {
    constructor(limit = 250) {
        this.ring = createRingBuffer(limit);
        this.listeners = new Set();
    }

    log(category, message, level = 'info') {
        const entry = {
            ts: Date.now(),
            time: formatClock(),
            category: category || 'sys',
            level,
            message: String(message ?? '')
        };
        this.ring.push(entry);
        for (const fn of this.listeners) {
            try { fn(entry); } catch {}
        }
        return entry;
    }

    getEntries(categoryFilter = 'all') {
        const all = this.ring.toArray();
        if (!categoryFilter || categoryFilter === 'all') return all;
        return all.filter(e => e.category === categoryFilter);
    }

    clear() {
        this.ring.clear();
        for (const fn of this.listeners) {
            try { fn(null); } catch {}
        }
    }

    exportText(categoryFilter = 'all') {
        return this.getEntries(categoryFilter)
            .map(e => `[${e.time}] [${e.category.toUpperCase()}] ${e.message}`)
            .join('\n');
    }

    subscribe(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }
}
