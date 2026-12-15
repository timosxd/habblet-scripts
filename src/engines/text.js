import { MAX_CHAT_BYTES, PT_PALAVRAS_COMUNS } from '../constants.js';
import { limitarBytesUTF8, limparInvisiveis, parseList } from '../utils.js';

export function ehFalaEmCaps(texto) {
    const limpo = String(texto || '').trim();
    const letras = limpo.match(/[a-zA-ZÀ-ÿ]/g);
    if (!letras || letras.length < 5) return false;
    const soLetras = letras.join('');
    if (/^[kjhars]+$/i.test(soLetras)) return false;
    const distintas = new Set(soLetras.toLowerCase().split(''));
    if (distintas.size < 2) return false;
    const maiusculas = letras.filter(c => c === c.toUpperCase() && c !== c.toLowerCase()).length;
    return (maiusculas / letras.length) >= 0.75;
}

export function obterTermosMencao(meuUsername, palavrasChaveRaw) {
    const termos = [];
    if (meuUsername) {
        const uLow = meuUsername.toLowerCase();
        termos.push(uLow);
        const parte = uLow.split(/[._-]/)[0];
        if (parte && parte.length >= 4 && parte !== uLow) termos.push(parte);
    }
    for (const p of parseList(palavrasChaveRaw)) {
        const clean = p.toLowerCase();
        if (clean.length >= 2) termos.push(clean);
    }
    return termos;
}

export function contemMencaoOuPalavraChave(texto, meuUsername, palavrasChaveRaw) {
    const low = String(texto || '').toLowerCase();
    const termos = obterTermosMencao(meuUsername, palavrasChaveRaw);
    return termos.some(t => low.includes(t));
}

export function pontuarPortugues(str, termosMencao = []) {
    const limpo = String(str || '').trim();
    if (!limpo) return 0;
    let score = 0;

    if (/[?!.,;]$/.test(limpo) && !/^[?!.,;]/.test(limpo)) score += 3.5;
    if (/^[?!.,;]/.test(limpo) && !/[?!.,;]$/.test(limpo)) score -= 4.5;

    if (limpo.length >= 3) {
        const first = limpo[0];
        const last = limpo[limpo.length - 1];
        const firstUp = first === first.toUpperCase() && first !== first.toLowerCase();
        const lastUp = last === last.toUpperCase() && last !== last.toLowerCase();
        const firstLow = first === first.toLowerCase() && first !== first.toUpperCase();
        const lastLow = last === last.toLowerCase() && last !== last.toUpperCase();
        if (firstUp && lastLow) score += 2.5;
        if (firstLow && lastUp) score -= 3.5;
    }

    const low = limpo.toLowerCase();
    const tokens = low.match(/[a-zà-ÿ0-9]+/g) || [];
    for (const tk of tokens) {
        if (tk.length >= 2 && PT_PALAVRAS_COMUNS.has(tk)) score += tk.length >= 4 ? 7 : 5;
        if (/^(pr|tr|br|cr|dr|fr|gr|pl|bl|cl|fl|gl|ch|qu|des|con|com|pre|pro|tra|est)/.test(tk)) score += 2;
        if (/(ão|ões|ães|ado|ada|ido|ida|ndo|nte|ção|são|inho|inha|eiro|eira|mento|oso|osa|gem|mos|ram|vam|ria|sse|que|vel|ais|eis|ois)$/.test(tk)) score += 3;
        if (/^(ç|ã|õ|rr|ss|nh|lh|nd|nt|mp|mb|nc|ng|rt|rd|rs|rp|rb|rc|rf|rg)/.test(tk)) score -= 4.5;
        if (/(ç|qu|nh|lh|ch|pr|tr|br|cr|dr|fr|gr|pl|bl|cl|fl|gl)$/.test(tk)) score -= 4.5;
    }
    const bons = low.match(/(qu|nh|lh|ch|ão|õe|ãe|ça|ço|çu|çã|çõ|de|do|da|em|en|es|ar|er|ir|or|ra|re|ri|ro|ta|te|ti|to|ca|co|pa|pe|po|ma|me|mo|na|ne|no|sa|se|so|la|le|lo|va|ve|vo|nt|nd|st)/g);
    if (bons) score += bons.length * 0.9;
    const ruins = low.match(/(uq|hn|hl|hc|oã|eõ|eã|aç\b|oç\b|uç\b|q[^u])/g);
    if (ruins) score -= ruins.length * 4;
    if (termosMencao.some(t => low.includes(t))) score += 5;
    return score;
}

export function pareceJaInvertido(texto, termosMencao = []) {
    const limpo = String(texto || '').trim();
    const letras = limpo.match(/[a-zA-ZÀ-ÿ]/g);
    if (!letras || letras.length < 3) return false;

    const revFrase = [...limpo].reverse().join('');
    const revPalavras = limpo.split(/(\s+)/).map(part =>
        /\s+/.test(part) ? part : [...part].reverse().join('')
    ).join('');
    if (limpo.toLowerCase() === revFrase.toLowerCase()) return false;

    return Math.max(
        pontuarPortugues(revFrase, termosMencao),
        pontuarPortugues(revPalavras, termosMencao)
    ) > (pontuarPortugues(limpo, termosMencao) + 1.4);
}

export function ehComandoOuLinkBloqueado(txt, cfg) {
    const sanitizado = limparInvisiveis(String(txt || '')).trim();
    if (!sanitizado) return null;
    if (cfg.bloquearComandos && /^[:\/!]/.test(sanitizado)) return 'cmd';
    if (
        cfg.bloquearLinks &&
        /(https?:\/\/|www\.|discord\.gg|t\.me\/|bit\.ly\/|wa\.me\/|youtu\.be\/|\.[a-z]{2,4}(?:\/|\b)(?<![0-9]\.[0-9]))/i.test(sanitizado) &&
        /\.(com|br|net|org|gg|io|xyz|me|tv|co|ly|be|app)\b|https?:\/\/|www\.|discord\.gg|t\.me\/|bit\.ly\/|wa\.me\/|youtu\.be\//i.test(sanitizado)
    ) {
        return 'link';
    }
    return null;
}

const ESTILOS_ALEATORIOS = ['sarcasmo', 'gago', 'caps', 'invertido', 'inv_palavras', 'uwu', 'l33t', 'vaporwave'];

export function transformarTexto(original, cfg, termosMencao = []) {
    let txt = String(original || '');
    let manteveInvertido = false;
    let modo = cfg.modoTexto;
    if (modo === 'aleatorio') {
        modo = ESTILOS_ALEATORIOS[Math.floor(Math.random() * ESTILOS_ALEATORIOS.length)];
    }

    switch (modo) {
        case 'sarcasmo': {
            let alt = false;
            txt = Array.from(txt).map(c => {
                if (/[a-zA-ZÀ-ÿ]/.test(c)) {
                    alt = !alt;
                    return alt ? c.toLowerCase() : c.toUpperCase();
                }
                return c;
            }).join('');
            break;
        }
        case 'gago': {
            txt = txt.split(/(\s+)/).map(p => {
                if (!/\s+/.test(p) && p.length >= 3 && /^[a-zA-ZÀ-ÿ]/.test(p)) return `${p[0]}-${p[0]}-${p}`;
                return p;
            }).join('');
            break;
        }
        case 'espacado':
            txt = Array.from(txt).join(' ');
            break;
        case 'invertido':
            if (cfg.antiReverso && pareceJaInvertido(txt, termosMencao)) manteveInvertido = true;
            else txt = [...txt].reverse().join('');
            break;
        case 'inv_palavras':
            txt = txt.split(/(\s+)/).map(p => /\s+/.test(p) ? p : [...p].reverse().join('')).join('');
            break;
        case 'caps':
            txt = txt.toUpperCase();
            break;
        case 'uwu':
            txt = txt.replace(/[rl]/g, 'w').replace(/[RL]/g, 'W').replace(/n([aeiouáéíóú])/gi, 'ny$1') + ' ~';
            break;
        case 'glitch': {
            const marks = ['\u0301', '\u0303', '\u0307', '\u0323'];
            txt = Array.from(txt).map((c, idx) =>
                (/[a-zA-ZÀ-ÿ]/.test(c) && idx % 2 === 0) ? c + marks[idx % marks.length] : c
            ).join('');
            break;
        }
        case 'l33t': {
            const mapa = { a: '4', A: '4', e: '3', E: '3', i: '1', I: '1', o: '0', O: '0', s: '5', S: '5', t: '7', T: '7' };
            txt = Array.from(txt).map(c => mapa[c] || c).join('');
            break;
        }
        case 'vaporwave': {
            txt = Array.from(txt).map(c => {
                const code = c.charCodeAt(0);
                if (code === 32) return '\u3000';
                if (code >= 33 && code <= 126) return String.fromCharCode(code + 0xFEE0);
                return c;
            }).join('');
            break;
        }
        case 'eco_final': {
            const trimmed = txt.trim();
            const m = trimmed.match(/([a-zA-ZÀ-ÿ]+)$/);
            if (m && m[1].length >= 2) {
                const last = m[1];
                txt = `${trimmed}... ${last.toLowerCase()}... ${last.slice(-2).toLowerCase()}`;
            }
            break;
        }
        default:
            break;
    }

    const pref = (cfg.prefixo || '').trim();
    const suf = (cfg.sufixo || '').trim();
    if (pref) txt = `${pref} ${txt}`;
    if (suf) txt = `${txt} ${suf}`;

    return { text: limitarBytesUTF8(txt, MAX_CHAT_BYTES), manteveInvertido };
}

let _seqCounter = 0;
const _startedAt = Date.now();

export function expandirTemplateMensagem(texto, ctx = {}) {
    _seqCounter++;
    const agora = new Date().toLocaleTimeString('pt-BR', { hour12: false });
    const upSeg = Math.floor((Date.now() - _startedAt) / 1000);
    const upStr = `${Math.floor(upSeg / 60)}m${upSeg % 60}s`;
    const alvo = ctx.alvo || '';
    const nick = ctx.whisperNick || ctx.nick || alvo;

    return String(texto || '')
        .replace(/\{nick\}/gi, nick)
        .replace(/\{alvo\}/gi, alvo)
        .replace(/\{msg\}/gi, ctx.msg || '')
        .replace(/\{seq\}/gi, String(ctx.seq ?? _seqCounter))
        .replace(/\{time\}/gi, agora)
        .replace(/\{uptime\}/gi, upStr)
        .replace(/\{room\}/gi, String(ctx.roomId || ''))
        .replace(/\{rand(?::(\d+))?\}/gi, (_, lenStr) => {
            const len = Math.min(12, Math.max(2, parseInt(lenStr || '4', 10)));
            const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
            let out = '';
            for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
            return out;
        });
}

export function avaliarAutoReply(texto, senderNick, cfg, cooldownMap, now = Date.now()) {
    if (!cfg.autoReplyAtivo || !cfg.autoReplyRegras) return null;
    const low = String(texto || '').toLowerCase();
    const cdMs = Math.max(1000, parseInt(cfg.autoReplyCooldownMs, 10) || 4000);
    const keyUser = (senderNick || 'anon').toLowerCase();
    const last = cooldownMap.get(keyUser);
    if (last !== undefined && (now - last) < cdMs) return null;

    const linhas = String(cfg.autoReplyRegras).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (const linha of linhas) {
        const sepIdx = linha.indexOf('=>');
        if (sepIdx === -1) continue;
        const gatilhoRaw = linha.slice(0, sepIdx).trim();
        const respostaRaw = linha.slice(sepIdx + 2).trim();
        if (!gatilhoRaw || !respostaRaw) continue;

        const gatilhos = gatilhoRaw.split('|').map(g => g.trim().toLowerCase()).filter(Boolean);
        if (gatilhos.some(g => low.includes(g))) {
            cooldownMap.set(keyUser, now);
            return respostaRaw;
        }
    }
    return null;
}
