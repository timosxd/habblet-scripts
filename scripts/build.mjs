import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const MODULE_ORDER = [
    'src/constants.js',
    'src/utils.js',
    'src/logger.js',
    'src/config.js',
    'src/protocol/codec.js',
    'src/protocol/stream.js',
    'src/protocol/headers.js',
    'src/protocol/packets.js',
    'src/engines/shield.js',
    'src/engines/antirep.js',
    'src/engines/text.js',
    'src/engines/targets.js',
    'src/engines/mimic.js',
    'src/engines/disparador.js',
    'src/engines/hopper.js',
    'src/ws-hook.js',
    'src/ui/styles.js',
    'src/ui/template.js',
    'src/ui/controller.js',
    'src/main.js'
];

const USERSCRIPT_HEADER = `// ==UserScript==
// @name         Habblet Mimic
// @namespace    https://github.com/xitinhodev/habblet-scripts
// @version      15.1
// @description  Mimic de chat e visual, disparador e entra/sai pro Habblet.
// @author       xitinho
// @homepageURL  https://github.com/xitinhodev/habblet-scripts
// @downloadURL  https://raw.githubusercontent.com/xitinhodev/habblet-scripts/main/tampermonkey.user.js
// @updateURL    https://raw.githubusercontent.com/xitinhodev/habblet-scripts/main/tampermonkey.user.js
// @match        *://*.habblet.city/*
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==`;

function stripModuleSyntax(source, relPath) {
    let cleaned = source.replace(/^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"][^'"]+['"];\s*\r?\n?/gm, '');
    cleaned = cleaned.replace(/^(\s*)export\s+(?=(async\s+function|function|class|const|let)\b)/gm, '$1');

    if (/^\s*(import|export)\b/m.test(cleaned)) {
        throw new Error(`Sintaxe de modulo residual detectada em ${relPath}`);
    }

    return cleaned.trim();
}

export function buildBundle() {
    const sections = MODULE_ORDER.map((relPath) => {
        const abs = path.join(ROOT, relPath);
        const raw = fs.readFileSync(abs, 'utf8');
        const body = stripModuleSyntax(raw, relPath);
        return body
            .split(/\r?\n/)
            .map(line => (line.length > 0 ? `    ${line}` : ''))
            .join('\n');
    });

    const output = [
        USERSCRIPT_HEADER,
        '',
        '(function () {',
        "    'use strict';",
        '',
        sections.join('\n\n'),
        '})();',
        ''
    ].join('\n');

    const outPath = path.join(ROOT, 'tampermonkey.user.js');
    fs.writeFileSync(outPath, output, 'utf8');
    execFileSync(process.execPath, ['--check', outPath], { stdio: 'pipe' });
    return { outPath, bytes: Buffer.byteLength(output, 'utf8'), lines: output.split('\n').length };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isCli) {
    const info = buildBundle();
    console.log(`[build] tampermonkey.user.js gerado com sucesso (${info.lines} linhas, ${info.bytes} bytes)`);
}
