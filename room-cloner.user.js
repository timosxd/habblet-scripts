// ==UserScript==
// @name         Habblet Room Cloner
// @namespace    https://github.com/xitinhodev/habblet-scripts
// @version      11.2
// @description  Suite completa de quarto no Habblet: copiar/colar (chao, parede, pintura, wireds), recolhedor rapido, construtor em lote, pixel art / estatua 3D e inspetor de pacotes.
// @author       xitinho
// @homepageURL  https://github.com/xitinhodev/habblet-scripts
// @downloadURL  https://raw.githubusercontent.com/xitinhodev/habblet-scripts/main/room-cloner.user.js
// @updateURL    https://raw.githubusercontent.com/xitinhodev/habblet-scripts/main/room-cloner.user.js
// @match        *://*.habblet.city/*
// @match        *://*.habblet.com.br/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // Preserva 100% do cache (catalog_v31), quarto salvo (saved_room_v7) e dims (furni_dims_v7)
    const DB_NAME = 'HabbletClonerDB_v31';
    const DB_VERSION = 2;
    const STORE_CATALOG = 'catalog_v31';
    const STORE_ROOM = 'saved_room_v7';
    const STORE_DIMS = 'furni_dims_v7';
    const NOT_FOUND_TTL_MS = 24 * 60 * 60 * 1000; // 24h para itens que não existem na loja

    const HEADERS = {
        IN_ROOM_READY: 2031,
        IN_PAINT: 2454,
        IN_FLOORPLAN: 1301,
        IN_ROOM_DOOR: 1664,
        IN_ROOM_THICKNESS: 3547,
        IN_ROOM_SETTINGS: 3129,
        IN_ROOM_SETTINGS_SAVE: 948,
        IN_WHISPER: 2704,
        IN_HEIGHTMAP: 2753,
        IN_OBJECTS: 1778,
        IN_ITEMS: 1369,
        IN_NOTIFICATION_LIST: 1992,

        OUT_CHAT: 1314,
        OUT_ROOM_MODEL_SAVE: 875,
        OUT_ROOM_SETTINGS: 3129,
        OUT_ROOM_SETTINGS_SAVE: 3262,
        OUT_ITEM_PAINT: 349,
        OUT_ITEM_DIMMER_SAVE: 1648,
        OUT_ITEM_DIMMER_TOGGLE: 2296,
        OUT_ROOM_TONER_APPLY: 2880,

        OUT_GET_INDEX: 1195,
        IN_CATALOG_INDEX: 1032,
        OUT_GET_PAGE: 412,
        IN_CATALOG_PAGE: 804,
        OUT_PURCHASE: 3492,
        IN_PURCHASE_OK_DATA: 869,
        IN_PURCHASE_ERROR: 1404,

        OUT_GET_INVENTORY: 3150,
        IN_INVENTORY_ITEMS: 994,
        IN_UNSEEN_ITEMS: 2103,

        OUT_ROOM_CONSTRUCTION_TOOL: 397,
        OUT_PLACE_OBJECT: 1258,
        OUT_MOVE_OBJECT: 248,
        OUT_MOVE_WALL: 168,
        OUT_PICKUP_OBJECT: 3456,
        OUT_USE_FLOOR: 99,
        OUT_USE_WALL: 210,
        OUT_FURNITURE_POSTIT_PLACE: 2248,
        OUT_SET_ITEM_DATA: 3666,

        IN_OBJECT_ADD: 1534,
        IN_OBJECT_REMOVE: 2703,
        IN_OBJECT_UPDATE: 3776,
        IN_OBJECT_DATA_UPDATE: 2547,
        IN_OBJECTS_DATA_UPDATE: 1453,
        IN_OBJECT_STATE: 2376,
        IN_OBJECT_STATE_2: 3431,
        IN_ITEM_ADD: 2187,
        IN_ITEM_REMOVE: 3208,
        IN_ITEM_UPDATE: 2009,
        IN_ITEM_DATA: 2202,

        IN_WIRED_TRIGGER: 383,
        IN_WIRED_ACTION: 1434,
        IN_WIRED_CONDITION: 1108,
        IN_WIRED_ADDON: 356,
        IN_WIRED_SELECTOR: 362,
        IN_WIRED_SAVE: 1155,
        IN_WIRED_ERROR: 156,
        OUT_WIRED_OPEN: 768,
        OUT_WIRED_TRIGGER_SAVE: 1520,
        OUT_WIRED_ACTION_SAVE: 2281,
        OUT_WIRED_CONDITION_SAVE: 3203,
        OUT_WIRED_ADDON_SAVE: 358,
        OUT_WIRED_SELECTOR_SAVE: 363
    };

    const DEBUG_IGNORE_HEADERS = new Set([3315, 1640]);

    const textDecoder = new TextDecoder('utf-8');
    const textEncoder = new TextEncoder();
    const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

    // ==========================================
    // 1. INDEXEDDB (CATÁLOGO + QUARTO F5 + DIMENSÕES)
    // ==========================================
    let dbInstance = null;

    function abrirBanco() {
        return new Promise((resolve) => {
            if (dbInstance) return resolve(dbInstance);
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_CATALOG)) {
                    db.createObjectStore(STORE_CATALOG, { keyPath: 'key' });
                }
                if (!db.objectStoreNames.contains(STORE_ROOM)) {
                    db.createObjectStore(STORE_ROOM, { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains(STORE_DIMS)) {
                    db.createObjectStore(STORE_DIMS, { keyPath: 'id' });
                }
            };
            req.onsuccess = (e) => { dbInstance = e.target.result; resolve(dbInstance); };
            req.onerror = () => resolve(null);
        });
    }

    async function carregarCacheDoBanco() {
        const db = await abrirBanco();
        if (!db) return { catalog: {}, notFound: {} };
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_CATALOG, 'readonly');
            const req = tx.objectStore(STORE_CATALOG).getAll();
            req.onsuccess = () => {
                const catalog = {};
                const notFound = {};
                const agora = Date.now();
                (req.result || []).forEach(item => {
                    if (!item || !item.key) return;
                    const k = item.key.toUpperCase();
                    if (item.notFound) {
                        if (!item.ts || (agora - item.ts) < NOT_FOUND_TTL_MS) {
                            notFound[k] = item.ts || agora;
                        }
                    } else {
                        catalog[k] = item;
                    }
                });
                resolve({ catalog, notFound });
            };
            req.onerror = () => resolve({ catalog: {}, notFound: {} });
        });
    }

    async function salvarLoteNoBanco(itens) {
        const db = await abrirBanco();
        if (!db || !itens.length) return;
        const tx = db.transaction(STORE_CATALOG, 'readwrite');
        const store = tx.objectStore(STORE_CATALOG);
        itens.forEach(it => store.put(it));
    }

    async function salvarQuartoPersistente(data) {
        const db = await abrirBanco();
        if (!db) return;
        try {
            const tx = db.transaction(STORE_ROOM, 'readwrite');
            tx.objectStore(STORE_ROOM).put({ id: 'current', savedAt: Date.now(), data });
        } catch {}
    }

    async function carregarQuartoPersistente() {
        const db = await abrirBanco();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(STORE_ROOM, 'readonly');
                const req = tx.objectStore(STORE_ROOM).get('current');
                req.onsuccess = () => resolve(req.result?.data || null);
                req.onerror = () => resolve(null);
            } catch { resolve(null); }
        });
    }

    async function limparQuartoPersistente() {
        const db = await abrirBanco();
        if (!db) return;
        try {
            const tx = db.transaction(STORE_ROOM, 'readwrite');
            tx.objectStore(STORE_ROOM).delete('current');
        } catch {}
    }

    async function salvarDimsNoBanco(mapDims) {
        const db = await abrirBanco();
        if (!db || !mapDims.size) return;
        try {
            const arr = [];
            mapDims.forEach((v, k) => arr.push([k, v.xdim, v.ydim]));
            const tx = db.transaction(STORE_DIMS, 'readwrite');
            tx.objectStore(STORE_DIMS).put({ id: 'all', updatedAt: Date.now(), items: arr });
        } catch {}
    }

    async function carregarDimsDoBanco() {
        const db = await abrirBanco();
        if (!db) return 0;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(STORE_DIMS, 'readonly');
                const req = tx.objectStore(STORE_DIMS).get('all');
                req.onsuccess = () => {
                    const items = req.result?.items;
                    if (Array.isArray(items)) {
                        for (const [id, xdim, ydim] of items) {
                            furniDimsMap.set(id, { xdim, ydim, classname: '' });
                        }
                        resolve(items.length);
                    } else resolve(0);
                };
                req.onerror = () => resolve(0);
            } catch { resolve(0); }
        });
    }

    // ==========================================
    // 2. AUTO-DESCOBERTA DE DIMENSÕES (FURNIDATA)
    // ==========================================
    const furniDimsMap = new Map();
    const furniHexMap = new Map(); // spriteId -> { spriteId, name, description, hex, r, g, b, xdim, ydim, classname, family }
    const BUILTIN_HEX_PALETTE = [
        [886612848,"Bloco Colorido 1","F7EBBC","Bloco Colorido"],
        [886612849,"Bloco Colorido 2","FFD837","Bloco Colorido"],
        [886612850,"Bloco Colorido 3","FF9900","Bloco Colorido"],
        [886612851,"Bloco Colorido 4","FF99BC","Bloco Colorido"],
        [886612852,"Bloco Colorido 5","E14218","Bloco Colorido"],
        [886612853,"Bloco Colorido 6","672913","Bloco Colorido"],
        [886612854,"Bloco Colorido 7","007223","Bloco Colorido"],
        [886612855,"Bloco Colorido 8","92D13D","Bloco Colorido"],
        [886612856,"Bloco Colorido 9","AC5AB1","Bloco Colorido"],
        [886612857,"Bloco Colorido 10","835AB1","Bloco Colorido"],
        [886612858,"Bloco Colorido 11","5EAAF8","Bloco Colorido"],
        [886612859,"Bloco Colorido 12","ABD0D2","Bloco Colorido"],
        [886612860,"Bloco Colorido 13","525252","Bloco Colorido"],
        [886612861,"Bloco Colorido 14","FFFFFE","Bloco Colorido"],
        [886612862,"Bloco Colorido 15","99FFCC","Bloco Colorido"],
        [886612863,"Bloco Colorido 16","666600","Bloco Colorido"],
        [886612864,"Bloco Colorido 17","6F3D0C","Bloco Colorido"],
        [886612865,"Bloco Colorido 18","778084","Bloco Colorido"],
        [886612866,"Bloco Colorido 19","BCC0C4","Bloco Colorido"],
        [886612867,"Bloco Colorido 20","A1E8FD","Bloco Colorido"],
        [886612868,"Bloco Colorido 21","2CBFFF","Bloco Colorido"],
        [886612869,"Bloco Colorido 22","0074FF","Bloco Colorido"],
        [886612870,"Bloco Colorido 23","0000FF","Bloco Colorido"],
        [886612871,"Bloco Colorido 24","0000C8","Bloco Colorido"],
        [886612872,"Bloco Colorido 25","0085FF","Bloco Colorido"],
        [886612873,"Bloco Colorido 26","6685FF","Bloco Colorido"],
        [886612874,"Bloco Colorido 27","BCB7FF","Bloco Colorido"],
        [886612875,"Bloco Colorido 28","DDB6FE","Bloco Colorido"],
        [886612876,"Bloco Colorido 29","9C73FF","Bloco Colorido"],
        [886612877,"Bloco Colorido 30","683EFF","Bloco Colorido"],
        [886612878,"Bloco Colorido 31","3F1BC7","Bloco Colorido"],
        [886612879,"Bloco Colorido 32","96008E","Bloco Colorido"],
        [886612880,"Bloco Colorido 33","DE00D7","Bloco Colorido"],
        [886612881,"Bloco Colorido 34","FE72FF","Bloco Colorido"],
        [886612882,"Bloco Colorido 35","FEB6FE","Bloco Colorido"],
        [886612883,"Bloco Colorido 36","F5BFE1","Bloco Colorido"],
        [886612884,"Bloco Colorido 37","FF549C","Bloco Colorido"],
        [886612885,"Bloco Colorido 38","E7005F","Bloco Colorido"],
        [886612886,"Bloco Colorido 39","AE0024","Bloco Colorido"],
        [886612887,"Bloco Colorido 40","FF3600","Bloco Colorido"],
        [886612888,"Bloco Colorido 41","FF7852","Bloco Colorido"],
        [886612889,"Bloco Colorido 42","F5D1B3","Bloco Colorido"],
        [886612890,"Bloco Colorido 43","FDE1B1","Bloco Colorido"],
        [886612891,"Bloco Colorido 44","FEA13D","Bloco Colorido"],
        [886612892,"Bloco Colorido 45","E76000","Bloco Colorido"],
        [886612893,"Bloco Colorido 46","8D1600","Bloco Colorido"],
        [886612894,"Bloco Colorido 47","513100","Bloco Colorido"],
        [886612895,"Bloco Colorido 48","AD8100","Bloco Colorido"],
        [886612896,"Bloco Colorido 49","FDD97E","Bloco Colorido"],
        [886612897,"Bloco Colorido 50","9ABD00","Bloco Colorido"],
        [886612898,"Bloco Colorido 51","DBF96F","Bloco Colorido"],
        [886612899,"Bloco Colorido 52","BAFA00","Bloco Colorido"],
        [886612900,"Bloco Colorido 53","00BA00","Bloco Colorido"],
        [886612901,"Bloco Colorido 54","007900","Bloco Colorido"],
        [886612902,"Bloco Colorido 55","2E632E","Bloco Colorido"],
        [886612903,"Bloco Colorido 56","00AA00","Bloco Colorido"],
        [886612904,"Bloco Colorido 57","52DA50","Bloco Colorido"],
        [886612905,"Bloco Colorido 58","B6FA70","Bloco Colorido"],
        [886612906,"Bloco Colorido 59","8AAE00","Bloco Colorido"],
        [886612907,"Bloco Colorido 60","0D380C","Bloco Colorido"],
        [886612908,"Bloco Colorido 61","005900","Bloco Colorido"],
        [886612909,"Bloco Colorido 62","00A943","Bloco Colorido"],
        [886612910,"Bloco Colorido 63","4EFA99","Bloco Colorido"],
        [886612911,"Bloco Colorido 64","AEF0D8","Bloco Colorido"],
        [886612912,"Bloco Colorido 65","00F8FD","Bloco Colorido"],
        [886612913,"Bloco Colorido 66","00E9E5","Bloco Colorido"],
        [886612914,"Bloco Colorido 67","008895","Bloco Colorido"],
        [886612915,"Bloco Colorido 68","004059","Bloco Colorido"],
        [886612916,"Bloco Colorido 69","336666","Bloco Colorido"],
        [886612917,"Bloco Colorido 70","000001","Bloco Colorido"],
        [886613031,"Prisma Colorido 1","F7EBBC","Prisma Colorido"],
        [886613032,"Prisma Colorido 2","FFD837","Prisma Colorido"],
        [886613033,"Prisma Colorido 3","FF9900","Prisma Colorido"],
        [886613034,"Prisma Colorido 4","FF99BC","Prisma Colorido"],
        [886613035,"Prisma Colorido 5","E14218","Prisma Colorido"],
        [886613036,"Prisma Colorido 6","672913","Prisma Colorido"],
        [886613037,"Prisma Colorido 7","007223","Prisma Colorido"],
        [886613038,"Prisma Colorido 8","92D13D","Prisma Colorido"],
        [886613039,"Prisma Colorido 9","AC5AB1","Prisma Colorido"],
        [886613040,"Prisma Colorido 10","835AB1","Prisma Colorido"],
        [886613041,"Prisma Colorido 11","5EAAF8","Prisma Colorido"],
        [886613042,"Prisma Colorido 12","ABD0D2","Prisma Colorido"],
        [886613043,"Prisma Colorido 13","525252","Prisma Colorido"],
        [886613044,"Prisma Colorido 14","FFFFFE","Prisma Colorido"],
        [886613045,"Prisma Colorido 15","99FFCC","Prisma Colorido"],
        [886613046,"Prisma Colorido 16","666600","Prisma Colorido"],
        [886613047,"Prisma Colorido 17","6F3D0C","Prisma Colorido"],
        [886613048,"Prisma Colorido 18","778084","Prisma Colorido"],
        [886613049,"Prisma Colorido 19","BCC0C4","Prisma Colorido"],
        [886613050,"Prisma Colorido 20","A1E8FD","Prisma Colorido"],
        [886613051,"Prisma Colorido 21","2CBFFF","Prisma Colorido"],
        [886613052,"Prisma Colorido 22","0074FF","Prisma Colorido"],
        [886613053,"Prisma Colorido 23","0000FF","Prisma Colorido"],
        [886613054,"Prisma Colorido 24","0000C8","Prisma Colorido"],
        [886613055,"Prisma Colorido 25","0085FF","Prisma Colorido"],
        [886613056,"Prisma Colorido 26","6685FF","Prisma Colorido"],
        [886613057,"Prisma Colorido 27","BCB7FF","Prisma Colorido"],
        [886613058,"Prisma Colorido 28","DDB6FE","Prisma Colorido"],
        [886613059,"Prisma Colorido 29","9C73FF","Prisma Colorido"],
        [886613060,"Prisma Colorido 30","683EFF","Prisma Colorido"],
        [886613061,"Prisma Colorido 31","3F1BC7","Prisma Colorido"],
        [886613062,"Prisma Colorido 32","96008E","Prisma Colorido"],
        [886613063,"Prisma Colorido 33","DE00D7","Prisma Colorido"],
        [886613064,"Prisma Colorido 34","FE72FF","Prisma Colorido"],
        [886613065,"Prisma Colorido 35","FEB6FE","Prisma Colorido"],
        [886613066,"Prisma Colorido 36","F5BFE1","Prisma Colorido"],
        [886613067,"Prisma Colorido 37","FF549C","Prisma Colorido"],
        [886613068,"Prisma Colorido 38","E7005F","Prisma Colorido"],
        [886613069,"Prisma Colorido 39","AE0024","Prisma Colorido"],
        [886613070,"Prisma Colorido 40","FF3600","Prisma Colorido"],
        [886613071,"Prisma Colorido 41","FF7852","Prisma Colorido"],
        [886613072,"Prisma Colorido 42","F5D1B3","Prisma Colorido"],
        [886613073,"Prisma Colorido 43","FDE1B1","Prisma Colorido"],
        [886613074,"Prisma Colorido 44","FEA13D","Prisma Colorido"],
        [886613075,"Prisma Colorido 45","E76000","Prisma Colorido"],
        [886613076,"Prisma Colorido 46","8D1600","Prisma Colorido"],
        [886613077,"Prisma Colorido 47","513100","Prisma Colorido"],
        [886613078,"Prisma Colorido 48","AD8100","Prisma Colorido"],
        [886613079,"Prisma Colorido 49","FDD97E","Prisma Colorido"],
        [886613080,"Prisma Colorido 50","9ABD00","Prisma Colorido"],
        [886613081,"Prisma Colorido 51","DBF96F","Prisma Colorido"],
        [886613082,"Prisma Colorido 52","BAFA00","Prisma Colorido"],
        [886613083,"Prisma Colorido 53","00BA00","Prisma Colorido"],
        [886613084,"Prisma Colorido 54","007900","Prisma Colorido"],
        [886613085,"Prisma Colorido 55","2E632E","Prisma Colorido"],
        [886613086,"Prisma Colorido 56","00AA00","Prisma Colorido"],
        [886613087,"Prisma Colorido 57","52DA50","Prisma Colorido"],
        [886613088,"Prisma Colorido 58","B6FA70","Prisma Colorido"],
        [886613089,"Prisma Colorido 59","8AAE00","Prisma Colorido"],
        [886613090,"Prisma Colorido 60","0D380C","Prisma Colorido"],
        [886613091,"Prisma Colorido 61","005900","Prisma Colorido"],
        [886613092,"Prisma Colorido 62","00A943","Prisma Colorido"],
        [886613093,"Prisma Colorido 63","4EFA99","Prisma Colorido"],
        [886613094,"Prisma Colorido 64","AEF0D8","Prisma Colorido"],
        [886613095,"Prisma Colorido 65","00F8FD","Prisma Colorido"],
        [886613096,"Prisma Colorido 66","00E9E5","Prisma Colorido"],
        [886613097,"Prisma Colorido 67","008895","Prisma Colorido"],
        [886613098,"Prisma Colorido 68","004059","Prisma Colorido"],
        [886613099,"Prisma Colorido 69","336666","Prisma Colorido"],
        [886613100,"Prisma Colorido 70","000001","Prisma Colorido"]
    ];
    for (const [sid, nm, hx, fam] of BUILTIN_HEX_PALETTE) {
        const rgb = {
            hex: '#' + hx,
            r: parseInt(hx.slice(0, 2), 16),
            g: parseInt(hx.slice(2, 4), 16),
            b: parseInt(hx.slice(4, 6), 16)
        };
        furniHexMap.set(sid, {
            spriteId: sid, name: nm, description: 'Código HEX: #' + hx,
            hex: rgb.hex, r: rgb.r, g: rgb.g, b: rgb.b,
            xdim: 1, ydim: 1, classname: '', family: fam
        });
        if (!furniDimsMap.has(sid)) furniDimsMap.set(sid, { xdim: 1, ydim: 1, classname: '' });
    }

    const HABBLE_ICON_BASE = 'https://images.habblet.city/library/hof_furni/icons/';
    const texturedMobiMap = new Map(); // spriteId -> { spriteId, name, classname, hex, r, g, b, xdim, ydim, family, category, iconUrl, isTextured, sampled }
    function montarIconUrlMobi(classname) {
        return `${HABBLE_ICON_BASE}${String(classname || '').replace(/\*/g, '_')}_icon.png`;
    }
    const rxFullCube = /^bc_(block_grass|block_sand|wood|terra|stone|block_marble|lavarock|block_redbrick|flowerhedge|block_water|block_wool)\*1$|^bc_block_n$/i;
    const rxBlondSculpt = /^(Atlanta_Japandi_Plant_7|petfood5_noint|santorini_hb_3|Mut_bloque_tutk1|Mut_bloque_mezcla_grisclaro|habbox_pouff_hancar|rainyday_c19_beanbag|hcity_toit6|china_lantern)$/i;
    const isAllowedSculptClass = (cls) => rxFullCube.test(cls || '') || rxBlondSculpt.test(cls || '');
    const BUILTIN_TEXTURED_MOBIS = [
        // 12 Cubos inteiros 1x1x1 Construtores (só moedas)
        [46501582, 'bc_block_grass*1', 'Bloco Grama', '4D8A38', 'Construtores'],
        [46501603, 'bc_block_sand*1', 'Bloco Areia', 'D8B98B', 'Construtores'],
        [1356479089, 'bc_wood*1', 'Bloco Madeira', '9B6842', 'Construtores'],
        [5787, 'bc_terra*1', 'Bloco Terra 1', '7A5236', 'Construtores'],
        [4871220, 'bc_stone*1', 'Bloco Pedra 1', '7D766D', 'Construtores'],
        [1356473421, 'bc_block_n', 'Blocão Preto', '222327', 'Construtores'],
        [46501589, 'bc_block_marble*1', 'Bloco Mármore', 'EAEAEA', 'Construtores'],
        [46501563, 'bc_lavarock*1', 'Bloco Lava', 'C9482B', 'Construtores'],
        [46501638, 'bc_block_redbrick*1', 'Bloco Tijolo', 'A84638', 'Construtores'],
        [5801, 'bc_flowerhedge*1', 'Bloco Floridinho', '4F8A42', 'Construtores'],
        [5767, 'bc_block_water*1', 'Bloco Água', '3D8EC9', 'Construtores'],
        [4871234, 'bc_block_wool*1', 'WooBloco L 1', 'D8D8D8', 'Construtores'],
        // 9 Mobis Orgânicos 1x1 verificados da escultura Blond (1c-5c só moedas)
        [1356481536, 'Atlanta_Japandi_Plant_7', 'Arbusto de Jardim', '467E2F', 'Blond Orgânico'],
        [886608746, 'petfood5_noint', 'Maçãs Verdes', '92B939', 'Blond Orgânico'],
        [886641511, 'santorini_hb_3', 'Bloco Arenoso', 'C49364', 'Blond Orgânico'],
        [886627219, 'Mut_bloque_tutk1', 'Bloco Arenoso 2', 'AD7E52', 'Blond Orgânico'],
        [886627218, 'Mut_bloque_mezcla_grisclaro', 'Bloco Arenoso Escuro', '6E5644', 'Blond Orgânico'],
        [1356480136, 'habbox_pouff_hancar', 'Pufe Aconchegante', 'DFB594', 'Blond Orgânico'],
        [1356476906, 'rainyday_c19_beanbag', 'Pufe Aconchegante 2', 'CFA282', 'Blond Orgânico'],
        [886646157, 'hcity_toit6', 'Telhadinho Vermelho', '8C4E35', 'Blond Orgânico'],
        [3466, 'china_lantern', 'Balão da Sorte', 'F0E6D2', 'Blond Orgânico']
    ];
    for (const [sid, cls, nm, hx, cat] of BUILTIN_TEXTURED_MOBIS) {
        texturedMobiMap.set(sid, {
            spriteId: sid,
            name: nm,
            classname: cls,
            hex: '#' + hx,
            r: parseInt(hx.slice(0, 2), 16),
            g: parseInt(hx.slice(2, 4), 16),
            b: parseInt(hx.slice(4, 6), 16),
            xdim: 1,
            ydim: 1,
            family: 'Mobis Texturizados',
            category: cat,
            iconUrl: montarIconUrlMobi(cls),
            isTextured: true,
            sampled: false
        });
        if (!furniDimsMap.has(sid)) furniDimsMap.set(sid, { xdim: 1, ydim: 1, classname: cls, name: nm });
    }

    function ehMobiSoMoedas(spriteId, permitirNaoMapeado = false) {
        const info = spriteCatalogCache[`S_${spriteId}`];
        if (!info) return Boolean(permitirNaoMapeado);
        if ((info.points || 0) > 0) return false;
        if (info.rent) return false;
        if ((info.clubLevel || 0) > 0) return false;
        if ((info.credits || 0) <= 0) return false;
        return true;
    }
    const externalTextsMap = new Map(); // key -> text (caso o HEX venha no external_texts)
    const wallClassToSpriteMap = new Map(); // classname ('floor','wallpaper','landscape','poster') -> Set<spriteId>
    const furniDataUrlsDetectadas = [];
    const extTextsUrlsDetectadas = [];
    let buscandoFurniData = false;

    function parseHexStr(txt) {
        if (!txt) return null;
        const m = String(txt).match(/C[oó]digo\s*HEX\s*:\s*#([0-9a-f]{1,6})/i) || String(txt).match(/#([0-9a-f]{6})/i);
        if (!m) return null;
        const padded = m[1].toUpperCase().padStart(6, '0');
        const hex = '#' + padded;
        return {
            hex,
            r: parseInt(padded.slice(0, 2), 16),
            g: parseInt(padded.slice(2, 4), 16),
            b: parseInt(padded.slice(4, 6), 16)
        };
    }

    function extrairFamiliaBloco(name, classname) {
        const n = String(name || '').trim();
        if (n) {
            const semNum = n.replace(/\s+\d+$/, '').trim();
            if (semNum.length >= 3) return semNum;
        }
        return String(classname || 'Outros').replace(/_?\d+$/, '');
    }

    function tentarIndexarHexItem(id, name, desc, xdim, ydim, classname) {
        if (xdim > 1 || ydim > 1) return false;
        const txtDesc = desc || externalTextsMap.get(`${classname}_desc`) || '';
        const txtName = name || externalTextsMap.get(`${classname}_name`) || '';
        const rgb = parseHexStr(txtDesc) || parseHexStr(txtName);
        if (!rgb) return false;
        furniHexMap.set(id, {
            spriteId: id,
            name: txtName || classname || `Bloco #${id}`,
            description: txtDesc,
            hex: rgb.hex,
            r: rgb.r, g: rgb.g, b: rgb.b,
            xdim, ydim,
            classname: classname || '',
            family: extrairFamiliaBloco(txtName, classname)
        });
        return true;
    }

    async function salvarHexPaletteNoBanco() {
        const db = await abrirBanco();
        if (!db || !furniHexMap.size) return;
        try {
            const arr = [...furniHexMap.values()];
            const tx = db.transaction(STORE_DIMS, 'readwrite');
            tx.objectStore(STORE_DIMS).put({ id: 'hex_palette', updatedAt: Date.now(), items: arr });
        } catch {}
    }

    async function carregarHexPaletteDoBanco() {
        const db = await abrirBanco();
        if (!db) return 0;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(STORE_DIMS, 'readonly');
                const req = tx.objectStore(STORE_DIMS).get('hex_palette');
                req.onsuccess = () => {
                    const items = req.result?.items;
                    if (Array.isArray(items)) {
                        for (const it of items) {
                            if (it?.spriteId) furniHexMap.set(it.spriteId, it);
                        }
                        resolve(items.length);
                    } else resolve(0);
                };
                req.onerror = () => resolve(0);
            } catch { resolve(0); }
        });
    }

    function indexarExternalTexts(texto) {
        if (!texto || typeof texto !== 'string') return false;
        const trim = texto.trim();
        let novos = 0;
        if (trim.startsWith('{')) {
            try {
                const json = JSON.parse(trim);
                for (const [k, v] of Object.entries(json)) {
                    if (typeof v === 'string' && v.includes('#')) {
                        externalTextsMap.set(k, v);
                        novos++;
                    }
                }
            } catch {}
        } else {
            for (const line of trim.split(/\r?\n/)) {
                const eq = line.indexOf('=');
                if (eq > 0) {
                    const v = line.slice(eq + 1);
                    if (v.includes('#')) {
                        externalTextsMap.set(line.slice(0, eq).trim(), v);
                        novos++;
                    }
                }
            }
        }
        if (novos > 0 && furniDimsMap.size > 0) {
            let reindexed = 0;
            furniDimsMap.forEach((d, id) => {
                if (d.classname && tentarIndexarHexItem(id, d.name || '', d.description || '', d.xdim, d.ydim, d.classname)) reindexed++;
            });
            if (reindexed > 0) salvarHexPaletteNoBanco();
        }
        return novos > 0;
    }

    function indexarFurniDataJson(json, persistir = true) {
        if (!json || typeof json !== 'object') return false;
        const lista =
            json.roomitemtypes?.furnitype ||
            json.floor?.furnitype ||
            (Array.isArray(json.furnitype) ? json.furnitype : null) ||
            (Array.isArray(json) ? json : null);
        const wallLista = json.wallitemtypes?.furnitype || json.wall?.furnitype || [];
        if ((!Array.isArray(lista) || lista.length === 0) && (!Array.isArray(wallLista) || wallLista.length === 0)) return false;

        if (Array.isArray(wallLista)) {
            for (const w of wallLista) {
                const id = Number(w?.id);
                const cls = String(w?.classname || w?.className || '').toLowerCase();
                if (id > 0 && cls) {
                    if (!wallClassToSpriteMap.has(cls)) wallClassToSpriteMap.set(cls, new Set());
                    wallClassToSpriteMap.get(cls).add(id);
                }
            }
        }

        let novos = 0;
        let novosHex = 0;
        if (Array.isArray(lista)) {
            for (const item of lista) {
                const id = Number(item?.id);
                if (!id || !isFinite(id)) continue;
                const xdim = Math.max(1, Number(item.xdim ?? item.xDim ?? item.width) || 1);
                const ydim = Math.max(1, Number(item.ydim ?? item.yDim ?? item.length) || 1);
                const cls = item.classname || item.className || '';
                const iName = item.name || '';
                const iDesc = item.description || '';
                furniDimsMap.set(id, { xdim, ydim, classname: cls, name: iName, description: iDesc });
                if (tentarIndexarHexItem(id, iName, iDesc, xdim, ydim, cls)) novosHex++;
                novos++;
            }
        }

        if (novos > 0) {
            console.log(`[Cloner v8.6] 📐 Dimensões JSON: ${furniDimsMap.size} mobis | 🎨 Paleta HEX: ${furniHexMap.size} cores`);
            if (persistir) {
                salvarDimsNoBanco(furniDimsMap);
                if (novosHex > 0) salvarHexPaletteNoBanco();
            }
            if (roomData.floorFurni.length > 0) {
                roomFloorTempInfo = analisarFloorTemp(roomData);
                atualizarBotoesFloor();
            }
            refreshOverview();
            return true;
        }
        return false;
    }

    function indexarFurniDataTexto(texto, persistir = true) {
        if (!texto || typeof texto !== 'string') return false;
        const trim = texto.trim();
        if (trim.startsWith('{') || trim.startsWith('[')) {
            try { return indexarFurniDataJson(JSON.parse(trim), persistir); } catch { return false; }
        }
        if (trim.startsWith('<')) {
            try {
                const doc = new DOMParser().parseFromString(trim, 'text/xml');
                const nodes = doc.querySelectorAll('roomitemtypes > furnitype, furnitype');
                let novos = 0;
                nodes.forEach(node => {
                    const id = Number(node.getAttribute('id'));
                    if (!id || !isFinite(id)) return;
                    const xdim = Math.max(1, Number(node.querySelector('xdim')?.textContent) || 1);
                    const ydim = Math.max(1, Number(node.querySelector('ydim')?.textContent) || 1);
                    const classname = node.getAttribute('classname') || '';
                    const iName = node.querySelector('name')?.textContent || '';
                    const iDesc = node.querySelector('description')?.textContent || '';
                    furniDimsMap.set(id, { xdim, ydim, classname, name: iName, description: iDesc });
                    tentarIndexarHexItem(id, iName, iDesc, xdim, ydim, classname);
                    novos++;
                });
                if (novos > 0) {
                    console.log(`[Cloner v8.6] 📐 Dimensões XML: ${furniDimsMap.size} mobis | 🎨 Paleta HEX: ${furniHexMap.size}`);
                    if (persistir) {
                        salvarDimsNoBanco(furniDimsMap);
                        if (furniHexMap.size > 0) salvarHexPaletteNoBanco();
                    }
                    if (roomData.floorFurni.length > 0) {
                        roomFloorTempInfo = analisarFloorTemp(roomData);
                        atualizarBotoesFloor();
                    }
                    refreshOverview();
                    return true;
                }
            } catch {}
        }
        return false;
    }

    function ehUrlFurniData(url) {
        if (!url) return false;
        const u = String(url).toLowerCase();
        return u.includes('furnidata') || u.includes('furnituredata') || (u.includes('gamedata') && u.includes('furni'));
    }

    function extrairUrlFurniDeConfig(cfgObj) {
        if (!cfgObj || typeof cfgObj !== 'object') return null;
        const direct = cfgObj['furnidata.url'] || cfgObj.furnidataUrl || cfgObj.furnidata;
        if (typeof direct === 'string' && direct.length > 5) return direct;
        for (const [k, v] of Object.entries(cfgObj)) {
            if (typeof v === 'string' && (k.toLowerCase().includes('furnidata') || v.toLowerCase().includes('furnidata'))) {
                return v;
            }
            if (v && typeof v === 'object') {
                const nested = extrairUrlFurniDeConfig(v);
                if (nested) return nested;
            }
        }
        return null;
    }

    function ehUrlExternalTexts(url) {
        if (!url) return false;
        const u = String(url).toLowerCase();
        return u.includes('external_texts') || u.includes('externaltexts') || u.includes('external_flash_texts') || (u.includes('gamedata') && u.includes('text'));
    }

    async function descobrirECarregarFurniData(forcarHex = false) {
        if (!forcarHex && furniDimsMap.size > 0 && furniHexMap.size > 0) return;
        if (buscandoFurniData || !nativeFetch) return;
        buscandoFurniData = true;
        try {
            const candidatas = [];
            const extCandidatas = [];
            const configUrls = [];

            if (window.NitroConfig) {
                const u = extrairUrlFurniDeConfig(window.NitroConfig);
                if (u) candidatas.push(u);
                const et = window.NitroConfig['external.texts.url'];
                if (typeof et === 'string') extCandidatas.push(et);
            }

            const entries = performance.getEntriesByType('resource') || [];
            for (const e of entries) {
                const name = e.name || '';
                const u = name.toLowerCase();
                if (ehUrlFurniData(u)) {
                    if (!candidatas.includes(name)) candidatas.push(name);
                } else if (ehUrlExternalTexts(u)) {
                    if (!extCandidatas.includes(name)) extCandidatas.push(name);
                } else if (u.includes('renderer-config') || u.includes('ui-config') || u.includes('config.json')) {
                    if (!configUrls.includes(name)) configUrls.push(name);
                }
            }

            if (candidatas.length === 0 || extCandidatas.length === 0) {
                if (!candidatas.includes('/gamedata/habblet_furni.json')) candidatas.push('/gamedata/habblet_furni.json');
                for (const cUrl of [...configUrls, '/renderer-config.json', '/ui-config.json']) {
                    try {
                        const res = await nativeFetch(cUrl, { cache: 'force-cache' });
                        if (res.ok) {
                            const cfg = await res.json();
                            const fUrl = extrairUrlFurniDeConfig(cfg);
                            if (fUrl && !candidatas.includes(fUrl)) candidatas.push(fUrl);
                            const etUrl = cfg['external.texts.url'];
                            if (typeof etUrl === 'string' && !extCandidatas.includes(etUrl)) extCandidatas.push(etUrl);
                        }
                    } catch {}
                }
            }

            for (const url of extCandidatas) {
                if (!extTextsUrlsDetectadas.includes(url)) extTextsUrlsDetectadas.push(url);
                try {
                    const res = await nativeFetch(url, { cache: 'force-cache' });
                    if (res.ok) indexarExternalTexts(await res.text());
                } catch {}
            }

            for (const url of candidatas) {
                if (!furniDataUrlsDetectadas.includes(url)) furniDataUrlsDetectadas.push(url);
                if (!forcarHex && furniDimsMap.size > 0 && furniHexMap.size > 0) break;
                try {
                    const res = await nativeFetch(url, { cache: 'force-cache' });
                    if (res.ok) {
                        const txt = await res.text();
                        indexarFurniDataTexto(txt, true);
                    }
                } catch {}
            }
        } catch {}
        finally {
            buscandoFurniData = false;
        }
    }

    if (nativeFetch) {
        window.fetch = function (input) {
            const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
            const promise = nativeFetch.apply(window, arguments);
            if (ehUrlFurniData(url)) {
                if (!furniDataUrlsDetectadas.includes(url)) furniDataUrlsDetectadas.push(url);
                promise.then(res => {
                    if (res && res.ok) res.clone().text().then(t => indexarFurniDataTexto(t, true)).catch(() => {});
                }).catch(() => {});
            } else if (url && (url.toLowerCase().includes('renderer-config') || url.toLowerCase().includes('ui-config'))) {
                promise.then(res => {
                    if (res && res.ok) {
                        res.clone().json().then(cfg => {
                            const fUrl = extrairUrlFurniDeConfig(cfg);
                            if (fUrl && furniDimsMap.size === 0) {
                                nativeFetch(fUrl, { cache: 'force-cache' })
                                    .then(r => r.ok ? r.text() : '')
                                    .then(t => indexarFurniDataTexto(t, true))
                                    .catch(() => {});
                            }
                        }).catch(() => {});
                    }
                }).catch(() => {});
            }
            return promise;
        };
    }

    if (typeof window.XMLHttpRequest === 'function') {
        const nativeOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (method, url) {
            if (ehUrlFurniData(url) && !this.__clonerHooked) {
                this.__clonerHooked = true;
                if (!furniDataUrlsDetectadas.includes(String(url))) furniDataUrlsDetectadas.push(String(url));
                this.addEventListener('load', () => {
                    try {
                        if (this.status >= 200 && this.status < 300 && this.responseText) {
                            indexarFurniDataTexto(this.responseText, true);
                        }
                    } catch {}
                });
            }
            return nativeOpen.apply(this, arguments);
        };
    }

    // ==========================================
    // 3. AUTO-DETECÇÃO DE HEADERS DO NITRO
    // ==========================================
    let nitroHeadersDetectados = false;

    async function autoDetectarHeadersDoNitro() {
        if (nitroHeadersDetectados || !nativeFetch) return;
        try {
            const scriptEl = document.querySelector('script[src*="/static/js/main"]');
            if (!scriptEl) return;
            const res = await nativeFetch(scriptEl.src, { cache: 'force-cache' });
            if (!res.ok) return;
            const jsText = await res.text();
            const idPat = '[A-Za-z_$][\\w$]*';
            function extrairMapa(src, anchor) {
                const m = new RegExp(`(${idPat})\\.${anchor}=\\d+`).exec(src);
                if (!m?.[1]) return null;
                const objName = m[1].replace(/\$/g, '\\$');
                const rx = new RegExp(`(?:^|[^\\w$])${objName}\\.([A-Z][A-Z0-9_]*)=(\\d+)`, 'g');
                const map = {};
                for (const [, k, v] of src.matchAll(rx)) {
                    const num = Number(v);
                    if (k && num > 0) map[k] = num;
                }
                return map;
            }

            const incoming = extrairMapa(jsText, 'WIRED_TRIGGER');
            const outgoing = extrairMapa(jsText, 'WIRED_TRIGGER_SAVE');
            if (!incoming || !outgoing) return;

            const setIf = (key, val) => { if (Number.isInteger(val) && val > 0) HEADERS[key] = val; };

            setIf('OUT_ROOM_CONSTRUCTION_TOOL', outgoing.ROOM_CONSTRUCTION_TOOL);
            setIf('OUT_ROOM_MODEL_SAVE', outgoing.ROOM_MODEL_SAVE);
            setIf('OUT_ROOM_SETTINGS', outgoing.ROOM_SETTINGS);
            setIf('OUT_ROOM_SETTINGS_SAVE', outgoing.ROOM_SETTINGS_SAVE);
            setIf('OUT_ITEM_PAINT', outgoing.ITEM_PAINT);
            setIf('OUT_ITEM_DIMMER_SAVE', outgoing.ITEM_DIMMER_SAVE);
            setIf('OUT_ITEM_DIMMER_TOGGLE', outgoing.ITEM_DIMMER_TOGGLE);
            setIf('OUT_ROOM_TONER_APPLY', outgoing.ROOM_TONER_APPLY);
            setIf('OUT_PLACE_OBJECT', outgoing.FURNITURE_PLACE);
            setIf('OUT_MOVE_OBJECT', outgoing.FURNITURE_FLOOR_UPDATE);
            setIf('OUT_MOVE_WALL', outgoing.FURNITURE_WALL_UPDATE);
            setIf('OUT_PICKUP_OBJECT', outgoing.FURNITURE_PICKUP);
            setIf('OUT_USE_FLOOR', outgoing.FURNITURE_MULTISTATE);
            setIf('OUT_USE_WALL', outgoing.FURNITURE_WALL_MULTISTATE);
            setIf('OUT_GET_INDEX', outgoing.GET_CATALOG_INDEX);
            setIf('OUT_GET_PAGE', outgoing.GET_CATALOG_PAGE);
            setIf('OUT_PURCHASE', outgoing.CATALOG_PURCHASE);
            setIf('OUT_GET_INVENTORY', outgoing.USER_FURNITURE);
            setIf('OUT_CHAT', outgoing.UNIT_CHAT);

            setIf('IN_ROOM_READY', incoming.ROOM_MODEL_NAME);
            setIf('IN_OBJECTS', incoming.FURNITURE_FLOOR);
            setIf('IN_ITEMS', incoming.ITEM_WALL);
            setIf('IN_FLOORPLAN', incoming.ROOM_MODEL);
            setIf('IN_ROOM_DOOR', incoming.ROOM_MODEL_DOOR);
            setIf('IN_ROOM_THICKNESS', incoming.ROOM_THICKNESS);
            setIf('IN_ROOM_SETTINGS', incoming.ROOM_SETTINGS);
            setIf('IN_ROOM_SETTINGS_SAVE', incoming.ROOM_SETTINGS_SAVE);
            setIf('IN_PAINT', incoming.ROOM_PAINT);
            setIf('IN_WHISPER', incoming.UNIT_CHAT_WHISPER);
            setIf('IN_HEIGHTMAP', incoming.ROOM_HEIGHT_MAP);
            setIf('IN_NOTIFICATION_LIST', incoming.NOTIFICATION_LIST);
            setIf('IN_CATALOG_INDEX', incoming.CATALOG_PAGE_LIST);
            setIf('IN_CATALOG_PAGE', incoming.CATALOG_PAGE);
            setIf('IN_PURCHASE_OK_DATA', incoming.CATALOG_PURCHASE_OK);
            setIf('IN_PURCHASE_ERROR', incoming.CATALOG_PURCHASE_ERROR);
            setIf('IN_INVENTORY_ITEMS', incoming.USER_FURNITURE);
            setIf('IN_OBJECT_ADD', incoming.FURNITURE_FLOOR_ADD);
            setIf('IN_OBJECT_REMOVE', incoming.FURNITURE_FLOOR_REMOVE);
            setIf('IN_OBJECT_UPDATE', incoming.FURNITURE_FLOOR_UPDATE);
            setIf('IN_OBJECT_DATA_UPDATE', incoming.FURNITURE_DATA);
            setIf('IN_OBJECT_STATE', incoming.FURNITURE_STATE);
            setIf('IN_ITEM_ADD', incoming.ITEM_WALL_ADD);
            setIf('IN_ITEM_REMOVE', incoming.ITEM_WALL_REMOVE);
            setIf('IN_ITEM_UPDATE', incoming.ITEM_WALL_UPDATE);

            nitroHeadersDetectados = true;
            console.log(`[Cloner v8.0] ⚡ Nitro sincronizado! Tool=${HEADERS.OUT_ROOM_CONSTRUCTION_TOOL} ModelSave=${HEADERS.OUT_ROOM_MODEL_SAVE} SettingsSave=${HEADERS.OUT_ROOM_SETTINGS_SAVE}`);
        } catch (err) {
            console.warn('[Cloner v8.0] Auto-detecção Nitro ignorada:', err.message);
        }
    }

    // ==========================================
    // 4. HELPERS BINÁRIOS, STUFFDATA E RESYNC 1778
    // ==========================================
    class ByteBuffer {
        constructor(buffer) {
            this.buffer = buffer;
            this.view = new DataView(buffer);
            this.bytes = new Uint8Array(buffer);
            this.pos = 0;
        }
        remaining() { return this.buffer.byteLength - this.pos; }
        canRead(n) { return this.remaining() >= n; }
        readByte() {
            if (!this.canRead(1)) throw new Error(`EOF em readByte (pos=${this.pos}/${this.buffer.byteLength})`);
            return this.bytes[this.pos++];
        }
        readBool() { return this.readByte() === 1; }
        readInt() {
            if (!this.canRead(4)) throw new Error(`EOF em readInt (pos=${this.pos}/${this.buffer.byteLength})`);
            const v = this.view.getInt32(this.pos, false);
            this.pos += 4;
            return v;
        }
        readString() {
            if (!this.canRead(2)) throw new Error(`EOF em readString len (pos=${this.pos}/${this.buffer.byteLength})`);
            const len = this.view.getUint16(this.pos, false);
            this.pos += 2;
            if (len === 0) return '';
            if (!this.canRead(len)) throw new Error(`EOF em readString body (len=${len}, rest=${this.remaining()})`);
            const sub = this.bytes.subarray(this.pos, this.pos + len);
            this.pos += len;
            return textDecoder.decode(sub);
        }
        hexSlice(start, end) {
            const s = Math.max(0, start);
            const e = Math.min(this.bytes.length, end);
            return Array.from(this.bytes.subarray(s, e))
                .map(b => b.toString(16).padStart(2, '0')).join(' ');
        }
        peekHex(n = 32) {
            return this.hexSlice(this.pos, this.pos + n);
        }
    }

    function ehStringNumericaBytes(bytes, pos, len) {
        if (len < 1 || len > 14 || pos + len > bytes.length) return false;
        let temDigito = false;
        let pontos = 0;
        for (let i = 0; i < len; i++) {
            const c = bytes[pos + i];
            if (c >= 48 && c <= 57) temDigito = true;
            else if (c === 46) { if (++pontos > 1) return false; }
            else if (c === 45 && i === 0) { /* negativo */ }
            else return false;
        }
        return temDigito;
    }

    function resyncProximoFloorFurni(reader, searchFrom, ownerIds) {
        const bytes = reader.bytes;
        const view = reader.view;
        const limit = bytes.length - 26;

        for (let p = Math.max(12, searchFrom); p <= limit; p++) {
            const prevOwner = view.getInt32(p - 4, false);
            if (!ownerIds.has(prevOwner) && prevOwner !== 0) continue;

            const prevUsage = view.getInt32(p - 8, false);
            if (prevUsage < -1 || prevUsage > 5) continue;

            const itemId = view.getInt32(p, false);
            if (itemId <= 0) continue;

            const spriteId = view.getInt32(p + 4, false);
            if (spriteId === 0) continue;

            const x = view.getInt32(p + 8, false);
            const y = view.getInt32(p + 12, false);
            const dir = view.getInt32(p + 16, false);
            if (x < 0 || x > 200 || y < 0 || y > 200 || dir < 0 || dir > 7) continue;

            const zLen = view.getUint16(p + 20, false);
            if (!ehStringNumericaBytes(bytes, p + 22, zLen)) continue;

            const stackPos = p + 22 + zLen;
            if (stackPos + 2 > bytes.length) continue;
            const stackLen = view.getUint16(stackPos, false);
            if (!ehStringNumericaBytes(bytes, stackPos + 2, stackLen)) continue;

            return p;
        }
        return -1;
    }

    function normalizarEstado(s) {
        const str = String(s ?? '0').trim();
        return str === '' ? '0' : str;
    }

    function readStuffDataFull(reader) {
        const flags = reader.readInt();
        const type = flags & 0xFF;
        let state = '0';
        let raw = null;

        if (type === 0) {
            state = reader.readString();
            raw = state;
        } else if (type === 1) {
            const cnt = reader.readInt();
            if (cnt < 0 || cnt > 200) throw new Error(`MapData cnt inválido: ${cnt}`);
            const map = {};
            for (let k = 0; k < cnt; k++) {
                const key = reader.readString();
                const val = reader.readString();
                map[key] = val;
            }
            raw = map;
            if (map.state !== undefined) state = map.state;
            else if (map.STATE !== undefined) state = map.STATE;
        } else if (type === 2) {
            const cnt = reader.readInt();
            if (cnt < 0 || cnt > 200) throw new Error(`StringArray cnt inválido: ${cnt}`);
            const arr = [];
            for (let k = 0; k < cnt; k++) arr.push(reader.readString());
            raw = arr;
            if (arr.length > 0) state = arr[0];
        } else if (type === 3) {
            state = reader.readString();
            const result = reader.readInt();
            raw = { state, result };
        } else if (type === 4) {
            state = '';
            raw = null;
        } else if (type === 5) {
            const cnt = reader.readInt();
            if (cnt < 0 || cnt > 200) throw new Error(`IntArray cnt inválido: ${cnt}`);
            const arr = [];
            for (let k = 0; k < cnt; k++) arr.push(reader.readInt());
            raw = arr;
            if (arr.length > 0) state = String(arr[0]);
        } else if (type === 6) {
            state = reader.readString();
            const scoreType = reader.readInt();
            const clearType = reader.readInt();
            const cnt = reader.readInt();
            if (cnt < 0 || cnt > 200) throw new Error(`HighScore cnt inválido: ${cnt}`);
            const entries = [];
            for (let k = 0; k < cnt; k++) {
                const score = reader.readInt();
                const uCnt = reader.readInt();
                if (uCnt < 0 || uCnt > 50) throw new Error(`HighScore uCnt inválido: ${uCnt}`);
                const users = [];
                for (let u = 0; u < uCnt; u++) users.push(reader.readString());
                entries.push({ score, users });
            }
            raw = { state, scoreType, clearType, entries };
        } else if (type === 7) {
            state = reader.readString();
            const hits = reader.readInt();
            const target = reader.readInt();
            raw = { state, hits, target };
        } else {
            throw new Error(`StuffData desconhecido: type=${type} (flags=${flags}) hex=[${reader.peekHex(24)}]`);
        }

        let uniqueNumber = 0;
        let uniqueSeries = 0;
        if ((flags & 0x100) !== 0) {
            uniqueNumber = reader.readInt();
            uniqueSeries = reader.readInt();
        }

        return { type, flags, state: normalizarEstado(state), raw, uniqueNumber, uniqueSeries };
    }

    function parseFloorFurniData(reader) {
        const itemId = reader.readInt();
        const spriteId = reader.readInt();
        const x = reader.readInt();
        const y = reader.readInt();
        const dir = reader.readInt();
        const zStr = reader.readString();
        const stackStr = reader.readString();
        const z = parseFloat(zStr) || 0.0;
        const stackH = parseFloat(stackStr) || 0.0;

        let extra = 0;
        let stuff = { type: 0, flags: 0, state: '0', raw: '0', uniqueNumber: 0, uniqueSeries: 0 };
        if (reader.canRead(8)) {
            extra = reader.readInt();
            stuff = readStuffDataFull(reader);
        }

        let expires = -1;
        let usagePolicy = 0;
        let userId = 0;
        let spriteName = null;
        if (reader.canRead(12)) {
            expires = reader.readInt();
            usagePolicy = reader.readInt();
            userId = reader.readInt();
            if (spriteId < 0 && reader.canRead(2)) {
                spriteName = reader.readString();
            }
        }

        return {
            id: itemId,
            spriteId,
            spriteName,
            type: 'S',
            key: `S_${spriteId}`,
            x, y, dir, z, stackH,
            extra,
            dataType: stuff.type,
            stuffFlags: stuff.flags,
            stuffData: stuff.raw,
            state: stuff.state,
            expires,
            usagePolicy,
            userId
        };
    }

    function parseWallFurniData(reader) {
        const itemIdStr = reader.readString();
        const spriteId = reader.readInt();
        const location = reader.readString();
        const rawState = reader.canRead(2) ? reader.readString() : '0';

        let expires = -1;
        let usagePolicy = 0;
        let userId = 0;
        if (reader.canRead(12)) {
            expires = reader.readInt();
            usagePolicy = reader.readInt();
            userId = reader.readInt();
        }

        return {
            id: itemIdStr,
            spriteId,
            type: 'I',
            key: `I_${spriteId}`,
            location,
            stuffData: rawState,
            state: normalizarEstado(rawState),
            expires,
            usagePolicy,
            userId
        };
    }

    function toUint8Array(data) {
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (ArrayBuffer.isView(data)) {
            return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        }
        return null;
    }

    function createPacket(headerId, bodyData) {
        const bodyBytes = bodyData ? toUint8Array(bodyData) : null;
        const bodyLen = bodyBytes ? bodyBytes.byteLength : 0;
        const totalLen = 2 + bodyLen;
        const out = new Uint8Array(4 + totalLen);
        const view = new DataView(out.buffer);
        view.setInt32(0, totalLen, false);
        view.setInt16(4, headerId, false);
        if (bodyBytes) out.set(bodyBytes, 6);
        return out.buffer;
    }

    function buildString(str) {
        const strBytes = textEncoder.encode(str);
        const out = new Uint8Array(2 + strBytes.length);
        const view = new DataView(out.buffer);
        view.setUint16(0, strBytes.length, false);
        out.set(strBytes, 2);
        return out;
    }

    class PacketWriter {
        constructor(headerId) {
            this.headerId = headerId;
            this.parts = [];
            this.len = 0;
        }
        int(v) {
            const b = new Uint8Array(4);
            new DataView(b.buffer).setInt32(0, v | 0, false);
            this.parts.push(b); this.len += 4;
            return this;
        }
        bool(v) {
            this.parts.push(new Uint8Array([v ? 1 : 0])); this.len += 1;
            return this;
        }
        str(s) {
            const enc = textEncoder.encode(s ?? '');
            const b = new Uint8Array(2 + enc.length);
            new DataView(b.buffer).setUint16(0, enc.length, false);
            b.set(enc, 2);
            this.parts.push(b); this.len += b.length;
            return this;
        }
        build() {
            const out = new Uint8Array(this.len);
            let off = 0;
            for (const p of this.parts) { out.set(p, off); off += p.length; }
            return createPacket(this.headerId, out);
        }
    }

    function buildChatPacket(texto, bubbleId = 0) {
        return new PacketWriter(HEADERS.OUT_CHAT).str(texto).int(bubbleId).build();
    }

    const waitersWired = new Map();

    function ehMobiWired(mobi) {
        if (!mobi) return false;
        const nome = String(mobi.name || mobi.key || '').toLowerCase();
        return nome.startsWith('wf_') || nome.includes('wired');
    }

    function lerDefinicaoWired(reader, kind) {
        const readIntArr = () => {
            const cnt = reader.readInt();
            const arr = [];
            for (let i = 0; i < cnt && reader.canRead(4); i++) arr.push(reader.readInt());
            return arr;
        };
        const stuffTypeSelectionEnabled = reader.readBool();
        const furniLimit = reader.readInt();
        const stuffIds = readIntArr();
        const stuffTypeId = reader.readInt();
        const id = reader.readInt();
        const stringParam = reader.readString();
        const intParams = readIntArr();

        const varCnt = reader.readInt();
        const variableIds = [];
        for (let i = 0; i < varCnt && reader.canRead(8); i++) {
            variableIds.push([reader.readInt(), reader.readInt()]);
        }

        const furniSourceTypes = readIntArr();
        const userSourceTypes = readIntArr();
        const stuffTypeSelectionCode = reader.readInt();

        // Pula inputSourcesConf (Bf) sem precisar parsear tudo, pois os campos de SAVE ja foram lidos
        // mas ainda lemos os campos finais de cada subtipo se estiverem no fim do buffer:
        // Nota: como Bf tem tamanho variavel, lemos os campos do subtipo apenas se nao precisarmos pular Bf;
        // na pratica delayInPulses / quantifierCode / isFilter / isInvert ficam no fim do pacote.
        let delayInPulses = 0;
        let quantifierCode = 0;
        let isFilter = false;
        let isInvert = false;

        if (kind === 'action' && reader.remaining() >= 12) {
            // Ultimos campos de Xf: type(4), delayInPulses(4), conflictingCnt(4) + conflicting(4*cnt)
            // Lemos a partir do final quando nao ha variaveis complexas ou usamos fallback seguro
            try {
                const startPos = reader.pos;
                const rem = reader.remaining();
                if (rem >= 12) {
                    const tail = new DataView(reader.bytes.buffer, reader.bytes.byteOffset + reader.bytes.byteLength - 12, 12);
                    const maybeCnt = tail.getInt32(8, false);
                    if (maybeCnt === 0) {
                        delayInPulses = tail.getInt32(4, false);
                    }
                }
                reader.pos = startPos;
            } catch {}
        } else if (kind === 'condition' && reader.remaining() >= 13) {
            try {
                const tail = new DataView(reader.bytes.buffer, reader.bytes.byteOffset + reader.bytes.byteLength - 13, 13);
                quantifierCode = tail.getInt32(8, false);
                isInvert = tail.getUint8(12) === 1;
            } catch {}
        } else if (kind === 'selector' && reader.remaining() >= 6) {
            try {
                const tail = new DataView(reader.bytes.buffer, reader.bytes.byteOffset + reader.bytes.byteLength - 6, 6);
                isFilter = tail.getUint8(4) === 1;
                isInvert = tail.getUint8(5) === 1;
            } catch {}
        }

        return {
            kind,
            id,
            stuffTypeSelectionEnabled,
            furniLimit,
            stuffIds,
            stuffTypeId,
            stringParam,
            intParams,
            variableIds,
            furniSourceTypes,
            userSourceTypes,
            stuffTypeSelectionCode,
            delayInPulses,
            quantifierCode,
            isFilter,
            isInvert
        };
    }

    function buildWiredSavePacket(kind, destId, def, idMap) {
        const headerMap = {
            trigger: HEADERS.OUT_WIRED_TRIGGER_SAVE,
            action: HEADERS.OUT_WIRED_ACTION_SAVE,
            condition: HEADERS.OUT_WIRED_CONDITION_SAVE,
            addon: HEADERS.OUT_WIRED_ADDON_SAVE,
            selector: HEADERS.OUT_WIRED_SELECTOR_SAVE
        };
        const headerId = headerMap[kind];
        if (!headerId) return null;

        const w = new PacketWriter(headerId);
        w.int(destId);

        const intParams = def.intParams || [];
        w.int(intParams.length);
        for (const v of intParams) w.int(v);

        w.str(def.stringParam || '');

        const remappedStuff = [];
        for (const oldId of (def.stuffIds || [])) {
            const mapped = idMap.get(String(oldId));
            if (mapped !== undefined) remappedStuff.push(mapped);
        }
        w.int(remappedStuff.length);
        for (const sid of remappedStuff) w.int(sid);

        if (kind === 'action') w.int(def.delayInPulses || 0);
        if (kind === 'condition') w.int(def.quantifierCode || 0);
        if (kind === 'selector') {
            w.bool(Boolean(def.isFilter));
            w.bool(Boolean(def.isInvert));
        }

        w.int(def.stuffTypeSelectionCode || 0);

        const furniSources = def.furniSourceTypes || [];
        w.int(furniSources.length);
        for (const fs of furniSources) w.int(fs);

        const userSources = def.userSourceTypes || [];
        w.int(userSources.length);
        for (const us of userSources) w.int(us);

        const varIds = def.variableIds || [];
        w.int(varIds.length);
        for (const vid of varIds) {
            if (Array.isArray(vid) && vid.length === 2) {
                w.int(vid[0]).int(vid[1]);
            } else {
                w.int(0).int(Number(vid) || 0);
            }
        }

        return w.build();
    }

    function abrirWiredEReceberConfig(itemId, timeoutMs = 1500) {
        return new Promise((resolve) => {
            const numId = Number(itemId);
            const timer = setTimeout(() => {
                waitersWired.delete(numId);
                resolve(null);
            }, timeoutMs);
            waitersWired.set(numId, (def) => {
                clearTimeout(timer);
                resolve(def);
            });
            enviarWS(new PacketWriter(HEADERS.OUT_WIRED_OPEN).int(numId).build());
        });
    }

    async function capturarWiredsDoQuarto() {
        const wireds = (liveRoom.floorFurni || []).filter(ehMobiWired);
        if (wireds.length === 0) return [];
        const configs = [];
        for (let i = 0; i < wireds.length; i++) {
            const m = wireds[i];
            updateUIStatus(`⚡ Lendo Wired [${i + 1}/${wireds.length}]...`);
            const def = await abrirWiredEReceberConfig(m.id, 1500);
            if (def) {
                configs.push({
                    sourceId: String(m.id),
                    key: m.key,
                    x: m.x,
                    y: m.y,
                    z: m.z,
                    kind: def.kind,
                    def
                });
            }
            await sleep(55);
        }
        return configs;
    }

    async function aplicarWiredsQuarto() {
        const wiredConfigs = roomData.wiredConfigs || [];
        if (wiredConfigs.length === 0) return 0;

        const offX = areaOffset.active ? areaOffset.dx : 0;
        const offY = areaOffset.active ? areaOffset.dy : 0;

        // Mapeia ID original -> ID novo no quarto de destino por (key, x, y)
        const idMap = new Map();
        const usadosDest = new Set();
        const liveFloor = liveRoom.floorFurni || [];

        for (const srcItem of (roomData.floorFurni || [])) {
            const tx = srcItem.x + offX;
            const ty = srcItem.y + offY;
            const match = liveFloor.find(lf =>
                !usadosDest.has(String(lf.id)) &&
                lf.key === srcItem.key &&
                lf.x === tx &&
                lf.y === ty
            );
            if (match) {
                idMap.set(String(srcItem.id), Number(match.id));
                usadosDest.add(String(match.id));
            }
        }

        let aplicados = 0;
        for (let i = 0; i < wiredConfigs.length; i++) {
            if (abortTask) break;
            const wc = wiredConfigs[i];
            const destId = idMap.get(String(wc.sourceId));
            if (!destId) continue;

            const pkt = buildWiredSavePacket(wc.kind, destId, wc.def, idMap);
            if (pkt && enviarWS(pkt)) {
                aplicados++;
                updateUIStatus(`⚡ Aplicando Wired [${aplicados}/${wiredConfigs.length}]...`);
            }
            await sleep(75);
        }
        return aplicados;
    }

    function sanitizarFloorplanParaEnvio(mapStr) {
        if (!mapStr) return '';
        let lines = mapStr
            .replace(/\r\n/g, '\n')
            .replace(/\r/g, '\n')
            .split('\n')
            .map(l => l.trim().toLowerCase());

        while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
        while (lines.length > 0 && lines[0] === '') lines.shift();
        if (lines.length === 0) return '';

        if (lines.length > 64) lines = lines.slice(0, 64);

        const maxW = Math.min(64, lines.reduce((m, l) => Math.max(m, l.length), 0));
        if (maxW === 0) return '';

        const cleanLines = lines.map(row => {
            const cut = row.slice(0, maxW).padEnd(maxW, 'x');
            return cut.replace(/[^0-9a-zx]/g, 'x');
        });

        return cleanLines.join('\r');
    }

    function buildRoomModelSavePacket(mapStr, doorX, doorY, doorDir, wallThick, floorThick, wallHeight) {
        const mapClean = sanitizarFloorplanParaEnvio(mapStr);
        return new PacketWriter(HEADERS.OUT_ROOM_MODEL_SAVE)
            .str(mapClean)
            .int(doorX).int(doorY).int(doorDir)
            .int(wallThick).int(floorThick).int(wallHeight)
            .build();
    }

    function buildGetPagePacket(pageId, offerId = -1) {
        return new PacketWriter(HEADERS.OUT_GET_PAGE).int(pageId).int(offerId).str('NORMAL').build();
    }

    function buildPurchasePacket(pageId, offerId, qtd = 1, extra = '') {
        return new PacketWriter(HEADERS.OUT_PURCHASE).int(pageId).int(offerId).str(extra).int(qtd).build();
    }

    function buildPlaceObjectPacket(cmd) {
        return createPacket(HEADERS.OUT_PLACE_OBJECT, buildString(cmd));
    }

    function buildMoveFloorPacket(itemId, x, y, dir) {
        return new PacketWriter(HEADERS.OUT_MOVE_OBJECT).int(itemId).int(x).int(y).int(dir).build();
    }

    function buildPickupPacket(itemId, isWall = false) {
        return new PacketWriter(HEADERS.OUT_PICKUP_OBJECT).int(isWall ? 20 : 10).int(parseInt(itemId, 10)).build();
    }

    function buildToggleFurniPacket(itemId, isWall = false, stateVal = 0) {
        return new PacketWriter(isWall ? HEADERS.OUT_USE_WALL : HEADERS.OUT_USE_FLOOR).int(parseInt(itemId, 10)).int(stateVal).build();
    }

    // ==========================================
    // 5. FERRAMENTA DE CONSTRUÇÃO NATIVA (OUT 397 — 47 BYTES, SUPORTA -Z!)
    // ==========================================
    function buildConstructionToolPacket(cfg = {}) {
        const body = new Uint8Array(47);
        const view = new DataView(body.buffer);
        let off = 0;

        const hasHeight = cfg.height !== undefined && cfg.height !== null && isFinite(cfg.height);
        const clamped = hasHeight ? Math.max(-63, Math.min(63, cfg.height)) : 0;
        view.setUint8(off++, hasHeight ? 1 : 0);
        view.setInt32(off, hasHeight ? Math.round(100 * clamped) : 0, false);
        off += 4;

        view.setUint8(off++, 0);
        view.setInt32(off, 0, false);
        off += 4;

        const hasState = cfg.state !== undefined && cfg.state !== null && isFinite(cfg.state);
        view.setUint8(off++, hasState ? 1 : 0);
        view.setInt32(off, hasState ? (cfg.state | 0) : 0, false);
        off += 4;

        const hasDir = cfg.direction !== undefined && cfg.direction !== null && isFinite(cfg.direction);
        view.setUint8(off++, hasDir ? 1 : 0);
        view.setInt32(off, hasDir ? (cfg.direction | 0) : 0, false);
        off += 4;

        return createPacket(HEADERS.OUT_ROOM_CONSTRUCTION_TOOL, body);
    }

    function mesmaConfigTool(a, b) {
        if (!a || !b) return false;
        return a.height === b.height && a.state === b.state && a.direction === b.direction;
    }

    function extrairEstadoNumericoTool(mobi, copiarEstados) {
        if (!copiarEstados) return undefined;
        if (mobi && (mobi.dataType === 4 || mobi.dataType === 6 || mobi.dataType === 7)) return undefined;
        const nome = (spriteCatalogCache[mobi?.key]?.name || mobi?.spriteName || '').toLowerCase();
        if (nome.includes('wired') || nome.includes('wf_') || nome.includes('giratória') || nome.includes('bottle')) return undefined;
        const st = normalizarEstado(mobi?.state);
        if (!/^\d+$/.test(st)) return undefined;
        const n = parseInt(st, 10);
        if (n <= 0 || n > 120) return undefined;
        return n;
    }

    function montarConfigToolParaMobi(mobi, copiarEstados, apenasAltura = false) {
        const relZ = Math.max(-63, Math.min(63, calcularAlturaRelativaMobi(mobi)));
        if (apenasAltura) return { height: relZ, state: undefined, direction: undefined };
        const stateNum = extrairEstadoNumericoTool(mobi, copiarEstados);
        const dirNum = (mobi.dir !== undefined && mobi.dir >= 0 && mobi.dir <= 7) ? mobi.dir : undefined;
        return { height: relZ, state: stateNum, direction: dirNum };
    }

    // ==========================================
    // 6. FLOORPLAN TEMP, PORTA SEGURA E ALTURA RELATIVA
    // ==========================================
    function normalizarFloor(str) {
        return sanitizarFloorplanParaEnvio(str).replace(/\r/g, '\n');
    }

    function getFloorTileInfo(floorplan, x, y) {
        if (!floorplan) return { char: '?', z: 0, valido: false };
        const lines = floorplan.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
        while (lines.length && lines[lines.length - 1] === '') lines.pop();
        if (y < 0 || y >= lines.length) return { char: 'out_of_bounds', z: 0, valido: false };
        const row = lines[y];
        if (!row || x < 0 || x >= row.length) return { char: 'out_of_bounds', z: 0, valido: false };
        const ch = row[x].toLowerCase();
        if (ch === 'x') return { char: 'x', z: 0, valido: false };
        const val = parseInt(ch, 36);
        if (isFinite(val)) return { char: ch, z: val, valido: true };
        return { char: ch, z: 0, valido: false };
    }

    function encontrarPortaValidaNoMapa(mapStr, prefX, prefY, prefDir) {
        const dirValida = (d) => [0, 2, 4, 6].includes(d) ? d : 2;
        if (prefX >= 0 && prefY >= 0 && getFloorTileInfo(mapStr, prefX, prefY).valido) {
            return { x: prefX, y: prefY, dir: dirValida(prefDir) };
        }
        if (liveRoom.doorX >= 0 && liveRoom.doorY >= 0 && getFloorTileInfo(mapStr, liveRoom.doorX, liveRoom.doorY).valido) {
            return { x: liveRoom.doorX, y: liveRoom.doorY, dir: dirValida(liveRoom.doorDir) };
        }
        const lines = mapStr.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
        for (let y = 0; y < lines.length; y++) {
            for (let x = 0; x < lines[y].length; x++) {
                if (lines[y][x].toLowerCase() !== 'x') return { x, y, dir: 2 };
            }
        }
        return { x: 0, y: 0, dir: 2 };
    }

    function roundZ2(z) {
        return Math.round((Number(z) || 0) * 100) / 100;
    }

    function calcularAlturaRelativaMobi(mobi) {
        const fp = liveRoom.floorplan || roomData.floorplan;
        const tile = getFloorTileInfo(fp, mobi.x, mobi.y);
        const floorZ = tile.valido ? tile.z : 0;
        return roundZ2(roundZ2(mobi.z) - floorZ);
    }

    function obterFootprintMobi(mobi) {
        const dims = furniDimsMap.get(mobi.spriteId);
        if (dims) {
            const maxSpan = Math.min(10, Math.max(dims.xdim, dims.ydim));
            return { w: maxSpan, l: maxSpan, xdim: dims.xdim, ydim: dims.ydim, exato: true };
        }
        if (ultimoBloqueadosKeys.has(mobi.key)) {
            return { w: 8, l: 8, xdim: null, ydim: null, exato: false };
        }
        return { w: 5, l: 5, xdim: null, ydim: null, exato: false };
    }

    function analisarFloorTemp(dadosQuarto) {
        if (!dadosQuarto || !dadosQuarto.floorplan || !dadosQuarto.floorFurni?.length) {
            return { qtd: 0, tilesAbertos: 0, tilesRebaixados: 0, floorTemp: '' };
        }
        const fpLimpo = sanitizarFloorplanParaEnvio(dadosQuarto.floorplan);
        if (!fpLimpo) return { qtd: 0, tilesAbertos: 0, tilesRebaixados: 0, floorTemp: '' };

        const linhas = fpLimpo.split('\r');
        const origMaxY = Math.min(63, linhas.length - 1);
        const origMaxX = Math.min(63, linhas.reduce((m, l) => Math.max(m, l.length - 1), 0));

        let maxY = origMaxY;
        let maxX = origMaxX;

        const tilesParaAbrirX = new Map();
        const tilesParaRebaixar = new Map();
        let mobisAfetados = 0;

        for (const m of dadosQuarto.floorFurni) {
            if (m.x < 0 || m.y < 0 || m.x > 63 || m.y > 63) continue;
            const fp = obterFootprintMobi(m);
            const zMobi = roundZ2(m.z);
            let esteMobiPrecisaTemp = false;

            for (let dy = 0; dy < fp.l; dy++) {
                for (let dx = 0; dx < fp.w; dx++) {
                    const tx = m.x + dx;
                    const ty = m.y + dy;
                    if (tx > 63 || ty > 63) continue;

                    const tile = getFloorTileInfo(fpLimpo, tx, ty);
                    const keyCoord = `${tx},${ty}`;

                    if (!tile.valido) {
                        esteMobiPrecisaTemp = true;
                        tilesParaAbrirX.set(keyCoord, { x: tx, y: ty });
                        if (ty > maxY) maxY = ty;
                        if (tx > maxX) maxX = tx;
                    } else if (zMobi < tile.z) {
                        esteMobiPrecisaTemp = true;
                        tilesParaRebaixar.set(keyCoord, { x: tx, y: ty });
                    }
                }
            }

            if (esteMobiPrecisaTemp) mobisAfetados++;
        }

        const totalMods = tilesParaAbrirX.size + tilesParaRebaixar.size;
        if (totalMods === 0) return { qtd: 0, tilesAbertos: 0, tilesRebaixados: 0, floorTemp: '' };

        const grid = [];
        for (let y = 0; y <= maxY; y++) {
            const orig = (linhas[y] || '').slice(0, maxX + 1).padEnd(maxX + 1, 'x');
            grid.push(orig.split(''));
        }
        for (const c of tilesParaAbrirX.values()) {
            if (grid[c.y] && grid[c.y][c.x]?.toLowerCase() === 'x') grid[c.y][c.x] = '0';
        }
        for (const c of tilesParaRebaixar.values()) {
            if (grid[c.y] && grid[c.y][c.x] !== undefined) grid[c.y][c.x] = '0';
        }

        return {
            qtd: mobisAfetados,
            tilesAbertos: tilesParaAbrirX.size,
            tilesRebaixados: tilesParaRebaixar.size,
            floorTemp: grid.map(r => r.join('')).join('\r')
        };
    }

    function ehEstadoClicavel(targetState, currentState, mobi) {
        const alvo = normalizarEstado(targetState);
        const atual = normalizarEstado(currentState);
        if (alvo === atual) return false;
        if (mobi && (mobi.dataType === 4 || mobi.dataType === 6 || mobi.dataType === 7)) return false;
        if (!/^\d+$/.test(alvo)) return false;
        const n = parseInt(alvo, 10);
        if (n < 0 || n > 120) return false;
        const nome = (spriteCatalogCache[mobi?.key]?.name || mobi?.spriteName || '').toLowerCase();
        if (nome.includes('wired') || nome.includes('wf_') || nome.includes('giratória') || nome.includes('bottle')) return false;
        return true;
    }

    function ehOfertaMelhor(atual, nova) {
        if (!atual || atual.notFound) return true;
        if (nova.prodCount === 1 && atual.prodCount > 1) return true;
        if (atual.prodCount === 1 && nova.prodCount > 1) return false;
        if (nova.numProducts === 1 && atual.numProducts > 1) return true;
        if (atual.numProducts === 1 && nova.numProducts > 1) return false;
        if (!nova.rent && atual.rent) return true;
        if (nova.rent && !atual.rent) return false;
        if (nova.clubLevel === 0 && atual.clubLevel > 0) return true;
        if (atual.clubLevel === 0 && nova.clubLevel > 0) return false;
        if (nova.points === 0 && atual.points > 0) return true;
        if (atual.points === 0 && nova.points > 0) return false;
        return (nova.credits + nova.points) < (atual.credits + atual.points);
    }

    function formatarETA(msRestantes) {
        if (!isFinite(msRestantes) || msRestantes <= 0) return '';
        const seg = Math.ceil(msRestantes / 1000);
        if (seg < 60) return ` (~${seg}s)`;
        const min = Math.floor(seg / 60);
        const r = seg % 60;
        return ` (~${min}m${String(r).padStart(2, '0')}s)`;
    }

    // ==========================================
    // 7. ESTADO GLOBAL
    // ==========================================
    function criarSalaVazia() {
        return {
            roomId: 0,
            floorplan: '',
            wallHeight: -1,
            doorX: -1,
            doorY: -1,
            doorDir: 2,
            hideWalls: false,
            wallThickness: 0,
            floorThickness: 0,
            paint: {},
            floorFurni: [],
            wallFurni: [],
            captureErrors: []
        };
    }

    let liveRoom = criarSalaVazia();
    const liveFloorMap = new Map();
    const liveWallMap = new Map();
    let liveExpectedFloor = 0;
    let liveExpectedWall = 0;
    let liveParseError = false;
    let liveCaptureErrors = [];

    let roomData = criarSalaVazia();
    let roomFloorTempInfo = { qtd: 0, tilesAbertos: 0, tilesRebaixados: 0, floorTemp: '' };
    let areaOffset = {
        active: false,
        dx: 0,
        dy: 0,
        dz: 0,
        origMinX: 0,
        origMinY: 0,
        width: 0,
        height: 0,
        baseFloorZ: 0,
        ignoreWalls: true
    };
    let catalogIndexPages = [];
    const spriteToPagesMap = new Map();
    const paginasAbertasSessao = new Set();
    let spriteCatalogCache = {};
    let spriteNotFoundCache = {};
    let inventory = [];
    let aguardandoAutoFloorLabel = null;
    let waiterFloorplanSync = null;

    const ultimoRecusadosCompra = new Set();
    const ultimoForaDaLoja = new Set();
    const ultimoBloqueadosKeys = new Set();
    const ultimoErrosUp = [];
    let ultimoRelatorioFalhas = null;

    let toolAtivo = false;
    let lastToolConfig = null;
    let toolNegativoRejeitado = false;

    let upAtivo = false;
    let upAlturaAtual = null;
    let upNegativoBloqueado = false;
    const upSentTimestamps = [];
    let separadorDecimal = '.';
    let decimalTestado = false;
    let waiterUp = null;
    let waiterHeightMap = null;
    let lastHeightMapTs = 0;

    let resolveCatalogIndex = null;
    const waitersPage = new Map();
    let waiterPurchase = null;
    let waiterRoomSettings = null;
    const waitersPlace = new Map();
    const pendingPlaceQueue = [];
    const waitersMove = new Map();
    const waitersPickup = new Map();
    const waitersState = new Map();

    let invColetando = false;
    let invTotalFrags = 1;
    const invFrags = new Map();
    let resolveInventory = null;
    let invIdleTimer = null;

    let activeSocket = null;
    let rawSend = null;
    let rodando = false;
    let abortTask = false;
    let skipExtraCatalogScan = false;

    let debugRecAtivo = false;
    let debugRecStartTs = 0;
    let debugPackets = [];
    let debugCountdownTimer = null;

    Promise.all([
        carregarCacheDoBanco(),
        carregarDimsDoBanco(),
        carregarHexPaletteDoBanco(),
        carregarQuartoPersistente()
    ]).then(([catRes, dimsCount, hexCount, savedRoom]) => {
        spriteCatalogCache = catRes.catalog || {};
        spriteNotFoundCache = catRes.notFound || {};
        if (dimsCount > 0) console.log(`[Cloner v8.6] ⚡ ${dimsCount} dimensões e ${hexCount} cores HEX restauradas!`);
        if (savedRoom && (savedRoom.floorFurni?.length || savedRoom.wallFurni?.length || savedRoom.floorplan)) {
            roomData = { ...criarSalaVazia(), ...savedRoom };
            roomFloorTempInfo = analisarFloorTemp(roomData);
            atualizarBotoesFloor();
            console.log(`[Cloner v8.0] 💾 Quarto restaurado após F5: ${roomData.floorFurni.length}C + ${roomData.wallFurni.length}P`);
        }
        refreshOverview();
    });

    function resetLiveRoom() {
        liveRoom = criarSalaVazia();
        liveFloorMap.clear();
        liveWallMap.clear();
        liveExpectedFloor = 0;
        liveExpectedWall = 0;
        liveParseError = false;
        liveCaptureErrors = [];
        toolAtivo = false;
        lastToolConfig = null;
        upAtivo = false;
        upAlturaAtual = null;
        lastHeightMapTs = 0;
    }

    function resetarQuartoCopiado() {
        if (rodando) abortTask = true;
        roomData = criarSalaVazia();
        roomFloorTempInfo = { qtd: 0, tilesAbertos: 0, tilesRebaixados: 0, floorTemp: '' };
        ultimoRecusadosCompra.clear();
        ultimoForaDaLoja.clear();
        ultimoBloqueadosKeys.clear();
        ultimoErrosUp.length = 0;
        ultimoRelatorioFalhas = null;
        areaOffset.active = false;
        areaOffset.dx = 0;
        areaOffset.dy = 0;
        areaOffset.dz = 0;
        limparQuartoPersistente();
        atualizarBotaoLogFalhas();
        atualizarBotoesFloor();
        atualizarBotaoArea();
        showProgress(0, 100);
        refreshOverview();
        updateUIStatus('🔄 Quarto resetado! Entre no novo quarto e clique em Copiar.');
    }

    function decodificarPreviewRapido(bytes) {
        const len = bytes.byteLength;
        const ints = [];
        const view = new DataView(bytes.buffer, bytes.byteOffset, len);
        for (let off = 0; off + 4 <= Math.min(len, 24); off += 4) {
            ints.push(view.getInt32(off, false));
        }
        let ascii = '';
        for (let i = 0; i < Math.min(len, 160); i++) {
            const c = bytes[i];
            ascii += (c >= 32 && c <= 126) ? String.fromCharCode(c) : '.';
        }
        return { ints, ascii };
    }

    let snifferAtivo = false;
    let snifferFiltroDir = 'ALL';
    let snifferFiltroTxt = '';
    const snifferLogs = [];

    function nomeHeaderConhecido(dir, headerId) {
        for (const [k, v] of Object.entries(HEADERS)) {
            if (v !== headerId) continue;
            if (dir === 'IN' && k.startsWith('IN_')) return k;
            if (dir === 'OUT' && k.startsWith('OUT_')) return k;
        }
        return `${dir}_${headerId}`;
    }

    function renderizarSnifferLinha(entry) {
        const box = document.getElementById('cloner-sniffer-log');
        if (!box) return;
        const dirOk = snifferFiltroDir === 'ALL' || entry.dir === snifferFiltroDir;
        const q = snifferFiltroTxt.trim().toLowerCase();
        const txtOk = !q || entry.name.toLowerCase().includes(q) || String(entry.headerId).includes(q) || entry.ascii.toLowerCase().includes(q);
        if (!dirOk || !txtOk) return;

        const row = document.createElement('div');
        row.className = 'rc-pkt-row';
        row.innerHTML = `<span class="${entry.dir === 'IN' ? 'rc-pkt-in' : 'rc-pkt-out'}">[${entry.dir}]</span> <b>${entry.name}</b> <span class="rc-muted">(${entry.headerId}, ${entry.bodyLen}B)</span> <span class="rc-ascii">${entry.ascii.replace(/[<>&]/g, '')}</span>`;
        box.appendChild(row);
        while (box.childNodes.length > 120) box.removeChild(box.firstChild);
        box.scrollTop = box.scrollHeight;
    }

    function registrarDebugPacote(dir, headerId, bodyUint8) {
        if ((!debugRecAtivo && !snifferAtivo) || DEBUG_IGNORE_HEADERS.has(headerId)) return;
        const prev = decodificarPreviewRapido(bodyUint8);

        if (snifferAtivo) {
            const entry = {
                dir,
                headerId,
                name: nomeHeaderConhecido(dir, headerId),
                bodyLen: bodyUint8.byteLength,
                ascii: prev.ascii
            };
            snifferLogs.push(entry);
            if (snifferLogs.length > 300) snifferLogs.shift();
            renderizarSnifferLinha(entry);
        }

        if (!debugRecAtivo) return;
        const maxHexBytes = 256;
        const sliceLen = Math.min(bodyUint8.byteLength, maxHexBytes);
        let hex = Array.from(bodyUint8.subarray(0, sliceLen))
            .map(b => b.toString(16).padStart(2, '0')).join(' ');
        if (bodyUint8.byteLength > maxHexBytes) hex += ' ... (+trunc)';

        debugPackets.push({
            tMs: Date.now() - debugRecStartTs,
            dir,
            headerId,
            bodyLen: bodyUint8.byteLength,
            hex,
            ascii: prev.ascii,
            intsBE: prev.ints
        });
    }

    function registrarBufferOutDebug(data) {
        const u8 = toUint8Array(data);
        if (!u8 || u8.byteLength < 6) return;
        const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        let offset = 0;
        while (offset + 4 <= u8.byteLength) {
            const len = view.getInt32(offset, false);
            if (len < 2 || offset + 4 + len > u8.byteLength) {
                const h = view.getInt16(4, false);
                registrarDebugPacote('OUT', h, u8.subarray(6));
                return;
            }
            const headerId = view.getInt16(offset + 4, false);
            registrarDebugPacote('OUT', headerId, u8.subarray(offset + 6, offset + 4 + len));
            offset += 4 + len;
        }
    }

    // ==========================================
    // 8. PARSERS DE ENTRADA
    // ==========================================
    function notificarEstadoAtualizado(itemId, newState, sourceHeader) {
        const idNum = parseInt(itemId, 10);
        if (isNaN(idNum)) return;
        const stNorm = normalizarEstado(newState);

        if (liveFloorMap.has(idNum)) liveFloorMap.get(idNum).state = stNorm;
        const wallKey = String(itemId);
        if (liveWallMap.has(wallKey)) liveWallMap.get(wallKey).state = stNorm;
        else if (liveWallMap.has(String(idNum))) liveWallMap.get(String(idNum)).state = stNorm;

        if (waitersState.has(idNum)) {
            const fn = waitersState.get(idNum);
            waitersState.delete(idNum);
            fn({ state: stNorm, header: sourceHeader });
        }
    }

    function parseIncomingPacket(headerId, bodyBuffer) {
        if (debugRecAtivo) registrarDebugPacote('IN', headerId, new Uint8Array(bodyBuffer));
        const reader = new ByteBuffer(bodyBuffer);

        try {
            if (headerId === HEADERS.IN_ROOM_READY) {
                resetLiveRoom();
                try {
                    reader.readString();
                    liveRoom.roomId = reader.readInt();
                } catch {}
                refreshOverview();
            }
            else if (headerId === HEADERS.IN_FLOORPLAN) {
                reader.readBool();
                liveRoom.wallHeight = reader.readInt();
                liveRoom.floorplan = reader.readString();
                if (aguardandoAutoFloorLabel) {
                    const lbl = aguardandoAutoFloorLabel;
                    aguardandoAutoFloorLabel = null;
                    updateUIStatus(`✅ ${lbl} aplicado no quarto com sucesso!`);
                }
                if (waiterFloorplanSync) {
                    const fn = waiterFloorplanSync;
                    waiterFloorplanSync = null;
                    fn(liveRoom.floorplan);
                }
                refreshOverview();
            }
            else if (headerId === HEADERS.IN_ROOM_DOOR) {
                liveRoom.doorX = reader.readInt();
                liveRoom.doorY = reader.readInt();
                liveRoom.doorDir = reader.readInt();
            }
            else if (headerId === HEADERS.IN_ROOM_THICKNESS) {
                liveRoom.hideWalls = reader.readBool();
                if (reader.canRead(8)) {
                    liveRoom.wallThickness = reader.readInt();
                    liveRoom.floorThickness = reader.readInt();
                }
                refreshOverview();
            }
            else if (headerId === HEADERS.IN_ROOM_SETTINGS && waiterRoomSettings) {
                const roomId = reader.readInt();
                const name = reader.readString();
                const description = reader.readString();
                const doorMode = reader.readInt();
                const categoryId = reader.readInt();
                const maxVisitors = reader.readInt();
                reader.readInt();
                const tagsLen = reader.readInt();
                const tags = [];
                for (let i = 0; i < tagsLen; i++) tags.push(reader.readString());
                const tradeMode = reader.readInt();
                const allowPets = reader.readInt() === 1;
                const allowPetsEat = reader.readInt() === 1;
                const allowWalkThrough = reader.readInt() === 1;
                const hideWalls = reader.readInt() === 1;
                const wallThickness = reader.readInt();
                const floorThickness = reader.readInt();
                const chat = [reader.readInt(), reader.readInt(), reader.readInt(), reader.readInt(), reader.readInt()];
                reader.readBool();
                const moderation = [reader.readInt(), reader.readInt(), reader.readInt()];
                const fn = waiterRoomSettings;
                waiterRoomSettings = null;
                fn({
                    roomId, name, description, doorMode, categoryId, maxVisitors,
                    tags, tradeMode, allowPets, allowPetsEat, allowWalkThrough,
                    hideWalls, wallThickness, floorThickness, chat, moderation
                });
            }
            else if (headerId === HEADERS.IN_HEIGHTMAP) {
                lastHeightMapTs = Date.now();
                if (waiterHeightMap) {
                    const fn = waiterHeightMap;
                    waiterHeightMap = null;
                    fn();
                }
            }
            else if (headerId === HEADERS.IN_NOTIFICATION_LIST) {
                const kind = reader.readString();
                if (/placement/i.test(kind) && pendingPlaceQueue.length > 0) {
                    const itemId = pendingPlaceQueue.shift();
                    if (waitersPlace.has(itemId)) {
                        const fn = waitersPlace.get(itemId);
                        waitersPlace.delete(itemId);
                        fn({ ok: false, refused: true, kind });
                    }
                }
            }
            else if (headerId === HEADERS.IN_WHISPER) {
                reader.readInt();
                const msg = reader.readString();
                const low = msg.toLowerCase();

                const mAlterada = low.match(/alterada para:\s*(-?\d+(?:[.,]\d+)?)/);
                const ehDesativada = low.includes('desativada') && (low.includes('altura') || waiterUp?.mode === 'off');

                if (ehDesativada) {
                    upAtivo = false;
                    upAlturaAtual = null;
                    if (waiterUp && waiterUp.mode === 'off') {
                        const fn = waiterUp.resolve;
                        waiterUp = null;
                        fn({ ok: true, mode: 'off' });
                    }
                } else if (mAlterada) {
                    const val = parseFloat(mAlterada[1].replace(',', '.'));
                    if (!isNaN(val)) {
                        upAtivo = true;
                        upAlturaAtual = roundZ2(val);
                        if (waiterUp && waiterUp.mode === 'set' && Math.abs(val - waiterUp.targetZ) <= 0.01) {
                            const fn = waiterUp.resolve;
                            waiterUp = null;
                            fn({ ok: true, z: val });
                        }
                    }
                } else if (waiterUp && (
                    low.includes('entre') || low.includes('inválid') || low.includes('inval') ||
                    low.includes('limite') || low.includes('altura') || low.includes(':up')
                )) {
                    const fn = waiterUp.resolve;
                    waiterUp = null;
                    fn({ ok: false, rejected: true, msg });
                }
            }
            else if (headerId === HEADERS.IN_PAINT) {
                const key = reader.readString();
                const val = reader.readString();
                liveRoom.paint[key] = val;
            }
            else if (headerId === HEADERS.IN_OBJECTS) {
                const numOwners = reader.readInt();
                const ownerIds = new Set();
                for (let i = 0; i < numOwners; i++) {
                    const oid = reader.readInt();
                    reader.readString();
                    ownerIds.add(oid);
                }
                const numFurni = reader.readInt();
                liveExpectedFloor += numFurni;

                let lidosLote = 0;
                let iteracoes = 0;
                let resyncs = 0;

                while (reader.remaining() >= 20 && iteracoes < numFurni + 25) {
                    iteracoes++;
                    const startPos = reader.pos;
                    try {
                        const obj = parseFloorFurniData(reader);
                        liveFloorMap.set(obj.id, obj);
                        lidosLote++;
                        if (lidosLote >= numFurni && reader.remaining() < 20) break;
                    } catch (objErr) {
                        const nextPos = resyncProximoFloorFurni(reader, startPos + 16, ownerIds);
                        liveCaptureErrors.push({
                            headerId: HEADERS.IN_OBJECTS,
                            lidosAteErro: lidosLote,
                            esperadosNoLote: numFurni,
                            startPos,
                            failPos: reader.pos,
                            nextPosResync: nextPos,
                            erro: objErr.message,
                            rawMobiHex: reader.hexSlice(startPos, nextPos > startPos ? Math.min(nextPos, startPos + 140) : startPos + 100)
                        });
                        if (nextPos > startPos) {
                            reader.pos = nextPos;
                            resyncs++;
                        } else {
                            liveParseError = true;
                            break;
                        }
                    }
                }

                if (resyncs > 0) {
                    console.log(`[Cloner v8.0] IN 1778 recuperado com ${resyncs} resync(s): ${lidosLote}/${numFurni} mobis!`);
                }
                liveRoom.floorFurni = [...liveFloorMap.values()];
                refreshOverview();
            }
            else if (headerId === HEADERS.IN_ITEMS) {
                const numOwners = reader.readInt();
                for (let i = 0; i < numOwners; i++) { reader.readInt(); reader.readString(); }
                const numWall = reader.readInt();
                liveExpectedWall += numWall;

                let lidosLote = 0;
                try {
                    for (let i = 0; i < numWall; i++) {
                        const obj = parseWallFurniData(reader);
                        liveWallMap.set(obj.id, obj);
                        lidosLote++;
                    }
                } catch (wallErr) {
                    liveParseError = true;
                    liveCaptureErrors.push({
                        headerId: HEADERS.IN_ITEMS,
                        lidosNoLote: lidosLote,
                        esperadosNoLote: numWall,
                        pos: reader.pos,
                        erro: wallErr.message,
                        proxHex: reader.peekHex(32)
                    });
                }

                liveRoom.wallFurni = [...liveWallMap.values()];
                refreshOverview();
            }
            else if (headerId === HEADERS.IN_CATALOG_INDEX) {
                catalogIndexPages = [];
                spriteToPagesMap.clear();
                function parseNode() {
                    reader.readBool();
                    reader.readInt();
                    const pageId = reader.readInt();
                    const pageName = reader.readString();
                    const localization = reader.readString();
                    const numIds = reader.readInt();
                    const ids = [];
                    for (let i = 0; i < numIds; i++) {
                        const sid = reader.readInt();
                        ids.push(sid);
                        if (pageId > 0 && sid > 0) {
                            if (!spriteToPagesMap.has(sid)) spriteToPagesMap.set(sid, new Set());
                            spriteToPagesMap.get(sid).add(pageId);
                        }
                    }
                    const numChildren = reader.readInt();
                    if (pageId > 0) {
                        catalogIndexPages.push({ pageId, pageName, localization, offerIds: ids });
                    }
                    for (let c = 0; c < numChildren; c++) parseNode();
                }
                parseNode();
                if (resolveCatalogIndex) {
                    const fn = resolveCatalogIndex;
                    resolveCatalogIndex = null;
                    fn();
                }
            }
            else if (headerId === HEADERS.IN_CATALOG_PAGE) {
                const pageId = reader.readInt();
                paginasAbertasSessao.add(pageId);

                reader.readString();
                reader.readString();
                const numImg = reader.readInt();
                for (let i = 0; i < numImg; i++) reader.readString();
                const numTxt = reader.readInt();
                for (let i = 0; i < numTxt; i++) reader.readString();

                const numOffers = reader.readInt();
                const novosItens = [];

                for (let i = 0; i < numOffers; i++) {
                    if (!reader.canRead(12)) break;
                    const offerId = reader.readInt();
                    const name = reader.readString();
                    const rent = reader.readBool();
                    const credits = reader.readInt();
                    const points = reader.readInt();
                    reader.readInt();
                    reader.readBool();

                    const numProducts = reader.readInt();
                    if (numProducts < 0 || numProducts > 100) break;

                    const produtosOferta = [];
                    for (let p = 0; p < numProducts; p++) {
                        if (!reader.canRead(2)) break;
                        const prodType = reader.readString().toLowerCase();
                        if (prodType === 'b') { reader.readString(); continue; }
                        if (!reader.canRead(4)) break;
                        const spriteId = reader.readInt();
                        const extraData = reader.readString();
                        const prodCount = Math.max(1, reader.readInt());
                        const isLim = reader.readBool();
                        if (isLim) { reader.readInt(); reader.readInt(); }

                        if ((prodType === 's' || prodType === 'i') && spriteId > 0 && offerId > 0) {
                            const t = prodType.toUpperCase();
                            produtosOferta.push({ spriteId, type: t, key: `${t}_${spriteId}`, extra: extraData, prodCount });
                        }
                    }

                    const clubLevel = reader.readInt();
                    const bundle = reader.readBool();
                    reader.readBool();
                    reader.readString();

                    for (const prod of produtosOferta) {
                        const nova = {
                            key: prod.key, spriteId: prod.spriteId, type: prod.type,
                            extra: prod.extra || '',
                            pageId, offerId, credits, points, name, rent, clubLevel,
                            bundle, prodCount: prod.prodCount, numProducts
                        };
                        delete spriteNotFoundCache[prod.key];
                        if (ehOfertaMelhor(spriteCatalogCache[prod.key], nova)) {
                            spriteCatalogCache[prod.key] = nova;
                            novosItens.push(nova);
                        }
                        if (prod.extra) {
                            const varKey = `V_${prod.type}_${prod.spriteId}_${prod.extra}`.toUpperCase();
                            const novaVar = { ...nova, key: varKey };
                            if (ehOfertaMelhor(spriteCatalogCache[varKey], novaVar)) {
                                spriteCatalogCache[varKey] = novaVar;
                                novosItens.push(novaVar);
                            }
                        }
                    }
                }

                if (novosItens.length > 0) salvarLoteNoBanco(novosItens);

                if (waitersPage.has(pageId)) {
                    const fn = waitersPage.get(pageId);
                    waitersPage.delete(pageId);
                    fn(true);
                }
                refreshOverview();
            }
            else if (headerId === HEADERS.IN_PURCHASE_OK_DATA) {
                const boughtOfferId = reader.readInt();
                if (waiterPurchase && waiterPurchase.offerId === boughtOfferId) {
                    const fn = waiterPurchase.resolve;
                    waiterPurchase = null;
                    fn(true);
                }
            }
            else if (headerId === HEADERS.IN_PURCHASE_ERROR) {
                if (waiterPurchase) {
                    const fn = waiterPurchase.resolve;
                    waiterPurchase = null;
                    fn(false);
                }
            }
            else if (headerId === HEADERS.IN_INVENTORY_ITEMS) {
                const totalFrags = Math.max(1, reader.readInt());
                const fragNum = reader.readInt();
                const numItems = reader.readInt();

                if (!invColetando && fragNum === 0) invFrags.clear();
                invTotalFrags = totalFrags;

                const lote = [];
                try {
                    for (let i = 0; i < numItems; i++) {
                        const itemId = reader.readInt();
                        const type = reader.readString().toUpperCase();
                        reader.readInt();
                        const spriteId = reader.readInt();
                        reader.readInt();
                        const invStuff = readStuffDataFull(reader);
                        reader.readBool(); reader.readBool(); reader.readBool(); reader.readBool();
                        reader.readInt(); reader.readBool(); reader.readInt();
                        if (type === 'S') { reader.readString(); reader.readInt(); }
                        lote.push({ itemId, spriteId, type, key: `${type}_${spriteId}`, state: invStuff.state });
                    }
                } catch (invErr) {
                    console.warn(`[Cloner v8.0] Inventário frag ${fragNum}/${totalFrags} parcial (${lote.length}/${numItems}):`, invErr.message);
                }

                invFrags.set(fragNum, lote);

                if (invColetando && resolveInventory) {
                    clearTimeout(invIdleTimer);
                    if (invFrags.size >= totalFrags) finalizarLeituraInventario();
                    else invIdleTimer = setTimeout(finalizarLeituraInventario, 3500);
                }
            }
            else if (headerId === HEADERS.IN_OBJECT_ADD) {
                const obj = parseFloorFurniData(reader);
                liveFloorMap.set(obj.id, obj);
                liveRoom.floorFurni = [...liveFloorMap.values()];

                const qIdx = pendingPlaceQueue.indexOf(obj.id);
                if (qIdx !== -1) pendingPlaceQueue.splice(qIdx, 1);

                if (waitersPlace.has(obj.id)) {
                    const fn = waitersPlace.get(obj.id);
                    waitersPlace.delete(obj.id);
                    fn({ ok: true, z: obj.z, dir: obj.dir, state: obj.state, dataType: obj.dataType });
                }
            }
            else if (headerId === HEADERS.IN_OBJECT_REMOVE) {
                const removedId = parseInt(reader.readString(), 10);
                if (!isNaN(removedId)) {
                    liveFloorMap.delete(removedId);
                    liveRoom.floorFurni = [...liveFloorMap.values()];
                    if (waitersPickup.has(removedId)) {
                        const fn = waitersPickup.get(removedId);
                        waitersPickup.delete(removedId);
                        fn(true);
                    }
                }
            }
            else if (headerId === HEADERS.IN_ITEM_REMOVE) {
                const removedIdStr = reader.readString();
                liveWallMap.delete(removedIdStr);
                liveRoom.wallFurni = [...liveWallMap.values()];
                const idNum = parseInt(removedIdStr, 10);
                if (waitersPickup.has(idNum)) {
                    const fn = waitersPickup.get(idNum);
                    waitersPickup.delete(idNum);
                    fn(true);
                }
            }
            else if (headerId === HEADERS.IN_OBJECT_UPDATE) {
                const obj = parseFloorFurniData(reader);
                liveFloorMap.set(obj.id, obj);
                liveRoom.floorFurni = [...liveFloorMap.values()];

                if (waitersMove.has(obj.id)) {
                    const fn = waitersMove.get(obj.id);
                    waitersMove.delete(obj.id);
                    fn({ ok: true, z: obj.z, dir: obj.dir, state: obj.state });
                }
                notificarEstadoAtualizado(obj.id, obj.state, HEADERS.IN_OBJECT_UPDATE);
            }
            else if (headerId === HEADERS.IN_OBJECT_DATA_UPDATE) {
                const itemId = parseInt(reader.readString(), 10);
                const stuff = readStuffDataFull(reader);
                notificarEstadoAtualizado(itemId, stuff.state, HEADERS.IN_OBJECT_DATA_UPDATE);
            }
            else if (headerId === HEADERS.IN_OBJECTS_DATA_UPDATE) {
                const total = reader.readInt();
                for (let i = 0; i < total; i++) {
                    if (!reader.canRead(8)) break;
                    const itemId = reader.readInt();
                    const stuff = readStuffDataFull(reader);
                    notificarEstadoAtualizado(itemId, stuff.state, HEADERS.IN_OBJECTS_DATA_UPDATE);
                }
            }
            else if (headerId === HEADERS.IN_OBJECT_STATE) {
                const itemId = reader.readInt();
                const stateVal = reader.readInt();
                notificarEstadoAtualizado(itemId, String(stateVal), HEADERS.IN_OBJECT_STATE);
            }
            else if (headerId === HEADERS.IN_OBJECT_STATE_2) {
                const itemId = reader.readInt();
                const stateVal = reader.readInt();
                notificarEstadoAtualizado(itemId, String(stateVal), HEADERS.IN_OBJECT_STATE_2);
            }
            else if (headerId === HEADERS.IN_ITEM_ADD) {
                const obj = parseWallFurniData(reader);
                const placedIdNum = parseInt(obj.id, 10);
                liveWallMap.set(obj.id, obj);
                liveRoom.wallFurni = [...liveWallMap.values()];

                const qIdx = pendingPlaceQueue.indexOf(placedIdNum);
                if (qIdx !== -1) pendingPlaceQueue.splice(qIdx, 1);

                if (waitersPlace.has(placedIdNum)) {
                    const fn = waitersPlace.get(placedIdNum);
                    waitersPlace.delete(placedIdNum);
                    fn({ ok: true, z: 0, state: obj.state, dataType: 0 });
                }
            }
            else if (headerId === HEADERS.IN_ITEM_UPDATE) {
                const obj = parseWallFurniData(reader);
                liveWallMap.set(obj.id, obj);
                liveRoom.wallFurni = [...liveWallMap.values()];
                notificarEstadoAtualizado(obj.id, obj.state, HEADERS.IN_ITEM_UPDATE);
            }
            else if (headerId === HEADERS.IN_ITEM_DATA) {
                const itemIdStr = reader.readString();
                const dataStr = reader.readString();
                notificarEstadoAtualizado(itemIdStr, dataStr, HEADERS.IN_ITEM_DATA);
            }
            else if (
                headerId === HEADERS.IN_WIRED_TRIGGER ||
                headerId === HEADERS.IN_WIRED_ACTION ||
                headerId === HEADERS.IN_WIRED_CONDITION ||
                headerId === HEADERS.IN_WIRED_ADDON ||
                headerId === HEADERS.IN_WIRED_SELECTOR
            ) {
                const kindMap = {
                    [HEADERS.IN_WIRED_TRIGGER]: 'trigger',
                    [HEADERS.IN_WIRED_ACTION]: 'action',
                    [HEADERS.IN_WIRED_CONDITION]: 'condition',
                    [HEADERS.IN_WIRED_ADDON]: 'addon',
                    [HEADERS.IN_WIRED_SELECTOR]: 'selector'
                };
                const def = lerDefinicaoWired(reader, kindMap[headerId]);
                if (def && waitersWired.has(def.id)) {
                    const fn = waitersWired.get(def.id);
                    waitersWired.delete(def.id);
                    fn(def);
                }
            }
        } catch (err) {
            console.warn(`[Cloner v8.0 Warn] Header ${headerId}:`, err.message);
        }
    }

    function finalizarLeituraInventario() {
        clearTimeout(invIdleTimer);
        inventory = [];
        for (const itensFrag of invFrags.values()) inventory.push(...itensFrag);
        invColetando = false;
        if (resolveInventory) {
            const fn = resolveInventory;
            resolveInventory = null;
            fn(inventory);
        }
    }

    // ==========================================
    // 9. WEBSOCKET SEGURO + STREAM REASSEMBLY
    // ==========================================
    const NativeWebSocket = window.WebSocket;
    window.WebSocket = new Proxy(NativeWebSocket, {
        construct(target, args) {
            const ws = new target(...args);
            const url = args[0] ? args[0].toString() : '';

            if (url.includes('habblet') || url.includes('game')) {
                const originalSend = ws.send;
                let rxBuffer = new Uint8Array(0);

                ws.send = function (data) {
                    if (debugRecAtivo || snifferAtivo) registrarBufferOutDebug(data);
                    return originalSend.call(this, data);
                };

                ws.addEventListener('open', () => {
                    if (url.includes('game.habblet')) {
                        activeSocket = ws;
                        rawSend = originalSend.bind(ws);
                        atualizarWSStatus(true);
                    }
                    autoDetectarHeadersDoNitro();
                    setTimeout(descobrirECarregarFurniData, 1500);
                });

                ws.addEventListener('close', () => {
                    rxBuffer = new Uint8Array(0);
                    if (activeSocket === ws) atualizarWSStatus(false);
                });

                ws.addEventListener('message', (event) => {
                    const chunk = toUint8Array(event.data);
                    if (!chunk || chunk.byteLength === 0) return;

                    if (rxBuffer.byteLength === 0) {
                        rxBuffer = chunk;
                    } else {
                        const merged = new Uint8Array(rxBuffer.byteLength + chunk.byteLength);
                        merged.set(rxBuffer, 0);
                        merged.set(chunk, rxBuffer.byteLength);
                        rxBuffer = merged;
                    }

                    const view = new DataView(rxBuffer.buffer, rxBuffer.byteOffset, rxBuffer.byteLength);
                    let offset = 0;

                    while (offset + 4 <= rxBuffer.byteLength) {
                        const length = view.getInt32(offset, false);
                        if (length < 2 || length > 15 * 1024 * 1024) {
                            rxBuffer = new Uint8Array(0);
                            return;
                        }
                        if (offset + 4 + length > rxBuffer.byteLength) break;

                        const headerId = view.getInt16(offset + 4, false);
                        if (
                            headerId === HEADERS.IN_ROOM_READY ||
                            headerId === HEADERS.IN_FLOORPLAN ||
                            headerId === HEADERS.IN_OBJECTS ||
                            headerId === HEADERS.IN_CATALOG_INDEX
                        ) {
                            if (activeSocket !== ws) {
                                activeSocket = ws;
                                rawSend = originalSend.bind(ws);
                                atualizarWSStatus(true);
                            }
                        }

                        const body = rxBuffer.slice(offset + 6, offset + 4 + length).buffer;
                        parseIncomingPacket(headerId, body);
                        offset += 4 + length;
                    }

                    if (offset === rxBuffer.byteLength) rxBuffer = new Uint8Array(0);
                    else if (offset > 0) rxBuffer = rxBuffer.slice(offset);
                });
            }
            return ws;
        }
    });

    function enviarWS(buffer) {
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN || !rawSend) return false;
        if (debugRecAtivo || snifferAtivo) registrarBufferOutDebug(buffer);
        rawSend(buffer);
        return true;
    }

    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    // ==========================================
    // 10. CONTROLES HÍBRIDOS DE ALTURA (TOOL 397 + :up -Z FALLBACK)
    // ==========================================
    async function aplicarToolSeMudou(cfg, forcar = false) {
        if (upAtivo) await desativarAlturaUp();
        if (!forcar && toolAtivo && mesmaConfigTool(lastToolConfig, cfg)) return false;
        enviarWS(buildConstructionToolPacket(cfg));
        toolAtivo = true;
        lastToolConfig = { ...cfg };
        await sleep(12);
        return true;
    }

    async function desativarTool() {
        if (!toolAtivo) return;
        enviarWS(buildConstructionToolPacket({}));
        toolAtivo = false;
        lastToolConfig = null;
        await sleep(20);
    }

    function esperarHeightMapSettle(tsInicio, timeoutMs = 180) {
        if (lastHeightMapTs >= tsInicio) return sleep(70);
        return new Promise((resolve) => {
            const timer = setTimeout(() => { if (waiterHeightMap) waiterHeightMap = null; resolve(); }, timeoutMs);
            waiterHeightMap = () => { clearTimeout(timer); setTimeout(resolve, 70); };
        });
    }

    async function aguardarSlotChatSeguro() {
        while (!abortTask) {
            const agora = Date.now();
            while (upSentTimestamps.length > 0 && (agora - upSentTimestamps[0]) > 4600) {
                upSentTimestamps.shift();
            }

            let espera = 0;
            if (upSentTimestamps.length > 0) {
                const desdeUltimo = agora - upSentTimestamps[upSentTimestamps.length - 1];
                if (desdeUltimo < 1150) espera = Math.max(espera, 1150 - desdeUltimo);
            }
            if (upSentTimestamps.length >= 3) {
                const janelaRestante = 4650 - (agora - upSentTimestamps[0]);
                if (janelaRestante > 0) espera = Math.max(espera, janelaRestante);
            }

            if (espera <= 0) break;
            await sleep(Math.min(espera, 400));
        }
    }

    function enviarUpEsperandoSussurro(comando, mode, targetZ, timeoutMs = 2000) {
        return new Promise((resolve) => {
            waiterUp = null;
            const sentTs = Date.now();
            const timer = setTimeout(() => {
                if (waiterUp && waiterUp.sentTs === sentTs) waiterUp = null;
                resolve(null);
            }, timeoutMs);
            waiterUp = { mode, targetZ, sentTs, resolve: (res) => { clearTimeout(timer); resolve(res); } };
            upSentTimestamps.push(sentTs);
            enviarWS(buildChatPacket(comando, 0));
        });
    }

    async function definirAlturaUp(upVal, forcar = false) {
        const upLimpo = roundZ2(upVal);
        if (upLimpo < 0 && upNegativoBloqueado) return false;
        if (toolAtivo) await desativarTool();
        if (!forcar && upAtivo && upAlturaAtual !== null && Math.abs(upAlturaAtual - upLimpo) <= 0.005) {
            return true;
        }

        const temDecimal = (Math.abs(upLimpo) % 1) !== 0;
        const formatar = (val, sep) => {
            const clean = String(Number(val.toFixed(2)));
            return sep === ',' ? clean.replace('.', ',') : clean;
        };

        for (let tentativa = 1; tentativa <= 3; tentativa++) {
            if (abortTask) return false;
            await aguardarSlotChatSeguro();
            if (abortTask) return false;

            const tsCmd = Date.now();
            let cmd = `:up ${formatar(upLimpo, separadorDecimal)}`;
            updateUIStatus(`📏 ${cmd}${tentativa > 1 ? ` (tent. ${tentativa})` : ''}...`);
            let resp = await enviarUpEsperandoSussurro(cmd, 'set', upLimpo, 2000);

            if (resp && resp.rejected) {
                const lowMsg = (resp.msg || '').toLowerCase();
                const limiteZero = lowMsg.includes('0 e') || lowMsg.includes('0 a');
                if (temDecimal && !decimalTestado && !limiteZero && !abortTask) {
                    await aguardarSlotChatSeguro();
                    const outroSep = separadorDecimal === '.' ? ',' : '.';
                    cmd = `:up ${formatar(upLimpo, outroSep)}`;
                    resp = await enviarUpEsperandoSussurro(cmd, 'set', upLimpo, 2000);
                    if (resp && resp.ok) {
                        separadorDecimal = outroSep;
                        decimalTestado = true;
                        await esperarHeightMapSettle(tsCmd, 180);
                        return true;
                    }
                }
                ultimoErrosUp.push({ cmd, msg: resp?.msg || 'rejeitado' });
                if (upLimpo < 0 && (limiteZero || !temDecimal)) upNegativoBloqueado = true;
                return false;
            }

            if (!resp && temDecimal && !decimalTestado && !abortTask) {
                await aguardarSlotChatSeguro();
                const outroSep = separadorDecimal === '.' ? ',' : '.';
                cmd = `:up ${formatar(upLimpo, outroSep)}`;
                resp = await enviarUpEsperandoSussurro(cmd, 'set', upLimpo, 2000);
                if (resp && resp.ok) {
                    separadorDecimal = outroSep;
                    decimalTestado = true;
                } else if (resp && resp.rejected) {
                    ultimoErrosUp.push({ cmd, msg: resp.msg });
                    return false;
                }
            } else if (resp && resp.ok && temDecimal) {
                decimalTestado = true;
            }

            if (resp && resp.ok) {
                await esperarHeightMapSettle(tsCmd, 180);
                return true;
            }
            if (upAtivo && upAlturaAtual !== null && Math.abs(upAlturaAtual - upLimpo) <= 0.01) {
                await esperarHeightMapSettle(tsCmd, 150);
                return true;
            }

            if (!abortTask && tentativa < 3) {
                updateUIStatus(`⏳ Anti-flood do chat no ${cmd}, aguardando 5.5s...`);
                for (let k = 0; k < 11 && !abortTask; k++) await sleep(500);
                upSentTimestamps.length = 0;
            }
        }
        ultimoErrosUp.push({ cmd: `:up ${upLimpo}`, msg: 'timeout_sem_resposta' });
        return false;
    }

    async function desativarAlturaUp() {
        if (!upAtivo) return;
        await aguardarSlotChatSeguro();
        const tsCmd = Date.now();
        await enviarUpEsperandoSussurro(':up', 'off', 0, 1400);
        upAtivo = false;
        upAlturaAtual = null;
        await esperarHeightMapSettle(tsCmd, 140);
    }

    async function prepararAlturaParaMobi(mobi, usarTool, copiarEstados, forcar = false, apenasAltura = false) {
        if (!usarTool) return { modo: 'none', ok: true, mudou: false };
        const relZ = calcularAlturaRelativaMobi(mobi);
        if (relZ < 0 && toolNegativoRejeitado) {
            const ok = await definirAlturaUp(relZ, forcar);
            return { modo: 'up', ok, relZ, mudou: true };
        }
        const cfg = montarConfigToolParaMobi(mobi, copiarEstados, apenasAltura);
        const mudou = await aplicarToolSeMudou(cfg, forcar);
        return { modo: 'tool', ok: true, relZ, cfg, mudou };
    }

    function pedirIndiceCatalogo() {
        return new Promise((resolve) => {
            if (catalogIndexPages.length > 0) return resolve();
            const timer = setTimeout(() => { resolveCatalogIndex = null; resolve(); }, 6000);
            resolveCatalogIndex = () => { clearTimeout(timer); resolve(); };
            enviarWS(createPacket(HEADERS.OUT_GET_INDEX, buildString('NORMAL')));
        });
    }

    function pedirPaginaComEspera(pageId, timeoutMs = 1400) {
        return new Promise((resolve) => {
            const timer = setTimeout(() => { waitersPage.delete(pageId); resolve(false); }, timeoutMs);
            waitersPage.set(pageId, () => { clearTimeout(timer); resolve(true); });
            enviarWS(buildGetPagePacket(pageId, -1));
        });
    }

    async function abrirPaginasEmLote(pageIds, concurrency = 6, timeoutMs = 1500, onProgress = null) {
        let idx = 0;
        let done = 0;
        const total = pageIds.length;
        const workers = Array.from({ length: Math.min(concurrency, total) }, async () => {
            while (idx < total && !abortTask && !skipExtraCatalogScan) {
                const pid = pageIds[idx++];
                await pedirPaginaComEspera(pid, timeoutMs);
                done++;
                if (onProgress) onProgress(done, total);
                await sleep(20);
            }
        });
        await Promise.all(workers);
    }

    function comprarComConfirmacao(pageId, offerId, qtd, extra = '', timeoutMs = 1600) {
        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                if (waiterPurchase && waiterPurchase.offerId === offerId) waiterPurchase = null;
                resolve(false);
            }, timeoutMs);
            waiterPurchase = { offerId, resolve: (ok) => { clearTimeout(timer); resolve(ok); } };
            enviarWS(buildPurchasePacket(pageId, offerId, qtd, extra));
        });
    }

    function colocarComConfirmacao(itemId, cmd, timeoutMs = 1100) {
        return new Promise((resolve) => {
            pendingPlaceQueue.push(itemId);
            const timer = setTimeout(() => {
                const qIdx = pendingPlaceQueue.indexOf(itemId);
                if (qIdx !== -1) pendingPlaceQueue.splice(qIdx, 1);
                waitersPlace.delete(itemId);
                resolve({ ok: false });
            }, timeoutMs);
            waitersPlace.set(itemId, (res) => { clearTimeout(timer); resolve(res); });
            enviarWS(buildPlaceObjectPacket(cmd));
        });
    }

    function moverComConfirmacao(itemId, x, y, dir, timeoutMs = 1000) {
        return new Promise((resolve) => {
            const timer = setTimeout(() => { waitersMove.delete(itemId); resolve({ ok: false }); }, timeoutMs);
            waitersMove.set(itemId, (res) => { clearTimeout(timer); resolve(res); });
            enviarWS(buildMoveFloorPacket(itemId, x, y, dir));
        });
    }

    function recolherComConfirmacao(itemId, isWall = false, timeoutMs = 800) {
        const idNum = parseInt(itemId, 10);
        return new Promise((resolve) => {
            const timer = setTimeout(() => { waitersPickup.delete(idNum); resolve(false); }, timeoutMs);
            waitersPickup.set(idNum, (ok) => { clearTimeout(timer); resolve(ok); });
            enviarWS(buildPickupPacket(idNum, isWall));
        });
    }

    function clicarMobiComConfirmacao(itemId, isWall = false, stateVal = 0, timeoutMs = 950) {
        const idNum = parseInt(itemId, 10);
        return new Promise((resolve) => {
            const timer = setTimeout(() => { waitersState.delete(idNum); resolve(null); }, timeoutMs);
            waitersState.set(idNum, (res) => { clearTimeout(timer); resolve(res); });
            enviarWS(buildToggleFurniPacket(idNum, isWall, stateVal));
        });
    }

    function pedirRoomSettings(roomId, timeoutMs = 1800) {
        return new Promise((resolve) => {
            if (!roomId) return resolve(null);
            const timer = setTimeout(() => { waiterRoomSettings = null; resolve(null); }, timeoutMs);
            waiterRoomSettings = (s) => { clearTimeout(timer); resolve(s); };
            enviarWS(new PacketWriter(HEADERS.OUT_ROOM_SETTINGS).int(roomId).build());
        });
    }

    async function aplicarHideWallsEParedes(hidden, wallT = 0, floorT = 0) {
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return false;
        let enviado = false;
        if (liveRoom.roomId) {
            const s = await pedirRoomSettings(liveRoom.roomId, 1800);
            if (s) {
                const pw = new PacketWriter(HEADERS.OUT_ROOM_SETTINGS_SAVE)
                    .int(s.roomId).str(s.name).str(s.description).int(s.doorMode).str('')
                    .int(s.maxVisitors).int(s.categoryId).int(s.tags.length);
                s.tags.forEach(t => pw.str(t));
                pw.int(s.tradeMode).bool(s.allowPets).bool(s.allowPetsEat).bool(s.allowWalkThrough)
                    .bool(Boolean(hidden)).int(wallT).int(floorT);
                [...s.moderation, ...s.chat].forEach(v => pw.int(v));
                enviarWS(pw.build());
                enviado = true;
            }
        }
        if (hidden && !liveRoom.hideWalls) {
            await aguardarSlotChatSeguro();
            enviarWS(buildChatPacket(':hidewalls', 0));
            enviado = true;
        }
        return enviado;
    }

    function carregarInventarioCompleto() {
        return new Promise((resolve) => {
            clearTimeout(invIdleTimer);
            invColetando = true;
            invFrags.clear();
            invTotalFrags = 1;
            resolveInventory = resolve;
            invIdleTimer = setTimeout(finalizarLeituraInventario, 4500);
            enviarWS(createPacket(HEADERS.OUT_GET_INVENTORY, null));
        });
    }

    function estaNoFloorTempAtivo() {
        const liveNorm = normalizarFloor(liveRoom.floorplan);
        const origNorm = normalizarFloor(roomData.floorplan);
        const tempNorm = normalizarFloor(roomFloorTempInfo.floorTemp);
        return Boolean(tempNorm && liveNorm === tempNorm && liveNorm !== origNorm);
    }

    function calcularBoundsQuartoCopiado() {
        let minX = 999, minY = 999, maxX = -1, maxY = -1;
        let minBaseZ = 999;

        if (roomData.floorplan) {
            const lines = roomData.floorplan.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
            for (let y = 0; y < lines.length; y++) {
                const row = lines[y];
                for (let x = 0; x < row.length; x++) {
                    const ch = row[x].toLowerCase();
                    if (ch && ch !== 'x') {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                        const tz = parseInt(ch, 36);
                        if (isFinite(tz) && tz < minBaseZ) minBaseZ = tz;
                    }
                }
            }
        }

        for (const m of (roomData.floorFurni || [])) {
            if (m.x < minX) minX = m.x;
            if (m.x > maxX) maxX = m.x;
            if (m.y < minY) minY = m.y;
            if (m.y > maxY) maxY = m.y;
            if (roomData.floorplan) {
                const t = getFloorTileInfo(roomData.floorplan, m.x, m.y);
                if (t.valido && t.z < minBaseZ) minBaseZ = t.z;
            }
        }

        if (maxX < minX || maxY < minY) {
            return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 1, height: 1, baseFloorZ: 0 };
        }
        if (minBaseZ > 900) minBaseZ = 0;

        return {
            minX, minY, maxX, maxY,
            width: maxX - minX + 1,
            height: maxY - minY + 1,
            baseFloorZ: minBaseZ
        };
    }

    function aplicarOffsetAoMobi(orig) {
        if (!areaOffset.active || orig.type === 'I') return orig;
        return {
            ...orig,
            x: orig.x + areaOffset.dx,
            y: orig.y + areaOffset.dy,
            z: roundZ2(orig.z + areaOffset.dz)
        };
    }

    function atualizarBotaoArea() {
        const btn = document.getElementById('btn-area-picker');
        if (!btn) return;
        if (areaOffset.active) {
            const destX = areaOffset.origMinX + areaOffset.dx;
            const destY = areaOffset.origMinY + areaOffset.dy;
            const zTxt = areaOffset.dz !== 0 ? ` ΔZ${areaOffset.dz > 0 ? '+' : ''}${areaOffset.dz}` : '';
            btn.textContent = `📐 Área (${destX},${destY}${zTxt})`;
            btn.style.background = '#0284c7';
            btn.style.borderColor = '#38bdf8';
            btn.style.color = '#ffffff';
        } else {
            btn.textContent = '📐 Área (Orig)';
            btn.style.background = '#2b2d31';
            btn.style.borderColor = '#444';
            btn.style.color = '#cbd5e1';
        }
    }

    function abrirSeletorAreaNoQuarto() {
        if (roomData.floorFurni.length === 0 && !roomData.floorplan) {
            return alert('Copie um quarto primeiro (Botão 1 ou 📸 Copiar)!');
        }
        if (!liveRoom.floorplan) {
            return alert('Entre no quarto grande onde você quer construir primeiro!');
        }
        const existing = document.getElementById('cloner-area-modal');
        if (existing) existing.remove();

        const bounds = calcularBoundsQuartoCopiado();
        const liveLines = liveRoom.floorplan.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.length > 0);
        const liveH = Math.max(1, liveLines.length);
        const liveW = Math.max(1, liveLines.reduce((m, l) => Math.max(m, l.length), 0));

        const maxCanvasPx = Math.min(window.innerWidth - 90, window.innerHeight - 230, 560);
        const cell = Math.max(6, Math.min(18, Math.floor(maxCanvasPx / Math.max(liveW, liveH))));

        const modal = document.createElement('div');
        modal.id = 'cloner-area-modal';
        modal.style.cssText = `
            position: fixed; inset: 0; background: rgba(0, 0, 0, 0.72); backdrop-filter: blur(4px);
            display: flex; align-items: center; justify-content: center; z-index: 2147483647;
            font-family: 'Segoe UI', Tahoma, sans-serif; color: #fff; user-select: none;
        `;

        const box = document.createElement('div');
        box.style.cssText = `
            background: #13161e; border: 2px solid #38bdf8; border-radius: 12px; padding: 14px;
            box-shadow: 0 16px 48px rgba(0,0,0,0.85); max-width: 95vw;
        `;

        let selX = areaOffset.active ? (areaOffset.origMinX + areaOffset.dx) : bounds.minX;
        let selY = areaOffset.active ? (areaOffset.origMinY + areaOffset.dy) : bounds.minY;
        let autoZ = true;
        let manualDz = areaOffset.active ? areaOffset.dz : 0;
        let ignoreWalls = areaOffset.ignoreWalls !== false;
        let locked = areaOffset.active;

        box.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <b style="color:#38bdf8;font-size:13px;">📐 Posicionar Quarto Copiado (${bounds.width}×${bounds.height}) no Quarto Atual (${liveW}×${liveH})</b>
                <span id="area-close" style="cursor:pointer;color:#94a3b8;font-size:15px;padding:0 4px;">✕</span>
            </div>
            <div style="font-size:11px;color:#cbd5e1;margin-bottom:8px;">
                Passe o mouse no mapa para mover o quadrado verde e <b>clique</b> para travar a posição. Setinhas também ajustam 1 tile!
            </div>
            <div style="display:flex;justify-content:center;background:#0b0d12;padding:8px;border-radius:8px;border:1px solid #272b36;">
                <canvas id="area-grid-canvas" width="${liveW * cell}" height="${liveH * cell}" style="cursor:crosshair;image-rendering:pixelated;"></canvas>
            </div>
            <div id="area-stats" style="margin-top:8px;padding:6px 8px;background:#1d212b;border-radius:6px;font-size:11px;text-align:center;color:#e2e8f0;"></div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-top:8px;font-size:11px;">
                <label style="display:flex;align-items:center;gap:4px;cursor:pointer;color:#38bdf8;">
                    <input type="checkbox" id="area-auto-z" checked style="accent-color:#38bdf8;"> Auto-Z pelo piso
                </label>
                <div style="display:flex;align-items:center;gap:4px;">
                    <span style="color:#94a3b8;">ΔZ:</span>
                    <button id="area-z-m1" style="background:#2b2d31;color:#fff;border:1px solid #444;border-radius:4px;padding:2px 6px;cursor:pointer;">-1</button>
                    <button id="area-z-m01" style="background:#2b2d31;color:#fff;border:1px solid #444;border-radius:4px;padding:2px 6px;cursor:pointer;">-0.1</button>
                    <b id="area-z-val" style="min-width:36px;text-align:center;color:#facc15;">0.0</b>
                    <button id="area-z-p01" style="background:#2b2d31;color:#fff;border:1px solid #444;border-radius:4px;padding:2px 6px;cursor:pointer;">+0.1</button>
                    <button id="area-z-p1" style="background:#2b2d31;color:#fff;border:1px solid #444;border-radius:4px;padding:2px 6px;cursor:pointer;">+1</button>
                </div>
                <label style="display:flex;align-items:center;gap:4px;cursor:pointer;color:#cbd5e1;">
                    <input type="checkbox" id="area-ign-walls" ${ignoreWalls ? 'checked' : ''} style="accent-color:#10b981;"> Ignorar paredes
                </label>
            </div>
            <div style="display:flex;gap:6px;margin-top:10px;">
                <button id="area-confirm" style="flex:2;padding:8px;background:#10b981;color:#fff;font-weight:bold;border:none;border-radius:7px;cursor:pointer;font-size:12px;">✅ Confirmar Área</button>
                <button id="area-reset" style="flex:1;padding:8px;background:#7f1d1d;color:#fecaca;font-weight:bold;border:1px solid #ef4444;border-radius:7px;cursor:pointer;font-size:11px;">🔄 Usar Original</button>
            </div>
        `;

        modal.appendChild(box);
        document.body.appendChild(modal);

        const canvas = document.getElementById('area-grid-canvas');
        const ctx = canvas.getContext('2d');
        const statsEl = document.getElementById('area-stats');
        const zValEl = document.getElementById('area-z-val');
        const autoZChk = document.getElementById('area-auto-z');
        const ignWallsChk = document.getElementById('area-ign-walls');

        function calcDz(px, py) {
            if (!autoZ) return manualDz;
            const destTile = getFloorTileInfo(liveRoom.floorplan, px, py);
            const destZ = destTile.valido ? destTile.z : 0;
            return roundZ2(destZ - bounds.baseFloorZ);
        }

        function renderGrid(hoverX, hoverY) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // 1) Desenha piso atual do quarto grande
            for (let y = 0; y < liveH; y++) {
                const row = liveLines[y] || '';
                for (let x = 0; x < liveW; x++) {
                    const ch = (row[x] || 'x').toLowerCase();
                    if (ch === 'x') {
                        ctx.fillStyle = '#0d1017';
                    } else {
                        const hVal = parseInt(ch, 36) || 0;
                        const shade = Math.min(95, 30 + hVal * 4);
                        ctx.fillStyle = `rgb(${shade}, ${shade + 22}, ${shade + 18})`;
                    }
                    ctx.fillRect(x * cell, y * cell, cell - 1, cell - 1);
                }
            }

            // Porta do quarto atual
            if (liveRoom.doorX >= 0 && liveRoom.doorY >= 0) {
                ctx.fillStyle = '#facc15';
                ctx.fillRect(liveRoom.doorX * cell + 1, liveRoom.doorY * cell + 1, Math.max(2, cell - 2), Math.max(2, cell - 2));
            }

            // Mobis já existentes no quarto atual
            ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
            for (const m of liveRoom.floorFurni) {
                if (m.x >= 0 && m.x < liveW && m.y >= 0 && m.y < liveH) {
                    ctx.fillRect(m.x * cell + 1, m.y * cell + 1, Math.max(1, cell - 3), Math.max(1, cell - 3));
                }
            }

            // 2) Quadrado do tamanho do quarto copiado
            const dx = hoverX - bounds.minX;
            const dy = hoverY - bounds.minY;
            const curDz = calcDz(hoverX, hoverY);
            zValEl.textContent = (curDz >= 0 ? '+' : '') + curDz.toFixed(1);

            let cabem = 0;
            let fora = 0;
            const totalF = roomData.floorFurni.length;

            for (const m of roomData.floorFurni) {
                const tx = m.x + dx;
                const ty = m.y + dy;
                const info = getFloorTileInfo(liveRoom.floorplan, tx, ty);
                if (info.valido) {
                    cabem++;
                    ctx.fillStyle = 'rgba(16, 185, 129, 0.72)';
                } else {
                    fora++;
                    ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
                }
                if (tx >= 0 && tx < liveW && ty >= 0 && ty < liveH) {
                    ctx.fillRect(tx * cell + 1, ty * cell + 1, Math.max(2, cell - 2), Math.max(2, cell - 2));
                }
            }

            const boxColor = fora === 0 ? '#22ff66' : '#facc15';
            ctx.strokeStyle = locked ? '#00ffd5' : boxColor;
            ctx.lineWidth = locked ? 2.4 : 1.8;
            ctx.strokeRect(hoverX * cell + 0.5, hoverY * cell + 0.5, bounds.width * cell - 1, bounds.height * cell - 1);

            statsEl.innerHTML =
                `Posição: <b>X=${hoverX}, Y=${hoverY}</b> (Offset ${dx >= 0 ? '+' : ''}${dx}, ${dy >= 0 ? '+' : ''}${dy}) · ` +
                (fora === 0
                    ? `<span style="color:#4ade80;">✅ Todos os ${cabem} mobis cabem aqui!</span>`
                    : `<span style="color:#f87171;">⚠️ ${fora}/${totalF} mobis caem em 'x' ou fora do mapa!</span>`) +
                (locked ? ' <b style="color:#38bdf8;">[TRAVADO]</b>' : ' <span style="color:#94a3b8;">(clique p/ travar)</span>');
        }

        renderGrid(selX, selY);

        canvas.addEventListener('mousemove', (e) => {
            if (locked) return;
            const r = canvas.getBoundingClientRect();
            const gx = Math.max(0, Math.min(liveW - 1, Math.floor((e.clientX - r.left) / cell)));
            const gy = Math.max(0, Math.min(liveH - 1, Math.floor((e.clientY - r.top) / cell)));
            selX = gx; selY = gy;
            renderGrid(selX, selY);
        });

        canvas.addEventListener('click', (e) => {
            const r = canvas.getBoundingClientRect();
            selX = Math.max(0, Math.min(liveW - 1, Math.floor((e.clientX - r.left) / cell)));
            selY = Math.max(0, Math.min(liveH - 1, Math.floor((e.clientY - r.top) / cell)));
            locked = true;
            renderGrid(selX, selY);
        });

        autoZChk.onchange = () => {
            autoZ = autoZChk.checked;
            if (!autoZ) manualDz = calcDz(selX, selY);
            renderGrid(selX, selY);
        };

        const nudgeZ = (d) => {
            if (autoZ) {
                manualDz = calcDz(selX, selY);
                autoZ = false;
                autoZChk.checked = false;
            }
            manualDz = roundZ2(manualDz + d);
            renderGrid(selX, selY);
        };
        document.getElementById('area-z-m1').onclick = () => nudgeZ(-1);
        document.getElementById('area-z-m01').onclick = () => nudgeZ(-0.1);
        document.getElementById('area-z-p01').onclick = () => nudgeZ(0.1);
        document.getElementById('area-z-p1').onclick = () => nudgeZ(1);

        const onKey = (e) => {
            if (!document.body.contains(modal)) return window.removeEventListener('keydown', onKey);
            if (e.key === 'Escape') { modal.remove(); window.removeEventListener('keydown', onKey); return; }
            let moved = false;
            if (e.key === 'ArrowLeft') { selX = Math.max(0, selX - 1); moved = true; }
            else if (e.key === 'ArrowRight') { selX = Math.min(liveW - 1, selX + 1); moved = true; }
            else if (e.key === 'ArrowUp') { selY = Math.max(0, selY - 1); moved = true; }
            else if (e.key === 'ArrowDown') { selY = Math.min(liveH - 1, selY + 1); moved = true; }
            if (moved) {
                e.preventDefault();
                locked = true;
                renderGrid(selX, selY);
            }
        };
        window.addEventListener('keydown', onKey);

        document.getElementById('area-close').onclick = () => { modal.remove(); window.removeEventListener('keydown', onKey); };
        modal.addEventListener('click', (e) => { if (e.target === modal) { modal.remove(); window.removeEventListener('keydown', onKey); } });

        document.getElementById('area-confirm').onclick = () => {
            areaOffset = {
                active: true,
                dx: selX - bounds.minX,
                dy: selY - bounds.minY,
                dz: calcDz(selX, selY),
                origMinX: bounds.minX,
                origMinY: bounds.minY,
                width: bounds.width,
                height: bounds.height,
                baseFloorZ: bounds.baseFloorZ,
                ignoreWalls: ignWallsChk.checked
            };
            atualizarBotaoArea();
            refreshOverview();
            updateUIStatus(`📐 Área definida em (${selX},${selY}) [Offset ${areaOffset.dx >= 0 ? '+' : ''}${areaOffset.dx},${areaOffset.dy >= 0 ? '+' : ''}${areaOffset.dy} ΔZ:${areaOffset.dz}]!`);
            modal.remove();
            window.removeEventListener('keydown', onKey);
        };

        document.getElementById('area-reset').onclick = () => {
            areaOffset.active = false;
            areaOffset.dx = 0;
            areaOffset.dy = 0;
            areaOffset.dz = 0;
            atualizarBotaoArea();
            refreshOverview();
            updateUIStatus('📐 Modo Área desativado (usando coordenadas originais).');
            modal.remove();
            window.removeEventListener('keydown', onKey);
        };
    }

    // ==========================================
    // 11. AUDITORIA O(N) & RELATÓRIO DE FALHAS
    // ==========================================
    function auditarDiferencasQuarto() {
        const usadosChao = new Set();
        const usadosParede = new Set();

        // Índices espaciais O(1) — elimina O(N^2) em quartos grandes!
        const floorByCoord = new Map(); // "key|x|y" -> Mobi[]
        for (const m of liveRoom.floorFurni) {
            const k = `${m.key}|${m.x}|${m.y}`;
            if (!floorByCoord.has(k)) floorByCoord.set(k, []);
            floorByCoord.get(k).push(m);
        }

        const wallByLoc = new Map(); // "key|loc" -> Mobi[]
        for (const m of liveRoom.wallFurni) {
            const k = `${m.key}|${m.location.trim()}`;
            if (!wallByLoc.has(k)) wallByLoc.set(k, []);
            wallByLoc.get(k).push(m);
        }

        const faltandoChao = [];
        const faltandoParede = [];
        const erradosPosAltura = [];
        const erradosEstado = [];

        const pendentesChao = [];
        for (const rawOrig of roomData.floorFurni) {
            const orig = aplicarOffsetAoMobi(rawOrig);
            const zOrig = roundZ2(orig.z);
            const lista = floorByCoord.get(`${orig.key}|${orig.x}|${orig.y}`);
            const exato = lista?.find(m =>
                !usadosChao.has(m.id) &&
                m.dir === orig.dir &&
                Math.abs(roundZ2(m.z) - zOrig) <= 0.02
            );
            if (exato) {
                usadosChao.add(exato.id);
                if (ehEstadoClicavel(orig.state, exato.state, orig)) {
                    erradosEstado.push({
                        itemId: exato.id,
                        targetState: normalizarEstado(orig.state),
                        currentState: normalizarEstado(exato.state),
                        isWall: false,
                        mobi: orig
                    });
                }
            } else {
                pendentesChao.push(orig);
            }
        }

        for (const orig of pendentesChao) {
            const zOrig = roundZ2(orig.z);
            const lista = floorByCoord.get(`${orig.key}|${orig.x}|${orig.y}`);
            const candidatos = lista ? lista.filter(m => !usadosChao.has(m.id)) : [];
            if (candidatos.length > 0) {
                candidatos.sort((a, b) => Math.abs(roundZ2(a.z) - zOrig) - Math.abs(roundZ2(b.z) - zOrig));
                const match = candidatos[0];
                usadosChao.add(match.id);
                erradosPosAltura.push({
                    itemId: match.id,
                    mobi: orig,
                    zAlvo: zOrig,
                    zAtual: roundZ2(match.z),
                    dirAlvo: orig.dir,
                    dirAtual: match.dir,
                    stateAtual: match.state
                });
                if (ehEstadoClicavel(orig.state, match.state, orig)) {
                    erradosEstado.push({
                        itemId: match.id,
                        targetState: normalizarEstado(orig.state),
                        currentState: normalizarEstado(match.state),
                        isWall: false,
                        mobi: orig
                    });
                }
            } else {
                faltandoChao.push(orig);
            }
        }

        if (!(areaOffset.active && areaOffset.ignoreWalls)) {
            for (const orig of roomData.wallFurni) {
                const lista = wallByLoc.get(`${orig.key}|${orig.location.trim()}`);
                const match = lista?.find(m => !usadosParede.has(m.id));
                if (match) {
                    usadosParede.add(match.id);
                    if (ehEstadoClicavel(orig.state, match.state, orig)) {
                        erradosEstado.push({
                            itemId: parseInt(match.id, 10),
                            targetState: normalizarEstado(orig.state),
                            currentState: normalizarEstado(match.state),
                            isWall: true,
                            mobi: orig
                        });
                    }
                } else {
                    faltandoParede.push(orig);
                }
            }
        }

        return { faltandoChao, faltandoParede, erradosPosAltura, erradosEstado };
    }

    function agruparItensLog(lista, extratorDetalhe) {
        const grupos = new Map();
        for (const entry of lista) {
            const mobi = entry.mobi || entry;
            const key = mobi.key;
            if (!grupos.has(key)) {
                const info = spriteCatalogCache[key];
                const dims = furniDimsMap.get(mobi.spriteId);
                grupos.set(key, {
                    key,
                    spriteId: mobi.spriteId,
                    tipo: mobi.type === 'I' ? 'parede' : 'chao',
                    dims: dims ? `${dims.xdim}x${dims.ydim}` : 'desconhecido',
                    nomeLoja: info ? info.name : (mobi.spriteName || 'DESCONHECIDO_NA_LOJA'),
                    naLoja: Boolean(info),
                    qtd: 0,
                    exemplos: []
                });
            }
            const g = grupos.get(key);
            g.qtd++;
            if (g.exemplos.length < 10) g.exemplos.push(extratorDetalhe(entry));
        }
        return [...grupos.values()];
    }

    function detectarTilesXNaBase(floorplan, mobi) {
        const fp = obterFootprintMobi(mobi);
        const buracos = [];
        for (let dy = 0; dy < fp.l; dy++) {
            for (let dx = 0; dx < fp.w; dx++) {
                const t = getFloorTileInfo(floorplan, mobi.x + dx, mobi.y + dy);
                if (!t.valido) buracos.push(`${mobi.x + dx},${mobi.y + dy}(${t.char})`);
            }
        }
        return buracos;
    }

    function gerarESalvarLogFalhas(bloqueadosLista = [], invDisponivel = null, autoCopiar = true) {
        const diff = auditarDiferencasQuarto();

        const invCount = {};
        if (invDisponivel) invDisponivel.forEach(it => { invCount[it.key] = (invCount[it.key] || 0) + 1; });

        const bloqueadosSet = new Set(bloqueadosLista.map(b =>
            b.isWall ? `I|${b.mobi.key}|${b.mobi.location}` : `S|${b.mobi.key}|${b.mobi.x}|${b.mobi.y}|${roundZ2(b.mobi.z)}`
        ));

        const foraDaLoja = [];
        const compraRecusada = [];
        const semEstoqueInv = [];
        const bloqueadosServidor = [];

        const classificarFaltante = (mobi, isWall) => {
            const sig = isWall
                ? `I|${mobi.key}|${mobi.location}`
                : `S|${mobi.key}|${mobi.x}|${mobi.y}|${roundZ2(mobi.z)}`;
            const tile = isWall ? null : getFloorTileInfo(liveRoom.floorplan, mobi.x, mobi.y);
            const footprintX = isWall ? [] : detectarTilesXNaBase(liveRoom.floorplan, mobi);
            const itemObj = { mobi, isWall, tile, footprintX };

            if (bloqueadosSet.has(sig)) bloqueadosServidor.push(itemObj);
            else if (!spriteCatalogCache[mobi.key] || ultimoForaDaLoja.has(mobi.key)) foraDaLoja.push(itemObj);
            else if (ultimoRecusadosCompra.has(mobi.key)) compraRecusada.push(itemObj);
            else if (invDisponivel && (invCount[mobi.key] || 0) > 0) bloqueadosServidor.push(itemObj);
            else semEstoqueInv.push(itemObj);
        };

        diff.faltandoChao.forEach(m => classificarFaltante(m, false));
        diff.faltandoParede.forEach(m => classificarFaltante(m, true));

        let marcouNovoBloqueado = false;
        for (const b of bloqueadosServidor) {
            if (!b.isWall && !ultimoBloqueadosKeys.has(b.mobi.key)) {
                ultimoBloqueadosKeys.add(b.mobi.key);
                marcouNovoBloqueado = true;
            }
        }
        if (marcouNovoBloqueado && roomData.floorFurni.length > 0) {
            roomFloorTempInfo = analisarFloorTemp(roomData);
            atualizarBotoesFloor();
        }

        const totalPendencias =
            foraDaLoja.length + compraRecusada.length + semEstoqueInv.length +
            bloqueadosServidor.length + diff.erradosPosAltura.length + diff.erradosEstado.length;

        const relatorio = {
            versao: '8.0',
            horario: new Date().toISOString(),
            toolHeader: HEADERS.OUT_ROOM_CONSTRUCTION_TOOL,
            autoFloorHeader: HEADERS.OUT_ROOM_MODEL_SAVE,
            furniDimsCarregados: furniDimsMap.size,
            resumo: {
                copiadoChao: roomData.floorFurni.length,
                copiadoParede: roomData.wallFurni.length,
                noQuartoChao: liveRoom.floorFurni.length,
                noQuartoParede: liveRoom.wallFurni.length,
                floorplanIgual: normalizarFloor(liveRoom.floorplan) === normalizarFloor(roomData.floorplan),
                wallHeightOriginal: roomData.wallHeight,
                wallHeightAtual: liveRoom.wallHeight,
                hideWallsOriginal: roomData.hideWalls,
                hideWallsAtual: liveRoom.hideWalls,
                paintOriginal: roomData.paint,
                mobisEmFloorTemp: roomFloorTempInfo.qtd,
                tilesAbertosX: roomFloorTempInfo.tilesAbertos,
                tilesRebaixados: roomFloorTempInfo.tilesRebaixados,
                errosCaptura: (roomData.captureErrors || []).length,
                errosUp: ultimoErrosUp.length,
                totalPendencias,
                detalheContagem: {
                    fora_da_loja: foraDaLoja.length,
                    compra_recusada: compraRecusada.length,
                    sem_estoque_inventario: semEstoqueInv.length,
                    bloqueado_servidor: bloqueadosServidor.length,
                    altura_ou_dir_errada: diff.erradosPosAltura.length,
                    cor_estado_errado: diff.erradosEstado.length
                }
            },
            errosCaptura: roomData.captureErrors || [],
            errosUp: ultimoErrosUp.slice(0, 15),
            pendencias: {
                fora_da_loja: agruparItensLog(foraDaLoja, e =>
                    e.isWall ? { loc: e.mobi.location } : { x: e.mobi.x, y: e.mobi.y, z: roundZ2(e.mobi.z) }
                ),
                compra_recusada: agruparItensLog(compraRecusada, e =>
                    e.isWall ? { loc: e.mobi.location } : { x: e.mobi.x, y: e.mobi.y, z: roundZ2(e.mobi.z) }
                ),
                sem_estoque_inventario: agruparItensLog(semEstoqueInv, e =>
                    e.isWall ? { loc: e.mobi.location } : { x: e.mobi.x, y: e.mobi.y, z: roundZ2(e.mobi.z) }
                ),
                bloqueado_servidor: agruparItensLog(bloqueadosServidor, e =>
                    e.isWall
                        ? { loc: e.mobi.location }
                        : {
                            x: e.mobi.x, y: e.mobi.y, z: roundZ2(e.mobi.z), dir: e.mobi.dir,
                            floorTile: e.tile?.char, floorZ: e.tile?.z, footprintX: e.footprintX
                        }
                ),
                altura_ou_dir_errada: agruparItensLog(diff.erradosPosAltura, e => ({
                    itemId: e.itemId, x: e.mobi.x, y: e.mobi.y,
                    zAlvo: e.zAlvo, zAtual: e.zAtual,
                    floorZ: getFloorTileInfo(liveRoom.floorplan, e.mobi.x, e.mobi.y).z,
                    dirAlvo: e.dirAlvo, dirAtual: e.dirAtual
                })),
                cor_estado_errado: agruparItensLog(diff.erradosEstado, e => ({
                    itemId: e.itemId,
                    pos: e.isWall ? e.mobi.location : `${e.mobi.x},${e.mobi.y}`,
                    stateAtual: e.currentState,
                    stateAlvo: e.targetState,
                    dataType: e.mobi.dataType
                }))
            }
        };

        ultimoRelatorioFalhas = relatorio;
        window.__clonerLastReport = relatorio;
        atualizarBotaoLogFalhas();

        if (totalPendencias > 0 || (roomData.captureErrors || []).length > 0 || ultimoErrosUp.length > 0) {
            console.warn('[Cloner v8.0 LOG DE FALHAS]', relatorio);
            if (autoCopiar) copiarTextoParaClipboard(JSON.stringify(relatorio, null, 2));
        }
        return relatorio;
    }

    function copiarLogFalhasManual() {
        if (!ultimoRelatorioFalhas) {
            if (roomData.floorFurni.length === 0 && roomData.wallFurni.length === 0) {
                return alert('Nenhum quarto copiado ainda para gerar log.');
            }
            gerarESalvarLogFalhas([], null, false);
        }
        copiarTextoParaClipboard(JSON.stringify(ultimoRelatorioFalhas, null, 2), () => {
            updateUIStatus(`📋 Log de falhas copiado (${ultimoRelatorioFalhas.resumo.totalPendencias} pendências)!`);
        });
    }

    function copiarTextoParaClipboard(texto, cb) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(texto).then(() => cb && cb()).catch(() => copiarFallback(texto, cb));
        } else {
            copiarFallback(texto, cb);
        }
    }

    function copiarFallback(texto, cb) {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        if (cb) cb();
    }

    // ==========================================
    // 12. EXPORTAR / IMPORTAR QUARTO (.JSON)
    // ==========================================
    function exportarQuartoJson() {
        if (!roomData.floorplan && roomData.floorFurni.length === 0 && roomData.wallFurni.length === 0) {
            return alert('Nenhum quarto copiado para exportar!');
        }
        const blob = new Blob([JSON.stringify(roomData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `habblet-room-${roomData.floorFurni.length}C-${roomData.wallFurni.length}P.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        updateUIStatus('💾 Quarto exportado em .json!');
    }

    function importarQuartoJson() {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.json,application/json';
        inp.onchange = async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                const txt = await file.text();
                const parsed = JSON.parse(txt);
                if (!Array.isArray(parsed.floorFurni) && !parsed.floorplan) {
                    return alert('Arquivo JSON inválido de quarto!');
                }
                roomData = { ...criarSalaVazia(), ...parsed };
                areaOffset.active = false;
                roomFloorTempInfo = analisarFloorTemp(roomData);
                ultimoRecusadosCompra.clear();
                ultimoForaDaLoja.clear();
                ultimoBloqueadosKeys.clear();
                ultimoRelatorioFalhas = null;
                await salvarQuartoPersistente(roomData);
                atualizarBotoesFloor();
                atualizarBotaoArea();
                atualizarBotaoLogFalhas();
                refreshOverview();
                updateUIStatus(`📂 Importado: ${roomData.floorFurni.length}C + ${roomData.wallFurni.length}P!`);
            } catch (err) {
                alert('Erro ao ler JSON: ' + err.message);
            }
        };
        inp.click();
    }

    // ==========================================
    // 13. APLICAR CORES RESTANTES (OUT 99 / 210)
    // ==========================================
    async function aplicarFilaEstados(filaEstados, delayPlace) {
        let estadosOk = 0;
        let estadosFalha = 0;
        const delayClick = Math.max(85, Math.round(delayPlace * 0.45));

        for (let i = 0; i < filaEstados.length; i++) {
            if (abortTask) break;
            const item = filaEstados[i];
            let atual = normalizarEstado(item.currentState);
            if (atual === item.targetState) { estadosOk++; continue; }

            const vistos = new Set([atual]);
            let achou = false;

            showProgress(i + 1, filaEstados.length);
            updateUIStatus(`🎨 Cor/Estado [${i + 1}/${filaEstados.length}] (${atual} → ${item.targetState})`);

            for (let clique = 0; clique < 60; clique++) {
                if (abortTask) break;
                let resp = await clicarMobiComConfirmacao(item.itemId, item.isWall, 0, 950);
                if (!resp && !abortTask) {
                    await sleep(180);
                    resp = await clicarMobiComConfirmacao(item.itemId, item.isWall, 0, 1100);
                }
                if (!resp) break;

                atual = normalizarEstado(resp.state);
                if (atual === item.targetState) { estadosOk++; achou = true; break; }
                if (vistos.has(atual)) break;
                vistos.add(atual);
                await sleep(delayClick);
            }
            if (!achou) estadosFalha++;
        }
        return { estadosOk, estadosFalha };
    }

    // ==========================================
    // 14. BOTÕES DE CAPTURA & COMPRA INTELIGENTE (6x PARALELO)
    // ==========================================
    async function capturarLiveParaRoomData() {
        await descobrirECarregarFurniData();
        const copiarWireds = document.getElementById('chk-copy-wired')?.checked !== false;
        let wiredConfigs = [];
        if (copiarWireds && (liveRoom.floorFurni || []).some(ehMobiWired)) {
            wiredConfigs = await capturarWiredsDoQuarto();
        }
        roomData = JSON.parse(JSON.stringify({ ...liveRoom, wiredConfigs, captureErrors: liveCaptureErrors }));
        ultimoRecusadosCompra.clear();
        ultimoForaDaLoja.clear();
        ultimoBloqueadosKeys.clear();
        ultimoErrosUp.length = 0;
        ultimoRelatorioFalhas = null;
        areaOffset.active = false;
        roomFloorTempInfo = analisarFloorTemp(roomData);
        await salvarQuartoPersistente(roomData);
        atualizarBotoesFloor();
        atualizarBotaoArea();
        atualizarBotaoLogFalhas();
        refreshOverview();
    }

    async function soCopiarQuarto() {
        if (rodando) return alert('Já existe uma ação em andamento! Clique em Parar primeiro.');
        if (!liveRoom.floorplan && liveRoom.floorFurni.length === 0 && liveRoom.wallFurni.length === 0) {
            return alert('Entre no quarto que deseja copiar primeiro!');
        }
        await capturarLiveParaRoomData();
        updateUIStatus(`📸 Quarto salvo (${roomData.floorFurni.length}C + ${roomData.wallFurni.length}P)! Salvo contra F5.`);
    }

    function setBotaoPularVisivel(visivel) {
        const btn = document.getElementById('btn-skip-scan');
        if (btn) btn.style.display = visivel ? 'inline-block' : 'none';
    }

    async function copiarEMapearEComprarTudo() {
        if (rodando) return alert('Já existe uma ação em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) {
            return alert('WebSocket desconectado! Dê F5 no Habblet.');
        }

        const jaTemCopia = (roomData.floorFurni.length > 0 || roomData.wallFurni.length > 0 || roomData.floorplan);
        const temNoLive = (liveRoom.floorFurni.length > 0 || liveRoom.wallFurni.length > 0 || liveRoom.floorplan);

        if (!jaTemCopia) {
            if (!temNoLive) return alert('Entre no quarto que deseja copiar primeiro!');
            await capturarLiveParaRoomData();
        } else if (temNoLive && !roomData.isPixelArt) {
            const substituir = confirm(
                `Já existe um quarto salvo (${roomData.floorFurni.length}C + ${roomData.wallFurni.length}P).\n\n` +
                `• OK = Substituir pelo quarto atual (${liveRoom.floorFurni.length}C + ${liveRoom.wallFurni.length}P)\n` +
                `• Cancelar = Manter o quarto salvo e só conferir/comprar faltantes`
            );
            if (substituir) await capturarLiveParaRoomData();
        }

        rodando = true;
        abortTask = false;
        skipExtraCatalogScan = false;
        refreshOverview();

        const todosMobis = [...roomData.floorFurni, ...roomData.wallFurni];
        const chavesUnicas = [...new Set(todosMobis.map(m => m.key))];

        if (chavesUnicas.length === 0) {
            rodando = false;
            return updateUIStatus('Quarto salvo (0 mobis). Apenas Floorplan copiado!');
        }

        const delayBase = parseInt(document.getElementById('sel-speed')?.value || '120', 10);
        const buscaProfunda = document.getElementById('chk-deep-scan')?.checked === true;

        try {
            // PASSO 0: Checa inventário ANTES de buscar na loja!
            updateUIStatus('[1/3] Conferindo seu inventário antes da loja...');
            await carregarInventarioCompleto();

            const invCountInicial = {};
            inventory.forEach(it => {
                invCountInicial[it.key] = (invCountInicial[it.key] || 0) + 1;
                if (it.state) {
                    const vk = `V_${it.type}_${it.spriteId}_${String(it.state).trim()}`.toUpperCase();
                    invCountInicial[vk] = (invCountInicial[vk] || 0) + 1;
                }
            });

            const contagemNecessaria = {};
            todosMobis.forEach(m => {
                const varKey = (m.type === 'I' && m.stuffData)
                    ? `V_I_${m.spriteId}_${String(m.stuffData).trim()}`.toUpperCase()
                    : null;
                const k = (varKey && spriteCatalogCache[varKey]) ? varKey : m.key;
                contagemNecessaria[k] = (contagemNecessaria[k] || 0) + 1;
            });

            // Inclui tintas do quarto (floor, wallpaper, landscape) se não estiverem no inventário
            const paintKeys = [];
            for (const [kind, val] of Object.entries(roomData.paint || {})) {
                if (!val || val === '0' || val === '0.0' || val === 'default') continue;
                const sprites = wallClassToSpriteMap.get(kind.toLowerCase());
                if (!sprites || sprites.size === 0) continue;
                const sid = [...sprites][0];
                const jaTem = inventory.some(it => it.type === 'I' && it.spriteId === sid && String(it.state ?? '') === String(val));
                if (!jaTem) {
                    const pKey = `V_I_${sid}_${val}`.toUpperCase();
                    contagemNecessaria[pKey] = 1;
                    paintKeys.push(pKey);
                }
            }

            const chavesQueRealmenteFaltam = Object.keys(contagemNecessaria).filter(k => {
                if (k.startsWith('V_I_')) return true;
                return (invCountInicial[k] || 0) < contagemNecessaria[k];
            });

            let faltantes = chavesQueRealmenteFaltam.filter(
                k => !spriteCatalogCache[k] && (buscaProfunda || !spriteNotFoundCache[k])
            );

            if (faltantes.length > 0 && !abortTask) {
                updateUIStatus(`[2/3] Indexando ${faltantes.length} tipo(s) no catálogo...`);
                await pedirIndiceCatalogo();

                const paginasAlvo = new Set();
                let temVarianteEspecial = false;
                for (const key of faltantes) {
                    if (key.startsWith('V_')) temVarianteEspecial = true;
                    const parts = key.split('_');
                    const spriteId = parseInt(key.startsWith('V_') ? parts[2] : parts[1], 10);
                    const pages = spriteToPagesMap.get(spriteId);
                    if (pages) pages.forEach(pid => paginasAlvo.add(pid));
                }

                // Se falta tinta/pôster e não estava no índice, adiciona páginas de decoração/pintura automaticamente
                if (temVarianteEspecial) {
                    const rxDecor = /decor|pintura|papel|paisage|wallpaper|landscape|poster|piso/i;
                    for (const p of catalogIndexPages) {
                        if (p.pageId > 0 && (rxDecor.test(p.pageName) || rxDecor.test(p.localization))) {
                            paginasAlvo.add(p.pageId);
                        }
                    }
                }

                const listaCirurgica = [...paginasAlvo].filter(pid => !paginasAbertasSessao.has(pid));
                if (listaCirurgica.length > 0) {
                    updateUIStatus(`[2/3] Abrindo ${listaCirurgica.length} pág(s) exatas (6x paralelo)...`);
                    await abrirPaginasEmLote(listaCirurgica, 6, 1500, (done, tot) => {
                        showProgress(done, tot);
                    });
                }

                faltantes = chavesQueRealmenteFaltam.filter(
                    k => !spriteCatalogCache[k] && (buscaProfunda || !spriteNotFoundCache[k])
                );

                if (faltantes.length > 0 && buscaProfunda && !abortTask) {
                    const restantes = catalogIndexPages
                        .filter(p => p.pageId > 0 && !paginasAbertasSessao.has(p.pageId) && (p.offerIds?.length || 0) > 0)
                        .sort((a, b) => (b.offerIds?.length || 0) - (a.offerIds?.length || 0));

                    if (restantes.length > 0) {
                        setBotaoPularVisivel(true);
                        const pageIdsRestantes = restantes.map(p => p.pageId);
                        for (let off = 0; off < pageIdsRestantes.length; off += 6) {
                            if (abortTask || skipExtraCatalogScan) break;
                            faltantes = chavesQueRealmenteFaltam.filter(k => !spriteCatalogCache[k]);
                            if (faltantes.length === 0) break;

                            const lote = pageIdsRestantes.slice(off, off + 6);
                            showProgress(Math.min(off + lote.length, pageIdsRestantes.length), pageIdsRestantes.length);
                            updateUIStatus(`[2/3] Busca profunda (${faltantes.length} faltando) ${off + 1}-${off + lote.length}/${pageIdsRestantes.length}`);
                            await abrirPaginasEmLote(lote, 6, 1100);
                        }
                        setBotaoPularVisivel(false);

                        if (!abortTask && !skipExtraCatalogScan) {
                            const aindaFaltam = chavesQueRealmenteFaltam.filter(k => !spriteCatalogCache[k]);
                            if (aindaFaltam.length > 0) {
                                const agora = Date.now();
                                const negBatch = aindaFaltam.map(k => {
                                    spriteNotFoundCache[k] = agora;
                                    return { key: k, notFound: true, ts: agora };
                                });
                                salvarLoteNoBanco(negBatch);
                            }
                        }
                    }
                } else if (faltantes.length > 0 && !buscaProfunda) {
                    const agora = Date.now();
                    const negBatch = faltantes.map(k => {
                        spriteNotFoundCache[k] = agora;
                        return { key: k, notFound: true, ts: agora };
                    });
                    salvarLoteNoBanco(negBatch);
                }

                refreshOverview();
            }

            if (abortTask) return updateUIStatus('Cancelado.');

            ultimoForaDaLoja.clear();

            for (let tentativa = 1; tentativa <= 2; tentativa++) {
                if (abortTask) break;

                if (tentativa === 2) {
                    updateUIStatus('[3/3] Re-conferindo inventário...');
                    await carregarInventarioCompleto();
                }

                const invCount = {};
                inventory.forEach(it => {
                    invCount[it.key] = (invCount[it.key] || 0) + 1;
                    if (it.state) {
                        const vk = `V_${it.type}_${it.spriteId}_${String(it.state).trim()}`.toUpperCase();
                        invCount[vk] = (invCount[vk] || 0) + 1;
                    }
                });

                const filaCompras = [];
                for (const [key, req] of Object.entries(contagemNecessaria)) {
                    let falta = Math.max(0, req - (invCount[key] || 0));
                    if (falta > 0) {
                        const info = spriteCatalogCache[key];
                        if (info) {
                            if (ultimoRecusadosCompra.has(key)) continue;
                            const porCompra = Math.max(1, info.prodCount || 1);
                            let comprasNec = Math.ceil(falta / porCompra);
                            const maxLote = info.bundle ? 10 : 1;
                            while (comprasNec > 0) {
                                const qtd = Math.min(maxLote, comprasNec);
                                filaCompras.push({ info, qtd });
                                comprasNec -= qtd;
                            }
                        } else {
                            ultimoForaDaLoja.add(key);
                        }
                    }
                }

                if (filaCompras.length === 0) break;

                const inicioCompra = Date.now();
                for (let i = 0; i < filaCompras.length; i++) {
                    if (abortTask) break;
                    const { info, qtd } = filaCompras[i];
                    const tC0 = Date.now();
                    const eta = i >= 2 ? formatarETA(((tC0 - inicioCompra) / i) * (filaCompras.length - i)) : '';
                    updateUIStatus(`[3/3] Comprando ${i + 1}/${filaCompras.length} (${qtd}x ${info.name})${eta}`);
                    showProgress(i + 1, filaCompras.length);

                    let confirmou = await comprarComConfirmacao(info.pageId, info.offerId, qtd, info.extra || '', 1400);

                    if (!confirmou && qtd > 1 && !abortTask) {
                        await sleep(160);
                        let subOk = 0;
                        for (let u = 0; u < qtd; u++) {
                            if (abortTask) break;
                            const tu = Date.now();
                            if (await comprarComConfirmacao(info.pageId, info.offerId, 1, info.extra || '', 1400)) subOk++;
                            const restU = Math.max(45, delayBase - (Date.now() - tu));
                            await sleep(restU);
                        }
                        confirmou = subOk > 0;
                    }

                    if (!confirmou) {
                        ultimoRecusadosCompra.add(info.key);
                        console.warn(`[Cloner v8.2] Recusado na compra: ${info.name} (${info.key})`);
                    }
                    const restC = Math.max(45, delayBase - (Date.now() - tC0));
                    await sleep(restC);
                }

                if (!abortTask) await sleep(500);
            }

            if (!abortTask) {
                showProgress(100, 100);
                const avisoTemp = roomFloorTempInfo.qtd > 0
                    ? ` | Clique em "🔨 3. Construir" (Auto-Fluxo ativado!)`
                    : ' | Clique em "⚡ Aplicar Floor Orig" e "🔨 3. Construir"!';
                if (ultimoForaDaLoja.size > 0 || ultimoRecusadosCompra.size > 0) {
                    updateUIStatus(`✅ Compras ok! (${ultimoForaDaLoja.size} fora da loja, ${ultimoRecusadosCompra.size} recusados)${avisoTemp}`);
                } else {
                    updateUIStatus(`✅ 100% copiado e comprado!${avisoTemp}`);
                }
            }
        } finally {
            setBotaoPularVisivel(false);
            rodando = false;
            refreshOverview();
        }
    }

    // ==========================================
    // 15. FLOORPLAN DIRETO (OUT 875 64x64) + HIDEWALLS + COPIAR
    // ==========================================
    function copiarFloorplan() {
        if (!roomData.floorplan) return alert('Copie um quarto primeiro (Botão 1)!');
        const limpo = sanitizarFloorplanParaEnvio(roomData.floorplan);
        copiarTextoParaClipboard(limpo, () => {
            const hTxt = roomData.wallHeight >= 0 ? ` | Altura Parede: ${roomData.wallHeight}` : '';
            updateUIStatus(`📋 Floor ORIGINAL copiado (limpo, sem linha extra)${hTxt}.`);
        });
    }

    async function copiarFloorplanTemp() {
        await descobrirECarregarFurniData();
        if (roomData.floorFurni.length > 0) {
            roomFloorTempInfo = analisarFloorTemp(roomData);
            atualizarBotoesFloor();
        }
        if (!roomFloorTempInfo.floorTemp) {
            return alert('Este quarto não precisa de Floor Temp — use o Floor Original!');
        }
        const limpo = sanitizarFloorplanParaEnvio(roomFloorTempInfo.floorTemp);
        copiarTextoParaClipboard(limpo, () => {
            updateUIStatus(`📋 Floor TEMP copiado (${roomFloorTempInfo.tilesAbertos}X + ${roomFloorTempInfo.tilesRebaixados}↓)!`);
        });
    }

    async function aplicarFloorDiretoEAguardar(usarTemp) {
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return false;
        if (!roomData.floorplan) return false;

        if (usarTemp && roomData.floorFurni.length > 0) {
            roomFloorTempInfo = analisarFloorTemp(roomData);
            atualizarBotoesFloor();
        }

        const bruto = usarTemp ? roomFloorTempInfo.floorTemp : roomData.floorplan;
        if (!bruto) return false;

        const mapa = sanitizarFloorplanParaEnvio(bruto);
        if (!mapa) return false;

        const porta = encontrarPortaValidaNoMapa(mapa, roomData.doorX, roomData.doorY, roomData.doorDir);
        const wallH = (roomData.wallHeight !== undefined && roomData.wallHeight >= -1) ? roomData.wallHeight : -1;
        const wallT = Math.max(-2, Math.min(1, Number(roomData.wallThickness) || 0));
        const floorT = Math.max(-2, Math.min(1, Number(roomData.floorThickness) || 0));
        const label = usarTemp ? 'Floor TEMP' : 'Floor ORIGINAL';

        aguardandoAutoFloorLabel = label;

        const promessaSync = new Promise((resolve) => {
            const timer = setTimeout(() => { waiterFloorplanSync = null; resolve(false); }, 6000);
            waiterFloorplanSync = () => { clearTimeout(timer); resolve(true); };
        });

        enviarWS(buildRoomModelSavePacket(mapa, porta.x, porta.y, porta.dir, wallT, floorT, wallH));

        const linhas = mapa.split('\r');
        updateUIStatus(`⚡ ${label} (${linhas[0].length}×${linhas.length}) enviado via OUT 875! Aguardando sala...`);

        await promessaSync;

        // Aguarda os pacotes IN_OBJECTS (1778) e IN_ITEMS (1369) iniciarem e terminarem (mín 750ms se 0, máx 2.5s)
        const waitStart = Date.now();
        while (Date.now() - waitStart < 2500) {
            const elapsed = Date.now() - waitStart;
            const floorReady = liveExpectedFloor > 0 ? liveRoom.floorFurni.length >= liveExpectedFloor : elapsed >= 750;
            const wallReady = liveExpectedWall > 0 ? liveRoom.wallFurni.length >= liveExpectedWall : elapsed >= 750;
            if (floorReady && wallReady && elapsed >= 250) break;
            await sleep(80);
        }

        if (!usarTemp && roomData.hideWalls) {
            await aplicarHideWallsEParedes(true, wallT, floorT);
        }
        return true;
    }

    async function aplicarFloorDireto(usarTemp) {
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');
        if (!roomData.floorplan) return alert('Copie um quarto primeiro!');
        const ok = await aplicarFloorDiretoEAguardar(usarTemp);
        if (!ok) alert(usarTemp ? 'Este quarto não precisa de Floor Temp.' : 'Floorplan inválido.');
    }

    function gerarFloorplanApenasMobis({ baseFloorplan, includeLiveFurni = true, includeSavedRoom = true, extraTiles = [] } = {}) {
        const clean = sanitizarFloorplanParaEnvio(baseFloorplan || '');
        if (!clean) return null;
        const lines = clean.split('\r');
        const H = lines.length;
        const W = lines[0].length;
        const keep = new Set();

        const markMobi = (m) => {
            const dims = furniDimsMap.get(m.spriteId);
            let xdim = dims ? dims.xdim : 1;
            let ydim = dims ? dims.ydim : 1;
            if (m.dir === 2 || m.dir === 6) [xdim, ydim] = [ydim, xdim];
            for (let dx = 0; dx < Math.max(1, xdim); dx++) {
                for (let dy = 0; dy < Math.max(1, ydim); dy++) {
                    keep.add(`${m.x + dx},${m.y + dy}`);
                }
            }
        };

        if (includeLiveFurni && Array.isArray(liveRoom.floorFurni)) {
            for (const m of liveRoom.floorFurni) markMobi(m);
        }
        if (includeSavedRoom && Array.isArray(roomData.floorFurni)) {
            for (const rawM of roomData.floorFurni) {
                markMobi(aplicarOffsetAoMobi(rawM));
            }
        }
        for (const t of extraTiles) {
            keep.add(`${t.x},${t.y}`);
        }

        if (liveRoom.doorX >= 0 && liveRoom.doorY >= 0 && liveRoom.doorY < H && liveRoom.doorX < W) {
            if (lines[liveRoom.doorY][liveRoom.doorX] !== 'x') {
                keep.add(`${liveRoom.doorX},${liveRoom.doorY}`);
            }
        }

        let removidos = 0;
        let mantidos = 0;
        let totalAntes = 0;
        const outLines = [];

        for (let y = 0; y < H; y++) {
            let rowOut = '';
            for (let x = 0; x < W; x++) {
                const ch = lines[y][x];
                if (ch === 'x') {
                    rowOut += 'x';
                } else {
                    totalAntes++;
                    if (keep.has(`${x},${y}`)) {
                        rowOut += ch;
                        mantidos++;
                    } else {
                        rowOut += 'x';
                        removidos++;
                    }
                }
            }
            outLines.push(rowOut);
        }

        return {
            floorplan: outLines.join('\r'),
            removidos,
            mantidos,
            totalAntes
        };
    }

    async function aplicarFloorApenasMobis({ extraTiles = [], statusTargetEl = null } = {}) {
        if (!liveRoom.floorplan) {
            alert('Entre no quarto primeiro para recortar o floor!');
            return null;
        }
        const temMobisNoQuarto = Array.isArray(liveRoom.floorFurni) && liveRoom.floorFurni.length > 0;
        const usarSavedFallback = !temMobisNoQuarto && extraTiles.length === 0;
        const res = gerarFloorplanApenasMobis({
            baseFloorplan: liveRoom.floorplan,
            includeLiveFurni: true,
            includeSavedRoom: usarSavedFallback,
            extraTiles
        });
        if (!res || res.mantidos === 0) {
            alert('Nenhum mobi encontrado no chão para manter o floor!');
            return null;
        }

        copiarTextoParaClipboard(res.floorplan);

        let syncOk = false;
        if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
            const porta = encontrarPortaValidaNoMapa(res.floorplan, liveRoom.doorX, liveRoom.doorY, liveRoom.doorDir);
            const wallH = (liveRoom.wallHeight !== undefined && liveRoom.wallHeight >= -1) ? liveRoom.wallHeight : -1;
            const wallT = Math.max(-2, Math.min(1, Number(liveRoom.wallThickness) || 0));
            const floorT = Math.max(-2, Math.min(1, Number(liveRoom.floorThickness) || 0));

            aguardandoAutoFloorLabel = 'Floor Só dos Mobis';
            const promessaSync = new Promise((resolve) => {
                const timer = setTimeout(() => { waiterFloorplanSync = null; resolve(false); }, 4500);
                waiterFloorplanSync = () => { clearTimeout(timer); resolve(true); };
            });

            enviarWS(buildRoomModelSavePacket(res.floorplan, porta.x, porta.y, porta.dir, wallT, floorT, wallH));
            syncOk = await promessaSync;
            if (!syncOk) aguardandoAutoFloorLabel = null;
            refreshOverview();
        }

        const msg = syncOk
            ? `✂️ Floor aplicado! ${res.removidos} vazios viraram 'x' (${res.mantidos} tiles c/ mobi mantidos)`
            : `✂️ Floor recortado e copiado (Ctrl+V no :floor)! ${res.removidos} vazios → 'x' (${res.mantidos} tiles c/ mobi)`;
        updateUIStatus(msg);
        if (statusTargetEl) statusTargetEl.innerHTML = `<span style="color:#38bdf8;">${msg}</span>`;
        return res;
    }

    async function corrigirParedesEHideWallsManual() {
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');
        const wallT = Math.max(-2, Math.min(1, Number(roomData.wallThickness) || 0));
        const floorT = Math.max(-2, Math.min(1, Number(roomData.floorThickness) || 0));
        const esconder = roomData.floorplan ? Boolean(roomData.hideWalls) : true;
        if (roomData.floorplan && estaNoFloorTempAtivo()) {
            await aplicarFloorDiretoEAguardar(false);
        } else {
            await aplicarHideWallsEParedes(esconder, wallT, floorT);
            updateUIStatus(esconder ? '🙈 Paredes ocultadas (:hidewalls)!' : '🧱 Espessura de paredes aplicada!');
        }
    }

    // ==========================================
    // 16. CONSTRUÇÃO BURST PIPELINE (3x MAIS RÁPIDA!)
    // ==========================================
    function ordenarMobisChaoWireds(lista) {
        return [...lista].sort((a, b) => {
            const ra = calcularAlturaRelativaMobi(a);
            const rb = calcularAlturaRelativaMobi(b);
            if (ra !== rb) return ra - rb;
            const za = roundZ2(a.z);
            const zb = roundZ2(b.z);
            if (za !== zb) return za - zb;
            if (a.dir !== b.dir) return a.dir - b.dir;
            const sa = normalizarEstado(a.state);
            const sb = normalizarEstado(b.state);
            if (sa !== sb) return sa.localeCompare(sb);
            if (a.spriteId !== b.spriteId) return a.spriteId - b.spriteId;
            if (a.y !== b.y) return a.y - b.y;
            return a.x - b.x;
        });
    }

    function construirIndiceEstoque(invList) {
        const estoque = {};
        for (const item of invList) {
            if (!estoque[item.key]) estoque[item.key] = [];
            estoque[item.key].push(item.itemId);
            if (item.type === 'I' && item.state) {
                const vk = `V_I_${item.spriteId}_${String(item.state).trim()}`.toUpperCase();
                if (!estoque[vk]) estoque[vk] = [];
                estoque[vk].push(item.itemId);
            }
        }
        const pegarItemDoEstoque = (mobi) => {
            if (mobi.type === 'I' && mobi.stuffData) {
                const vk = `V_I_${mobi.spriteId}_${String(mobi.stuffData).trim()}`.toUpperCase();
                if (estoque[vk]?.length > 0) {
                    const chosen = estoque[vk].shift();
                    const baseArr = estoque[mobi.key];
                    if (baseArr) {
                        const idx = baseArr.indexOf(chosen);
                        if (idx !== -1) baseArr.splice(idx, 1);
                    }
                    return chosen;
                }
            }
            return estoque[mobi.key]?.shift() ?? null;
        };
        return { estoque, pegarItemDoEstoque };
    }

    async function construirQuarto() {
        if (rodando) return alert('Já existe uma ação em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');

        const totalMobis = roomData.floorFurni.length + roomData.wallFurni.length;
        if (totalMobis === 0) return alert('Nenhum quarto copiado! Use o botão 1 primeiro.');

        const autoFluxo = document.getElementById('chk-auto-flow')?.checked !== false;
        const liveNorm = normalizarFloor(liveRoom.floorplan);
        const origNorm = normalizarFloor(roomData.floorplan);
        const tempNorm = normalizarFloor(roomFloorTempInfo.floorTemp);

        rodando = true;
        abortTask = false;
        upNegativoBloqueado = false;
        toolNegativoRejeitado = false;
        ultimoErrosUp.length = 0;
        waitersPlace.clear();
        waitersMove.clear();
        waitersPickup.clear();
        waitersState.clear();
        pendingPlaceQueue.length = 0;

        const delayPlace = parseInt(document.getElementById('sel-speed')?.value || '120', 10);
        const usarTool = document.getElementById('chk-use-tool')?.checked !== false;
        const copiarEstados = document.getElementById('chk-copy-state')?.checked !== false;
        const bloqueadosDefinitivos = [];

        try {
            // AUTO-FLUXO PASSO 1: Só altera Floorplan se NÃO estiver usando Seletor de Área dentro de quarto grande!
            if (!areaOffset.active) {
                if (autoFluxo && roomData.floorplan) {
                    if (roomFloorTempInfo.qtd > 0 && liveNorm !== tempNorm) {
                        await aplicarFloorDiretoEAguardar(true);
                    } else if (roomFloorTempInfo.qtd === 0 && (liveNorm !== origNorm || liveRoom.wallHeight !== roomData.wallHeight)) {
                        await aplicarFloorDiretoEAguardar(false);
                    }
                } else if (roomData.floorplan && liveNorm !== origNorm && (!tempNorm || liveNorm !== tempNorm)) {
                    const prosseguir = confirm(
                        '⚠️ O Floorplan deste quarto está DIFERENTE do quarto copiado!\n\n' +
                        'Deseja construir mesmo assim?'
                    );
                    if (!prosseguir) return;
                }
            }

            if (abortTask) return;

            const noFloorTemp = !areaOffset.active && estaNoFloorTempAtivo();

            updateUIStatus('Lendo inventário completo...');
            await carregarInventarioCompleto();

            const { estoque, pegarItemDoEstoque } = construirIndiceEstoque(inventory);

            const diffInicial = auditarDiferencasQuarto();
            // Pré-filtra itens que realmente temos no inventário (zero desperdício)
            const mobisChao = ordenarMobisChaoWireds(diffInicial.faltandoChao).filter(m => (estoque[m.key]?.length || 0) > 0);
            const mobisParede = noFloorTemp ? [] : diffInicial.faltandoParede.filter(m => (estoque[m.key]?.length || 0) > 0);
            const paredesAdiados = noFloorTemp ? diffInicial.faltandoParede.length : 0;
            const totalParaColocar = mobisChao.length + mobisParede.length;

            let processados = 0;
            const falhasBloqueadas = [];
            const posAjustes = [];
            const inicioBuild = Date.now();

            // Burst Pipelining: coloca até 3 mobis com mesma config Tool 397 em paralelo (sem race condition)!
            const maxBurst = delayPlace <= 120 ? 3 : (delayPlace <= 180 ? 2 : 1);
            const staggerMs = Math.max(45, Math.round(delayPlace * 0.55));
            let inFlight = [];

            const flushInFlight = async () => {
                if (inFlight.length === 0) return;
                const batch = inFlight;
                inFlight = [];
                await Promise.all(batch);
            };

            for (const mobi of mobisChao) {
                if (abortTask) break;
                if (!estoque[mobi.key]?.length) continue;

                const relZ = calcularAlturaRelativaMobi(mobi);
                const burstWindow = (relZ < 0 && toolNegativoRejeitado) ? 1 : maxBurst;
                const cfg = usarTool ? montarConfigToolParaMobi(mobi, copiarEstados, false) : null;
                const precisaTrocarTool = usarTool && (
                    (relZ < 0 && toolNegativoRejeitado) ||
                    !toolAtivo ||
                    !mesmaConfigTool(lastToolConfig, cfg)
                );

                // Se mudou altura/estado/rotação da Tool 397, aguarda o lote atual antes de trocar
                if (precisaTrocarTool || inFlight.length >= burstWindow) {
                    await flushInFlight();
                    if (abortTask) break;
                }

                const prep = await prepararAlturaParaMobi(mobi, usarTool, copiarEstados, false, false);
                if (prep.modo === 'up' && !prep.ok && !upNegativoBloqueado) {
                    processados++;
                    falhasBloqueadas.push({ mobi, itemId: pegarItemDoEstoque(mobi), cmd: '', isWall: false });
                    showProgress(processados, totalParaColocar);
                    continue;
                }

                const itemId = pegarItemDoEstoque(mobi);
                if (!itemId) continue;
                const cmd = `${itemId} ${mobi.x} ${mobi.y} ${mobi.dir}`;
                processados++;

                const elapsed = Date.now() - inicioBuild;
                const rate = processados > 5 ? (processados / (elapsed / 1000)).toFixed(1) : '';
                const eta = processados >= 5
                    ? formatarETA((elapsed / processados) * (totalParaColocar - processados))
                    : '';
                updateUIStatus(
                    `⚡ Chão [${processados}/${totalParaColocar}]${rate ? ` ${rate}/s` : ''} (${mobi.x},${mobi.y}) Z:${roundZ2(mobi.z)}${eta}`
                );
                showProgress(processados, totalParaColocar);

                const pTask = (async () => {
                    const res = await colocarComConfirmacao(itemId, cmd, 1100);
                    if (res.ok) {
                        const diffZ = Math.abs(roundZ2(res.z) - roundZ2(mobi.z));
                        if (diffZ > 0.015 || res.dir !== mobi.dir) {
                            posAjustes.push({ mobi, itemId, prep, diffZ });
                        }
                    } else {
                        falhasBloqueadas.push({ mobi, itemId, cmd, isWall: false });
                    }
                })();

                inFlight.push(pTask);
                await sleep(staggerMs);
            }

            await flushInFlight();

            // Pós-ajustes serializados (zero race condition na Tool 397 / :up)
            for (const aj of posAjustes) {
                if (abortTask) break;
                const { mobi, itemId, prep, diffZ } = aj;
                if (usarTool && prep.modo === 'tool' && prep.relZ < 0 && diffZ > 0.015) {
                    toolNegativoRejeitado = true;
                    const okUp = await definirAlturaUp(prep.relZ, true);
                    if (okUp) await moverComConfirmacao(itemId, mobi.x, mobi.y, mobi.dir, 1000);
                } else if (usarTool && prep.modo === 'tool') {
                    await aplicarToolSeMudou(prep.cfg, true);
                    await moverComConfirmacao(itemId, mobi.x, mobi.y, mobi.dir, 1000);
                }
            }
            if (toolAtivo) await desativarTool();
            if (upAtivo) await desativarAlturaUp();

            // AUTO-FLUXO PASSO 2: Se estava no Floor Temp, restaura o Floor Original automaticamente antes das paredes!
            if (!abortTask && !areaOffset.active && autoFluxo && noFloorTemp && roomData.floorplan) {
                updateUIStatus('🪄 Auto-Fluxo: Restaurando Floor Original e preparando paredes...');
                await aplicarFloorDiretoEAguardar(false);
            }

            // Recalcula paredes se acabamos de sair do Floor Temp
            const paredesParaColocar = (!abortTask && autoFluxo && noFloorTemp)
                ? auditarDiferencasQuarto().faltandoParede.filter(m => (estoque[m.key]?.length || 0) > 0)
                : mobisParede;

            for (let i = 0; i < paredesParaColocar.length; i++) {
                if (abortTask) break;
                const mobi = paredesParaColocar[i];
                const itemId = pegarItemDoEstoque(mobi);
                if (!itemId) continue;
                const cmd = `${itemId} ${mobi.location.trim()} `;
                const t0 = Date.now();
                updateUIStatus(`🖼️ Parede [${i + 1}/${paredesParaColocar.length}]`);
                showProgress(mobisChao.length + i + 1, mobisChao.length + paredesParaColocar.length);

                let res = await colocarComConfirmacao(itemId, cmd, 1100);
                if (!res.ok && !res.refused && !abortTask) {
                    res = await colocarComConfirmacao(itemId, `${itemId} ${mobi.location.trim()}`, 1100);
                }
                if (res.ok && ['9CCEFF', 'FF9CFF', '9CFF9C', 'FFFF33'].includes(String(mobi.state || '').toUpperCase())) {
                    enviarWS(new PacketWriter(HEADERS.OUT_SET_ITEM_DATA).int(parseInt(itemId, 10)).str(String(mobi.state).toUpperCase()).str('').build());
                }
                if (!res.ok) falhasBloqueadas.push({ mobi, itemId, cmd, isWall: true });

                const restante = delayPlace - (Date.now() - t0);
                if (restante > 0) await sleep(restante);
            }

            if (falhasBloqueadas.length > 0 && !abortTask) {
                const restam = await executarRetry3Camadas(falhasBloqueadas, usarTool, copiarEstados, delayPlace);
                bloqueadosDefinitivos.push(...restam);
            }

            if (!abortTask) {
                await corrigirAlturasECoresPosBuild(usarTool, copiarEstados, delayPlace);
            }

            if (!abortTask && !areaOffset.active && roomData.hideWalls && !liveRoom.hideWalls) {
                await aplicarHideWallsEParedes(true, roomData.wallThickness, roomData.floorThickness);
            }

            // Aplica Pintura (piso, papel de parede, paisagem), Toners, Dimmers (luz) e Wireds
            if (!abortTask && !areaOffset.active) {
                await aplicarPinturaQuarto(inventory);
                await aplicarTonersQuarto();
                await aplicarDimmersQuarto();
            } else if (!abortTask && areaOffset.active) {
                await aplicarTonersQuarto();
            }

            const copiarWireds = document.getElementById('chk-copy-wired')?.checked !== false;
            if (!abortTask && copiarWireds && (roomData.wiredConfigs?.length || 0) > 0) {
                await aplicarWiredsQuarto();
            }

            if (!abortTask) {
                await carregarInventarioCompleto();
                const rel = gerarESalvarLogFalhas(bloqueadosDefinitivos, inventory, true);
                showProgress(100, 100);

                if (!autoFluxo && paredesAdiados > 0) {
                    updateUIStatus(`✅ Chão pronto! Clique em "⚡ Aplicar Floor Orig" e depois em "4. Verificar" p/ colocar ${paredesAdiados} paredes.`);
                } else if (rel.resumo.totalPendencias === 0 && rel.resumo.errosCaptura === 0) {
                    updateUIStatus(`🎉 100% PERFEITO! ${totalMobis}/${totalMobis} mobis verificados.`);
                } else {
                    updateUIStatus(`⚠️ Concluído com ${rel.resumo.totalPendencias} pendência(s). Log copiado (Ctrl+V)!`);
                }
            }
        } finally {
            if (toolAtivo) await desativarTool();
            if (upAtivo) await desativarAlturaUp();
            rodando = false;
            refreshOverview();
        }
    }

    async function verificarECorrigirQuarto() {
        if (rodando) return alert('Já existe uma ação em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');
        if (roomData.floorFurni.length === 0 && roomData.wallFurni.length === 0) {
            return alert('Nenhum quarto copiado! Copie um quarto no Botão 1 primeiro.');
        }

        const noFloorTemp = estaNoFloorTempAtivo();

        rodando = true;
        abortTask = false;
        upNegativoBloqueado = false;
        ultimoErrosUp.length = 0;
        waitersPlace.clear();
        waitersMove.clear();
        waitersPickup.clear();
        waitersState.clear();
        pendingPlaceQueue.length = 0;

        const delayPlace = parseInt(document.getElementById('sel-speed')?.value || '120', 10);
        const usarTool = document.getElementById('chk-use-tool')?.checked !== false;
        const copiarEstados = document.getElementById('chk-copy-state')?.checked !== false;
        const bloqueadosDefinitivos = [];

        try {
            updateUIStatus('🔍 Auditando diferenças entre original e quarto atual...');
            const diff = auditarDiferencasQuarto();

            const faltandoParedeAgora = noFloorTemp ? [] : diff.faltandoParede;
            const totalFaltando = diff.faltandoChao.length + faltandoParedeAgora.length;
            const totalAjustes = diff.erradosPosAltura.length + (copiarEstados ? diff.erradosEstado.length : 0);

            if (totalFaltando === 0 && totalAjustes === 0 && (roomData.captureErrors?.length || 0) === 0) {
                gerarESalvarLogFalhas([], null, false);
                showProgress(100, 100);
                if (noFloorTemp && diff.faltandoParede.length > 0) {
                    updateUIStatus(`✅ Chão 100%! Clique em "⚡ Aplicar Floor Orig" e depois aqui de novo p/ colocar ${diff.faltandoParede.length} paredes.`);
                } else {
                    updateUIStatus('✅ Verificação 100% OK! Tudo igual ao original.');
                }
                return;
            }

            if (totalFaltando > 0 && !abortTask) {
                updateUIStatus(`🔍 ${totalFaltando} mobi(s) faltando! Lendo inventário...`);
                await carregarInventarioCompleto();

                const { estoque, pegarItemDoEstoque } = construirIndiceEstoque(inventory);

                const paraTentar = [];
                const chaoOrd = ordenarMobisChaoWireds(diff.faltandoChao);
                for (const mobi of chaoOrd) {
                    const itemId = pegarItemDoEstoque(mobi);
                    if (itemId) {
                        paraTentar.push({ mobi, itemId, cmd: `${itemId} ${mobi.x} ${mobi.y} ${mobi.dir}`, isWall: false });
                    }
                }
                for (const mobi of faltandoParedeAgora) {
                    const itemId = pegarItemDoEstoque(mobi);
                    if (itemId) {
                        paraTentar.push({ mobi, itemId, cmd: `${itemId} ${mobi.location.trim()} `, isWall: true });
                    }
                }

                if (paraTentar.length > 0) {
                    const restam = await executarRetry3Camadas(paraTentar, usarTool, copiarEstados, delayPlace);
                    bloqueadosDefinitivos.push(...restam);
                }
            }

            if (!abortTask) {
                await corrigirAlturasECoresPosBuild(usarTool, copiarEstados, delayPlace);
            }

            if (!abortTask && !noFloorTemp && !areaOffset.active) {
                if (roomData.hideWalls && !liveRoom.hideWalls) {
                    await aplicarHideWallsEParedes(true, roomData.wallThickness, roomData.floorThickness);
                }
                await aplicarPinturaQuarto(inventory);
                await aplicarTonersQuarto();
                await aplicarDimmersQuarto();
            } else if (!abortTask && areaOffset.active) {
                await aplicarTonersQuarto();
            }

            if (!abortTask) {
                await carregarInventarioCompleto();
                const rel = gerarESalvarLogFalhas(bloqueadosDefinitivos, inventory, true);
                showProgress(100, 100);

                if (rel.resumo.totalPendencias === 0 && rel.resumo.errosCaptura === 0) {
                    updateUIStatus('🎉 Verificação finalizada: 100% corrigido e completo!');
                } else {
                    const c = rel.resumo.detalheContagem;
                    updateUIStatus(
                        `📋 Faltam ${rel.resumo.totalPendencias} ` +
                        `(Loja:${c.fora_da_loja} Est:${c.sem_estoque_inventario} Bloq:${c.bloqueado_servidor} Z:${c.altura_ou_dir_errada} Cor:${c.cor_estado_errado}) — Log copiado!`
                    );
                }
            }
        } finally {
            if (toolAtivo) await desativarTool();
            if (upAtivo) await desativarAlturaUp();
            rodando = false;
            refreshOverview();
        }
    }

    async function executarRetry3Camadas(lista, usarTool, copiarEstados, delayPlace) {
        const camada2SoAltura = [];
        const camada3Livre = [];
        const falhasFinais = [];

        lista.sort((a, b) => {
            const ra = a.isWall ? 999 : calcularAlturaRelativaMobi(a.mobi);
            const rb = b.isWall ? 999 : calcularAlturaRelativaMobi(b.mobi);
            return ra - rb;
        });

        for (let i = 0; i < lista.length; i++) {
            if (abortTask) break;
            const entry = lista[i];
            const { mobi, itemId, cmd, isWall } = entry;
            showProgress(i + 1, lista.length);
            updateUIStatus(`🔁 Retry 1/3 [${i + 1}/${lista.length}] (${mobi.x ?? 'parede'},${mobi.y ?? ''}) Z:${roundZ2(mobi.z || 0)}`);

            if (usarTool && !isWall) {
                await prepararAlturaParaMobi(mobi, true, copiarEstados, false, false);
            } else {
                if (toolAtivo) await desativarTool();
                if (upAtivo) await desativarAlturaUp();
            }

            let res = await colocarComConfirmacao(itemId, cmd, 1100);
            if (!res.ok && !res.refused && isWall && !abortTask) {
                res = await colocarComConfirmacao(itemId, cmd.trim(), 1100);
            }
            if (!res.ok) {
                if (usarTool && !isWall) camada2SoAltura.push(entry);
                else falhasFinais.push(entry);
            }
            await sleep(Math.max(80, delayPlace));
        }

        if (camada2SoAltura.length > 0 && !abortTask) {
            for (let i = 0; i < camada2SoAltura.length; i++) {
                if (abortTask) break;
                const entry = camada2SoAltura[i];
                updateUIStatus(`🔁 Retry 2/3 (só Z) [${i + 1}/${camada2SoAltura.length}] (${entry.mobi.x},${entry.mobi.y})`);
                await prepararAlturaParaMobi(entry.mobi, true, false, true, true);
                const res = await colocarComConfirmacao(entry.itemId, entry.cmd, 1100);
                if (!res.ok) camada3Livre.push(entry);
                await sleep(Math.max(90, delayPlace));
            }
        }

        if (camada3Livre.length > 0 && !abortTask) {
            if (toolAtivo) await desativarTool();
            if (upAtivo) await desativarAlturaUp();
            for (let i = 0; i < camada3Livre.length; i++) {
                if (abortTask) break;
                const entry = camada3Livre[i];
                updateUIStatus(`🔁 Retry 3/3 (livre) [${i + 1}/${camada3Livre.length}] (${entry.mobi.x},${entry.mobi.y})`);
                const res = await colocarComConfirmacao(entry.itemId, entry.cmd, 1100);
                if (!res.ok) falhasFinais.push(entry);
                await sleep(Math.max(100, delayPlace));
            }
        }

        return falhasFinais;
    }

    async function corrigirAlturasECoresPosBuild(usarTool, copiarEstados, delayPlace) {
        const diff = auditarDiferencasQuarto();

        if (usarTool && diff.erradosPosAltura.length > 0 && !abortTask) {
            diff.erradosPosAltura.sort((a, b) => calcularAlturaRelativaMobi(a.mobi) - calcularAlturaRelativaMobi(b.mobi));
            updateUIStatus(`🔧 Corrigindo altura/rotação de ${diff.erradosPosAltura.length} mobis...`);

            for (let i = 0; i < diff.erradosPosAltura.length; i++) {
                if (abortTask) break;
                const { itemId, mobi, zAlvo } = diff.erradosPosAltura[i];
                const relZ = calcularAlturaRelativaMobi(mobi);
                if (relZ < 0 && upNegativoBloqueado && toolNegativoRejeitado) continue;

                showProgress(i + 1, diff.erradosPosAltura.length);
                updateUIStatus(
                    `🔧 Ajustando Z=${zAlvo} [${i + 1}/${diff.erradosPosAltura.length}] (${mobi.x},${mobi.y})`
                );

                const prep = await prepararAlturaParaMobi(mobi, true, copiarEstados, relZ >= 0, false);
                if (!prep.ok) continue;

                const moveRes = await moverComConfirmacao(itemId, mobi.x, mobi.y, mobi.dir, 950);
                const okMove = moveRes.ok && Math.abs(roundZ2(moveRes.z) - zAlvo) <= 0.02 && moveRes.dir === mobi.dir;

                if (!okMove && !abortTask) {
                    const pickupOk = await recolherComConfirmacao(itemId, false, 850);
                    if (pickupOk) {
                        await sleep(120);
                        if (prep.modo === 'tool') await aplicarToolSeMudou(prep.cfg, true);
                        const cmd = `${itemId} ${mobi.x} ${mobi.y} ${mobi.dir}`;
                        await colocarComConfirmacao(itemId, cmd, 1100);
                    }
                }
                await sleep(Math.max(100, delayPlace));
            }
        }

        if (toolAtivo) await desativarTool();
        if (upAtivo) await desativarAlturaUp();

        if (copiarEstados && !abortTask) {
            const diffEstados = auditarDiferencasQuarto().erradosEstado;
            if (diffEstados.length > 0) {
                updateUIStatus(`🎨 Ajustando ${diffEstados.length} cores/estados restantes...`);
                await aplicarFilaEstados(diffEstados, delayPlace);
            }
        }
    }

    async function recolocarSoParedes() {
        if (rodando) return alert('Já existe uma ação em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');
        if (roomData.wallFurni.length === 0) return alert('O quarto copiado não tem mobis de parede!');

        const floorIgual = normalizarFloor(liveRoom.floorplan) === normalizarFloor(roomData.floorplan);
        const hDiferente = roomData.wallHeight !== liveRoom.wallHeight;

        if (!floorIgual || hDiferente) {
            const avisos = [];
            if (!floorIgual) avisos.push('• Clique em "⚡ Aplicar Floor Orig" antes.');
            if (hDiferente) avisos.push(`• Altura de parede divergente (atual: ${liveRoom.wallHeight}, original: ${roomData.wallHeight}).`);
            if (!confirm('⚠️ Para as paredes encaixarem 100%:\n\n' + avisos.join('\n') + '\n\nRecolocar mesmo assim?')) return;
        }

        rodando = true;
        abortTask = false;
        waitersPickup.clear();
        waitersPlace.clear();
        waitersState.clear();
        pendingPlaceQueue.length = 0;

        const delayPlace = parseInt(document.getElementById('sel-speed')?.value || '120', 10);
        const copiarEstados = document.getElementById('chk-copy-state')?.checked !== false;

        try {
            if (toolAtivo) await desativarTool();
            if (upAtivo) await desativarAlturaUp();

            const atuais = [...liveRoom.wallFurni];
            if (atuais.length > 0) {
                updateUIStatus(`🖼️ Recolhendo ${atuais.length} mobis de parede...`);
                for (let i = 0; i < atuais.length; i++) {
                    if (abortTask) break;
                    showProgress(i + 1, atuais.length);
                    await recolherComConfirmacao(atuais[i].id, true, 650);
                    await sleep(80);
                }
                await sleep(350);
            }

            if (abortTask) return updateUIStatus('🛑 Interrompido.');

            updateUIStatus('Lendo inventário para recolocar paredes...');
            await carregarInventarioCompleto();

            const { pegarItemDoEstoque } = construirIndiceEstoque(inventory);

            let okCount = 0;
            for (let i = 0; i < roomData.wallFurni.length; i++) {
                if (abortTask) break;
                const mobi = roomData.wallFurni[i];
                showProgress(i + 1, roomData.wallFurni.length);
                updateUIStatus(`🖼️ Recolocando parede [${i + 1}/${roomData.wallFurni.length}]`);

                const itemId = pegarItemDoEstoque(mobi);
                if (!itemId) continue;

                let res = await colocarComConfirmacao(itemId, `${itemId} ${mobi.location.trim()} `, 1100);
                if (!res.ok && !res.refused && !abortTask) {
                    res = await colocarComConfirmacao(itemId, `${itemId} ${mobi.location.trim()}`, 1100);
                }
                if (res.ok) okCount++;
                await sleep(delayPlace);
            }

            if (copiarEstados && !abortTask) {
                const diffEst = auditarDiferencasQuarto().erradosEstado.filter(e => e.isWall);
                if (diffEst.length > 0) await aplicarFilaEstados(diffEst, delayPlace);
            }

            if (!abortTask) {
                showProgress(100, 100);
                updateUIStatus(`🖼️ Paredes recolocadas: ${okCount}/${roomData.wallFurni.length} OK!`);
            }
        } finally {
            rodando = false;
            refreshOverview();
        }
    }

    async function aplicarSoCoresNoQuartoAtual() {
        if (rodando) return alert('Já existe uma ação em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');
        if (roomData.floorFurni.length === 0 && roomData.wallFurni.length === 0) {
            return alert('Copie o quarto original primeiro para saber quais cores aplicar!');
        }

        rodando = true;
        abortTask = false;
        waitersState.clear();
        const delayPlace = parseInt(document.getElementById('sel-speed')?.value || '120', 10);

        try {
            const fila = auditarDiferencasQuarto().erradosEstado;
            if (fila.length === 0) return updateUIStatus('🎨 Todos os mobis já estão na cor/estado certo!');
            updateUIStatus(`🎨 Ajustando ${fila.length} mobis...`);
            const { estadosOk } = await aplicarFilaEstados(fila, delayPlace);
            if (!abortTask) {
                showProgress(100, 100);
                updateUIStatus(`🎨 Concluído! ${estadosOk}/${fila.length} cores/estados aplicados.`);
            }
        } finally {
            rodando = false;
        }
    }

    // ==========================================
    // MODO DEBUG (10s)
    // ==========================================
    function finalizarDebugGravacao() {
        clearInterval(debugCountdownTimer);
        debugCountdownTimer = null;
        debugRecAtivo = false;

        const btn = document.getElementById('btn-debug-headers');
        if (btn) {
            btn.textContent = '🕵️ Debug';
            btn.style.background = '#2b2d31';
            btn.style.borderColor = '#444';
        }

        const total = debugPackets.length;
        window.__clonerDebugLast = debugPackets;
        copiarTextoParaClipboard(JSON.stringify(debugPackets, null, 2), () => {
            updateUIStatus(`🕵️ ${total} pacotes capturados! JSON copiado.`);
        });
    }

    function toggleDebugGravacao() {
        const btn = document.getElementById('btn-debug-headers');
        if (debugRecAtivo) return finalizarDebugGravacao();
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');

        debugPackets = [];
        debugRecStartTs = Date.now();
        debugRecAtivo = true;

        let segRestantes = 10;
        if (btn) {
            btn.textContent = `⏹️ ${segRestantes}s`;
            btn.style.background = '#7c2d12';
            btn.style.borderColor = '#f97316';
        }
        updateUIStatus('🕵️ Gravando 10s... Faça a ação no jogo agora!');

        debugCountdownTimer = setInterval(() => {
            if (--segRestantes <= 0) finalizarDebugGravacao();
            else if (btn) btn.textContent = `⏹️ ${segRestantes}s (${debugPackets.length})`;
        }, 1000);
    }

    // ==========================================
    // 16B. PINTURA (FLOOR/WALLPAPER/LANDSCAPE), TONERS & DIMMERS
    // ==========================================
    async function aplicarPinturaQuarto(invList) {
        if (!roomData.paint || !invList?.length) return;
        for (const [kind, val] of Object.entries(roomData.paint)) {
            if (abortTask || !val || liveRoom.paint?.[kind] === val) continue;
            const sprites = wallClassToSpriteMap.get(kind.toLowerCase());
            const item = invList.find(it =>
                it.type === 'I' &&
                String(it.state ?? '') === String(val) &&
                (!sprites || sprites.has(it.spriteId))
            );
            if (item && HEADERS.OUT_ITEM_PAINT) {
                updateUIStatus(`🎨 Aplicando ${kind} (${val})...`);
                enviarWS(new PacketWriter(HEADERS.OUT_ITEM_PAINT).int(item.itemId).build());
                await sleep(160);
            }
        }
    }

    async function aplicarTonersQuarto() {
        if (!HEADERS.OUT_ROOM_TONER_APPLY) return;
        const toners = roomData.floorFurni.filter(m => m.dataType === 5 && Array.isArray(m.stuffData) && m.stuffData.length >= 4);
        for (const rawOrig of toners) {
            if (abortTask) break;
            const orig = aplicarOffsetAoMobi(rawOrig);
            const match = liveRoom.floorFurni.find(m => m.key === orig.key && m.x === orig.x && m.y === orig.y);
            if (!match) continue;
            const [, h = 0, s = 0, l = 0] = orig.stuffData;
            const cur = Array.isArray(match.stuffData) ? match.stuffData : [];
            if (cur[1] !== h || cur[2] !== s || cur[3] !== l) {
                enviarWS(new PacketWriter(HEADERS.OUT_ROOM_TONER_APPLY).int(match.id).int(h).int(s).int(l).build());
                await sleep(120);
            }
        }
    }

    async function aplicarDimmersQuarto() {
        if (!HEADERS.OUT_ITEM_DIMMER_SAVE) return;
        for (const orig of roomData.wallFurni) {
            if (abortTask) break;
            const raw = String(orig.stuffData || '');
            const parts = raw.split(',');
            if (parts.length < 4 || !/^#[0-9a-f]{6}$/i.test(parts[3] || '')) continue;
            const match = liveRoom.wallFurni.find(m => m.key === orig.key && m.location.trim() === orig.location.trim());
            if (!match || String(match.stuffData || '') === raw) continue;

            const isOn = parts[0] !== '1';
            const preset = parseInt(parts[1], 10) || 1;
            const effect = parseInt(parts[2], 10) || 1;
            const color = parts[3];
            const brightness = parseInt(parts[4], 10) || 255;

            enviarWS(
                new PacketWriter(HEADERS.OUT_ITEM_DIMMER_SAVE)
                    .int(preset).int(effect).str(color).int(brightness).bool(true).build()
            );
            await sleep(140);
            if (!isOn && HEADERS.OUT_ITEM_DIMMER_TOGGLE) {
                enviarWS(createPacket(HEADERS.OUT_ITEM_DIMMER_TOGGLE, null));
                await sleep(140);
            }
        }
    }

    // ==========================================
    // 16C. GERADOR DE PIXEL ART PRO (CHÃO / EM PÉ / OS DOIS!)
    // ==========================================
    async function sincronizarPaletaColoridaLoja(statusEl) {
        if (statusEl) statusEl.textContent = '⏳ Lendo furnidata & external_texts (HEX)...';
        await descobrirECarregarFurniData(true);

        if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
            if (statusEl) statusEl.textContent = '⏳ Indexando páginas de Blocos Coloridos da loja...';
            await pedirIndiceCatalogo();
            const rxColor = /bloco|colorid|prisma|parede|pixel|cube|construtor|mini\s*bloco|grama|areia|terra|madeira|pedra|lava|tijolo|m[aá]rmore|l[aã]|florid|[aá]gua|planta|tapete|arenoso|arbusto|pufe|telhad|bal[aã]o|ma[cç][aã]s/i;
            const rxBan = /raro|rare|vip|diamant|duck|ltd|pack|emblema|\bhc\b|clube|assinatura/i;
            const paginas = catalogIndexPages
                .filter(p => {
                    if (p.pageId <= 0 || paginasAbertasSessao.has(p.pageId)) return false;
                    const txt = `${p.pageName || ''} ${p.localization || ''}`;
                    return rxColor.test(txt) && !rxBan.test(txt);
                })
                .map(p => p.pageId);
            if (paginas.length > 0) {
                await abrirPaginasEmLote(paginas, 6, 1500);
            }
        }
        return furniHexMap.size;
    }

    function amostrarCorIconeMobi(url) {
        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            let settled = false;
            const done = (val) => { if (!settled) { settled = true; resolve(val); } };
            const timer = setTimeout(() => done(null), 2600);
            img.onload = () => {
                clearTimeout(timer);
                try {
                    const c = document.createElement('canvas');
                    c.width = 32; c.height = 32;
                    const ctx = c.getContext('2d');
                    ctx.clearRect(0, 0, 32, 32);
                    ctx.drawImage(img, 0, 0, 32, 32);
                    const px = ctx.getImageData(0, 0, 32, 32).data;
                    let rAll = 0, gAll = 0, bAll = 0, nAll = 0;
                    let rLit = 0, gLit = 0, bLit = 0, nLit = 0;
                    for (let i = 0; i < px.length; i += 4) {
                        if (px[i + 3] < 160) continue;
                        const r = px[i], g = px[i + 1], b = px[i + 2];
                        rAll += r; gAll += g; bAll += b; nAll++;
                        if (r + g + b > 75) {
                            rLit += r; gLit += g; bLit += b; nLit++;
                        }
                    }
                    if (nAll === 0) return done(null);
                    const useLit = nLit >= Math.max(4, nAll * 0.28);
                    const rr = Math.round((useLit ? rLit / nLit : rAll / nAll));
                    const gg = Math.round((useLit ? gLit / nLit : gAll / nAll));
                    const bb = Math.round((useLit ? bLit / nLit : bAll / nAll));
                    const hex = '#' + [rr, gg, bb].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
                    done({ r: rr, g: gg, b: bb, hex, img });
                } catch {
                    done(null);
                }
            };
            img.onerror = () => { clearTimeout(timer); done(null); };
            img.src = url;
        });
    }

    async function escanearMobisTexturizadosDaLoja(statusEl) {
        if (statusEl) statusEl.textContent = '🌿 Sincronizando loja (filtrando só moedas)...';
        await descobrirECarregarFurniData(false);

        if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
            await sincronizarPaletaColoridaLoja(statusEl);
        }

        // Mantém SOMENTE cubos inteiros 1x1x1 Construtores ou os 8 mobis orgânicos 1x1 da escultura Blond (100% só moedas!)
        const temCatalogoMapeado = Object.keys(spriteCatalogCache).length > 0;
        for (const [sid, it] of texturedMobiMap) {
            if (!isAllowedSculptClass(it.classname) || !ehMobiSoMoedas(sid, !temCatalogoMapeado)) {
                texturedMobiMap.delete(sid);
            }
        }

        const rxBanName = /raro|rare|diamant|vip|ltd/i;
        furniDimsMap.forEach((info, sid) => {
            if (texturedMobiMap.size >= 120) return;
            if (!info || info.xdim > 1 || info.ydim > 1 || !info.classname) return;
            if (texturedMobiMap.has(sid)) return;
            if (rxBanName.test(info.classname) || rxBanName.test(info.name || '')) return;
            if (!isAllowedSculptClass(info.classname)) return;
            if (!ehMobiSoMoedas(sid, !temCatalogoMapeado)) return;

            texturedMobiMap.set(sid, {
                spriteId: sid,
                name: info.name || info.classname,
                classname: info.classname,
                hex: '#7A7A7A',
                r: 122, g: 122, b: 122,
                xdim: 1, ydim: 1,
                family: 'Mobis Texturizados',
                category: 'Cubos 1x1x1',
                iconUrl: montarIconUrlMobi(info.classname),
                isTextured: true,
                sampled: false
            });
        });

        const items = [...texturedMobiMap.values()];
        let ok = 0;
        const BATCH = 12;
        for (let i = 0; i < items.length; i += BATCH) {
            const slice = items.slice(i, i + BATCH);
            if (statusEl) {
                statusEl.textContent = `🌿 Medindo ícones só moedas [${Math.min(i + BATCH, items.length)}/${items.length}] (${ok} OK)...`;
            }
            const results = await Promise.all(slice.map(it => amostrarCorIconeMobi(it.iconUrl)));
            results.forEach((res, idx) => {
                if (!res) return;
                const it = slice[idx];
                it.r = res.r; it.g = res.g; it.b = res.b; it.hex = res.hex;
                it.sampled = true;
                it.iconImg = res.img;
                delete it.okL;
                delete it.labL;
                ok++;
            });
        }

        if (statusEl) {
            statusEl.innerHTML = `✅ <b>${texturedMobiMap.size} mobis texturizados (100% Só Moedas · 0 diamantes)</b> · ${ok} ícones medidos!`;
        }
        return texturedMobiMap.size;
    }

    function srgbToLin(c) {
        c /= 255;
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    function linToSrgb(c) {
        const cl = Math.max(0, Math.min(1, c));
        const v = cl <= 0.0031308 ? 12.92 * cl : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055;
        return Math.max(0, Math.min(255, Math.round(v * 255)));
    }

    function rgbToOklab(r, g, b) {
        const rl = srgbToLin(r), gl = srgbToLin(g), bl = srgbToLin(b);
        const l = Math.cbrt(0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl);
        const m = Math.cbrt(0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl);
        const s = Math.cbrt(0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl);
        return [
            0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
        ];
    }

    function ensureOklab(item) {
        if (item.okL === undefined) {
            const lab = rgbToOklab(item.r, item.g, item.b);
            item.okL = lab[0];
            item.okA = lab[1];
            item.okB = lab[2];
            item.okC = Math.hypot(lab[1], lab[2]);
            item.linR = srgbToLin(item.r);
            item.linG = srgbToLin(item.g);
            item.linB = srgbToLin(item.b);
        }
    }

    function rgbToLab(r, g, b) {
        const lr = srgbToLin(r), lg = srgbToLin(g), lb = srgbToLin(b);
        const X = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
        const Y = (0.2126729 * lr + 0.7151522 * lg + 0.0721750 * lb) / 1.00000;
        const Z = (0.0193339 * lr + 0.1191920 * lg + 0.9503041 * lb) / 1.08883;
        const f = (t) => (t > 0.008856451679) ? Math.cbrt(t) : (7.787037037 * t + 16 / 116);
        const fx = f(X), fy = f(Y), fz = f(Z);
        return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
    }

    function ensureLab(c) {
        if (c.labL !== undefined) return;
        const lab = rgbToLab(c.r, c.g, c.b);
        c.labL = lab[0];
        c.labA = lab[1];
        c.labB = lab[2];
        c.labC = Math.hypot(lab[1], lab[2]);
        c.linR = srgbToLin(c.r);
        c.linG = srgbToLin(c.g);
        c.linB = srgbToLin(c.b);
    }

    function ciede2000(L1, a1, b1, L2, a2, b2) {
        const C1 = Math.hypot(a1, b1);
        const C2 = Math.hypot(a2, b2);
        const Cbar = 0.5 * (C1 + C2);
        const Cbar7 = Math.pow(Cbar, 7);
        const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + 6103515625)));
        const a1p = (1 + G) * a1;
        const a2p = (1 + G) * a2;
        const C1p = Math.hypot(a1p, b1);
        const C2p = Math.hypot(a2p, b2);
        const rad2deg = 180 / Math.PI;
        const deg2rad = Math.PI / 180;
        let h1p = (C1p === 0) ? 0 : Math.atan2(b1, a1p) * rad2deg;
        if (h1p < 0) h1p += 360;
        let h2p = (C2p === 0) ? 0 : Math.atan2(b2, a2p) * rad2deg;
        if (h2p < 0) h2p += 360;
        const dLp = L2 - L1;
        const dCp = C2p - C1p;
        let dhp = 0;
        if (C1p * C2p !== 0) {
            const dh = h2p - h1p;
            if (Math.abs(dh) <= 180) dhp = dh;
            else if (dh > 180) dhp = dh - 360;
            else dhp = dh + 360;
        }
        const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * 0.5) * deg2rad);
        const Lbarp = 0.5 * (L1 + L2);
        const Cbarp = 0.5 * (C1p + C2p);
        let hbarp = h1p + h2p;
        if (C1p * C2p !== 0) {
            if (Math.abs(h1p - h2p) <= 180) hbarp = 0.5 * (h1p + h2p);
            else if (h1p + h2p < 360) hbarp = 0.5 * (h1p + h2p + 360);
            else hbarp = 0.5 * (h1p + h2p - 360);
        }
        const T = 1
            - 0.17 * Math.cos((hbarp - 30) * deg2rad)
            + 0.24 * Math.cos((2 * hbarp) * deg2rad)
            + 0.32 * Math.cos((3 * hbarp + 6) * deg2rad)
            - 0.20 * Math.cos((4 * hbarp - 63) * deg2rad);
        const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
        const Cbarp7 = Math.pow(Cbarp, 7);
        const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + 6103515625));
        const L50 = Lbarp - 50;
        const L50sq = L50 * L50;
        const SL = 1 + (0.015 * L50sq) / Math.sqrt(20 + L50sq);
        const SC = 1 + 0.045 * Cbarp;
        const SH = 1 + 0.015 * Cbarp * T;
        const RT = -Math.sin(2 * dTheta * deg2rad) * RC;
        const tL = dLp / SL;
        const tC = dCp / SC;
        const tH = dHp / SH;
        return Math.sqrt(tL * tL + tC * tC + tH * tH + RT * tC * tH);
    }

    const BAYER4 = [
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5]
    ];

    function encontrarCorMaisProximaHex(r, g, b, paletteArr, opts = null) {
        const lab = rgbToLab(r, g, b);
        const L = lab[0], A = lab[1], B = lab[2];
        const C1 = Math.hypot(A, B);
        const preferTex = Boolean(opts && opts.preferTextured);
        const organicMix = Boolean(opts && opts.organicMix);

        let best = paletteArr[0], bestDist = Infinity, bestRawDe = 0;
        let second = null, secondDist = Infinity;
        let third = null, thirdDist = Infinity;

        for (let i = 0; i < paletteArr.length; i++) {
            const c = paletteArr[i];
            ensureLab(c);
            const rawDe = ciede2000(L, A, B, c.labL, c.labA, c.labB);
            let d = rawDe;
            // Guarda contra desvio de cinzas neutros para blocos coloridos
            if (C1 < 2.2 && c.labC > 6.0) {
                d += (c.labC - C1) * 1.4;
            }
            if (preferTex && organicMix && c.isTextured) d *= 0.94;

            if (d < bestDist) {
                third = second; thirdDist = secondDist;
                second = best; secondDist = bestDist;
                best = c; bestDist = d; bestRawDe = rawDe;
            } else if (d < secondDist) {
                third = second; thirdDist = secondDist;
                second = c; secondDist = d;
            } else if (d < thirdDist) {
                third = c; thirdDist = d;
            }
        }

        if (opts && opts.deltaOut) {
            opts.deltaOut.sum += bestRawDe;
            opts.deltaOut.cnt += 1;
        }

        if (organicMix && paletteArr.length > 1) {
            const cands = [best];
            const lim = bestDist * 1.06 + 0.4;
            const allowCand = (cand) => !(C1 < 2.4 && cand.labC > 6.5);
            if (second && secondDist <= lim && allowCand(second)) cands.push(second);
            if (third && thirdDist <= lim && allowCand(third)) cands.push(third);
            if (cands.length > 1) {
                const hx = ((opts.x || 0) * 73856093) ^ ((opts.y || 0) * 19349663);
                const pick = (hx >>> 0) % cands.length;
                return cands[pick];
            }
        }
        return best;
    }

    async function abrirGeradorPixelArt() {
        const existing = document.getElementById('cloner-pixel-modal');
        if (existing) existing.remove();

        await descobrirECarregarFurniData(furniHexMap.size === 0);

        const modal = document.createElement('div');
        modal.id = 'cloner-pixel-modal';
        modal.style.cssText = `
            position: fixed; inset: 0; background: rgba(0, 0, 0, 0.78); backdrop-filter: blur(5px);
            display: flex; align-items: center; justify-content: center; z-index: 2147483647;
            font-family: 'Segoe UI', Tahoma, sans-serif; color: #fff; user-select: none;
        `;

        const box = document.createElement('div');
        box.style.cssText = `
            background: #13161e; border: 2px solid #ec4899; border-radius: 13px; padding: 14px;
            box-shadow: 0 18px 50px rgba(0,0,0,0.9); width: 820px; max-width: 97vw; max-height: 92vh; overflow-y: auto;
        `;

        box.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #272b36;padding-bottom:8px;margin-bottom:10px;">
                <b style="color:#f472b6;font-size:14px;">🎨 Gerador de Pixel Art PRO (Chão · Em Pé · Os Dois)</b>
                <span id="px-close" style="cursor:pointer;color:#94a3b8;font-size:16px;padding:0 6px;">✕</span>
            </div>

            <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap;">
                <label style="flex:1;min-width:190px;background:#1e222d;border:1px dashed #ec4899;border-radius:8px;padding:8px 10px;cursor:pointer;text-align:center;font-size:11.5px;color:#fbcfe8;">
                    📁 Escolher Imagem (.png / .jpg)
                    <input type="file" id="px-file" accept="image/*" style="display:none;">
                </label>
                <button id="px-sync-pal" style="padding:8px 11px;background:#7c3aed;color:#fff;font-weight:bold;border:none;border-radius:8px;cursor:pointer;font-size:11px;">
                    🔄 Atualizar Paleta da Loja (${furniHexMap.size})
                </button>
                <button id="px-scan-textured" title="Escaneia ícones reais de arbustos, pedras, madeira, areia, neve e flores na loja do Habblet" style="padding:8px 11px;background:#15803d;color:#fff;font-weight:bold;border:none;border-radius:8px;cursor:pointer;font-size:11px;">
                    🌿 Escanear Mobis (${texturedMobiMap.size})
                </button>
            </div>

            <div style="display:flex;gap:6px;margin-bottom:7px;flex-wrap:wrap;align-items:center;">
                <span style="font-size:10.5px;color:#94a3b8;">Presets:</span>
                <button id="px-pre-avatar" style="padding:5px 9px;background:#0284c7;color:#fff;font-weight:bold;border:none;border-radius:6px;cursor:pointer;font-size:10.5px;">👾 Avatar / Desenho</button>
                <button id="px-pre-photo" style="padding:5px 9px;background:#9333ea;color:#fff;font-weight:bold;border:none;border-radius:6px;cursor:pointer;font-size:10.5px;">📸 Foto Realista</button>
                <button id="px-pre-retro" style="padding:5px 9px;background:#d97706;color:#fff;font-weight:bold;border:none;border-radius:6px;cursor:pointer;font-size:10.5px;">🕹️ Retrô Pixel</button>
                <button id="px-pre-sculpt" style="padding:5px 9px;background:#4f46e5;color:#fff;font-weight:bold;border:none;border-radius:6px;cursor:pointer;font-size:10.5px;">💎 Escultura 3D</button>
                <button id="px-pre-blond" style="padding:5px 9px;background:#15803d;color:#fff;font-weight:bold;border:none;border-radius:6px;cursor:pointer;font-size:10.5px;">🌿 Estilo Blond 3D</button>
                <label style="margin-left:auto;display:flex;align-items:center;gap:4px;cursor:pointer;color:#fde047;font-size:11px;background:#1c1f29;padding:4px 8px;border-radius:6px;border:1px solid #854d0e;">
                    <input type="checkbox" id="px-only-coins" checked style="accent-color:#eab308;"> 🪙 Só Moedas
                </label>
                <label style="display:flex;align-items:center;gap:4px;cursor:pointer;color:#4ade80;font-size:11px;background:#1c1f29;padding:4px 8px;border-radius:6px;border:1px solid #3b3f4e;">
                    <input type="checkbox" id="px-org-mix" style="accent-color:#4ade80;"> 🌿 Mix Orgânico
                </label>
                <label style="display:flex;align-items:center;gap:4px;cursor:pointer;color:#facc15;font-size:11px;background:#1c1f29;padding:4px 8px;border-radius:6px;border:1px solid #3b3f4e;">
                    <input type="checkbox" id="px-iso-toggle" style="accent-color:#facc15;"> 🎲 Preview 3D
                </label>
            </div>

            <div style="display:flex;gap:6px;margin-bottom:7px;flex-wrap:wrap;align-items:center;background:#1a1e28;padding:6px 8px;border-radius:8px;border:1px solid #2b3140;">
                <span style="font-size:10.5px;color:#94a3b8;">Tamanho:</span>
                <button id="px-sz-p" style="padding:4px 8px;background:#262b38;color:#e2e8f0;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">🔹 Pequeno (20)</button>
                <button id="px-sz-m" style="padding:4px 8px;background:#262b38;color:#e2e8f0;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">🔸 Médio (34)</button>
                <button id="px-sz-g" style="padding:4px 8px;background:#262b38;color:#e2e8f0;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">🔶 Grande (48)</button>
                <button id="px-sz-xg" style="padding:4px 8px;background:#262b38;color:#e2e8f0;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">🔥 Gigante (62)</button>
                <button id="px-sz-fit" style="padding:4px 8px;background:#0f766e;color:#fff;font-weight:bold;border:1px solid #14b8a6;border-radius:5px;cursor:pointer;font-size:10.5px;">⚡ Caber no Quarto</button>
                <div style="margin-left:auto;display:flex;align-items:center;gap:6px;min-width:155px;flex:1;max-width:210px;">
                    <input id="px-size-slider" type="range" min="8" max="64" value="44" style="flex:1;accent-color:#10b981;cursor:pointer;">
                    <b id="px-size-slider-val" style="min-width:34px;text-align:right;font-size:10.5px;color:#4ade80;">44px</b>
                </div>
            </div>

            <div style="display:flex;gap:6px;margin-bottom:9px;flex-wrap:wrap;align-items:center;background:#1a1e28;padding:6px 8px;border-radius:8px;border:1px solid #2b3140;">
                <span style="font-size:10.5px;color:#94a3b8;">Girar / Lado:</span>
                <button id="px-rot-ccw" style="padding:4px 8px;background:#262b38;color:#e2e8f0;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">↺ -90°</button>
                <button id="px-rot-cw" style="padding:4px 8px;background:#262b38;color:#e2e8f0;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">↻ +90°</button>
                <button id="px-flip-h" style="padding:4px 8px;background:#262b38;color:#e2e8f0;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">⇄ Espelhar H</button>
                <button id="px-flip-v" style="padding:4px 8px;background:#262b38;color:#e2e8f0;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">⇅ Espelhar V</button>
                <button id="px-swap-axis" title="Alterna a parede de apoio no quarto (Eixo X ou Eixo Y)" style="padding:4px 8px;background:#1e3a5f;color:#bae6fd;font-weight:bold;border:1px solid #38bdf8;border-radius:5px;cursor:pointer;font-size:10.5px;">🧱 Parede: X</button>
                <button id="px-rot-reset" style="padding:4px 8px;background:#262b38;color:#94a3b8;font-weight:bold;border:1px solid #3b4254;border-radius:5px;cursor:pointer;font-size:10.5px;">🔄 0°</button>
                <b id="px-rot-badge" style="margin-left:auto;font-size:10.5px;color:#38bdf8;">0°</b>
            </div>

            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:9px;font-size:11px;">
                <div style="background:#1c1f29;padding:7px;border-radius:7px;">
                    <div style="color:#94a3b8;margin-bottom:4px;">Família de Blocos</div>
                    <select id="px-family" style="width:100%;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:4px;font-size:11px;"></select>
                </div>
                <div style="background:#1c1f29;padding:7px;border-radius:7px;">
                    <div style="color:#94a3b8;margin-bottom:4px;">Modo no Quarto</div>
                    <select id="px-mode" style="width:100%;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:4px;font-size:11px;">
                        <option value="both">🔥 Os Dois (Chão + Em Pé)</option>
                        <option value="stand">🧍 Em Pé (Painel Vertical Z)</option>
                        <option value="floor">🛏️ No Chão (Deitado X,Y)</option>
                        <option value="statue_3d">🗿 Estátua 3D Em Pé (Busto / Estilo Blond)</option>
                        <option value="relief_shell">💎 Escultura 3D Casca (No Chão)</option>
                        <option value="relief_float">🏔️ Escultura 3D (Relevo Flutuante)</option>
                        <option value="relief_solid">🧱 Escultura 3D Maciça (Empilhada)</option>
                    </select>
                </div>
                <div style="background:#1c1f29;padding:7px;border-radius:7px;">
                    <div style="color:#94a3b8;margin-bottom:4px;">Eixo Em Pé & Passo Z</div>
                    <div style="display:flex;gap:4px;">
                        <select id="px-axis" style="flex:1;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:4px;font-size:11px;">
                            <option value="x">Eixo X</option>
                            <option value="y">Eixo Y</option>
                        </select>
                        <input id="px-zstep" type="number" step="0.1" min="0.2" max="3" value="1.0" title="Altura de cada bloco em pé (Z)" style="width:48px;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:3px;font-size:11px;text-align:center;">
                    </div>
                </div>
            </div>

            <div style="display:grid;grid-template-columns:0.65fr 0.65fr 1fr 1.3fr 1.25fr;gap:6px;margin-bottom:9px;font-size:11px;">
                <div style="background:#1c1f29;padding:7px;border-radius:7px;">
                    <div style="color:#94a3b8;margin-bottom:3px;">Largura (px)</div>
                    <input id="px-w" type="number" min="4" max="64" value="44" style="width:100%;box-sizing:border-box;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:4px;">
                </div>
                <div style="background:#1c1f29;padding:7px;border-radius:7px;">
                    <div style="color:#94a3b8;margin-bottom:3px;">Altura (px)</div>
                    <input id="px-h" type="number" min="4" max="64" value="44" style="width:100%;box-sizing:border-box;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:4px;">
                </div>
                <div style="background:#1c1f29;padding:7px;border-radius:7px;">
                    <div style="color:#94a3b8;margin-bottom:3px;">Remover Fundo</div>
                    <select id="px-bg" style="width:100%;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:4px;font-size:10.5px;">
                        <option value="auto">🪄 Auto (Bordas)</option>
                        <option value="white">⬜ Branco (Bordas)</option>
                        <option value="black">⬛ Preto (Bordas)</option>
                        <option value="none">Não remover</option>
                    </select>
                </div>
                <div style="background:#1c1f29;padding:7px;border-radius:7px;">
                    <div style="color:#94a3b8;margin-bottom:3px;">Modo de Cor / Dither</div>
                    <select id="px-dither-mode" style="width:100%;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:4px;font-size:10.5px;">
                        <option value="none">🎨 Limpo (Desenho / Sprite)</option>
                        <option value="sierra">✨ Sierra Lite (Foto Limpa PRO)</option>
                        <option value="atkinson">💎 Atkinson (Foto Nítida)</option>
                        <option value="bayer4">🕹️ Bayer 4×4 (Retrô)</option>
                        <option value="fs">📸 Floyd-Steinberg (Foto Realista)</option>
                    </select>
                </div>
                <div style="background:#1c1f29;padding:7px;border-radius:7px;">
                    <div style="color:#94a3b8;margin-bottom:3px;">Redução</div>
                    <select id="px-scale-mode" style="width:100%;background:#2b2d31;color:#fff;border:1px solid #444;border-radius:5px;padding:4px;font-size:10.5px;margin-bottom:4px;">
                        <option value="dominant">🔥 Dominante + Contorno</option>
                        <option value="multistep">📸 Suave Multi-Passo</option>
                        <option value="crisp">🧱 Pixel Puro</option>
                    </select>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;font-size:9.5px;">
                        <label style="display:flex;align-items:center;gap:3px;cursor:pointer;color:#4ade80;"><input type="checkbox" id="px-autocrop" checked style="accent-color:#4ade80;"> ✂️ Recorte</label>
                        <label style="display:flex;align-items:center;gap:3px;cursor:pointer;color:#38bdf8;"><input type="checkbox" id="px-despeckle" checked style="accent-color:#38bdf8;"> 🧹 Limpar</label>
                        <label style="display:flex;align-items:center;gap:3px;cursor:pointer;color:#cbd5e1;"><input type="checkbox" id="px-aspect" checked style="accent-color:#38bdf8;"> Prop.</label>
                    </div>
                </div>
            </div>

            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:10px;font-size:10.5px;">
                <div style="background:#1c1f29;padding:6px 8px;border-radius:7px;">
                    <div style="display:flex;justify-content:space-between;color:#94a3b8;"><span>Contraste</span><b id="px-contrast-val" style="color:#e2e8f0;">+8%</b></div>
                    <input id="px-contrast" type="range" min="-40" max="60" value="8" style="width:100%;accent-color:#ec4899;">
                </div>
                <div style="background:#1c1f29;padding:6px 8px;border-radius:7px;">
                    <div style="display:flex;justify-content:space-between;color:#94a3b8;"><span>Saturação</span><b id="px-sat-val" style="color:#e2e8f0;">+10%</b></div>
                    <input id="px-sat" type="range" min="-40" max="60" value="10" style="width:100%;accent-color:#a855f7;">
                </div>
                <div style="background:#1c1f29;padding:6px 8px;border-radius:7px;">
                    <div style="display:flex;justify-content:space-between;color:#94a3b8;"><span>Nitidez</span><b id="px-sharp-val" style="color:#e2e8f0;">25%</b></div>
                    <input id="px-sharp" type="range" min="0" max="100" value="25" style="width:100%;accent-color:#38bdf8;">
                </div>
            </div>

            <div id="px-relief-row" style="display:none;gap:8px;align-items:center;background:#1b2030;padding:7px 9px;border-radius:8px;border:1px solid #6366f1;margin-bottom:9px;font-size:11px;flex-wrap:wrap;">
                <span style="color:#a5b4fc;font-weight:bold;">🏔️ Relevo 3D:</span>
                <select id="px-relief-type" style="background:#2b2d31;color:#fff;border:1px solid #4f46e5;border-radius:5px;padding:4px;font-size:10.5px;">
                    <option value="inflate">🎈 Inflar Volume (Cúpula 3D)</option>
                    <option value="volume">✨ Volume + Luz</option>
                    <option value="ai">🤖 IA Depth Anything (Profundidade Real)</option>
                    <option value="map">🗺️ Mapa de Profundidade (Enviar)</option>
                    <option value="light">☀️ Claro = Alto</option>
                    <option value="dark">🌑 Escuro = Alto</option>
                </select>
                <label id="px-depth-label" style="display:none;background:#312e81;color:#e0e7ff;border:1px dashed #818cf8;border-radius:5px;padding:4px 8px;cursor:pointer;font-size:10.5px;">
                    📂 Enviar mapa<input type="file" id="px-depth-file" accept="image/*" style="display:none;">
                </label>
                <label style="display:flex;align-items:center;gap:3px;color:#cbd5e1;cursor:pointer;"><input type="checkbox" id="px-relief-inv" style="accent-color:#818cf8;"> Inverter</label>
                <label style="display:flex;align-items:center;gap:3px;color:#fde68a;cursor:pointer;"><input type="checkbox" id="px-relief-light" checked style="accent-color:#facc15;"> 💡 Luz 3D</label>
                <label style="display:flex;align-items:center;gap:3px;color:#cbd5e1;cursor:pointer;"><input type="checkbox" id="px-relief-ao" checked style="accent-color:#818cf8;"> 🌑 Voxel AO</label>
                <label style="display:flex;align-items:center;gap:3px;color:#f9a8d4;cursor:pointer;"><input type="checkbox" id="px-relief-outline" checked style="accent-color:#ec4899;"> 🪨 Contorno</label>
                <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%;">
                    <div><div style="display:flex;justify-content:space-between;color:#94a3b8;"><span>Altura Máx Z</span><b id="px-relief-z-val" style="color:#c7d2fe;">4.0</b></div>
                        <input id="px-relief-z" type="range" min="0.5" max="20" step="0.5" value="4.0" style="width:100%;accent-color:#818cf8;"></div>
                    <div><div style="display:flex;justify-content:space-between;color:#94a3b8;"><span>Suavizar</span><b id="px-relief-smooth-val" style="color:#c7d2fe;">2</b></div>
                        <input id="px-relief-smooth" type="range" min="0" max="6" step="1" value="2" style="width:100%;accent-color:#818cf8;"></div>
                    <div><div style="display:flex;justify-content:space-between;color:#94a3b8;"><span>Detalhe</span><b id="px-relief-detail-val" style="color:#c7d2fe;">35%</b></div>
                        <input id="px-relief-detail" type="range" min="0" max="100" step="5" value="35" style="width:100%;accent-color:#818cf8;"></div>
                </div>
                <div id="px-relief-info" style="width:100%;color:#a5b4fc;font-size:10px;"></div>
            </div>

            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;background:#0b0d12;padding:10px;border-radius:8px;border:1px solid #272b36;margin-bottom:8px;">
                <div style="text-align:center;">
                    <div style="font-size:10px;color:#94a3b8;margin-bottom:4px;">Original</div>
                    <canvas id="px-prev-orig" width="180" height="180" style="background:#141720;border-radius:6px;image-rendering:pixelated;"></canvas>
                </div>
                <div style="text-align:center;">
                    <div style="font-size:10px;color:#f472b6;margin-bottom:4px;">Preview Paleta Habblet</div>
                    <canvas id="px-prev-out" width="190" height="190" style="background:#141720;border-radius:6px;image-rendering:pixelated;"></canvas>
                </div>
                <div style="text-align:center;">
                    <div style="font-size:10px;color:#4ade80;margin-bottom:4px;">🗺️ No Quarto (Arraste p/ Posicionar)</div>
                    <canvas id="px-room-canvas" width="280" height="220" style="background:#0e1118;border-radius:6px;border:1px solid #263042;cursor:grab;image-rendering:pixelated;"></canvas>
                    <div id="px-room-fit" style="font-size:10px;color:#94a3b8;margin-top:4px;max-width:280px;line-height:1.35;"></div>
                </div>
            </div>

            <div id="px-status" style="background:#1d212b;padding:7px 10px;border-radius:7px;font-size:11px;text-align:center;color:#e2e8f0;margin-bottom:9px;">
                Suba uma imagem para gerar a Pixel Art!
            </div>

            <div style="display:flex;gap:8px;">
                <button id="px-apply" disabled style="flex:1.6;padding:9px;background:#10b981;color:#fff;font-weight:bold;border:none;border-radius:7px;cursor:pointer;font-size:12px;opacity:0.5;">
                    ${liveRoom.floorplan ? '✅ Carregar no Cloner (Posição do Mapa)' : '✅ Carregar no Cloner & Escolher Área'}
                </button>
                <button id="px-floor-mobis" title="Recorta o floor do quarto colocando 'x' em todos os espaços vazios (mantém só onde tem mobi / Pixel Art)" style="flex:1;padding:9px;background:#0284c7;color:#fff;font-weight:bold;border:none;border-radius:7px;cursor:pointer;font-size:11.5px;">
                    ✂️ Floor Só dos Mobis
                </button>
            </div>
        `;

        modal.appendChild(box);
        document.body.appendChild(modal);

        const famSel = document.getElementById('px-family');
        const modeSel = document.getElementById('px-mode');
        const axisSel = document.getElementById('px-axis');
        const zStepIn = document.getElementById('px-zstep');
        const wIn = document.getElementById('px-w');
        const hIn = document.getElementById('px-h');
        const bgSel = document.getElementById('px-bg');
        const autoCropChk = document.getElementById('px-autocrop');
        const ditherModeSel = document.getElementById('px-dither-mode');
        const scaleModeSel = document.getElementById('px-scale-mode');
        const despeckleChk = document.getElementById('px-despeckle');
        const isoToggleChk = document.getElementById('px-iso-toggle');
        const aspectChk = document.getElementById('px-aspect');
        const contrastIn = document.getElementById('px-contrast');
        const satIn = document.getElementById('px-sat');
        const sharpIn = document.getElementById('px-sharp');
        const contrastValEl = document.getElementById('px-contrast-val');
        const satValEl = document.getElementById('px-sat-val');
        const sharpValEl = document.getElementById('px-sharp-val');
        const preAvatarBtn = document.getElementById('px-pre-avatar');
        const prePhotoBtn = document.getElementById('px-pre-photo');
        const preRetroBtn = document.getElementById('px-pre-retro');
        const preSculptBtn = document.getElementById('px-pre-sculpt');
        const preBlondBtn = document.getElementById('px-pre-blond');
        const orgMixChk = document.getElementById('px-org-mix');
        const onlyCoinsChk = document.getElementById('px-only-coins');
        const scanTexturedBtn = document.getElementById('px-scan-textured');
        const szPBtn = document.getElementById('px-sz-p');
        const szMBtn = document.getElementById('px-sz-m');
        const szGBtn = document.getElementById('px-sz-g');
        const szXGBtn = document.getElementById('px-sz-xg');
        const szFitBtn = document.getElementById('px-sz-fit');
        const sizeSlider = document.getElementById('px-size-slider');
        const sizeSliderVal = document.getElementById('px-size-slider-val');
        const rotCcwBtn = document.getElementById('px-rot-ccw');
        const rotCwBtn = document.getElementById('px-rot-cw');
        const flipHBtn = document.getElementById('px-flip-h');
        const flipVBtn = document.getElementById('px-flip-v');
        const swapAxisBtn = document.getElementById('px-swap-axis');
        const rotResetBtn = document.getElementById('px-rot-reset');
        const rotBadgeEl = document.getElementById('px-rot-badge');
        const syncBtn = document.getElementById('px-sync-pal');
        const fileIn = document.getElementById('px-file');
        const prevOrig = document.getElementById('px-prev-orig');
        const prevOut = document.getElementById('px-prev-out');
        const roomCanvas = document.getElementById('px-room-canvas');
        const roomFitEl = document.getElementById('px-room-fit');
        const statusEl = document.getElementById('px-status');
        const applyBtn = document.getElementById('px-apply');
        const floorMobisBtn = document.getElementById('px-floor-mobis');
        const reliefRow = document.getElementById('px-relief-row');
        const reliefTypeSel = document.getElementById('px-relief-type');
        const reliefZIn = document.getElementById('px-relief-z');
        const reliefZValEl = document.getElementById('px-relief-z-val');
        const reliefSmoothIn = document.getElementById('px-relief-smooth');
        const reliefSmoothValEl = document.getElementById('px-relief-smooth-val');
        const reliefDetailIn = document.getElementById('px-relief-detail');
        const reliefDetailValEl = document.getElementById('px-relief-detail-val');
        const reliefInvChk = document.getElementById('px-relief-inv');
        const reliefLightChk = document.getElementById('px-relief-light');
        const reliefAoChk = document.getElementById('px-relief-ao');
        const reliefOutlineChk = document.getElementById('px-relief-outline');
        const reliefInfoEl = document.getElementById('px-relief-info');
        const depthLabel = document.getElementById('px-depth-label');
        const depthFileIn = document.getElementById('px-depth-file');
        let depthMapImg = null;
        const depthAiCache = new Map();
        let depthAiPending = null;
        const isReliefModeVal = (m) => m === 'relief_float' || m === 'relief_shell' || m === 'relief_solid' || m === 'statue_3d';

        let loadedImg = null;
        let lastPixelsGrid = null; // { W, H, pixels: [{ col, row, item }] }
        let rotDeg = 0;
        let flipH = false;
        let flipV = false;

        const isSimRoom = !liveRoom.floorplan;
        const liveLines = liveRoom.floorplan
            ? liveRoom.floorplan.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.length > 0)
            : Array.from({ length: 36 }, (_, r) => (r === 0 || r === 35) ? 'x'.repeat(36) : ('x' + '0'.repeat(34) + 'x'));
        const liveH = Math.max(1, liveLines.length);
        const liveW = Math.max(1, liveLines.reduce((m, l) => Math.max(m, l.length), 0));

        let walkMinX = liveW, walkMinY = liveH, walkMaxX = -1, walkMaxY = -1;
        for (let y = 0; y < liveH; y++) {
            const row = liveLines[y] || '';
            for (let x = 0; x < row.length; x++) {
                if ((row[x] || 'x').toLowerCase() !== 'x') {
                    if (x < walkMinX) walkMinX = x;
                    if (x > walkMaxX) walkMaxX = x;
                    if (y < walkMinY) walkMinY = y;
                    if (y > walkMaxY) walkMaxY = y;
                }
            }
        }
        if (walkMaxX < walkMinX) {
            walkMinX = 0; walkMinY = 0; walkMaxX = liveW - 1; walkMaxY = liveH - 1;
        }

        let roomPosX = walkMinX;
        let roomPosY = walkMinY;
        let roomHasUserMoved = false;
        let roomCanvasMeta = null;

        function calcularFootprintAtual(wOpt, hOpt) {
            const W = Math.max(4, Math.min(64, wOpt ?? (lastPixelsGrid ? lastPixelsGrid.W : (parseInt(wIn.value, 10) || 44))));
            const H = Math.max(4, Math.min(64, hOpt ?? (lastPixelsGrid ? lastPixelsGrid.H : (parseInt(hIn.value, 10) || 44))));
            const mode = modeSel.value;
            const axis = axisSel.value;
            if (mode === 'statue_3d') {
                const maxD = Math.max(1, Math.min(12, Math.round(parseFloat(reliefZIn?.value) || 5)));
                return {
                    W, H,
                    fpW: axis === 'x' ? W : (maxD + 1),
                    fpH: axis === 'x' ? (maxD + 1) : W,
                    floorOffX: 0, floorOffY: 0, standAxis: axis, mode, maxD
                };
            }
            if (mode === 'floor' || isReliefModeVal(mode)) {
                return { W, H, fpW: W, fpH: H, floorOffX: 0, floorOffY: 0, standAxis: axis, mode };
            }
            if (mode === 'stand') {
                return {
                    W, H,
                    fpW: axis === 'x' ? W : 1,
                    fpH: axis === 'x' ? 1 : W,
                    floorOffX: 0, floorOffY: 0, standAxis: axis, mode
                };
            }
            return {
                W, H,
                fpW: axis === 'y' ? (W + 1) : W,
                fpH: axis === 'x' ? (H + 1) : H,
                floorOffX: axis === 'y' ? 1 : 0,
                floorOffY: axis === 'x' ? 1 : 0,
                standAxis: axis, mode
            };
        }

        function centralizarNoQuartoSeLivre(fpW, fpH) {
            if (roomHasUserMoved) return;
            const spanW = walkMaxX - walkMinX + 1;
            const spanH = walkMaxY - walkMinY + 1;
            roomPosX = Math.max(0, walkMinX + Math.floor((spanW - fpW) / 2));
            roomPosY = Math.max(0, walkMinY + Math.floor((spanH - fpH) / 2));
        }

        function encontrarMaiorRetanguloAndavel() {
            const heights = new Int32Array(liveW);
            let best = { area: 0, x: walkMinX, y: walkMinY, w: Math.max(1, walkMaxX - walkMinX + 1), h: Math.max(1, walkMaxY - walkMinY + 1) };
            for (let y = 0; y < liveH; y++) {
                const row = liveLines[y] || '';
                for (let x = 0; x < liveW; x++) {
                    heights[x] = (row[x] || 'x').toLowerCase() !== 'x' ? (heights[x] + 1) : 0;
                }
                const stack = [];
                for (let x = 0; x <= liveW; x++) {
                    const curH = x < liveW ? heights[x] : 0;
                    while (stack.length > 0 && curH < heights[stack[stack.length - 1]]) {
                        const h = heights[stack.pop()];
                        const left = stack.length > 0 ? stack[stack.length - 1] + 1 : 0;
                        const w = x - left;
                        const area = w * h;
                        if (area > best.area) {
                            best = { area, x: left, y: y - h + 1, w, h };
                        }
                    }
                    stack.push(x);
                }
            }
            return best;
        }

        function renderizarFloorNoQuarto() {
            if (!roomCanvas) return;
            const ctx = roomCanvas.getContext('2d');
            const cw = roomCanvas.width, ch = roomCanvas.height;
            ctx.clearRect(0, 0, cw, ch);

            const pad = 8;
            const cell = Math.max(2, Math.min(14, Math.floor(Math.min((cw - pad * 2) / liveW, (ch - pad * 2) / liveH))));
            const gridPxW = liveW * cell;
            const gridPxH = liveH * cell;
            const offX = Math.floor((cw - gridPxW) * 0.5);
            const offY = Math.floor((ch - gridPxH) * 0.5);
            roomCanvasMeta = { cell, offX, offY, liveW, liveH, liveLines, isSimRoom };

            for (let y = 0; y < liveH; y++) {
                const row = liveLines[y] || '';
                for (let x = 0; x < liveW; x++) {
                    const chTile = (row[x] || 'x').toLowerCase();
                    if (chTile === 'x') {
                        ctx.fillStyle = '#0b0e15';
                    } else {
                        const hVal = parseInt(chTile, 36) || 0;
                        const shade = Math.min(95, 32 + hVal * 4);
                        ctx.fillStyle = `rgb(${shade}, ${shade + 22}, ${shade + 18})`;
                    }
                    ctx.fillRect(offX + x * cell, offY + y * cell, Math.max(1, cell - (cell >= 4 ? 1 : 0)), Math.max(1, cell - (cell >= 4 ? 1 : 0)));
                }
            }

            if (!isSimRoom && liveRoom.doorX >= 0 && liveRoom.doorY >= 0) {
                ctx.fillStyle = '#facc15';
                ctx.fillRect(offX + liveRoom.doorX * cell, offY + liveRoom.doorY * cell, cell, cell);
            }
            if (!isSimRoom && Array.isArray(liveRoom.floorFurni)) {
                ctx.fillStyle = 'rgba(255,255,255,0.22)';
                for (const m of liveRoom.floorFurni) {
                    if (m.x >= 0 && m.x < liveW && m.y >= 0 && m.y < liveH) {
                        ctx.fillRect(offX + m.x * cell, offY + m.y * cell, Math.max(1, cell - 1), Math.max(1, cell - 1));
                    }
                }
            }

            const fp = calcularFootprintAtual();
            let foraCount = 0;
            const isWalkable = (tx, ty) => {
                if (tx < 0 || ty < 0 || tx >= liveW || ty >= liveH) return false;
                const c = ((liveLines[ty] || '')[tx] || 'x').toLowerCase();
                return c !== 'x';
            };

            if (lastPixelsGrid && lastPixelsGrid.pixels.length > 0) {
                if (fp.mode === 'statue_3d') {
                    for (const p of lastPixelsGrid.pixels) {
                        const ds = p.depthLayers || [0];
                        for (const d of ds) {
                            const tx = roomPosX + (fp.standAxis === 'x' ? p.col : d);
                            const ty = roomPosY + (fp.standAxis === 'x' ? d : p.col);
                            const ok = isWalkable(tx, ty);
                            if (!ok) foraCount++;
                            ctx.fillStyle = ok ? `rgb(${p.item.r},${p.item.g},${p.item.b})` : 'rgba(239,68,68,0.88)';
                            ctx.fillRect(offX + tx * cell, offY + ty * cell, cell, cell);
                        }
                    }
                } else if (fp.mode === 'floor' || fp.mode === 'both' || isReliefModeVal(fp.mode)) {
                    for (const p of lastPixelsGrid.pixels) {
                        const tx = roomPosX + p.col + fp.floorOffX;
                        const ty = roomPosY + p.row + fp.floorOffY;
                        const ok = isWalkable(tx, ty);
                        if (!ok) foraCount++;
                        ctx.fillStyle = ok ? `rgb(${p.item.r},${p.item.g},${p.item.b})` : 'rgba(239,68,68,0.88)';
                        ctx.fillRect(offX + tx * cell, offY + ty * cell, cell, cell);
                    }
                }
                if (fp.mode === 'stand' || fp.mode === 'both') {
                    const colColor = new Map();
                    for (const p of lastPixelsGrid.pixels) {
                        if (!colColor.has(p.col) || p.row > colColor.get(p.col).row) colColor.set(p.col, p);
                    }
                    for (let col = 0; col < fp.W; col++) {
                        const rep = colColor.get(col);
                        if (!rep) continue;
                        const tx = roomPosX + (fp.standAxis === 'x' ? col : 0);
                        const ty = roomPosY + (fp.standAxis === 'x' ? 0 : col);
                        const ok = isWalkable(tx, ty);
                        if (!ok) foraCount++;
                        ctx.fillStyle = ok ? `rgb(${rep.item.r},${rep.item.g},${rep.item.b})` : 'rgba(239,68,68,0.9)';
                        ctx.fillRect(offX + tx * cell, offY + ty * cell, cell, cell);
                        ctx.fillStyle = 'rgba(250,204,21,0.55)';
                        ctx.fillRect(offX + tx * cell, offY + ty * cell, cell, Math.max(1, Math.floor(cell * 0.35)));
                    }
                }
            } else {
                for (let dy = 0; dy < fp.fpH; dy++) {
                    for (let dx = 0; dx < fp.fpW; dx++) {
                        const tx = roomPosX + dx, ty = roomPosY + dy;
                        const ok = isWalkable(tx, ty);
                        if (!ok) foraCount++;
                        ctx.fillStyle = ok ? 'rgba(16,185,129,0.28)' : 'rgba(239,68,68,0.45)';
                        ctx.fillRect(offX + tx * cell, offY + ty * cell, cell, cell);
                    }
                }
            }

            ctx.strokeStyle = foraCount === 0 ? '#4ade80' : '#f87171';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(offX + roomPosX * cell + 0.5, offY + roomPosY * cell + 0.5, fp.fpW * cell, fp.fpH * cell);

            if (roomFitEl) {
                const roomTag = `${liveW}×${liveH}${isSimRoom ? ' (simulado)' : ''}`;
                const fitBadge = foraCount === 0
                    ? `<b style="color:#4ade80;">✅ Cabe 100%!</b>`
                    : `<b style="color:#f87171;">⚠️ ${foraCount} bloco(s) fora/em 'x'!</b>`;
                roomFitEl.innerHTML = `Quarto ${roomTag} · Pos (${roomPosX},${roomPosY}) · Tam ${fp.fpW}×${fp.fpH} · ${fitBadge}`;
            }
        }

        function popularFamilias() {
            const curVal = famSel.value;
            const counts = new Map();
            furniHexMap.forEach(it => {
                counts.set(it.family, (counts.get(it.family) || 0) + 1);
            });
            const fams = [...counts.entries()].sort((a, b) => b[1] - a[1]);
            famSel.innerHTML = '';

            const preferida = fams.find(([f]) => /bloco\s*colorido/i.test(f));
            for (const [f, cnt] of fams) {
                if (cnt < 2) continue;
                const opt = document.createElement('option');
                opt.value = f;
                opt.textContent = `${f} (${cnt} cores)`;
                if (curVal ? curVal === f : (preferida && f === preferida[0])) opt.selected = true;
                famSel.appendChild(opt);
            }

            if (texturedMobiMap.size > 0) {
                const optHyb = document.createElement('option');
                optHyb.value = 'HYBRID_ORG';
                optHyb.textContent = `🔥 Híbrido — Cubos Texturizados + 70 Blocos HEX (Recomendado 3D)`;
                if (curVal === 'HYBRID_ORG') optHyb.selected = true;
                famSel.appendChild(optHyb);

                const optTex = document.createElement('option');
                optTex.value = 'TEXTURED_ORG';
                optTex.textContent = `🧱 Só Cubos Texturizados Construtores (${texturedMobiMap.size} cubos 1×1)`;
                if (curVal === 'TEXTURED_ORG') optTex.selected = true;
                famSel.appendChild(optTex);
            }

            const optAll = document.createElement('option');
            optAll.value = 'ALL';
            optAll.textContent = `Todas c/ HEX (${furniHexMap.size} cores)`;
            if (curVal === 'ALL' || famSel.children.length === 0) optAll.selected = true;
            famSel.appendChild(optAll);
        }

        function obterPaletaAtiva() {
            const fam = famSel.value;
            const onlyCoins = Boolean(onlyCoinsChk && onlyCoinsChk.checked);
            const filtrarMoedas = (lista, fallbackPermitirDesconhecido = true) => {
                if (!onlyCoins) return lista;
                const semDiamante = lista.filter(it => ehMobiSoMoedas(it.spriteId, true));
                const confirmados = semDiamante.filter(it => ehMobiSoMoedas(it.spriteId, false));
                if (!fallbackPermitirDesconhecido || confirmados.length >= 6) {
                    return confirmados.length > 0 ? confirmados : semDiamante;
                }
                return semDiamante;
            };

            if (fam === 'TEXTURED_ORG') {
                return filtrarMoedas([...texturedMobiMap.values()], true);
            }
            if (fam === 'HYBRID_ORG') {
                const tex = filtrarMoedas([...texturedMobiMap.values()], true);
                const hexBase = [...furniHexMap.values()].filter(it => /bloco\s*colorido/i.test(it.family));
                const hexPool = filtrarMoedas(hexBase.length ? hexBase : [...furniHexMap.values()], true);
                return [...tex, ...hexPool];
            }
            const arr = [];
            furniHexMap.forEach(it => {
                if (fam === 'ALL' || it.family === fam) arr.push(it);
            });
            return filtrarMoedas(arr, true);
        }

        let croppedSubjectInfo = null; // { canvas, w, h } cache do recorte na resolução original

        function prepararImagemSemFundo(img, bgMode, doAutoCrop) {
            const maxSrc = 512;
            const sc = Math.min(1, maxSrc / Math.max(img.width, img.height));
            const sw = Math.max(1, Math.round(img.width * sc));
            const sh = Math.max(1, Math.round(img.height * sc));

            const c = document.createElement('canvas');
            c.width = sw; c.height = sh;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, sw, sh);
            const idata = ctx.getImageData(0, 0, sw, sh);
            const px = idata.data;

            let bgR = -1, bgG = -1, bgB = -1;
            if (bgMode === 'white') { bgR = 255; bgG = 255; bgB = 255; }
            else if (bgMode === 'black') { bgR = 0; bgG = 0; bgB = 0; }
            else if (bgMode === 'auto') {
                const corners = [0, (sw - 1) * 4, ((sh - 1) * sw) * 4, (sw * sh - 1) * 4];
                let cr = 0, cg = 0, cb = 0, cc = 0;
                for (const ci of corners) {
                    if (px[ci + 3] >= 128) { cr += px[ci]; cg += px[ci + 1]; cb += px[ci + 2]; cc++; }
                }
                if (cc > 0) { bgR = cr / cc; bgG = cg / cc; bgB = cb / cc; }
            }

            // Flood-fill a partir das bordas: remove SÓ o fundo externo (nunca come roupa/olho branco por dentro!)
            if (bgR >= 0) {
                const visited = new Uint8Array(sw * sh);
                const queue = new Int32Array(sw * sh);
                let head = 0, tail = 0;
                const matchBg = (idx) => {
                    const a = px[idx * 4 + 3];
                    if (a < 64) return true;
                    const dist = Math.abs(px[idx * 4] - bgR) + Math.abs(px[idx * 4 + 1] - bgG) + Math.abs(px[idx * 4 + 2] - bgB);
                    return dist <= 54;
                };
                const pushSeed = (x, y) => {
                    const idx = y * sw + x;
                    if (!visited[idx] && matchBg(idx)) {
                        visited[idx] = 1;
                        queue[tail++] = idx;
                    }
                };
                for (let x = 0; x < sw; x++) { pushSeed(x, 0); pushSeed(x, sh - 1); }
                for (let y = 1; y < sh - 1; y++) { pushSeed(0, y); pushSeed(sw - 1, y); }

                while (head < tail) {
                    const cur = queue[head++];
                    px[cur * 4 + 3] = 0;
                    const cx = cur % sw, cy = (cur / sw) | 0;
                    if (cx > 0) pushSeed(cx - 1, cy);
                    if (cx + 1 < sw) pushSeed(cx + 1, cy);
                    if (cy > 0) pushSeed(cx, cy - 1);
                    if (cy + 1 < sh) pushSeed(cx, cy + 1);
                }
                ctx.putImageData(idata, 0, 0);
            }

            let minX = sw, minY = sh, maxX = -1, maxY = -1;
            if (doAutoCrop) {
                for (let y = 0; y < sh; y++) {
                    for (let x = 0; x < sw; x++) {
                        if (px[(y * sw + x) * 4 + 3] >= 128) {
                            if (x < minX) minX = x;
                            if (x > maxX) maxX = x;
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                        }
                    }
                }
            }

            if (!doAutoCrop || maxX < minX || maxY < minY) {
                return { canvas: c, w: sw, h: sh, crop: { x: 0, y: 0, w: sw, h: sh, sw, sh } };
            }

            const cw = maxX - minX + 1, ch = maxY - minY + 1;
            const out = document.createElement('canvas');
            out.width = cw; out.height = ch;
            out.getContext('2d').drawImage(c, minX, minY, cw, ch, 0, 0, cw, ch);
            return { canvas: out, w: cw, h: ch, crop: { x: minX, y: minY, w: cw, h: ch, sw, sh } };
        }

        function aplicarOrientacaoCanvas(srcCanvas, deg, doFlipH, doFlipV) {
            if (deg === 0 && !doFlipH && !doFlipV) {
                return { canvas: srcCanvas, w: srcCanvas.width, h: srcCanvas.height };
            }
            const sw = srcCanvas.width, sh = srcCanvas.height;
            const swap = (deg === 90 || deg === 270);
            const ow = swap ? sh : sw;
            const oh = swap ? sw : sh;
            const out = document.createElement('canvas');
            out.width = ow; out.height = oh;
            const octx = out.getContext('2d');
            octx.translate(ow / 2, oh / 2);
            if (deg) octx.rotate((deg * Math.PI) / 180);
            if (doFlipH || doFlipV) octx.scale(doFlipH ? -1 : 1, doFlipV ? -1 : 1);
            octx.drawImage(srcCanvas, -sw / 2, -sh / 2);
            return { canvas: out, w: ow, h: oh };
        }

        function prepararImagemOrientada() {
            const base = prepararImagemSemFundo(loadedImg, bgSel.value, autoCropChk.checked);
            const o = aplicarOrientacaoCanvas(base.canvas, rotDeg, flipH, flipV);
            o.crop = base.crop;
            return o;
        }

        // Mapa de profundidade enviado: aplica o MESMO recorte + giro/espelho da imagem principal
        function prepararMapaProfundidadeAlinhado(crop) {
            if (!depthMapImg || !crop) return null;
            const full = document.createElement('canvas');
            full.width = crop.sw; full.height = crop.sh;
            full.getContext('2d').drawImage(depthMapImg, 0, 0, crop.sw, crop.sh);
            const cut = document.createElement('canvas');
            cut.width = crop.w; cut.height = crop.h;
            cut.getContext('2d').drawImage(full, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
            return aplicarOrientacaoCanvas(cut, rotDeg, flipH, flipV).canvas;
        }

        // IA Depth Anything V2 (transformers.js) rodando direto no navegador
        async function gerarProfundidadeIA(srcCanvas, cacheKey) {
            if (!window.__clonerDepthPipe) {
                window.__clonerDepthPipe = (async () => {
                    const mod = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1');
                    try {
                        return await mod.pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { dtype: 'q8' });
                    } catch {
                        return await mod.pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small');
                    }
                })();
                window.__clonerDepthPipe.catch(() => { window.__clonerDepthPipe = null; });
            }
            const pipe = await window.__clonerDepthPipe;
            const res = await pipe(srcCanvas.toDataURL('image/png'));
            const d = res.depth;
            const c = document.createElement('canvas');
            c.width = d.width; c.height = d.height;
            const cctx = c.getContext('2d');
            const img = cctx.createImageData(d.width, d.height);
            const ch = d.channels || 1;
            for (let i = 0; i < d.width * d.height; i++) {
                const v = d.data[i * ch];
                img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
            }
            cctx.putImageData(img, 0, 0);
            depthAiCache.set(cacheKey, c);
            return c;
        }

        function amostrarProfundidade01(depthCanvas, W, H) {
            const off = document.createElement('canvas');
            off.width = W; off.height = H;
            const octx = off.getContext('2d');
            octx.imageSmoothingEnabled = true;
            if ('imageSmoothingQuality' in octx) octx.imageSmoothingQuality = 'high';
            octx.drawImage(depthCanvas, 0, 0, W, H);
            const data = octx.getImageData(0, 0, W, H).data;
            const out = new Float32Array(W * H);
            for (let i = 0; i < W * H; i++) {
                out[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
            }
            return out;
        }

        function amostragemDominante(srcCanvas, W, H) {
            const sw = srcCanvas.width, sh = srcCanvas.height;
            const sdata = srcCanvas.getContext('2d').getImageData(0, 0, sw, sh).data;
            const out = new Uint8ClampedArray(W * H * 4);

            for (let y = 0; y < H; y++) {
                const sy0 = Math.floor((y * sh) / H);
                const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * sh) / H));
                for (let x = 0; x < W; x++) {
                    const sx0 = Math.floor((x * sw) / W);
                    const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * sw) / W));
                    const totalCell = (sx1 - sx0) * (sy1 - sy0);

                    let opq = 0, sumLinR = 0, sumLinG = 0, sumLinB = 0;
                    let darkCnt = 0, darkLinR = 0, darkLinG = 0, darkLinB = 0;
                    let minLum = 255, maxLum = 0;

                    for (let sy = sy0; sy < sy1; sy++) {
                        const roff = sy * sw;
                        for (let sx = sx0; sx < sx1; sx++) {
                            const pi = (roff + sx) * 4;
                            if (sdata[pi + 3] < 128) continue;
                            opq++;
                            const r = sdata[pi], g = sdata[pi + 1], b = sdata[pi + 2];
                            const lr = srgbToLin(r), lg = srgbToLin(g), lb = srgbToLin(b);
                            sumLinR += lr; sumLinG += lg; sumLinB += lb;
                            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                            if (lum < minLum) minLum = lum;
                            if (lum > maxLum) maxLum = lum;
                            if (lum < 48) {
                                darkCnt++;
                                darkLinR += lr; darkLinG += lg; darkLinB += lb;
                            }
                        }
                    }

                    const oi = (y * W + x) * 4;
                    if (opq < totalCell * 0.35 || opq === 0) {
                        out[oi + 3] = 0;
                        continue;
                    }

                    // Preserva contornos finos apenas quando ha contraste real na celula
                    if ((maxLum - minLum) > 85 && darkCnt >= opq * 0.18 && darkCnt <= opq * 0.68) {
                        out[oi] = Math.round(linToSrgb(darkLinR / darkCnt));
                        out[oi + 1] = Math.round(linToSrgb(darkLinG / darkCnt));
                        out[oi + 2] = Math.round(linToSrgb(darkLinB / darkCnt));
                        out[oi + 3] = 255;
                        continue;
                    }

                    out[oi] = Math.round(linToSrgb(sumLinR / opq));
                    out[oi + 1] = Math.round(linToSrgb(sumLinG / opq));
                    out[oi + 2] = Math.round(linToSrgb(sumLinB / opq));
                    out[oi + 3] = 255;
                }
            }
            return out;
        }

        function redimensionarMultiPasso(srcCanvas, W, H, crisp) {
            if (crisp) {
                const off = document.createElement('canvas');
                off.width = W; off.height = H;
                const octx = off.getContext('2d');
                octx.imageSmoothingEnabled = false;
                octx.clearRect(0, 0, W, H);
                octx.drawImage(srcCanvas, 0, 0, W, H);
                return off.getContext('2d').getImageData(0, 0, W, H).data;
            }
            let cur = srcCanvas;
            let curW = srcCanvas.width;
            let curH = srcCanvas.height;
            while (curW > W * 2 || curH > H * 2) {
                const nextW = Math.max(W, Math.round(curW * 0.5));
                const nextH = Math.max(H, Math.round(curH * 0.5));
                const stepC = document.createElement('canvas');
                stepC.width = nextW; stepC.height = nextH;
                const sctx = stepC.getContext('2d');
                sctx.imageSmoothingEnabled = true;
                if ('imageSmoothingQuality' in sctx) sctx.imageSmoothingQuality = 'high';
                sctx.drawImage(cur, 0, 0, nextW, nextH);
                cur = stepC;
                curW = nextW;
                curH = nextH;
            }
            const off = document.createElement('canvas');
            off.width = W; off.height = H;
            const octx = off.getContext('2d');
            octx.imageSmoothingEnabled = true;
            if ('imageSmoothingQuality' in octx) octx.imageSmoothingQuality = 'high';
            octx.clearRect(0, 0, W, H);
            octx.drawImage(cur, 0, 0, W, H);
            return octx.getImageData(0, 0, W, H).data;
        }

        function aplicarBilateral(mask, rBuf, gBuf, bBuf, W, H) {
            const sigmaColor2 = 32 * 32 * 2;
            const rSrc = new Float32Array(rBuf);
            const gSrc = new Float32Array(gBuf);
            const bSrc = new Float32Array(bBuf);
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!mask[i]) continue;
                    const rc = rSrc[i], gc = gSrc[i], bc = bSrc[i];
                    let wSum = 0, ar = 0, ag = 0, ab = 0;
                    for (let dy = -1; dy <= 1; dy++) {
                        const ny = y + dy;
                        if (ny < 0 || ny >= H) continue;
                        for (let dx = -1; dx <= 1; dx++) {
                            const nx = x + dx;
                            if (nx < 0 || nx >= W) continue;
                            const ni = ny * W + nx;
                            if (!mask[ni]) continue;
                            const dc2 = (rSrc[ni] - rc) ** 2 + (gSrc[ni] - gc) ** 2 + (bSrc[ni] - bc) ** 2;
                            const wSpatial = (dx === 0 && dy === 0) ? 1.5 : ((dx === 0 || dy === 0) ? 1.0 : 0.7);
                            const w = wSpatial * Math.exp(-dc2 / sigmaColor2);
                            wSum += w;
                            ar += rSrc[ni] * w;
                            ag += gSrc[ni] * w;
                            ab += bSrc[ni] * w;
                        }
                    }
                    if (wSum > 0) {
                        rBuf[i] = ar / wSum;
                        gBuf[i] = ag / wSum;
                        bBuf[i] = ab / wSum;
                    }
                }
            }
        }

        function shadeHexRGB(r, g, b, mult) {
            return `rgb(${Math.max(0, Math.min(255, Math.round(r * mult)))},${Math.max(0, Math.min(255, Math.round(g * mult)))},${Math.max(0, Math.min(255, Math.round(b * mult)))})`;
        }

        // ===== MOTOR DE RELEVO 3D v9.5 =====
        // Blur restrito à máscara (não "vaza" altura para fora da silhueta)
        function blurMascarado(src, mask, W, H, passes) {
            let cur = src;
            for (let p = 0; p < passes; p++) {
                const nxt = new Float32Array(W * H);
                for (let y = 0; y < H; y++) {
                    for (let x = 0; x < W; x++) {
                        const i = y * W + x;
                        if (!mask[i]) continue;
                        let s = cur[i] * 2, w = 2;
                        if (x > 0 && mask[i - 1]) { s += cur[i - 1]; w++; }
                        if (x + 1 < W && mask[i + 1]) { s += cur[i + 1]; w++; }
                        if (y > 0 && mask[i - W]) { s += cur[i - W]; w++; }
                        if (y + 1 < H && mask[i + W]) { s += cur[i + W]; w++; }
                        nxt[i] = s / w;
                    }
                }
                cur = nxt;
            }
            return cur;
        }

        // Distância Euclidiana até a borda da silhueta -> perfil de cúpula circular ("inflar" estilo Teddy/Monster Mash)
        function calcularCupulaInflada(mask, W, H) {
            const fora = [];
            for (let y = -1; y <= H; y++) {
                for (let x = -1; x <= W; x++) {
                    const dentro = x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x];
                    if (!dentro) {
                        const vizDentro = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
                            const nx = x + dx, ny = y + dy;
                            return nx >= 0 && ny >= 0 && nx < W && ny < H && mask[ny * W + nx];
                        });
                        if (vizDentro) fora.push(x, y);
                    }
                }
            }
            const dist = new Float32Array(W * H);
            let maxD = 1e-6;
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!mask[i]) continue;
                    let best = 1e9;
                    for (let k = 0; k < fora.length; k += 2) {
                        const dx = fora[k] - x, dy = fora[k + 1] - y;
                        const d2 = dx * dx + dy * dy;
                        if (d2 < best) best = d2;
                    }
                    dist[i] = Math.sqrt(best);
                    if (dist[i] > maxD) maxD = dist[i];
                }
            }
            const out = new Float32Array(W * H);
            for (let i = 0; i < W * H; i++) {
                if (!mask[i]) continue;
                const d = Math.min(maxD, dist[i]);
                out[i] = Math.sqrt(d * (2 * maxD - d)) / maxD;
            }
            return out;
        }

        function calcularAltura01(mask, rBuf, gBuf, bBuf, W, H, opts) {
            const lum = new Float32Array(W * H);
            for (let i = 0; i < W * H; i++) {
                if (mask[i]) lum[i] = (0.299 * rBuf[i] + 0.587 * gBuf[i] + 0.114 * bBuf[i]) / 255;
            }
            const needDome = opts.type === 'inflate' || opts.type === 'volume' || !opts.depth01;
            const dome = needDome ? calcularCupulaInflada(mask, W, H) : null;

            let h = new Float32Array(W * H);
            for (let i = 0; i < W * H; i++) {
                if (!mask[i]) continue;
                if ((opts.type === 'ai' || opts.type === 'map') && opts.depth01) h[i] = opts.depth01[i];
                else if (opts.type === 'ai' || opts.type === 'map') h[i] = dome[i];
                else if (opts.type === 'inflate') h[i] = dome[i];
                else if (opts.type === 'volume') h[i] = 0.6 * dome[i] + 0.4 * lum[i];
                else if (opts.type === 'dark') h[i] = 1 - lum[i];
                else h[i] = lum[i];
            }

            // Detalhe: alta frequência da luminância (rugas, cabelo, textura) somada ao relevo
            if (opts.detail > 0) {
                const lumBlur = blurMascarado(lum, mask, W, H, 2);
                for (let i = 0; i < W * H; i++) {
                    if (mask[i]) h[i] += (lum[i] - lumBlur[i]) * opts.detail * 2.2;
                }
            }

            if (opts.smooth > 0) h = blurMascarado(h, mask, W, H, opts.smooth);

            let mn = Infinity, mx = -Infinity;
            for (let i = 0; i < W * H; i++) {
                if (!mask[i]) continue;
                if (h[i] < mn) mn = h[i];
                if (h[i] > mx) mx = h[i];
            }
            const rng = Math.max(1e-6, mx - mn);
            for (let i = 0; i < W * H; i++) {
                if (!mask[i]) { h[i] = 0; continue; }
                let v = (h[i] - mn) / rng;
                if (opts.invert) v = 1 - v;
                h[i] = v;
            }
            return h;
        }

        // Luz 3D Sobel + Voxel Ambient Occlusion (2 anéis) + Contorno de silhueta (estilo MagicaVoxel)
        function aplicarLuz3D(h01, mask, rBuf, gBuf, bBuf, W, H, maxZ, useAO = true, useOutline = false) {
            const lx = -0.55, ly = -0.45, lz = 0.70;
            const k = Math.max(1, maxZ) * 0.95;
            const aoDirs = [
                [-1, 0, 1.0], [1, 0, 1.0], [0, -1, 1.0], [0, 1, 1.0],
                [-1, -1, 0.7], [1, -1, 0.7], [-1, 1, 0.7], [1, 1, 0.7],
                [-2, 0, 0.42], [2, 0, 0.42], [0, -2, 0.42], [0, 2, 0.42]
            ];
            const getH = (nx, ny) => (nx >= 0 && ny >= 0 && nx < W && ny < H && mask[ny * W + nx]) ? h01[ny * W + nx] : 0;

            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!mask[i]) continue;
                    const hc = h01[i];

                    // Gradiente Sobel 3x3 para normal suave
                    const tl = getH(x - 1, y - 1), tc = getH(x, y - 1), tr = getH(x + 1, y - 1);
                    const ml = getH(x - 1, y), mr = getH(x + 1, y);
                    const bl = getH(x - 1, y + 1), bc = getH(x, y + 1), br = getH(x + 1, y + 1);
                    const gx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
                    const gy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
                    const nx = -gx * k * 0.25, ny = -gy * k * 0.25, nz = 1;
                    const len = Math.hypot(nx, ny, nz);
                    const dot = (nx * lx + ny * ly + nz * lz) / len;
                    let f = Math.max(0.84, Math.min(1.08, 0.86 + dot * 0.16));

                    // Voxel Ambient Occlusion suave: marca fendas/dobras sem esmagar a estátua no preto
                    if (useAO) {
                        let occ = 0;
                        for (let d = 0; d < aoDirs.length; d++) {
                            const [dx, dy, w] = aoDirs[d];
                            const hn = getH(x + dx, y + dy);
                            if (hn > hc) occ += (hn - hc) * w;
                        }
                        const aoFactor = Math.max(0.84, 1.0 - Math.min(0.16, occ * 0.22));
                        f *= aoFactor;
                    }

                    // Contorno 3D na borda externa da silhueta para destacar do fundo branco
                    if (useOutline) {
                        const isEdge = (x === 0 || y === 0 || x === W - 1 || y === H - 1 ||
                            !mask[i - 1] || !mask[i + 1] || !mask[i - W] || !mask[i + W]);
                        if (isEdge) f *= 0.90;
                    }

                    rBuf[i] = Math.min(255, rBuf[i] * f);
                    gBuf[i] = Math.min(255, gBuf[i] * f);
                    bBuf[i] = Math.min(255, bBuf[i] * f);
                }
            }
        }

        function calcularZGrid(h01, mask, W, H, maxZ, step) {
            const z = new Float32Array(W * H);
            for (let i = 0; i < W * H; i++) {
                if (!mask[i]) continue;
                z[i] = roundZ2(Math.max(0, Math.min(maxZ, Math.round((h01[i] * maxZ) / step) * step)));
            }
            return z;
        }

        // Casca Inteligente: a câmera do Habbo só vê as faces +X e +Y (frente-esquerda / frente-direita).
        // Então cada coluna só precisa descer até a altura do vizinho da FRENTE mais baixo -> gasta MUITO menos bloco.
        function calcularBaseCasca(zGrid, gridItems, W, H, step) {
            const base = new Float32Array(W * H);
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!gridItems[i]) continue;
                    const zR = (x + 1 < W && gridItems[i + 1]) ? zGrid[i + 1] : 0;
                    const zD = (y + 1 < H && gridItems[i + W]) ? zGrid[i + W] : 0;
                    const b = Math.min(zR, zD) + step;
                    base[i] = roundZ2(Math.max(0, Math.min(zGrid[i], b >= zGrid[i] ? zGrid[i] : Math.min(zR, zD))));
                }
            }
            return base;
        }

        function camadasColuna(zBase, zTop, step) {
            const out = [];
            if (zTop - zBase < 1e-6) return [roundZ2(zTop)];
            const n = Math.floor((zTop - zBase) / step + 1e-6);
            for (let l = 0; l <= n; l++) out.push(roundZ2(zBase + l * step));
            if (zTop - out[out.length - 1] > 0.009) out.push(roundZ2(zTop));
            return out;
        }

        // Estátua 3D Em Pé: para prof. <= 2 usa Bas-Relief 3-Planos (90% no plano central d=1 sem rasgar dobras; fundo d=0; destaque d=2)
        function calcularCamadasProfundidadeEstatua(h01, gridItems, W, H, maxDepth) {
            const dFrontGrid = new Int32Array(W * H);
            const dBackGrid = new Int32Array(W * H);
            for (let i = 0; i < W * H; i++) {
                if (!gridItems[i]) continue;
                if (maxDepth === 2) {
                    dFrontGrid[i] = h01[i] < 0.25 ? 0 : (h01[i] >= 0.78 ? 2 : 1);
                } else {
                    dFrontGrid[i] = Math.max(0, Math.min(maxDepth, Math.round(h01[i] * maxDepth)));
                }
            }
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!gridItems[i]) continue;
                    const dF = dFrontGrid[i];
                    const dL = (x > 0 && gridItems[i - 1]) ? dFrontGrid[i - 1] : 0;
                    const dR = (x + 1 < W && gridItems[i + 1]) ? dFrontGrid[i + 1] : 0;
                    const dU = (y > 0 && gridItems[i - W]) ? dFrontGrid[i - W] : 0;
                    const dD = (y + 1 < H && gridItems[i + W]) ? dFrontGrid[i + W] : 0;
                    const minNb = Math.min(dL, dR, dU, dD);
                    dBackGrid[i] = dF > minNb ? Math.max(0, minNb) : dF;
                }
            }
            return { dFrontGrid, dBackGrid };
        }

        function desenharPreviewIsometrico(ctx, W, H, gridItems, mode, zGrid, zBaseGrid, zStep, statueInfo) {
            const cw = (ctx.canvas && ctx.canvas.width) ? ctx.canvas.width : 190;
            const chCanvas = (ctx.canvas && ctx.canvas.height) ? ctx.canvas.height : 190;
            ctx.clearRect(0, 0, cw, chCanvas);
            const isStand = (mode === 'stand');
            const isStatue = (mode === 'statue_3d');
            const isRelief = isReliefModeVal(mode) && !isStatue;
            const isStacked = (mode === 'relief_solid' || mode === 'relief_shell');
            const totalW = W + H + 2;

            let maxZVal = 0;
            if (isRelief && zGrid) {
                for (let i = 0; i < zGrid.length; i++) {
                    if (zGrid[i] > maxZVal) maxZVal = zGrid[i];
                }
            }

            if (isStatue && statueInfo) {
                const maxD = Math.max(1, statueInfo.maxDepth || 4);
                const tileW = Math.max(1.8, Math.min(9, (cw - 14) / (W + maxD + 2), (chCanvas - 18) / ((W + maxD) * 0.25 + H * 0.58 + 1)));
                const hw = tileW * 0.5, hh = tileW * 0.25, ch = tileW * 0.58;
                const oX = cw * 0.5 + (maxD - W) * hw * 0.5;
                const oY = chCanvas - 10 - (W + maxD) * hh - ch * 1.1;
                const drawCubeS = (sx, sy, r, g, b) => {
                    ctx.fillStyle = `rgb(${r},${g},${b})`;
                    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + hw, sy + hh); ctx.lineTo(sx, sy + hh * 2); ctx.lineTo(sx - hw, sy + hh); ctx.closePath(); ctx.fill();
                    ctx.fillStyle = shadeHexRGB(r, g, b, 0.85);
                    ctx.beginPath(); ctx.moveTo(sx - hw, sy + hh); ctx.lineTo(sx, sy + hh * 2); ctx.lineTo(sx, sy + hh * 2 + ch); ctx.lineTo(sx - hw, sy + hh + ch); ctx.closePath(); ctx.fill();
                    ctx.fillStyle = shadeHexRGB(r, g, b, 0.70);
                    ctx.beginPath(); ctx.moveTo(sx + hw, sy + hh); ctx.lineTo(sx, sy + hh * 2); ctx.lineTo(sx, sy + hh * 2 + ch); ctx.lineTo(sx + hw, sy + hh + ch); ctx.closePath(); ctx.fill();
                };
                for (let d = 0; d <= maxD; d++) {
                    for (let row = H - 1; row >= 0; row--) {
                        for (let col = 0; col < W; col++) {
                            const idx = row * W + col;
                            const it = gridItems[idx];
                            if (!it) continue;
                            if (d < statueInfo.dBackGrid[idx] || d > statueInfo.dFrontGrid[idx]) continue;
                            const sx = oX + (col - d) * hw;
                            const sy = oY + (col + d) * hh - (H - 1 - row) * ch;
                            drawCubeS(sx, sy, it.r, it.g, it.b);
                        }
                    }
                }
                return;
            }

            const baseSpan = isStand ? (W + 4) : totalW;
            const tileW = Math.max(1.8, Math.min(10, (cw - 14) / baseSpan));
            const hw = tileW * 0.5;
            const hh = tileW * 0.25;
            const ch = tileW * 0.58;
            const zVisualScale = isRelief && maxZVal > 0
                ? Math.min(ch, ((chCanvas * 0.44) / maxZVal))
                : ch;

            const originX = isStand ? (cw * 0.5) : (cw * 0.5) + (H - W) * hw * 0.5;
            const originY = isStand
                ? (chCanvas - 10 - H * ch)
                : Math.max(12 + maxZVal * zVisualScale, chCanvas * 0.55 - (W + H) * hh * 0.5 + maxZVal * zVisualScale * 0.35);

            const drawCube = (sx, sy, r, g, b) => {
                // Topo
                ctx.fillStyle = `rgb(${r},${g},${b})`;
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(sx + hw, sy + hh);
                ctx.lineTo(sx, sy + hh * 2);
                ctx.lineTo(sx - hw, sy + hh);
                ctx.closePath();
                ctx.fill();
                // Esquerda
                ctx.fillStyle = shadeHexRGB(r, g, b, 0.85);
                ctx.beginPath();
                ctx.moveTo(sx - hw, sy + hh);
                ctx.lineTo(sx, sy + hh * 2);
                ctx.lineTo(sx, sy + hh * 2 + ch);
                ctx.lineTo(sx - hw, sy + hh + ch);
                ctx.closePath();
                ctx.fill();
                // Direita
                ctx.fillStyle = shadeHexRGB(r, g, b, 0.70);
                ctx.beginPath();
                ctx.moveTo(sx + hw, sy + hh);
                ctx.lineTo(sx, sy + hh * 2);
                ctx.lineTo(sx, sy + hh * 2 + ch);
                ctx.lineTo(sx + hw, sy + hh + ch);
                ctx.closePath();
                ctx.fill();
            };

            if (isStand) {
                for (let row = H - 1; row >= 0; row--) {
                    for (let x = 0; x < W; x++) {
                        const it = gridItems[row * W + x];
                        if (!it) continue;
                        const sx = originX + (x - W * 0.5) * hw;
                        const sy = originY + row * ch + (x - W * 0.5) * hh;
                        drawCube(sx, sy, it.r, it.g, it.b);
                    }
                }
            } else {
                const step = Math.max(0.2, zStep || 1.0);
                for (let y = 0; y < H; y++) {
                    for (let x = 0; x < W; x++) {
                        const idx = y * W + x;
                        const it = gridItems[idx];
                        if (!it) continue;
                        const zTop = (isRelief && zGrid) ? zGrid[idx] : 0;
                        const zBase = (mode === 'relief_shell' && zBaseGrid) ? zBaseGrid[idx] : 0;
                        const sx = originX + (x - y) * hw;
                        const baseSy = originY + (x + y) * hh;
                        if (isStacked && zTop > zBase) {
                            const layers = camadasColuna(zBase, zTop, step);
                            const stride = layers.length > 24 ? Math.ceil(layers.length / 24) : 1;
                            for (let k = 0; k < layers.length; k += stride) {
                                drawCube(sx, baseSy - layers[k] * zVisualScale, it.r, it.g, it.b);
                            }
                            if ((layers.length - 1) % stride !== 0) {
                                drawCube(sx, baseSy - layers[layers.length - 1] * zVisualScale, it.r, it.g, it.b);
                            }
                        } else {
                            drawCube(sx, baseSy - zTop * zVisualScale, it.r, it.g, it.b);
                        }
                    }
                }
            }
        }

        function atualizarPreview() {
            if (!loadedImg) return;
            const palette = obterPaletaAtiva();
            if (palette.length === 0) {
                statusEl.innerHTML = '⚠️ Nenhuma cor HEX encontrada ainda! Clique em <b>🔄 Atualizar Paleta da Loja</b>.';
                return;
            }

            croppedSubjectInfo = prepararImagemOrientada();
            const srcCanvas = croppedSubjectInfo.canvas;

            const W = Math.max(4, Math.min(64, parseInt(wIn.value, 10) || 44));
            const H = Math.max(4, Math.min(64, parseInt(hIn.value, 10) || 44));
            const sMode = scaleModeSel.value;

            let px;
            if (sMode === 'dominant') px = amostragemDominante(srcCanvas, W, H);
            else px = redimensionarMultiPasso(srcCanvas, W, H, sMode === 'crisp');

            const contrast = parseInt(contrastIn.value, 10) || 0;
            const sat = parseInt(satIn.value, 10) || 0;
            const sharp = parseInt(sharpIn.value, 10) || 0;
            contrastValEl.textContent = (contrast >= 0 ? '+' : '') + contrast + '%';
            satValEl.textContent = (sat >= 0 ? '+' : '') + sat + '%';
            sharpValEl.textContent = sharp + '%';

            const cFactor = (100 + contrast) / 100;
            const sFactor = (100 + sat) / 100;

            const mask = new Uint8Array(W * H);
            const rBuf = new Float32Array(W * H);
            const gBuf = new Float32Array(W * H);
            const bBuf = new Float32Array(W * H);

            for (let i = 0; i < W * H; i++) {
                const a = px[i * 4 + 3];
                if (a < 115) {
                    mask[i] = 0;
                    continue;
                }
                mask[i] = 1;
                let r = (px[i * 4] - 128) * cFactor + 128;
                let g = (px[i * 4 + 1] - 128) * cFactor + 128;
                let b = (px[i * 4 + 2] - 128) * cFactor + 128;
                if (sFactor !== 1) {
                    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                    r = lum + (r - lum) * sFactor;
                    g = lum + (g - lum) * sFactor;
                    b = lum + (b - lum) * sFactor;
                }
                rBuf[i] = Math.max(0, Math.min(255, r));
                gBuf[i] = Math.max(0, Math.min(255, g));
                bBuf[i] = Math.max(0, Math.min(255, b));
            }

            const dMode = ditherModeSel.value;
            if (sMode === 'multistep' && dMode !== 'none') {
                aplicarBilateral(mask, rBuf, gBuf, bBuf, W, H);
            }

            if (sharp > 0) {
                const k = (sharp / 100) * 0.35;
                const rOrig = new Float32Array(rBuf);
                const gOrig = new Float32Array(gBuf);
                const bOrig = new Float32Array(bBuf);
                for (let y = 0; y < H; y++) {
                    for (let x = 0; x < W; x++) {
                        const i = y * W + x;
                        if (!mask[i]) continue;
                        let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
                        const addNb = (nx, ny) => {
                            if (nx < 0 || nx >= W || ny < 0 || ny >= H) return;
                            const ni = ny * W + nx;
                            if (!mask[ni]) return;
                            sumR += rOrig[ni]; sumG += gOrig[ni]; sumB += bOrig[ni]; cnt++;
                        };
                        addNb(x - 1, y); addNb(x + 1, y); addNb(x, y - 1); addNb(x, y + 1);
                        if (cnt > 0) {
                            const avgR = sumR / cnt, avgG = sumG / cnt, avgB = sumB / cnt;
                            rBuf[i] = Math.max(0, Math.min(255, rOrig[i] + (rOrig[i] - avgR) * k * 4));
                            gBuf[i] = Math.max(0, Math.min(255, gOrig[i] + (gOrig[i] - avgG) * k * 4));
                            bBuf[i] = Math.max(0, Math.min(255, bOrig[i] + (bOrig[i] - avgB) * k * 4));
                        }
                    }
                }
            }

            const curMode = modeSel.value;
            const isReliefMode = isReliefModeVal(curMode);
            const zStepCur = Math.max(0.2, Math.min(3.0, parseFloat(zStepIn.value) || 1.0));
            const maxZRelief = reliefZIn ? (parseFloat(reliefZIn.value) || 4.0) : 4.0;
            const smoothPasses = reliefSmoothIn ? (parseInt(reliefSmoothIn.value, 10) || 0) : 2;
            const detailAmt = reliefDetailIn ? ((parseInt(reliefDetailIn.value, 10) || 0) / 100) : 0.35;
            const invertRelief = reliefInvChk ? reliefInvChk.checked : false;
            const useLight3D = reliefLightChk ? reliefLightChk.checked : true;
            const reliefType = reliefTypeSel ? reliefTypeSel.value : 'inflate';

            if (reliefRow) reliefRow.style.display = isReliefMode ? 'flex' : 'none';
            if (depthLabel) depthLabel.style.display = (isReliefMode && reliefType === 'map') ? 'inline-block' : 'none';
            if (reliefZValEl) reliefZValEl.textContent = maxZRelief.toFixed(1);
            if (reliefSmoothValEl) reliefSmoothValEl.textContent = String(smoothPasses);
            if (reliefDetailValEl) reliefDetailValEl.textContent = `${Math.round(detailAmt * 100)}%`;

            let zGrid = null;
            let h01Relief = null;
            if (isReliefMode) {
                let depth01 = null;
                if (reliefType === 'map') {
                    if (depthMapImg && croppedSubjectInfo.crop) {
                        const dCanvas = prepararMapaProfundidadeAlinhado(croppedSubjectInfo.crop);
                        if (dCanvas) depth01 = amostrarProfundidade01(dCanvas, W, H);
                    } else if (reliefInfoEl) {
                        reliefInfoEl.textContent = '🗺️ Envie uma imagem de mapa de profundidade (cinza: claro = alto). Usando cúpula 3D enquanto isso.';
                    }
                } else if (reliefType === 'ai') {
                    const cacheKey = `${loadedImg.src}|${bgSel.value}|${autoCropChk.checked}|${rotDeg}|${flipH}|${flipV}`;
                    if (depthAiCache.has(cacheKey)) {
                        depth01 = amostrarProfundidade01(depthAiCache.get(cacheKey), W, H);
                        if (reliefInfoEl) reliefInfoEl.textContent = '🤖 IA Depth Anything V2 pronta e aplicada!';
                    } else {
                        if (reliefInfoEl) reliefInfoEl.textContent = '🤖 Carregando profundidade real via IA (Depth Anything V2)... usando cúpula 3D enquanto processa.';
                        if (depthAiPending !== cacheKey) {
                            depthAiPending = cacheKey;
                            gerarProfundidadeIA(srcCanvas, cacheKey)
                                .then(() => {
                                    depthAiPending = null;
                                    if (loadedImg && modeSel.value && isReliefModeVal(modeSel.value)) atualizarPreview();
                                })
                                .catch(() => {
                                    depthAiPending = null;
                                    if (reliefInfoEl) reliefInfoEl.textContent = '⚠️ Não foi possível carregar IA Depth neste ambiente — usando Inflar Volume 3D.';
                                });
                        }
                    }
                }

                h01Relief = calcularAltura01(mask, rBuf, gBuf, bBuf, W, H, {
                    type: reliefType,
                    depth01,
                    detail: detailAmt,
                    smooth: smoothPasses,
                    invert: invertRelief
                });
                if (useLight3D || (reliefAoChk && reliefAoChk.checked) || (reliefOutlineChk && reliefOutlineChk.checked)) {
                    aplicarLuz3D(
                        h01Relief, mask, rBuf, gBuf, bBuf, W, H, maxZRelief,
                        Boolean(!reliefAoChk || reliefAoChk.checked),
                        Boolean(reliefOutlineChk && reliefOutlineChk.checked)
                    );
                }
                zGrid = (curMode === 'statue_3d') ? null : calcularZGrid(h01Relief, mask, W, H, maxZRelief, zStepCur);
            }

            const useLinear = (dMode === 'atkinson' || dMode === 'fs' || dMode === 'sierra');
            const lrBuf = useLinear ? new Float32Array(W * H) : null;
            const lgBuf = useLinear ? new Float32Array(W * H) : null;
            const lbBuf = useLinear ? new Float32Array(W * H) : null;
            if (useLinear) {
                for (let i = 0; i < W * H; i++) {
                    if (!mask[i]) continue;
                    lrBuf[i] = srgbToLin(rBuf[i]);
                    lgBuf[i] = srgbToLin(gBuf[i]);
                    lbBuf[i] = srgbToLin(bBuf[i]);
                }
            }

            const gridItems = new Array(W * H).fill(null);
            const deltaOut = { sum: 0, cnt: 0 };

            for (let y = 0; y < H; y++) {
                const rev = (dMode === 'fs' || dMode === 'sierra') && (y % 2 === 1);
                const xStart = rev ? W - 1 : 0;
                const xEnd = rev ? -1 : W;
                const xStep = rev ? -1 : 1;

                for (let x = xStart; x !== xEnd; x += xStep) {
                    const i = y * W + x;
                    if (!mask[i]) continue;

                    let oldR, oldG, oldB, oldLr = 0, oldLg = 0, oldLb = 0;
                    if (useLinear) {
                        oldLr = Math.max(0, Math.min(1, lrBuf[i]));
                        oldLg = Math.max(0, Math.min(1, lgBuf[i]));
                        oldLb = Math.max(0, Math.min(1, lbBuf[i]));
                        oldR = linToSrgb(oldLr);
                        oldG = linToSrgb(oldLg);
                        oldB = linToSrgb(oldLb);
                    } else {
                        oldR = Math.max(0, Math.min(255, rBuf[i]));
                        oldG = Math.max(0, Math.min(255, gBuf[i]));
                        oldB = Math.max(0, Math.min(255, bBuf[i]));
                        if (dMode === 'bayer4') {
                            const offB = ((BAYER4[y & 3][x & 3] / 16) - 0.5) * 28;
                            oldR = Math.max(0, Math.min(255, oldR + offB));
                            oldG = Math.max(0, Math.min(255, oldG + offB));
                            oldB = Math.max(0, Math.min(255, oldB + offB));
                        }
                    }

                    const chosen = encontrarCorMaisProximaHex(oldR, oldG, oldB, palette, {
                        organicMix: Boolean(orgMixChk && orgMixChk.checked),
                        preferTextured: famSel.value === 'HYBRID_ORG',
                        deltaOut,
                        x, y
                    });
                    gridItems[i] = chosen;

                    if (dMode === 'atkinson') {
                        const eR = Math.max(-0.22, Math.min(0.22, oldLr - chosen.linR)) / 8;
                        const eG = Math.max(-0.22, Math.min(0.22, oldLg - chosen.linG)) / 8;
                        const eB = Math.max(-0.22, Math.min(0.22, oldLb - chosen.linB)) / 8;
                        const pushA = (nx, ny) => {
                            if (nx < 0 || nx >= W || ny < 0 || ny >= H) return;
                            const ni = ny * W + nx;
                            if (!mask[ni]) return;
                            lrBuf[ni] += eR; lgBuf[ni] += eG; lbBuf[ni] += eB;
                        };
                        pushA(x + 1, y); pushA(x + 2, y);
                        pushA(x - 1, y + 1); pushA(x, y + 1); pushA(x + 1, y + 1);
                        pushA(x, y + 2);
                    } else if (dMode === 'sierra') {
                        const errR = Math.max(-0.22, Math.min(0.22, oldLr - chosen.linR));
                        const errG = Math.max(-0.22, Math.min(0.22, oldLg - chosen.linG));
                        const errB = Math.max(-0.22, Math.min(0.22, oldLb - chosen.linB));
                        const pushS = (nx, ny, w) => {
                            if (nx < 0 || nx >= W || ny < 0 || ny >= H) return;
                            const ni = ny * W + nx;
                            if (!mask[ni]) return;
                            lrBuf[ni] += errR * w; lgBuf[ni] += errG * w; lbBuf[ni] += errB * w;
                        };
                        pushS(x + xStep, y, 0.5);
                        pushS(x - xStep, y + 1, 0.25);
                        pushS(x, y + 1, 0.25);
                    } else if (dMode === 'fs') {
                        const errR = Math.max(-0.22, Math.min(0.22, oldLr - chosen.linR));
                        const errG = Math.max(-0.22, Math.min(0.22, oldLg - chosen.linG));
                        const errB = Math.max(-0.22, Math.min(0.22, oldLb - chosen.linB));
                        const pushFs = (nx, ny, w) => {
                            if (nx < 0 || nx >= W || ny < 0 || ny >= H) return;
                            const ni = ny * W + nx;
                            if (!mask[ni]) return;
                            lrBuf[ni] += errR * w; lgBuf[ni] += errG * w; lbBuf[ni] += errB * w;
                        };
                        pushFs(x + xStep, y, 7 / 16);
                        pushFs(x - xStep, y + 1, 3 / 16);
                        pushFs(x, y + 1, 5 / 16);
                        pushFs(x + xStep, y + 1, 1 / 16);
                    }
                }
            }

            // Despeckle pós-quantização: limpa pontos isolados de 1px em modo Limpo sem apagar olhos/contornos
            if (despeckleChk.checked && dMode === 'none') {
                const snap = gridItems.slice();
                for (let y = 1; y < H - 1; y++) {
                    for (let x = 1; x < W - 1; x++) {
                        const i = y * W + x;
                        const cur = snap[i];
                        if (!cur) continue;
                        const nbs = [snap[i - 1], snap[i + 1], snap[i - W], snap[i + W]];
                        const cntMap = new Map();
                        for (const nb of nbs) {
                            if (nb) cntMap.set(nb.spriteId, (cntMap.get(nb.spriteId) || 0) + 1);
                        }
                        for (const nb of nbs) {
                            if (!nb || nb.spriteId === cur.spriteId) continue;
                            if ((cntMap.get(nb.spriteId) || 0) >= 3 && Math.abs(cur.labL - nb.labL) < 22) {
                                gridItems[i] = nb;
                                break;
                            }
                        }
                    }
                }
            }

            const zBaseGrid = (curMode === 'relief_shell' && zGrid)
                ? calcularBaseCasca(zGrid, gridItems, W, H, zStepCur)
                : null;
            const statueMaxDepth = Math.max(1, Math.min(12, Math.round(maxZRelief)));
            const statueInfo = (curMode === 'statue_3d' && h01Relief)
                ? { ...calcularCamadasProfundidadeEstatua(h01Relief, gridItems, W, H, statueMaxDepth), maxDepth: statueMaxDepth }
                : null;

            const tempOut = document.createElement('canvas');
            tempOut.width = W; tempOut.height = H;
            const tCtx = tempOut.getContext('2d');
            const outData = tCtx.createImageData(W, H);
            const pixels = [];
            const colorCount = new Map();
            let totalMobis = 0;
            let solidTotal = 0;

            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    const chosen = gridItems[i];
                    if (!chosen) continue;
                    const pz = zGrid ? zGrid[i] : 0;
                    const zBase = zBaseGrid ? zBaseGrid[i] : 0;
                    let zLayers = null;
                    let depthLayers = null;
                    let stackCnt = 1;
                    if (curMode === 'statue_3d' && statueInfo) {
                        const dB = statueInfo.dBackGrid[i];
                        const dF = statueInfo.dFrontGrid[i];
                        depthLayers = [];
                        for (let d = dB; d <= dF; d++) depthLayers.push(d);
                        stackCnt = depthLayers.length;
                        solidTotal += (dF + 1);
                    } else if (curMode === 'relief_solid') {
                        zLayers = camadasColuna(0, pz, zStepCur);
                        stackCnt = zLayers.length;
                    } else if (curMode === 'relief_shell') {
                        zLayers = camadasColuna(zBase, pz, zStepCur);
                        stackCnt = zLayers.length;
                        solidTotal += camadasColuna(0, pz, zStepCur).length;
                    } else if (curMode === 'both') {
                        stackCnt = 2;
                    }
                    pixels.push({ col: x, row: y, item: chosen, z: pz, zBase, zLayers, depthLayers, stackCnt });
                    colorCount.set(chosen.spriteId, (colorCount.get(chosen.spriteId) || 0) + stackCnt);
                    totalMobis += stackCnt;
                    outData.data[i * 4] = chosen.r;
                    outData.data[i * 4 + 1] = chosen.g;
                    outData.data[i * 4 + 2] = chosen.b;
                    outData.data[i * 4 + 3] = 255;
                }
            }
            tCtx.putImageData(outData, 0, 0);

            if (isReliefMode && reliefInfoEl && reliefType !== 'ai' && !(reliefType === 'map' && !depthMapImg)) {
                if (curMode === 'statue_3d') {
                    const econ = Math.max(0, solidTotal - totalMobis);
                    reliefInfoEl.textContent = `🗿 Estátua 3D Em Pé (${statueMaxDepth + 1} tiles prof. · alt ~${roundZ2(H * zStepCur)} Z): ${totalMobis} blocos (economizou ${econ} internos!)`;
                } else if (curMode === 'relief_shell') {
                    const econ = Math.max(0, solidTotal - totalMobis);
                    reliefInfoEl.textContent = `💎 Casca Inteligente: ${totalMobis} blocos (economizou ${econ} blocos ocultos vs Maciça!)`;
                } else if (curMode === 'relief_float') {
                    reliefInfoEl.textContent = `🏔️ Relevo Flutuante: ${totalMobis} blocos (1 bloco/pixel posicionado no Z 3D)`;
                } else if (curMode === 'relief_solid') {
                    reliefInfoEl.textContent = `🧱 Escultura Maciça: ${totalMobis} blocos empilhados do chão ao topo`;
                }
            }

            const ctxO = prevOrig.getContext('2d');
            ctxO.imageSmoothingEnabled = false;
            ctxO.clearRect(0, 0, prevOrig.width, prevOrig.height);
            const scale = Math.min(prevOrig.width / W, prevOrig.height / H);
            const dw = W * scale, dh = H * scale;
            const dx = (prevOrig.width - dw) * 0.5, dy = (prevOrig.height - dh) * 0.5;
            ctxO.drawImage(srcCanvas, dx, dy, dw, dh);

            const ctxP = prevOut.getContext('2d');
            ctxP.imageSmoothingEnabled = false;
            ctxP.clearRect(0, 0, prevOut.width, prevOut.height);
            if (isoToggleChk.checked) {
                desenharPreviewIsometrico(ctxP, W, H, gridItems, curMode, zGrid, zBaseGrid, zStepCur, statueInfo);
            } else {
                ctxP.drawImage(tempOut, dx, dy, dw, dh);
            }

            let custoTotal = 0;
            let custoDiamantes = 0;
            let semCatalogo = 0;
            colorCount.forEach((cnt, sid) => {
                const info = spriteCatalogCache[`S_${sid}`];
                if (info) {
                    custoTotal += (info.credits || 0) * cnt;
                    custoDiamantes += (info.points || 0) * cnt;
                } else {
                    semCatalogo++;
                }
            });

            lastPixelsGrid = { W, H, pixels };
            applyBtn.disabled = pixels.length === 0;
            applyBtn.style.opacity = pixels.length > 0 ? '1' : '0.5';

            const curMax = Math.max(W, H);
            if (sizeSlider) sizeSlider.value = String(curMax);
            if (sizeSliderVal) sizeSliderVal.textContent = `${curMax}px`;
            atualizarHighlightTamanho(curMax);
            const fpNow = calcularFootprintAtual(W, H);
            centralizarNoQuartoSeLivre(fpNow.fpW, fpNow.fpH);
            renderizarFloorNoQuarto();

            const topMobisTxt = (famSel.value === 'TEXTURED_ORG' || famSel.value === 'HYBRID_ORG')
                ? (() => {
                    const top = [...colorCount.entries()]
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 4)
                        .map(([sid, cnt]) => {
                            const nm = (texturedMobiMap.get(sid)?.name || furniHexMap.get(sid)?.name || `#${sid}`);
                            return `${cnt}× ${nm}`;
                        }).join(', ');
                    return top ? `<br><span style="color:#94a3b8;font-size:10px;">🌿 Mobis: ${top}</span>` : '';
                })()
                : '';

            const dimBadge = custoDiamantes > 0
                ? ` · <span style="color:#f87171;">💎 ${custoDiamantes} diamantes (ative 🪙 Só Moedas!)</span>`
                : ` · <span style="color:#fde047;">🪙 0 diamantes</span>`;

            const avgDe = deltaOut.cnt > 0 ? (deltaOut.sum / deltaOut.cnt) : 0;
            const fidelidadePct = Math.max(0, Math.min(100, 100 - avgDe * 2.2));
            const fidBadge = ` · <span style="color:#38bdf8;">🎯 Fidelidade: <b>${fidelidadePct.toFixed(1)}%</b></span>`;

            statusEl.innerHTML =
                `🧱 <b>${totalMobis} blocos</b> (${colorCount.size} mobis/cores) · ` +
                (semCatalogo === 0
                    ? `<span style="color:#4ade80;">💰 ~${custoTotal} moedas na loja</span>`
                    : `<span style="color:#fbbf24;">⚠️ ${semCatalogo} item(ns) — clique 🔄 Atualizar Paleta p/ mapear preços</span>`) +
                fidBadge +
                dimBadge +
                topMobisTxt;
        }

        const atualizarHighlightTamanho = (maxDim) => {
            const mapa = [
                [szPBtn, 20],
                [szMBtn, 34],
                [szGBtn, 48],
                [szXGBtn, 62]
            ];
            for (const [btn, val] of mapa) {
                if (!btn) continue;
                const ativo = Math.abs(maxDim - val) <= 1;
                btn.style.background = ativo ? '#059669' : '#262b38';
                btn.style.borderColor = ativo ? '#34d399' : '#3b4254';
                btn.style.color = '#fff';
            }
        };

        const sincronizarSliderTamanho = () => {
            const cur = Math.max(8, Math.min(64, Math.max(parseInt(wIn.value, 10) || 44, parseInt(hIn.value, 10) || 44)));
            if (sizeSlider) sizeSlider.value = String(cur);
            if (sizeSliderVal) sizeSliderVal.textContent = `${cur}px`;
            atualizarHighlightTamanho(cur);
        };

        const atualizarUIStatusOrientacao = () => {
            if (flipHBtn) {
                flipHBtn.style.background = flipH ? '#0284c7' : '#262b38';
                flipHBtn.style.borderColor = flipH ? '#38bdf8' : '#3b4254';
                flipHBtn.style.color = '#fff';
            }
            if (flipVBtn) {
                flipVBtn.style.background = flipV ? '#0284c7' : '#262b38';
                flipVBtn.style.borderColor = flipV ? '#38bdf8' : '#3b4254';
                flipVBtn.style.color = '#fff';
            }
            if (swapAxisBtn) {
                const ax = axisSel.value === 'y' ? 'Y' : 'X';
                swapAxisBtn.textContent = `🧱 Parede: ${ax}`;
            }
            if (rotBadgeEl) {
                const parts = [`${rotDeg}°`];
                if (flipH) parts.push('⇄');
                if (flipV) parts.push('⇅');
                rotBadgeEl.textContent = parts.join(' · ');
            }
        };

        popularFamilias();
        sincronizarSliderTamanho();
        atualizarUIStatusOrientacao();
        const fpInit = calcularFootprintAtual();
        centralizarNoQuartoSeLivre(fpInit.fpW, fpInit.fpH);
        renderizarFloorNoQuarto();

        syncBtn.onclick = async () => {
            syncBtn.disabled = true;
            const total = await sincronizarPaletaColoridaLoja(statusEl);
            syncBtn.textContent = `🔄 Atualizar Paleta da Loja (${total})`;
            syncBtn.disabled = false;
            popularFamilias();
            if (loadedImg) {
                atualizarPreview();
            } else {
                const mapCount = [...furniHexMap.keys()].filter(id => spriteCatalogCache[`S_${id}`]).length;
                statusEl.innerHTML = `✅ <b>${total} cores HEX</b> prontas (${mapCount} já mapeadas com preço da loja)! Agora escolha uma imagem.`;
            }
        };

        if (scanTexturedBtn) {
            scanTexturedBtn.onclick = async () => {
                scanTexturedBtn.disabled = true;
                const totalTex = await escanearMobisTexturizadosDaLoja(statusEl);
                scanTexturedBtn.textContent = `🌿 Escanear Mobis (${totalTex})`;
                scanTexturedBtn.disabled = false;
                popularFamilias();
                if (famSel.value !== 'TEXTURED_ORG' && famSel.value !== 'HYBRID_ORG') {
                    famSel.value = 'HYBRID_ORG';
                }
                if (loadedImg) atualizarPreview();
            };
        }

        fileIn.onchange = (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const img = new Image();
            img.onload = () => {
                loadedImg = img;
                depthAiCache.clear();
                depthAiPending = null;
                if (aspectChk.checked) {
                    const subj = prepararImagemOrientada();
                    const maxDim = Math.max(8, Math.min(64, parseInt(wIn.value, 10) || 40));
                    if (subj.w >= subj.h) {
                        wIn.value = maxDim;
                        hIn.value = Math.max(4, Math.round((subj.h / subj.w) * maxDim));
                    } else {
                        hIn.value = maxDim;
                        wIn.value = Math.max(4, Math.round((subj.w / subj.h) * maxDim));
                    }
                }
                atualizarPreview();
            };
            img.src = URL.createObjectURL(file);
        };

        wIn.oninput = () => {
            if (loadedImg && aspectChk.checked) {
                const sw = croppedSubjectInfo ? croppedSubjectInfo.w : loadedImg.width;
                const sh = croppedSubjectInfo ? croppedSubjectInfo.h : loadedImg.height;
                const w = Math.max(4, Math.min(64, parseInt(wIn.value, 10) || 40));
                hIn.value = Math.max(4, Math.min(64, Math.round((sh / sw) * w)));
            }
            sincronizarSliderTamanho();
            if (loadedImg) atualizarPreview();
            else renderizarFloorNoQuarto();
        };
        hIn.oninput = () => {
            if (loadedImg && aspectChk.checked) {
                const sw = croppedSubjectInfo ? croppedSubjectInfo.w : loadedImg.width;
                const sh = croppedSubjectInfo ? croppedSubjectInfo.h : loadedImg.height;
                const h = Math.max(4, Math.min(64, parseInt(hIn.value, 10) || 40));
                wIn.value = Math.max(4, Math.min(64, Math.round((sw / sh) * h)));
            }
            sincronizarSliderTamanho();
            if (loadedImg) atualizarPreview();
            else renderizarFloorNoQuarto();
        };
        if (depthFileIn) {
            depthFileIn.onchange = (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const dImg = new Image();
                dImg.onload = () => {
                    depthMapImg = dImg;
                    if (reliefTypeSel) reliefTypeSel.value = 'map';
                    if (loadedImg) atualizarPreview();
                };
                dImg.src = URL.createObjectURL(file);
            };
        }

        [famSel, modeSel, axisSel, zStepIn, bgSel, autoCropChk, ditherModeSel, scaleModeSel, despeckleChk, isoToggleChk, orgMixChk, onlyCoinsChk, reliefTypeSel, reliefInvChk, reliefLightChk, reliefAoChk, reliefOutlineChk].forEach(el => {
            if (!el) return;
            el.onchange = () => {
                if (el === modeSel) {
                    const isRel = isReliefModeVal(modeSel.value);
                    if (reliefRow) reliefRow.style.display = isRel ? 'flex' : 'none';
                    if (isRel && isoToggleChk) isoToggleChk.checked = true;
                }
                if (depthLabel) depthLabel.style.display = (isReliefModeVal(modeSel.value) && reliefTypeSel?.value === 'map') ? 'inline-block' : 'none';
                atualizarUIStatusOrientacao();
                if (loadedImg) atualizarPreview();
                else renderizarFloorNoQuarto();
            };
        });
        [reliefZIn, reliefSmoothIn, reliefDetailIn].forEach(el => {
            if (!el) return;
            el.oninput = () => {
                if (reliefZValEl && reliefZIn) reliefZValEl.textContent = (parseFloat(reliefZIn.value) || 4.0).toFixed(1);
                if (reliefSmoothValEl && reliefSmoothIn) reliefSmoothValEl.textContent = reliefSmoothIn.value;
                if (reliefDetailValEl && reliefDetailIn) reliefDetailValEl.textContent = `${reliefDetailIn.value}%`;
                if (loadedImg) atualizarPreview();
            };
        });
        [contrastIn, satIn, sharpIn].forEach(el => { el.oninput = atualizarPreview; });

        const aplicarPresetDim = (maxDim) => {
            const clamped = Math.max(8, Math.min(64, Math.round(maxDim)));
            if (loadedImg && aspectChk.checked) {
                const subj = croppedSubjectInfo || prepararImagemOrientada();
                if (subj.w >= subj.h) {
                    wIn.value = clamped;
                    hIn.value = Math.max(4, Math.round((subj.h / subj.w) * clamped));
                } else {
                    hIn.value = clamped;
                    wIn.value = Math.max(4, Math.round((subj.w / subj.h) * clamped));
                }
            } else if (!loadedImg || aspectChk.checked) {
                wIn.value = clamped;
                hIn.value = clamped;
            }
            if (sizeSlider) sizeSlider.value = String(clamped);
            if (sizeSliderVal) sizeSliderVal.textContent = `${clamped}px`;
            atualizarHighlightTamanho(clamped);
            const fp = calcularFootprintAtual(parseInt(wIn.value, 10), parseInt(hIn.value, 10));
            centralizarNoQuartoSeLivre(fp.fpW, fp.fpH);
            if (loadedImg) atualizarPreview();
            else renderizarFloorNoQuarto();
        };

        const ajustarTamanhoAoQuarto = () => {
            const rect = encontrarMaiorRetanguloAndavel();
            const mode = modeSel.value;
            const axis = axisSel.value;
            const maxUsableW = Math.max(4, Math.min(64, rect.w - (mode === 'both' && axis === 'y' ? 1 : 0)));
            const maxUsableH = Math.max(4, Math.min(64, rect.h - (mode === 'both' && axis === 'x' ? 1 : 0)));

            let targetW = maxUsableW, targetH = maxUsableH;
            if (loadedImg) {
                const subj = croppedSubjectInfo || prepararImagemOrientada();
                const ratio = subj.w / Math.max(1, subj.h);
                if (mode === 'stand') {
                    const span = axis === 'x' ? maxUsableW : maxUsableH;
                    if (ratio >= 1) {
                        targetW = span;
                        targetH = Math.max(4, Math.min(64, Math.round(span / ratio)));
                    } else {
                        targetW = Math.max(4, Math.min(span, Math.round(64 * ratio)));
                        targetH = Math.max(4, Math.min(64, Math.round(targetW / ratio)));
                    }
                } else {
                    if (maxUsableW / Math.max(1, maxUsableH) >= ratio) {
                        targetH = maxUsableH;
                        targetW = Math.max(4, Math.min(64, Math.round(targetH * ratio)));
                    } else {
                        targetW = maxUsableW;
                        targetH = Math.max(4, Math.min(64, Math.round(targetW / ratio)));
                    }
                }
            } else if (aspectChk.checked) {
                const side = mode === 'stand' ? (axis === 'x' ? maxUsableW : maxUsableH) : Math.min(maxUsableW, maxUsableH);
                targetW = side;
                targetH = side;
            }

            wIn.value = targetW;
            hIn.value = targetH;
            const fp = calcularFootprintAtual(targetW, targetH);
            roomPosX = Math.max(0, rect.x + Math.floor((rect.w - fp.fpW) / 2));
            roomPosY = Math.max(0, rect.y + Math.floor((rect.h - fp.fpH) / 2));
            roomHasUserMoved = true;
            sincronizarSliderTamanho();
            if (loadedImg) atualizarPreview();
            else renderizarFloorNoQuarto();
        };

        if (szPBtn) szPBtn.onclick = () => aplicarPresetDim(20);
        if (szMBtn) szMBtn.onclick = () => aplicarPresetDim(34);
        if (szGBtn) szGBtn.onclick = () => aplicarPresetDim(48);
        if (szXGBtn) szXGBtn.onclick = () => aplicarPresetDim(62);
        if (szFitBtn) szFitBtn.onclick = ajustarTamanhoAoQuarto;
        if (sizeSlider) {
            sizeSlider.oninput = () => {
                aplicarPresetDim(parseInt(sizeSlider.value, 10) || 44);
            };
        }

        const aplicarGiroEAtualizar = (deltaDeg) => {
            rotDeg = (rotDeg + deltaDeg + 360) % 360;
            if (Math.abs(deltaDeg) === 90 || Math.abs(deltaDeg) === 270) {
                const oldW = wIn.value, oldH = hIn.value;
                wIn.value = oldH;
                hIn.value = oldW;
            }
            sincronizarSliderTamanho();
            atualizarUIStatusOrientacao();
            if (loadedImg) atualizarPreview();
            else {
                const fp = calcularFootprintAtual();
                centralizarNoQuartoSeLivre(fp.fpW, fp.fpH);
                renderizarFloorNoQuarto();
            }
        };

        if (rotCcwBtn) rotCcwBtn.onclick = () => aplicarGiroEAtualizar(-90);
        if (rotCwBtn) rotCwBtn.onclick = () => aplicarGiroEAtualizar(90);
        if (flipHBtn) flipHBtn.onclick = () => {
            flipH = !flipH;
            atualizarUIStatusOrientacao();
            if (loadedImg) atualizarPreview();
            else renderizarFloorNoQuarto();
        };
        if (flipVBtn) flipVBtn.onclick = () => {
            flipV = !flipV;
            atualizarUIStatusOrientacao();
            if (loadedImg) atualizarPreview();
            else renderizarFloorNoQuarto();
        };
        if (swapAxisBtn) swapAxisBtn.onclick = () => {
            axisSel.value = axisSel.value === 'x' ? 'y' : 'x';
            atualizarUIStatusOrientacao();
            if (loadedImg) atualizarPreview();
            else renderizarFloorNoQuarto();
        };
        if (rotResetBtn) rotResetBtn.onclick = () => {
            const wasSwapped = (rotDeg === 90 || rotDeg === 270);
            rotDeg = 0; flipH = false; flipV = false;
            if (wasSwapped) {
                const oldW = wIn.value, oldH = hIn.value;
                wIn.value = oldH;
                hIn.value = oldW;
            }
            sincronizarSliderTamanho();
            atualizarUIStatusOrientacao();
            if (loadedImg) atualizarPreview();
            else renderizarFloorNoQuarto();
        };

        let isDraggingRoom = false;
        let dragOffX = 0, dragOffY = 0;
        const coordsDoEventoCanvas = (evt) => {
            if (!roomCanvas || !roomCanvasMeta) return null;
            const r = roomCanvas.getBoundingClientRect ? roomCanvas.getBoundingClientRect() : { left: 0, top: 0, width: roomCanvas.width, height: roomCanvas.height };
            const scaleX = roomCanvas.width / Math.max(1, r.width);
            const scaleY = roomCanvas.height / Math.max(1, r.height);
            const cx = (evt.clientX - r.left) * scaleX - roomCanvasMeta.offX;
            const cy = (evt.clientY - r.top) * scaleY - roomCanvasMeta.offY;
            return {
                tx: Math.floor(cx / roomCanvasMeta.cell),
                ty: Math.floor(cy / roomCanvasMeta.cell)
            };
        };

        if (roomCanvas) {
            roomCanvas.onmousedown = (evt) => {
                const pos = coordsDoEventoCanvas(evt);
                if (!pos) return;
                const fp = calcularFootprintAtual();
                isDraggingRoom = true;
                roomHasUserMoved = true;
                roomCanvas.style.cursor = 'grabbing';
                if (pos.tx >= roomPosX && pos.tx < roomPosX + fp.fpW && pos.ty >= roomPosY && pos.ty < roomPosY + fp.fpH) {
                    dragOffX = pos.tx - roomPosX;
                    dragOffY = pos.ty - roomPosY;
                } else {
                    dragOffX = Math.floor(fp.fpW / 2);
                    dragOffY = Math.floor(fp.fpH / 2);
                    roomPosX = Math.max(-2, Math.min(liveW - 1, pos.tx - dragOffX));
                    roomPosY = Math.max(-2, Math.min(liveH - 1, pos.ty - dragOffY));
                    renderizarFloorNoQuarto();
                }
            };
            roomCanvas.onmousemove = (evt) => {
                if (!isDraggingRoom) return;
                const pos = coordsDoEventoCanvas(evt);
                if (!pos) return;
                const nx = Math.max(-2, Math.min(liveW - 1, pos.tx - dragOffX));
                const ny = Math.max(-2, Math.min(liveH - 1, pos.ty - dragOffY));
                if (nx !== roomPosX || ny !== roomPosY) {
                    roomPosX = nx;
                    roomPosY = ny;
                    renderizarFloorNoQuarto();
                }
            };
            const pararDragRoom = () => {
                isDraggingRoom = false;
                roomCanvas.style.cursor = 'grab';
            };
            roomCanvas.onmouseup = pararDragRoom;
            roomCanvas.onmouseleave = pararDragRoom;
        }

        const onModalKey = (e) => {
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
            let moved = false;
            if (e.key === 'ArrowLeft') { roomPosX--; moved = true; }
            else if (e.key === 'ArrowRight') { roomPosX++; moved = true; }
            else if (e.key === 'ArrowUp') { roomPosY--; moved = true; }
            else if (e.key === 'ArrowDown') { roomPosY++; moved = true; }
            if (moved) {
                e.preventDefault();
                roomHasUserMoved = true;
                renderizarFloorNoQuarto();
            }
        };
        window.addEventListener('keydown', onModalKey);

        const fecharModal = () => {
            window.removeEventListener('keydown', onModalKey);
            modal.remove();
        };

        preAvatarBtn.onclick = () => {
            scaleModeSel.value = 'dominant';
            ditherModeSel.value = 'none';
            despeckleChk.checked = true;
            contrastIn.value = '10'; satIn.value = '12'; sharpIn.value = '15';
            if ((parseInt(wIn.value, 10) || 44) < 52 && (parseInt(hIn.value, 10) || 44) < 52) {
                aplicarPresetDim(56);
                return;
            }
            atualizarPreview();
        };
        prePhotoBtn.onclick = () => {
            scaleModeSel.value = 'multistep';
            ditherModeSel.value = 'sierra';
            despeckleChk.checked = false;
            contrastIn.value = '12'; satIn.value = '12'; sharpIn.value = '30';
            if ((parseInt(wIn.value, 10) || 44) < 52 && (parseInt(hIn.value, 10) || 44) < 52) {
                aplicarPresetDim(60);
                return;
            }
            atualizarPreview();
        };
        preRetroBtn.onclick = () => {
            scaleModeSel.value = 'dominant';
            ditherModeSel.value = 'bayer4';
            despeckleChk.checked = false;
            contrastIn.value = '8'; satIn.value = '15'; sharpIn.value = '10';
            atualizarPreview();
        };
        if (preSculptBtn) {
            preSculptBtn.onclick = () => {
                famSel.value = 'HYBRID_ORG';
                modeSel.value = 'statue_3d';
                zStepIn.value = '0.75';
                if (reliefTypeSel) reliefTypeSel.value = 'inflate';
                if (reliefZIn) reliefZIn.value = '2.0';
                if (reliefSmoothIn) reliefSmoothIn.value = '2';
                if (reliefDetailIn) reliefDetailIn.value = '45';
                if (reliefLightChk) reliefLightChk.checked = false;
                if (reliefAoChk) reliefAoChk.checked = true;
                if (reliefOutlineChk) reliefOutlineChk.checked = false;
                if (orgMixChk) orgMixChk.checked = false;
                if (reliefRow) reliefRow.style.display = 'flex';
                if (isoToggleChk) isoToggleChk.checked = true;
                scaleModeSel.value = 'dominant';
                ditherModeSel.value = 'none';
                despeckleChk.checked = false;
                contrastIn.value = '6'; satIn.value = '0'; sharpIn.value = '20';
                if ((parseInt(wIn.value, 10) || 44) < 52 && (parseInt(hIn.value, 10) || 44) < 52) {
                    aplicarPresetDim(60);
                    return;
                }
                if (loadedImg) atualizarPreview();
                else renderizarFloorNoQuarto();
            };
        }
        if (preBlondBtn) {
            preBlondBtn.onclick = () => {
                famSel.value = 'HYBRID_ORG';
                modeSel.value = 'statue_3d';
                zStepIn.value = '0.75';
                if (reliefTypeSel) reliefTypeSel.value = 'inflate';
                if (reliefZIn) reliefZIn.value = '3.0';
                if (reliefSmoothIn) reliefSmoothIn.value = '2';
                if (reliefDetailIn) reliefDetailIn.value = '40';
                if (reliefLightChk) reliefLightChk.checked = true;
                if (reliefAoChk) reliefAoChk.checked = true;
                if (reliefOutlineChk) reliefOutlineChk.checked = false;
                if (orgMixChk) orgMixChk.checked = true;
                if (reliefRow) reliefRow.style.display = 'flex';
                if (isoToggleChk) isoToggleChk.checked = true;
                scaleModeSel.value = 'multistep';
                ditherModeSel.value = 'atkinson';
                despeckleChk.checked = false;
                contrastIn.value = '6'; satIn.value = '0'; sharpIn.value = '25';
                if (loadedImg) atualizarPreview();
                else renderizarFloorNoQuarto();
            };
        }

        document.getElementById('px-close').onclick = fecharModal;
        modal.addEventListener('click', (e) => { if (e.target === modal) fecharModal(); });

        if (floorMobisBtn) {
            floorMobisBtn.onclick = async () => {
                const extraTiles = [];
                if (lastPixelsGrid && lastPixelsGrid.pixels.length > 0) {
                    const fp = calcularFootprintAtual();
                    if (fp.mode === 'statue_3d') {
                        for (const p of lastPixelsGrid.pixels) {
                            for (const d of (p.depthLayers || [0])) {
                                extraTiles.push({
                                    x: roomPosX + (fp.standAxis === 'x' ? p.col : d),
                                    y: roomPosY + (fp.standAxis === 'x' ? d : p.col)
                                });
                            }
                        }
                    } else if (fp.mode === 'floor' || fp.mode === 'both' || isReliefModeVal(fp.mode)) {
                        for (const p of lastPixelsGrid.pixels) {
                            extraTiles.push({
                                x: roomPosX + p.col + fp.floorOffX,
                                y: roomPosY + p.row + fp.floorOffY
                            });
                        }
                    }
                    if (fp.mode === 'stand' || fp.mode === 'both') {
                        const cols = new Set(lastPixelsGrid.pixels.map(p => p.col));
                        for (const col of cols) {
                            extraTiles.push({
                                x: roomPosX + (fp.standAxis === 'x' ? col : 0),
                                y: roomPosY + (fp.standAxis === 'x' ? 0 : col)
                            });
                        }
                    }
                }
                const res = await aplicarFloorApenasMobis({ extraTiles, statusTargetEl: statusEl });
                if (res && res.floorplan) {
                    const updated = res.floorplan.split('\r');
                    liveLines.length = 0;
                    liveLines.push(...updated);
                    renderizarFloorNoQuarto();
                }
            };
        }

        applyBtn.onclick = async () => {
            if (!lastPixelsGrid || lastPixelsGrid.pixels.length === 0) return;
            const { W, H, pixels } = lastPixelsGrid;
            const mode = modeSel.value;
            const axis = axisSel.value;
            const zStep = Math.max(0.2, Math.min(3.0, parseFloat(zStepIn.value) || 1.0));
            const novoFloor = [];
            let fakeId = 9000000;

            const rotHash = (col, row) => [0, 2, 4, 6][(((col * 73856093) ^ (row * 19349663)) >>> 0) & 3];
            const useOrgDir = Boolean(orgMixChk && orgMixChk.checked);

            if (mode === 'statue_3d') {
                for (const p of pixels) {
                    const zVal = roundZ2((H - 1 - p.row) * zStep);
                    const ds = (p.depthLayers && p.depthLayers.length) ? p.depthLayers : [0];
                    for (const d of ds) {
                        const px = axis === 'x' ? p.col : d;
                        const py = axis === 'x' ? d : p.col;
                        novoFloor.push({
                            id: fakeId++,
                            spriteId: p.item.spriteId,
                            spriteName: p.item.name,
                            type: 'S',
                            key: `S_${p.item.spriteId}`,
                            x: px,
                            y: py,
                            dir: (useOrgDir || p.item.isTextured) ? rotHash(p.col + d, p.row) : 0,
                            z: zVal,
                            stackH: zStep,
                            extra: 0,
                            dataType: 0,
                            stuffFlags: 0,
                            stuffData: '0',
                            state: '0'
                        });
                    }
                }
            } else if (mode === 'floor' || mode === 'both' || isReliefModeVal(mode)) {
                for (const p of pixels) {
                    const pDir = (useOrgDir || p.item.isTextured) ? rotHash(p.col, p.row) : 0;
                    if (mode === 'relief_solid' || mode === 'relief_shell') {
                        const zs = (p.zLayers && p.zLayers.length) ? p.zLayers : [roundZ2(p.z || 0)];
                        for (const zCur of zs) {
                            novoFloor.push({
                                id: fakeId++,
                                spriteId: p.item.spriteId,
                                spriteName: p.item.name,
                                type: 'S',
                                key: `S_${p.item.spriteId}`,
                                x: p.col,
                                y: p.row,
                                dir: pDir,
                                z: zCur,
                                stackH: zStep,
                                extra: 0,
                                dataType: 0,
                                stuffFlags: 0,
                                stuffData: '0',
                                state: '0'
                            });
                        }
                    } else {
                        novoFloor.push({
                            id: fakeId++,
                            spriteId: p.item.spriteId,
                            spriteName: p.item.name,
                            type: 'S',
                            key: `S_${p.item.spriteId}`,
                            x: p.col,
                            y: p.row,
                            dir: pDir,
                            z: (mode === 'relief_float') ? roundZ2(p.z || 0) : 0,
                            stackH: zStep,
                            extra: 0,
                            dataType: 0,
                            stuffFlags: 0,
                            stuffData: '0',
                            state: '0'
                        });
                    }
                }
            }

            if (mode === 'stand' || mode === 'both') {
                // No modo 'both', o painel em pé fica 1 tile atrás (ou ao lado) do desenho do chão igual à foto!
                const baseStandY = mode === 'both' ? 0 : 0;
                const floorOffset = mode === 'both' ? 1 : 0;
                if (mode === 'both') {
                    // Empurra o desenho do chão 1 tile para frente para o painel em pé ficar encostado atrás sem sobrepor!
                    for (const f of novoFloor) {
                        if (axis === 'x') f.y += 1;
                        else f.x += 1;
                    }
                }
                for (const p of pixels) {
                    const zVal = roundZ2((H - 1 - p.row) * zStep);
                    const px = axis === 'x' ? p.col : baseStandY;
                    const py = axis === 'x' ? baseStandY : p.col;
                    novoFloor.push({
                        id: fakeId++,
                        spriteId: p.item.spriteId,
                        spriteName: p.item.name,
                        type: 'S',
                        key: `S_${p.item.spriteId}`,
                        x: px,
                        y: py,
                        dir: 0,
                        z: zVal,
                        stackH: zStep,
                        extra: 0,
                        dataType: 0,
                        stuffFlags: 0,
                        stuffData: '0',
                        state: '0'
                    });
                }
            }

            const destTile = liveRoom.floorplan ? getFloorTileInfo(liveRoom.floorplan, roomPosX, roomPosY) : { valido: false, z: 0 };
            const destZ = destTile.valido ? destTile.z : 0;
            const useLivePos = Boolean(liveRoom.floorplan);

            roomData = {
                ...criarSalaVazia(),
                isPixelArt: true,
                floorFurni: novoFloor
            };
            roomFloorTempInfo = { qtd: 0, tilesAbertos: 0, tilesRebaixados: 0, floorTemp: '' };
            areaOffset = {
                active: true,
                dx: useLivePos ? roomPosX : 0,
                dy: useLivePos ? roomPosY : 0,
                dz: useLivePos ? destZ : 0,
                origMinX: 0,
                origMinY: 0,
                width: calcularFootprintAtual(W, H).fpW,
                height: calcularFootprintAtual(W, H).fpH,
                baseFloorZ: 0,
                ignoreWalls: true
            };
            await salvarQuartoPersistente(roomData);
            atualizarBotoesFloor();
            atualizarBotaoArea();
            refreshOverview();
            updateUIStatus(
                useLivePos
                    ? `🎨 Pixel Art posicionada em (${roomPosX},${roomPosY}) (${novoFloor.length} blocos)! Clique em 1. Comprar e 3. Construir (ou 📐 Área p/ ajustar).`
                    : `🎨 Pixel Art pronta (${novoFloor.length} blocos)! Entre no quarto e clique em 📐 Área ou 1. Comprar e 3. Construir!`
            );
            fecharModal();
        };
    }

    // ==========================================
    // 17. FERRAMENTAS EXTRAS (RECOLHER / MOVER EM LOTE / WIRED MANUAL)
    // ==========================================
    async function recolherMobisQuarto(modo = 'all', filtroTxt = '') {
        if (rodando) return alert('Ja existe uma acao em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');

        const floorList = (liveRoom.floorFurni || []).map(m => ({ ...m, isWall: false }));
        const wallList = (liveRoom.wallFurni || []).map(m => ({ ...m, isWall: true }));
        let alvo = [];
        const q = filtroTxt.trim().toLowerCase();

        if (modo === 'floor') alvo = floorList;
        else if (modo === 'wall') alvo = wallList;
        else if (modo === 'filter') {
            if (!q) return alert('Digite parte do nome ou key do mobi para filtrar.');
            alvo = [...floorList, ...wallList].filter(m =>
                String(m.name || '').toLowerCase().includes(q) ||
                String(m.key || '').toLowerCase().includes(q)
            );
        } else {
            alvo = [...floorList, ...wallList];
        }

        if (alvo.length === 0) return updateUIStatus('Nenhum mobi correspondente no quarto atual.');
        if (!confirm(`Recolher ${alvo.length} mobi(s) para o inventario?`)) return;

        rodando = true;
        abortTask = false;
        try {
            for (let i = 0; i < alvo.length; i++) {
                if (abortTask) break;
                const m = alvo[i];
                enviarWS(buildPickupPacket(m.id, m.isWall));
                showProgress(i + 1, alvo.length);
                if (i % 5 === 0 || i === alvo.length - 1) {
                    updateUIStatus(`Recolhendo [${i + 1}/${alvo.length}]...`);
                }
                await sleep(45);
            }
            updateUIStatus(abortTask ? 'Recolhimento interrompido.' : `${alvo.length} mobi(s) recolhidos.`);
        } finally {
            rodando = false;
            refreshOverview();
        }
    }

    async function deslocarMobisQuarto(dx, dy) {
        if (rodando) return alert('Ja existe uma acao em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');
        const floorList = liveRoom.floorFurni || [];
        if (floorList.length === 0) return updateUIStatus('Nenhum mobi de chao no quarto atual.');
        if (!dx && !dy) return;

        rodando = true;
        abortTask = false;
        try {
            for (let i = 0; i < floorList.length; i++) {
                if (abortTask) break;
                const m = floorList[i];
                enviarWS(buildMoveFloorPacket(Number(m.id), m.x + dx, m.y + dy, m.dir));
                showProgress(i + 1, floorList.length);
                if (i % 5 === 0 || i === floorList.length - 1) {
                    updateUIStatus(`Deslocando mobis [${i + 1}/${floorList.length}]...`);
                }
                await sleep(55);
            }
            updateUIStatus(abortTask ? 'Deslocamento interrompido.' : `${floorList.length} mobis deslocados (${dx >= 0 ? '+' : ''}${dx}, ${dy >= 0 ? '+' : ''}${dy}).`);
        } finally {
            rodando = false;
        }
    }

    async function girarMobisQuarto() {
        if (rodando) return alert('Ja existe uma acao em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');
        const floorList = liveRoom.floorFurni || [];
        if (floorList.length === 0) return updateUIStatus('Nenhum mobi de chao no quarto atual.');

        rodando = true;
        abortTask = false;
        try {
            for (let i = 0; i < floorList.length; i++) {
                if (abortTask) break;
                const m = floorList[i];
                const nextDir = ((Number(m.dir) || 0) + 2) % 8;
                enviarWS(buildMoveFloorPacket(Number(m.id), m.x, m.y, nextDir));
                showProgress(i + 1, floorList.length);
                if (i % 5 === 0 || i === floorList.length - 1) {
                    updateUIStatus(`Girando mobis [${i + 1}/${floorList.length}]...`);
                }
                await sleep(55);
            }
            updateUIStatus(abortTask ? 'Rotacao interrompida.' : `${floorList.length} mobis girados (+90 graus).`);
        } finally {
            rodando = false;
        }
    }

    async function aplicarWiredsManual() {
        if (rodando) return alert('Ja existe uma acao em andamento! Clique em Parar primeiro.');
        if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return alert('WebSocket desconectado!');
        if (!roomData.wiredConfigs || roomData.wiredConfigs.length === 0) {
            return alert('Nenhum Wired salvo no quarto copiado!');
        }
        rodando = true;
        abortTask = false;
        try {
            const qtd = await aplicarWiredsQuarto();
            updateUIStatus(`Wireds aplicados: ${qtd}/${roomData.wiredConfigs.length}.`);
        } finally {
            rodando = false;
        }
    }

    function abrirGeradorMosaicoPostIt() {
        const antigo = document.getElementById('postit-mosaic-modal');
        if (antigo) antigo.remove();

        const STICKIE_PALETTE = [
            { hex: '9CCEFF', r: 156, g: 206, b: 255, nome: 'Azul' },
            { hex: 'FF9CFF', r: 255, g: 156, b: 255, nome: 'Rosa' },
            { hex: '9CFF9C', r: 156, g: 255, b: 156, nome: 'Verde' },
            { hex: 'FFFF33', r: 255, g: 255, b: 51, nome: 'Amarelo' }
        ];

        const modal = document.createElement('div');
        modal.id = 'postit-mosaic-modal';
        modal.style.cssText = `
            position: fixed; inset: 0; background: rgba(2,6,23,0.78); z-index: 2147483647;
            display: flex; align-items: center; justify-content: center; font-family: 'Segoe UI', system-ui, sans-serif;
        `;
        modal.innerHTML = `
            <div style="width:460px;max-width:94vw;max-height:92vh;overflow-y:auto;background:#0b0e14;border:1px solid #1e293b;border-radius:10px;padding:14px;color:#e2e8f0;box-shadow:0 20px 50px rgba(0,0,0,0.85);">
                <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:8px;margin-bottom:10px;">
                    <b style="color:#facc15;font-size:13px;">Mosaico de Post-its na Parede (4 Cores)</b>
                    <span id="pm-close" style="cursor:pointer;color:#94a3b8;font-size:15px;">X</span>
                </div>
                <canvas id="pm-canvas" width="320" height="240" style="width:100%;max-height:240px;object-fit:contain;background:#05070a;border:1px dashed #334155;border-radius:6px;image-rendering:pixelated;margin-bottom:8px;"></canvas>
                <div style="font-size:11px;color:#94a3b8;text-align:center;margin-bottom:8px;" id="pm-info">Carregue uma imagem ou cole (Ctrl+V).</div>

                <div class="rc-row">
                    <input type="file" id="pm-file" accept="image/*" style="display:none">
                    <label for="pm-file" id="pm-pick" class="rc-btn rc-btn-primary" style="flex:1.2;text-align:center;">Escolher Imagem</label>
                    <select id="pm-mode" class="rc-select" style="flex:1.4;">
                        <option value="dither">4 Cores (Dither Atkinson)</option>
                        <option value="flat">4 Cores (Blocos)</option>
                        <option value="sil_dark">Silhueta (Ignora Claro)</option>
                        <option value="sil_light">Silhueta (Ignora Escuro)</option>
                    </select>
                </div>
                <div class="rc-row">
                    <input id="pm-url" class="rc-input" style="flex:1;" placeholder="Ou cole URL de imagem + Enter">
                </div>

                <div class="rc-row">
                    <label style="font-size:11px;color:#94a3b8;">Grade (L x A):</label>
                    <input id="pm-w" class="rc-input" type="number" value="24" min="4" max="64" style="width:58px;">
                    <input id="pm-h" class="rc-input" type="number" value="18" min="4" max="64" style="width:58px;">
                    <label style="font-size:11px;color:#94a3b8;">Parede:</label>
                    <select id="pm-side" class="rc-select" style="width:74px;">
                        <option value="l">Esq (l)</option>
                        <option value="r">Dir (r)</option>
                    </select>
                </div>

                <div class="rc-row">
                    <label style="font-size:11px;color:#94a3b8;">wX/wY:</label>
                    <input id="pm-wx" class="rc-input" type="number" value="1" style="width:50px;">
                    <input id="pm-wy" class="rc-input" type="number" value="1" style="width:50px;">
                    <label style="font-size:11px;color:#94a3b8;">lX/lY:</label>
                    <input id="pm-lx" class="rc-input" type="number" value="0" style="width:52px;">
                    <input id="pm-ly" class="rc-input" type="number" value="-200" style="width:58px;">
                </div>

                <div class="rc-row">
                    <label style="font-size:11px;color:#94a3b8;">Passo X/Y:</label>
                    <input id="pm-sx" class="rc-input" type="number" value="12" min="4" max="40" style="width:55px;">
                    <input id="pm-sy" class="rc-input" type="number" value="14" min="4" max="40" style="width:55px;">
                    <button id="pm-tall-wall" class="rc-btn rc-btn-cyan" style="flex:1;" title="Aumenta wallHeight para 15 no quarto atual">Aumentar Parede (H=15)</button>
                </div>

                <div class="rc-row" style="margin-top:8px;">
                    <button id="pm-save-cloner" class="rc-btn rc-btn-amber" style="flex:1;">Salvar p/ Comprar (Cloner)</button>
                    <button id="pm-build-now" class="rc-btn rc-btn-emerald" style="flex:1;">Colar Mosaico Agora</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        let loadedImg = null;
        let lastItems = [];

        const closestColor = (r, g, b) => {
            let best = STICKIE_PALETTE[0], bestD = Infinity;
            for (const c of STICKIE_PALETTE) {
                const d = (r - c.r) ** 2 + (g - c.g) ** 2 + (b - c.b) ** 2;
                if (d < bestD) { bestD = d; best = c; }
            }
            return best;
        };

        const resolverSpritePostIt = () => {
            const conhecidos = new Set([1356479577, 1356478358]);
            for (const it of (inventory || [])) {
                if (it && it.type === 'I' && conhecidos.has(it.spriteId)) return it.spriteId;
            }
            for (const [k, v] of furniDimsMap.entries()) {
                const ks = String(k);
                if (ks.startsWith('I_') && String(v?.name || '').toLowerCase() === 'post_it') {
                    return parseInt(ks.slice(2), 10);
                }
            }
            return 1356479577;
        };

        const gerarGrid = () => {
            const infoEl = document.getElementById('pm-info');
            try {
                const canvas = document.getElementById('pm-canvas');
                const ctx = canvas.getContext('2d');
                const w = Math.max(4, Math.min(64, parseInt(document.getElementById('pm-w').value, 10) || 24));
                const h = Math.max(4, Math.min(64, parseInt(document.getElementById('pm-h').value, 10) || 18));
                const mode = document.getElementById('pm-mode').value;
                const side = document.getElementById('pm-side').value;
                const wx = parseInt(document.getElementById('pm-wx').value, 10) || 0;
                const wy = parseInt(document.getElementById('pm-wy').value, 10) || 0;
                const lx0 = parseInt(document.getElementById('pm-lx').value, 10) || 0;
                const ly0 = parseInt(document.getElementById('pm-ly').value, 10) || 0;
                const sx = parseInt(document.getElementById('pm-sx').value, 10) || 12;
                const sy = parseInt(document.getElementById('pm-sy').value, 10) || 14;

                canvas.width = w * 8;
                canvas.height = h * 8;
                ctx.fillStyle = '#0f172a';
                ctx.fillRect(0, 0, canvas.width, canvas.height);

                if (!loadedImg) return;

                const off = document.createElement('canvas');
                off.width = w;
                off.height = h;
                const octx = off.getContext('2d');
                octx.drawImage(loadedImg, 0, 0, w, h);
                const imgData = octx.getImageData(0, 0, w, h);
                const d = imgData.data;

                const buf = new Float32Array(w * h * 3);
                for (let i = 0; i < w * h; i++) {
                    buf[i * 3] = d[i * 4];
                    buf[i * 3 + 1] = d[i * 4 + 1];
                    buf[i * 3 + 2] = d[i * 4 + 2];
                }

                lastItems = [];
                const spriteId = resolverSpritePostIt();

                for (let y = 0; y < h; y++) {
                    for (let x = 0; x < w; x++) {
                        const idx = (y * w + x) * 3;
                        const alpha = d[(y * w + x) * 4 + 3];
                        if (alpha < 64) continue;

                        const r = Math.max(0, Math.min(255, buf[idx]));
                        const g = Math.max(0, Math.min(255, buf[idx + 1]));
                        const b = Math.max(0, Math.min(255, buf[idx + 2]));
                        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

                        if (mode === 'sil_dark' && lum > 205) continue;
                        if (mode === 'sil_light' && lum < 55) continue;

                        const picked = closestColor(r, g, b);
                        if (mode === 'dither') {
                            const er = (r - picked.r) / 8;
                            const eg = (g - picked.g) / 8;
                            const eb = (b - picked.b) / 8;
                            const pushErr = (nx, ny) => {
                                if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
                                    const ni = (ny * w + nx) * 3;
                                    buf[ni] += er; buf[ni + 1] += eg; buf[ni + 2] += eb;
                                }
                            };
                            pushErr(x + 1, y); pushErr(x + 2, y);
                            pushErr(x - 1, y + 1); pushErr(x, y + 1); pushErr(x + 1, y + 1);
                            pushErr(x, y + 2);
                        }

                        ctx.fillStyle = `#${picked.hex}`;
                        ctx.fillRect(x * 8, y * 8, 7, 7);

                        const rawLx = lx0 + x * sx;
                        const tileShift = Math.floor(rawLx / 32);
                        const localLx = ((rawLx % 32) + 32) % 32;
                        const tileX = side === 'r' ? wx + tileShift : wx;
                        const tileY = side === 'l' ? wy + tileShift : wy;
                        const localLy = ly0 + y * sy;

                        lastItems.push({
                            spriteId,
                            spriteName: 'post_it',
                            type: 'I',
                            key: `I_${spriteId}`,
                            location: `:w=${tileX},${tileY} l=${localLx},${localLy} ${side}`,
                            state: picked.hex,
                            stuffData: picked.hex
                        });
                    }
                }
                if (infoEl) infoEl.textContent = `${w}x${h} -> ${lastItems.length} Post-its necessarios`;
            } catch (err) {
                if (infoEl) infoEl.textContent = `Erro ao processar imagem: ${err.message}`;
            }
        };

        const loadFile = async (file) => {
            if (!file) return;
            const infoEl = document.getElementById('pm-info');
            try {
                if (typeof createImageBitmap === 'function') {
                    loadedImg = await createImageBitmap(file);
                    gerarGrid();
                    return;
                }
            } catch {}
            const objUrl = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(objUrl);
                loadedImg = img;
                gerarGrid();
            };
            img.onerror = () => {
                URL.revokeObjectURL(objUrl);
                if (infoEl) infoEl.textContent = 'Erro ao carregar imagem. Tente PNG/JPG local.';
            };
            img.src = objUrl;
        };

        const pmCanvas = document.getElementById('pm-canvas');
        pmCanvas.ondragover = (e) => e.preventDefault();
        pmCanvas.ondrop = (e) => {
            e.preventDefault();
            const f = e.dataTransfer?.files?.[0];
            if (f) loadFile(f);
        };

        const onPaste = (e) => {
            for (const item of (e.clipboardData?.items || [])) {
                if (item.type.startsWith('image/')) { loadFile(item.getAsFile()); break; }
            }
        };
        window.addEventListener('paste', onPaste);

        const fechar = () => {
            window.removeEventListener('paste', onPaste);
            modal.remove();
        };
        document.getElementById('pm-close').onclick = fechar;
        modal.onclick = (e) => { if (e.target === modal) fechar(); };

        document.getElementById('pm-file').onchange = (e) => {
            const f = e.target.files?.[0];
            if (f) loadFile(f);
        };
        document.getElementById('pm-url').onkeydown = (e) => {
            if (e.key !== 'Enter') return;
            const u = e.target.value.trim();
            if (!u) return;
            const infoEl = document.getElementById('pm-info');
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => { loadedImg = img; gerarGrid(); };
            img.onerror = () => { if (infoEl) infoEl.textContent = 'URL bloqueada por CORS. Baixe e selecione o arquivo.'; };
            img.src = u;
        };
        ['pm-mode', 'pm-w', 'pm-h', 'pm-side', 'pm-wx', 'pm-wy', 'pm-lx', 'pm-ly', 'pm-sx', 'pm-sy'].forEach(id => {
            document.getElementById(id).onchange = gerarGrid;
        });

        document.getElementById('pm-tall-wall').onclick = () => {
            if (!liveRoom.floorplan) return alert('Entre em um quarto primeiro!');
            const pkt = buildRoomModelSavePacket(
                liveRoom.floorplan,
                liveRoom.doorX || 0,
                liveRoom.doorY || 0,
                liveRoom.doorDir || 2,
                liveRoom.wallThickness || 0,
                liveRoom.floorThickness || 0,
                15
            );
            enviarWS(pkt);
            updateUIStatus('Parede aumentada para H=15 (OUT 875).');
        };

        document.getElementById('pm-save-cloner').onclick = async () => {
            if (lastItems.length === 0) return alert('Carregue uma imagem primeiro!');
            roomData = { ...criarSalaVazia(), wallFurni: lastItems.map((it, idx) => ({ ...it, id: String(8000000 + idx) })) };
            await salvarQuartoPersistente(roomData);
            refreshOverview();
            updateUIStatus(`Mosaico salvo (${lastItems.length} Post-its)! Use 1. Copiar & Comprar e 3. Construir.`);
            fechar();
        };

        document.getElementById('pm-build-now').onclick = async () => {
            if (lastItems.length === 0) return alert('Carregue uma imagem primeiro!');
            if (rodando) return alert('Ja existe uma acao em andamento!');
            fechar();
            rodando = true;
            abortTask = false;
            try {
                await carregarInventarioCompleto();
                const spriteId = resolverSpritePostIt();
                const matchPostIt = (it) => it && it.type === 'I' && (it.spriteId === spriteId || it.spriteId === 1356479577 || it.spriteId === 1356478358);
                let disponiveis = (inventory || []).filter(matchPostIt).map(it => it.itemId);

                if (disponiveis.length < lastItems.length && !abortTask) {
                    const falta = lastItems.length - disponiveis.length;
                    updateUIStatus(`Faltam ${falta} Post-its. Buscando no catalogo...`);

                    const keysCandidatas = [`I_${spriteId}`, 'I_1356479577', 'I_1356478358'];
                    let catInfo = keysCandidatas.map(k => spriteCatalogCache[k]).find(Boolean);

                    if (!catInfo) {
                        await pedirIndiceCatalogo();
                        const paginas = new Set();
                        for (const sid of [spriteId, 1356479577, 1356478358]) {
                            const ps = spriteToPagesMap.get(sid);
                            if (ps) ps.forEach(pid => paginas.add(pid));
                        }
                        const lista = [...paginas].filter(pid => !paginasAbertasSessao.has(pid));
                        if (lista.length > 0) await abrirPaginasEmLote(lista, 6, 1500);
                        catInfo = keysCandidatas.map(k => spriteCatalogCache[k]).find(Boolean);
                    }

                    if (catInfo) {
                        const porCompra = Math.max(1, catInfo.prodCount || 1);
                        let comprasNec = Math.ceil(falta / porCompra);
                        const maxLote = catInfo.bundle ? 10 : 1;
                        let comprados = 0;
                        const totalCompras = comprasNec;
                        while (comprasNec > 0 && !abortTask) {
                            const qtd = Math.min(maxLote, comprasNec);
                            comprados += qtd;
                            updateUIStatus(`Comprando Post-its (${comprados}/${totalCompras})...`);
                            showProgress(comprados, totalCompras);
                            await comprarComConfirmacao(catInfo.pageId, catInfo.offerId, qtd, catInfo.extra || '', 1400);
                            comprasNec -= qtd;
                            await sleep(75);
                        }
                        await sleep(400);
                        await carregarInventarioCompleto();
                        disponiveis = (inventory || []).filter(matchPostIt).map(it => it.itemId);
                    } else {
                        updateUIStatus('Post-it nao encontrado automaticamente no catalogo. Usando os do inventario.');
                    }
                }

                const limite = Math.min(disponiveis.length, lastItems.length);
                if (limite === 0) {
                    updateUIStatus('Nenhum Post-it disponivel no inventario.');
                    return;
                }
                for (let i = 0; i < limite; i++) {
                    if (abortTask) break;
                    const itemId = disponiveis[i];
                    const alvo = lastItems[i];
                    enviarWS(new PacketWriter(HEADERS.OUT_FURNITURE_POSTIT_PLACE).int(itemId).str(alvo.location).build());
                    await sleep(45);
                    enviarWS(new PacketWriter(HEADERS.OUT_SET_ITEM_DATA).int(itemId).str(alvo.state).str('').build());
                    showProgress(i + 1, limite);
                    if (i % 5 === 0 || i === limite - 1) updateUIStatus(`Post-it [${i + 1}/${limite}]...`);
                    await sleep(60);
                }
                updateUIStatus(abortTask ? 'Mosaico interrompido.' : `Mosaico concluido (${limite} Post-its).`);
            } finally {
                rodando = false;
                refreshOverview();
            }
        };
    }

    // ==========================================
    // 18. INTERFACE IMGUI SUITE v11.0
    // ==========================================
    function injetarEstilosImGui() {
        if (document.getElementById('cloner-imgui-styles')) return;
        const st = document.createElement('style');
        st.id = 'cloner-imgui-styles';
        st.textContent = `
            #cloner-panel {
                position: fixed; top: 24px; left: 24px; width: 382px;
                background: #0b0e14; border: 1px solid #1e293b;
                border-radius: 10px; padding: 10px; color: #e2e8f0;
                font-family: 'Segoe UI', Inter, system-ui, sans-serif; font-size: 11.5px;
                z-index: 2147483647; box-shadow: 0 18px 45px rgba(0,0,0,0.75);
                user-select: none; backdrop-filter: blur(8px);
            }
            #cloner-panel * { box-sizing: border-box; }
            #cloner-header {
                cursor: move; display: flex; justify-content: space-between; align-items: center;
                padding: 4px 6px 8px; border-bottom: 1px solid #1e293b; margin-bottom: 8px;
            }
            .rc-title { font-weight: 700; font-size: 12.5px; letter-spacing: 0.4px; color: #10b981; display: flex; align-items: center; gap: 6px; }
            .rc-ws-pill { font-family: ui-monospace, monospace; font-size: 10.5px; padding: 2px 7px; border-radius: 999px; background: #111827; border: 1px solid #1f2937; }
            .rc-close { cursor: pointer; color: #64748b; font-size: 14px; padding: 2px 6px; border-radius: 4px; }
            .rc-close:hover { color: #f8fafc; background: #1e293b; }
            .rc-card {
                background: #111622; border: 1px solid #1e293b; border-radius: 7px;
                padding: 7px 9px; margin-bottom: 8px; font-size: 11px; line-height: 1.5; color: #cbd5e1;
                display: grid; grid-template-columns: 1fr 1fr; gap: 2px 8px;
            }
            .rc-card-full { grid-column: span 2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .rc-tabs { display: flex; gap: 4px; margin-bottom: 8px; background: #111622; padding: 3px; border-radius: 7px; border: 1px solid #1e293b; }
            .rc-tab {
                flex: 1; padding: 5px 6px; border: none; border-radius: 5px; background: transparent;
                color: #94a3b8; font-size: 11px; font-weight: 600; cursor: pointer; transition: all .12s;
            }
            .rc-tab:hover { color: #e2e8f0; }
            .rc-tab.active { background: #1e293b; color: #10b981; }
            .rc-pane { display: none; }
            .rc-pane.active { display: block; }
            .rc-row { display: flex; gap: 5px; margin-bottom: 6px; align-items: center; }
            .rc-btn {
                border: 1px solid #293548; border-radius: 6px; padding: 7px 6px; font-size: 11px;
                font-weight: 600; color: #e2e8f0; background: #161d2b; cursor: pointer; transition: filter .12s, background .12s;
            }
            .rc-btn:hover { background: #1e293b; }
            .rc-btn-primary { background: #4f46e5; border-color: #6366f1; color: #fff; }
            .rc-btn-primary:hover { background: #4338ca; }
            .rc-btn-emerald { background: #059669; border-color: #10b981; color: #fff; }
            .rc-btn-emerald:hover { background: #047857; }
            .rc-btn-teal { background: #0d9488; border-color: #14b8a6; color: #fff; }
            .rc-btn-teal:hover { background: #0f766e; }
            .rc-btn-cyan { background: #0284c7; border-color: #0ea5e9; color: #fff; }
            .rc-btn-cyan:hover { background: #0369a1; }
            .rc-btn-violet { background: #7c3aed; border-color: #8b5cf6; color: #fff; }
            .rc-btn-violet:hover { background: #6d28d9; }
            .rc-btn-amber { background: #b45309; border-color: #d97706; color: #fff; }
            .rc-btn-amber:hover { background: #92400e; }
            .rc-btn-danger { background: #be123c; border-color: #e11d48; color: #fff; }
            .rc-btn-danger:hover { background: #9f1239; }
            .rc-chk-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; margin-bottom: 7px; }
            .rc-chk {
                display: flex; align-items: center; gap: 5px; cursor: pointer; font-size: 10.5px;
                background: #111622; padding: 5px 7px; border-radius: 6px; border: 1px solid #1e293b;
            }
            .rc-chk:hover { border-color: #334155; }
            .rc-input, .rc-select {
                background: #111622; color: #e2e8f0; border: 1px solid #293548;
                border-radius: 6px; padding: 5px 7px; font-size: 11px; outline: none;
            }
            .rc-input:focus, .rc-select:focus { border-color: #10b981; }
            .rc-sec-title { font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #64748b; margin: 6px 0 4px; font-weight: 700; }
            .rc-progress-wrap { background: #111622; border: 1px solid #1e293b; border-radius: 4px; height: 7px; width: 100%; margin-bottom: 6px; overflow: hidden; }
            #cloner-progress-bar { background: linear-gradient(90deg, #10b981, #38bdf8); height: 100%; width: 0%; transition: width 0.15s; }
            #cloner-status { background: #07090d; border: 1px solid #1e293b; padding: 6px 8px; border-radius: 6px; text-align: center; font-size: 10.5px; color: #94a3b8; font-family: ui-monospace, monospace; }
            #cloner-sniffer-log { background: #05070a; border: 1px solid #1e293b; border-radius: 6px; padding: 6px; height: 220px; overflow-y: auto; font-family: ui-monospace, monospace; font-size: 10px; line-height: 1.45; user-select: text; }
            .rc-pkt-row { border-bottom: 1px solid #0f172a; padding: 2px 0; word-break: break-all; }
            .rc-pkt-in { color: #38bdf8; font-weight: 700; }
            .rc-pkt-out { color: #f472b6; font-weight: 700; }
            .rc-muted { color: #64748b; }
            .rc-ascii { color: #94a3b8; }
        `;
        document.head.appendChild(st);
    }

    function criarInterface() {
        if (document.getElementById('cloner-panel')) return;
        injetarEstilosImGui();

        const btnToggle = document.createElement('div');
        btnToggle.id = 'cloner-toggle-ball';
        btnToggle.innerText = 'RC';
        btnToggle.title = 'Abrir/Fechar Room Cloner v11.0 (F2)';
        btnToggle.style.cssText = `
            position: fixed; bottom: 20px; left: 20px; width: 42px; height: 42px;
            background: linear-gradient(135deg, #10b981, #0284c7); border: 1px solid #34d399;
            border-radius: 10px; display: flex; align-items: center; justify-content: center;
            font-size: 13px; font-weight: 800; font-family: ui-monospace, monospace;
            color: #fff; cursor: pointer; z-index: 2147483646;
            box-shadow: 0 6px 18px rgba(0,0,0,0.55); user-select: none;
        `;
        document.body.appendChild(btnToggle);

        const panel = document.createElement('div');
        panel.id = 'cloner-panel';

        panel.innerHTML = `
            <div id="cloner-header">
                <span class="rc-title">ROOM CLONER <span style="font-size:10px;color:#38bdf8;">v11.0</span></span>
                <span id="cloner-ws" class="rc-ws-pill" style="color:${activeSocket ? '#4ade80' : '#f87171'};">${activeSocket ? 'WS ON' : 'WS OFF'}</span>
                <span id="cloner-close" class="rc-close">X</span>
            </div>

            <div class="rc-card">
                <div>Atual: <b id="lbl-live">0 mobis</b></div>
                <div>Cache: <b id="lbl-cache">0</b> | Dims: <b id="lbl-dims">5x5</b></div>
                <div class="rc-card-full">Salvo: <b id="lbl-copied">Nenhum</b></div>
                <div>Floor: <b id="lbl-floor">-</b></div>
                <div>Parede: <b id="lbl-wallh">-</b></div>
            </div>

            <div class="rc-tabs">
                <button class="rc-tab active" data-tab="clonar">Clonar</button>
                <button class="rc-tab" data-tab="ferramentas">Ferramentas</button>
                <button class="rc-tab" data-tab="pacotes">Pacotes</button>
            </div>

            <div class="rc-pane active" id="rc-pane-clonar">
                <div class="rc-row">
                    <button id="btn-auto-copy-buy" class="rc-btn rc-btn-primary" style="flex:2.2;">1. Copiar & Comprar</button>
                    <button id="btn-only-copy" class="rc-btn" style="flex:1;" title="So salva o quarto sem comprar nada">Copiar</button>
                    <button id="btn-skip-scan" class="rc-btn rc-btn-amber" style="display:none;padding:7px 8px;">Pular</button>
                </div>

                <div class="rc-row">
                    <button id="btn-auto-floor-orig" class="rc-btn" style="flex:1.1;">2. Floor Orig</button>
                    <button id="btn-area-picker" class="rc-btn" style="flex:1;">Area (Orig)</button>
                    <button id="btn-floor-mobis" class="rc-btn rc-btn-cyan" style="flex:0.95;">So Mobis</button>
                    <button id="btn-floorplan" class="rc-btn" style="padding:7px 9px;" title="Copiar Floorplan">FP</button>
                </div>

                <div id="row-floor-temp" class="rc-row" style="display:none;">
                    <button id="btn-auto-floor-temp" class="rc-btn rc-btn-cyan" style="flex:1;">Aplicar Floor Temp (0)</button>
                    <button id="btn-floorplan-temp" class="rc-btn" style="padding:7px 9px;" title="Copiar Floor Temp">FP</button>
                </div>

                <div class="rc-row">
                    <button id="btn-build" class="rc-btn rc-btn-emerald" style="flex:1;">3. Construir Quarto</button>
                </div>
                <div class="rc-row">
                    <button id="btn-verify-fix" class="rc-btn rc-btn-teal" style="flex:1;">4. Verificar & Corrigir</button>
                </div>

                <div class="rc-row">
                    <button id="btn-pixel-art" class="rc-btn rc-btn-violet" style="flex:1.3;">Pixel Art</button>
                    <button id="btn-recolocar-paredes" class="rc-btn rc-btn-cyan" style="flex:1;">Paredes</button>
                    <button id="btn-hide-walls" class="rc-btn" style="flex:0.85;">Hide</button>
                    <button id="btn-only-colors" class="rc-btn" style="flex:0.75;">Cor</button>
                    <button id="btn-reset-room" class="rc-btn rc-btn-amber" style="flex:0.7;">Reset</button>
                </div>

                <div class="rc-chk-grid">
                    <label class="rc-chk" style="color:#4ade80;"><input type="checkbox" id="chk-use-tool" checked style="accent-color:#4ade80;"><span>Altura Auto</span></label>
                    <label class="rc-chk" style="color:#c084fc;"><input type="checkbox" id="chk-copy-state" checked style="accent-color:#c084fc;"><span>Cores Auto</span></label>
                    <label class="rc-chk" style="color:#38bdf8;"><input type="checkbox" id="chk-auto-flow" checked style="accent-color:#38bdf8;"><span>Auto-Fluxo</span></label>
                    <label class="rc-chk" style="color:#fbbf24;"><input type="checkbox" id="chk-deep-scan" style="accent-color:#fbbf24;"><span>Busca Extra</span></label>
                    <label class="rc-chk" style="color:#f472b6;grid-column:span 2;"><input type="checkbox" id="chk-copy-wired" checked style="accent-color:#f472b6;"><span>Copiar & Aplicar Wireds (se houver no quarto)</span></label>
                </div>

                <div class="rc-row">
                    <select id="sel-speed" class="rc-select" style="flex:1;">
                        <option value="85">Ultra Burst 3x (85ms)</option>
                        <option value="120" selected>Turbo Burst 2x (120ms)</option>
                        <option value="180">Rapido Seguro (180ms)</option>
                        <option value="300">Anti-Lag (300ms)</option>
                    </select>
                    <button id="btn-stop" class="rc-btn rc-btn-danger" style="padding:6px 12px;">Parar</button>
                </div>

                <div class="rc-row">
                    <button id="btn-copy-fail-log" class="rc-btn" style="flex:1.4;">Log (0)</button>
                    <button id="btn-export-room" class="rc-btn" style="flex:0.8;">Exp JSON</button>
                    <button id="btn-import-room" class="rc-btn" style="flex:0.8;">Imp JSON</button>
                    <button id="btn-debug-headers" class="rc-btn" style="flex:0.8;">Debug</button>
                </div>
            </div>

            <div class="rc-pane" id="rc-pane-ferramentas">
                <div class="rc-sec-title">Recolhedor Rapido (Limpar Quarto)</div>
                <div class="rc-row">
                    <button id="btn-pickup-all" class="rc-btn rc-btn-danger" style="flex:1;">Recolher Tudo</button>
                    <button id="btn-pickup-floor" class="rc-btn" style="flex:1;">So Chao</button>
                    <button id="btn-pickup-wall" class="rc-btn" style="flex:1;">So Parede</button>
                </div>
                <div class="rc-row">
                    <input id="inp-pickup-filter" class="rc-input" style="flex:1;" placeholder="Filtrar nome/key (ex: wf_, block)">
                    <button id="btn-pickup-filter" class="rc-btn rc-btn-amber">Recolher Filtro</button>
                </div>

                <div class="rc-sec-title">Construtor em Lote (Quarto Atual)</div>
                <div class="rc-row">
                    <button id="btn-move-up" class="rc-btn" style="flex:1;">Y -1</button>
                    <button id="btn-move-down" class="rc-btn" style="flex:1;">Y +1</button>
                    <button id="btn-move-left" class="rc-btn" style="flex:1;">X -1</button>
                    <button id="btn-move-right" class="rc-btn" style="flex:1;">X +1</button>
                    <button id="btn-rotate-all" class="rc-btn rc-btn-cyan" style="flex:1.2;">Girar +90</button>
                </div>

                <div class="rc-sec-title">Wireds Salvos & Mosaico</div>
                <div class="rc-row">
                    <button id="btn-apply-wired-now" class="rc-btn rc-btn-violet" style="flex:1;">Aplicar Wireds</button>
                    <button id="btn-postit-mosaic" class="rc-btn rc-btn-amber" style="flex:1;">Mosaico Post-it</button>
                </div>
            </div>

            <div class="rc-pane" id="rc-pane-pacotes">
                <div class="rc-row">
                    <label class="rc-chk" style="flex:1;color:#38bdf8;"><input type="checkbox" id="chk-sniffer-on" style="accent-color:#38bdf8;"><span>Capturar RX/TX ao vivo</span></label>
                    <select id="sel-sniffer-dir" class="rc-select">
                        <option value="ALL">Todos</option>
                        <option value="IN">RX (IN)</option>
                        <option value="OUT">TX (OUT)</option>
                    </select>
                    <button id="btn-sniffer-clear" class="rc-btn">Limpar</button>
                </div>
                <div class="rc-row">
                    <input id="inp-sniffer-filter" class="rc-input" style="flex:1;" placeholder="Filtrar por nome, ID ou texto (ex: WIRED, 383)">
                </div>
                <div id="cloner-sniffer-log"></div>
            </div>

            <div class="rc-progress-wrap">
                <div id="cloner-progress-bar"></div>
            </div>

            <div id="cloner-status">
                Pronto! v11.0 Suite Completa (Cloner + Wireds + Ferramentas + Sniffer).
            </div>
        `;

        document.body.appendChild(panel);

        // Tabs
        panel.querySelectorAll('.rc-tab').forEach(tabBtn => {
            tabBtn.addEventListener('click', () => {
                panel.querySelectorAll('.rc-tab').forEach(b => b.classList.remove('active'));
                panel.querySelectorAll('.rc-pane').forEach(p => p.classList.remove('active'));
                tabBtn.classList.add('active');
                const pane = document.getElementById(`rc-pane-${tabBtn.dataset.tab}`);
                if (pane) pane.classList.add('active');
            });
        });

        const alternar = () => { panel.style.display = (panel.style.display === 'none') ? 'block' : 'none'; };
        btnToggle.onclick = alternar;
        document.getElementById('cloner-close').onclick = alternar;
        window.addEventListener('keydown', e => { if (e.key === 'F2') alternar(); });

        document.getElementById('btn-auto-copy-buy').onclick = copiarEMapearEComprarTudo;
        document.getElementById('btn-only-copy').onclick = soCopiarQuarto;
        document.getElementById('btn-skip-scan').onclick = () => {
            skipExtraCatalogScan = true;
            updateUIStatus('Pulando busca extra no catalogo...');
        };
        document.getElementById('btn-auto-floor-orig').onclick = () => aplicarFloorDireto(false);
        document.getElementById('btn-area-picker').onclick = abrirSeletorAreaNoQuarto;
        document.getElementById('btn-floor-mobis').onclick = () => aplicarFloorApenasMobis();
        document.getElementById('btn-floorplan').onclick = copiarFloorplan;
        document.getElementById('btn-auto-floor-temp').onclick = () => aplicarFloorDireto(true);
        document.getElementById('btn-floorplan-temp').onclick = copiarFloorplanTemp;
        document.getElementById('btn-build').onclick = construirQuarto;
        document.getElementById('btn-verify-fix').onclick = verificarECorrigirQuarto;
        document.getElementById('btn-pixel-art').onclick = abrirGeradorPixelArt;
        document.getElementById('btn-recolocar-paredes').onclick = recolocarSoParedes;
        document.getElementById('btn-hide-walls').onclick = corrigirParedesEHideWallsManual;
        document.getElementById('btn-only-colors').onclick = aplicarSoCoresNoQuartoAtual;
        document.getElementById('btn-reset-room').onclick = resetarQuartoCopiado;
        document.getElementById('btn-copy-fail-log').onclick = copiarLogFalhasManual;
        document.getElementById('btn-export-room').onclick = exportarQuartoJson;
        document.getElementById('btn-import-room').onclick = importarQuartoJson;
        document.getElementById('btn-debug-headers').onclick = toggleDebugGravacao;
        document.getElementById('btn-stop').onclick = () => {
            abortTask = true;
            updateUIStatus('Acao interrompida.');
        };

        // Tab Ferramentas
        document.getElementById('btn-pickup-all').onclick = () => recolherMobisQuarto('all');
        document.getElementById('btn-pickup-floor').onclick = () => recolherMobisQuarto('floor');
        document.getElementById('btn-pickup-wall').onclick = () => recolherMobisQuarto('wall');
        document.getElementById('btn-pickup-filter').onclick = () => {
            recolherMobisQuarto('filter', document.getElementById('inp-pickup-filter')?.value || '');
        };
        document.getElementById('btn-move-up').onclick = () => deslocarMobisQuarto(0, -1);
        document.getElementById('btn-move-down').onclick = () => deslocarMobisQuarto(0, 1);
        document.getElementById('btn-move-left').onclick = () => deslocarMobisQuarto(-1, 0);
        document.getElementById('btn-move-right').onclick = () => deslocarMobisQuarto(1, 0);
        document.getElementById('btn-rotate-all').onclick = girarMobisQuarto;
        document.getElementById('btn-apply-wired-now').onclick = aplicarWiredsManual;
        document.getElementById('btn-postit-mosaic').onclick = abrirGeradorMosaicoPostIt;

        // Tab Pacotes
        const rerenderSniffer = () => {
            const box = document.getElementById('cloner-sniffer-log');
            if (!box) return;
            box.innerHTML = '';
            for (const e of snifferLogs) renderizarSnifferLinha(e);
        };
        document.getElementById('chk-sniffer-on').onchange = (e) => {
            snifferAtivo = e.target.checked;
        };
        document.getElementById('sel-sniffer-dir').onchange = (e) => {
            snifferFiltroDir = e.target.value;
            rerenderSniffer();
        };
        document.getElementById('inp-sniffer-filter').oninput = (e) => {
            snifferFiltroTxt = e.target.value;
            rerenderSniffer();
        };
        document.getElementById('btn-sniffer-clear').onclick = () => {
            snifferLogs.length = 0;
            rerenderSniffer();
        };

        let pX = 0, pY = 0, iX = 0, iY = 0;
        const barra = document.getElementById('cloner-header');
        barra.onmousedown = e => {
            e.preventDefault(); iX = e.clientX; iY = e.clientY;
            document.onmouseup = () => { document.onmouseup = null; document.onmousemove = null; };
            document.onmousemove = evt => {
                pX = iX - evt.clientX; pY = iY - evt.clientY; iX = evt.clientX; iY = evt.clientY;
                panel.style.top = (panel.offsetTop - pY) + 'px';
                panel.style.left = (panel.offsetLeft - pX) + 'px';
            };
        };

        refreshOverview();
        atualizarBotaoLogFalhas();
        atualizarBotoesFloor();
        atualizarBotaoArea();
    }

    function atualizarBotoesFloor() {
        const rowTemp = document.getElementById('row-floor-temp');
        const btnAutoTemp = document.getElementById('btn-auto-floor-temp');
        const totalTemp = roomFloorTempInfo.tilesAbertos + roomFloorTempInfo.tilesRebaixados;

        if (rowTemp) rowTemp.style.display = totalTemp > 0 ? 'flex' : 'none';
        if (btnAutoTemp && totalTemp > 0) {
            btnAutoTemp.textContent = `⚡ Aplicar Floor Temp (${totalTemp})`;
        }
    }

    function atualizarBotaoLogFalhas() {
        const btn = document.getElementById('btn-copy-fail-log');
        if (!btn) return;
        const pend = ultimoRelatorioFalhas?.resumo?.totalPendencias || 0;
        const capErr = ultimoRelatorioFalhas?.resumo?.errosCaptura || 0;
        const total = pend + capErr;
        btn.textContent = `📋 Log (${total})`;
        if (total > 0) {
            btn.style.background = '#7f1d1d';
            btn.style.borderColor = '#ef4444';
            btn.style.color = '#fecaca';
        } else {
            btn.style.background = '#2b2d31';
            btn.style.borderColor = '#444';
            btn.style.color = '#cbd5e1';
        }
    }

    function atualizarWSStatus(online) {
        const dot = document.getElementById('cloner-ws');
        if (dot) {
            dot.textContent = online ? 'WS ON' : 'WS OFF';
            dot.style.color = online ? '#4ade80' : '#f87171';
        }
    }

    function refreshOverview() {
        const liveTotal = liveRoom.floorFurni.length + liveRoom.wallFurni.length;
        const expectedTotal = liveExpectedFloor + liveExpectedWall;
        const elLive = document.getElementById('lbl-live');
        if (elLive) {
            if (liveParseError || (expectedTotal > 0 && liveTotal < expectedTotal)) {
                elLive.innerText = `⚠️ ${liveTotal}/${expectedTotal}`;
                elLive.style.color = '#facc15';
            } else {
                elLive.innerText = `${liveTotal} mobis`;
                elLive.style.color = '#fff';
            }
        }

        const elCache = document.getElementById('lbl-cache');
        if (elCache) elCache.innerText = Object.keys(spriteCatalogCache).length;

        const elDims = document.getElementById('lbl-dims');
        if (elDims) {
            if (furniDimsMap.size > 0) {
                elDims.innerText = `✅ ${furniDimsMap.size}`;
                elDims.style.color = '#4ade80';
            } else {
                elDims.innerText = '5x5';
                elDims.style.color = '#facc15';
            }
        }

        const elCopied = document.getElementById('lbl-copied');
        if (elCopied) {
            const totalC = roomData.floorFurni.length + roomData.wallFurni.length;
            if (totalC > 0) {
                const uniques = new Set([...roomData.floorFurni.map(m => m.key), ...roomData.wallFurni.map(m => m.key)]);
                const mapped = [...uniques].filter(k => spriteCatalogCache[k]).length;
                elCopied.innerText = `${roomData.floorFurni.length}C + ${roomData.wallFurni.length}P (${mapped}/${uniques.size} loja)`;
            } else {
                elCopied.innerText = 'Nenhum';
            }
        }

        const elFloor = document.getElementById('lbl-floor');
        if (elFloor) {
            const liveNorm = normalizarFloor(liveRoom.floorplan);
            const origNorm = normalizarFloor(roomData.floorplan);
            const tempNorm = normalizarFloor(roomFloorTempInfo.floorTemp);

            if (areaOffset.active) {
                elFloor.innerText = `📐 Área (${areaOffset.origMinX + areaOffset.dx},${areaOffset.origMinY + areaOffset.dy})`;
                elFloor.style.color = '#38bdf8';
            } else if (!roomData.floorplan) {
                elFloor.innerText = '-';
                elFloor.style.color = '#ccc';
            } else if (liveNorm === origNorm) {
                elFloor.innerText = '✅ Original';
                elFloor.style.color = '#4ade80';
            } else if (tempNorm && liveNorm === tempNorm) {
                elFloor.innerText = '🕳️ Temp OK';
                elFloor.style.color = '#38bdf8';
            } else {
                elFloor.innerText = '⚠️ Diferente';
                elFloor.style.color = '#facc15';
            }
        }

        const elWallH = document.getElementById('lbl-wallh');
        if (elWallH) {
            if (!roomData.floorplan) {
                elWallH.innerText = '-';
                elWallH.style.color = '#ccc';
            } else {
                const hOk = roomData.wallHeight === liveRoom.wallHeight;
                const ocultarAviso = roomData.hideWalls && !liveRoom.hideWalls ? ' +Ocultar' : '';
                if (hOk && !ocultarAviso) {
                    elWallH.innerText = `✅ H:${liveRoom.wallHeight}`;
                    elWallH.style.color = '#4ade80';
                } else {
                    const alvo = roomData.wallHeight >= 0 ? roomData.wallHeight : 'Auto';
                    elWallH.innerText = `⚠️ H:${liveRoom.wallHeight}→${alvo}${ocultarAviso}`;
                    elWallH.style.color = '#facc15';
                }
            }
        }
    }

    function updateUIStatus(txt) {
        const el = document.getElementById('cloner-status');
        if (el) el.innerText = txt;
        console.log(`[Cloner v8.0] ${txt}`);
    }

    function showProgress(atual, total) {
        const bar = document.getElementById('cloner-progress-bar');
        if (bar && total > 0) bar.style.width = `${Math.min(100, Math.round((atual / total) * 100))}%`;
    }

    const t = setInterval(() => {
        if (document.body) { criarInterface(); clearInterval(t); }
    }, 300);
})();