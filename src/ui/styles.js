export function injetarEstilos() {
    if (typeof document === 'undefined' || document.getElementById('hm-styles-v150')) return;
    const style = document.createElement('style');
    style.id = 'hm-styles-v150';
    style.textContent = `
        #hm-ball {
            position: fixed; bottom: 24px; right: 24px; width: 44px; height: 44px;
            background: linear-gradient(135deg, #5865f2, #8b5cf6);
            border: 2px solid rgba(255,255,255,0.22); border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            font-size: 12px; font-weight: 800; color: #fff; cursor: grab; z-index: 2147483646;
            box-shadow: 0 6px 20px rgba(88, 101, 242, 0.55); user-select: none; touch-action: none;
        }
        #hm-ball.hm-ativo { background: linear-gradient(135deg, #23a55a, #10b981); }
        #hm-ball.hm-disp { background: linear-gradient(135deg, #0284c7, #2563eb); }
        #hm-ball.hm-hop { background: linear-gradient(135deg, #d97706, #f59e0b); color: #111; }
        #hm-ball.hm-caca { background: linear-gradient(135deg, #9333ea, #ec4899); }
        #hm-ball.hm-selecionando { background: linear-gradient(135deg, #f0b232, #f97316); color: #111; }

        #hm-panel {
            position: fixed; top: 20px; right: 20px; width: 356px; max-height: 90vh; overflow-y: auto;
            background: rgba(13, 15, 22, 0.97); backdrop-filter: blur(12px);
            border: 1px solid rgba(139, 92, 246, 0.55); border-radius: 12px; padding: 10px;
            color: #f2f3f5; font-family: 'Segoe UI', system-ui, sans-serif;
            font-size: 11.5px; z-index: 2147483647; box-shadow: 0 14px 42px rgba(0,0,0,0.85);
            user-select: none; box-sizing: border-box;
        }
        #hm-panel * { box-sizing: border-box; }
        #hm-panel::-webkit-scrollbar { width: 5px; }
        #hm-panel::-webkit-scrollbar-thumb { background: #383a46; border-radius: 4px; }

        .hm-header {
            display: flex; justify-content: space-between; align-items: center;
            padding-bottom: 6px; margin-bottom: 6px;
            border-bottom: 1px solid rgba(255,255,255,0.08); cursor: grab;
        }
        .hm-title { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 12px; color: #fff; }
        .hm-dot { width: 9px; height: 9px; border-radius: 50%; background: #da373c; display: inline-block; }
        .hm-dot.online { background: #23a55a; box-shadow: 0 0 8px #23a55a; }
        .hm-head-actions { display: flex; align-items: center; gap: 4px; }
        .hm-close { cursor: pointer; color: #949ba4; font-size: 13px; padding: 2px 6px; border-radius: 5px; font-weight: 700; }
        .hm-close:hover { background: rgba(255,255,255,0.1); color: #fff; }

        .hm-shield-bar {
            position: relative; overflow: hidden;
            display: flex; justify-content: space-between; align-items: center; gap: 6px;
            background: rgba(35, 165, 90, 0.14); border: 1px solid rgba(35, 165, 90, 0.4);
            border-radius: 7px; padding: 5px 8px; margin-bottom: 6px; font-size: 10.5px; color: #86efac;
        }
        .hm-shield-bar.warn { background: rgba(240, 178, 50, 0.14); border-color: rgba(240, 178, 50, 0.5); color: #fde047; }
        .hm-shield-bar.danger { background: rgba(218, 55, 60, 0.18); border-color: rgba(218, 55, 60, 0.55); color: #fca5a5; }
        .hm-shield-bar.hop { background: rgba(245, 158, 11, 0.16); border-color: rgba(245, 158, 11, 0.55); color: #fcd34d; }
        .hm-shield-fill {
            position: absolute; left: 0; bottom: 0; height: 2px; background: currentColor; opacity: 0.7;
            transition: width 0.2s ease;
        }

        .hm-tabs { display: flex; gap: 3px; margin-bottom: 7px; background: #101218; padding: 3px; border-radius: 8px; }
        .hm-tab {
            flex: 1; padding: 6px 2px; border: none; border-radius: 6px; cursor: pointer;
            background: transparent; color: #94a3b8; font-weight: 700; font-size: 10px;
        }
        .hm-tab.active { background: #5865f2; color: #fff; }
        .hm-tab.active-disp { background: #0284c7; color: #fff; }
        .hm-tab.active-hop { background: #f59e0b; color: #111; }
        .hm-tab.active-logs { background: #475569; color: #fff; }

        .hm-btn-row { display: flex; gap: 5px; margin-bottom: 7px; }
        .hm-btn {
            flex: 1; padding: 7px 6px; border: none; border-radius: 7px; color: #fff;
            font-weight: 700; font-size: 11px; cursor: pointer;
        }
        .hm-btn-primary { background: #5865f2; }
        .hm-btn-blue { background: #0284c7; }
        .hm-btn-amber { background: #f59e0b; color: #111; }
        .hm-btn-purple { background: #9333ea; }
        .hm-btn-warn { background: #f0b232; color: #111; }
        .hm-btn-success { background: #23a55a; }
        .hm-btn-danger { background: #da373c; }
        .hm-btn-panic { background: #991b1b; color: #fecaca; font-size: 9.5px; padding: 3px 6px; border-radius: 5px; border: 1px solid #ef4444; font-weight: 800; cursor: pointer; flex: 0; }
        .hm-btn-ghost { background: #2b2d31; color: #dbdee1; font-weight: 600; padding: 3px 7px; font-size: 10px; border: none; border-radius: 5px; cursor: pointer; }

        .hm-card { background: rgba(30, 33, 42, 0.9); border: 1px solid rgba(255,255,255,0.06); border-radius: 8px; padding: 8px; margin-bottom: 7px; }
        .hm-card-title { display: flex; justify-content: space-between; align-items: center; font-size: 10px; font-weight: 700; text-transform: uppercase; color: #949ba4; margin-bottom: 5px; }

        .hm-targets-list, .hm-radar-list { display: flex; flex-direction: column; gap: 4px; max-height: 104px; overflow-y: auto; }
        .hm-target-chip, .hm-radar-item {
            display: flex; justify-content: space-between; align-items: center; gap: 5px;
            background: #171920; border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; padding: 4px 6px;
        }
        .hm-target-chip { border-color: rgba(35,165,90,0.45); }
        .hm-target-chip.silent { border-color: rgba(240,178,50,0.55); }
        .hm-target-chip.away { border-color: rgba(218,55,60,0.5); opacity: 0.85; }
        .hm-target-chip.paused { border-color: rgba(148,163,184,0.45); opacity: 0.72; }
        .hm-target-chip.auto { border-color: rgba(168,85,247,0.55); }
        .hm-radar-item.travado { border-color: #23a55a; background: rgba(35,165,90,0.14); }
        .hm-radar-item.amigo { border-color: #0284c7; background: rgba(2,132,199,0.12); }

        .hm-chip-info, .hm-radar-main { flex: 1; min-width: 0; cursor: pointer; }
        .hm-chip-name, .hm-radar-nick { font-weight: 700; font-size: 11px; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .hm-chip-sub, .hm-radar-text { font-size: 10px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .hm-chip-actions { display: flex; gap: 3px; flex-shrink: 0; }
        .hm-mini-btn { border: none; border-radius: 5px; padding: 3px 5px; font-size: 9.5px; cursor: pointer; background: #2b2d31; color: #e2e8f0; font-weight: 700; }
        .hm-mini-btn.poke { background: #0284c7; color: #fff; }
        .hm-mini-btn.whisp { background: #6d28d9; color: #fff; }
        .hm-mini-btn.vis { background: #b45309; color: #fef3c7; }
        .hm-mini-btn.pause { background: #334155; color: #f8fafc; }
        .hm-mini-btn.del { background: #7f1d1d; color: #fecaca; }

        .hm-badge { font-size: 9px; font-weight: 700; padding: 1px 4px; border-radius: 4px; background: #313338; color: #cbd5e1; }
        .hm-room-pills { display: flex; flex-wrap: wrap; gap: 4px; max-height: 68px; overflow-y: auto; margin-top: 5px; }
        .hm-pill { background: #171920; border: 1px solid #3c3f4c; color: #cbd5e1; border-radius: 10px; padding: 2px 7px; font-size: 10px; cursor: pointer; }
        .hm-pill.sel { background: #0369a1; border-color: #38bdf8; color: #fff; font-weight: 700; }

        .hm-preset-row { display: flex; gap: 4px; margin-bottom: 6px; }
        .hm-preset-btn { flex: 1; border: 1px solid #475569; border-radius: 6px; padding: 4px 3px; background: #171920; color: #e2e8f0; font-size: 10px; font-weight: 700; cursor: pointer; }
        .hm-field { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 5px; }
        .hm-field label { color: #c4c9ce; font-size: 10.5px; }
        .hm-select, .hm-input, .hm-textarea { background: #12141a; color: #fff; border: 1px solid #3c3f4c; border-radius: 6px; padding: 4px 6px; font-size: 10.5px; outline: none; font-family: inherit; }
        .hm-textarea { width: 100%; min-height: 70px; resize: vertical; line-height: 1.4; }
        .hm-grid-checks { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 6px; margin-top: 5px; }
        .hm-check { display: flex; align-items: center; gap: 5px; cursor: pointer; font-size: 10.5px; color: #dbdee1; }
        .hm-preview-meta { font-size: 9.5px; color: #94a3b8; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .hm-logs-box {
            background: #0b0d12; border: 1px solid #262936; border-radius: 6px; padding: 6px;
            max-height: 165px; overflow-y: auto; font-family: Consolas, monospace; font-size: 10px; line-height: 1.35;
        }
        .hm-log-line { margin-bottom: 2px; word-break: break-word; }
        .hm-log-line.warn { color: #fde047; }
        .hm-log-line.err { color: #fca5a5; }
        .hm-log-line.info { color: #cbd5e1; }
        .hm-headers-grid { display: grid; grid-template-columns: 1fr 72px 46px; gap: 4px; max-height: 140px; overflow-y: auto; align-items: center; font-size: 10px; }
        .hm-footer { background: #0f1015; border-radius: 6px; padding: 6px 8px; text-align: center; font-size: 10.5px; color: #949ba4; }
        .hm-shortcuts { display: flex; justify-content: space-between; margin-top: 5px; font-size: 9px; color: #72767d; }
    `;
    (document.head || document.documentElement).appendChild(style);
}
