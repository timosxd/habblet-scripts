export const SUITE_VERSION = '15.1';
export const STORAGE_KEY = 'habblet_mimic_v12_cfg';
export const HEADER_CACHE_KEY = 'habblet_mimic_headers_cache_v15';
export const MAX_CHAT_BYTES = 98;

export const DEFAULT_HEADERS = {
    IN_ROOM_READY: 2031,
    IN_DESKTOP_VIEW: 122,
    IN_USER_INFO: 2725,
    IN_USERS: 374,
    IN_USER_CHANGE: 3920,
    IN_USER_REMOVE: 2661,
    IN_TALK: 1446,
    IN_SHOUT: 1036,
    IN_WHISPER: 2704,
    IN_FLOOD_CONTROL: 566,
    IN_KICK: 4000,
    IN_GENERIC_ERROR: 1600,
    IN_CANT_CONNECT: 899,

    OUT_TALK: 1314,
    OUT_SHOUT: 2085,
    OUT_WHISPER: 1543,
    OUT_ROOM_ENTER: 2312,
    OUT_DESKTOP_VIEW: 105,
    OUT_USER_FIGURE: 2730,
    OUT_USER_PROFILE: 3265,
    OUT_CLICK_1: 431,
    OUT_CLICK_2: 2091,
    OUT_CLICK_3: 2138
};

export const ANTI_MUTE_PERFIS = {
    ultra: {
        nome: 'Ultra-Rapido (260ms)',
        minGapMs: 260,
        maxCurta: 6,
        janelaCurtaMs: 2800,
        maxLonga: 12,
        janelaLongaMs: 7500
    },
    turbo: {
        nome: 'Rapido Padrao (420ms)',
        minGapMs: 420,
        maxCurta: 5,
        janelaCurtaMs: 3200,
        maxLonga: 10,
        janelaLongaMs: 8500
    },
    seguro: {
        nome: 'Seguro (750ms)',
        minGapMs: 750,
        maxCurta: 4,
        janelaCurtaMs: 4000,
        maxLonga: 8,
        janelaLongaMs: 10000
    },
    custom: {
        nome: 'Personalizado',
        minGapMs: 380,
        maxCurta: 5,
        janelaCurtaMs: 3200,
        maxLonga: 10,
        janelaLongaMs: 8500
    }
};

export const HOP_PRESETS = {
    insano:   { dfalar: 0,  dsair: 20,  dfora: 25  },
    antikick: { dfalar: 10, dsair: 35,  dfora: 60  },
    estavel:  { dfalar: 80, dsair: 140, dfora: 200 }
};

export const VARIACOES_ANTI_REP = [
    '.', '..', '...', ',', '!', ' ;', ' -', ' ~', ' .', ' ..', ' !', ' ~.', ' ..!', ' ,'
];

export const PT_PALAVRAS_COMUNS = new Set([
    'eu','tu','ele','ela','nos','nós','voce','você','vc','vcs','que','nao','não','sim',
    'com','pra','pro','para','por','uma','um','uns','umas','das','dos','nas','mas','mais',
    'muito','mt','mto','tudo','td','nada','nd','aqui','aki','ali','vai','vou','sou','sao',
    'são','ta','tá','to','tô','tem','ter','ser','foi','era','esta','está','isso','isto',
    'esse','essa','esses','essas','agora','hoje','bem','bom','boa','mal','meu','minha',
    'seu','sua','teu','tua','quem','qm','como','onde','quando','pq','porque','nois','nóis',
    'mano','vei','véi','cara','mina','mlk','bobo','boba','lixo','noob','chora','chorar',
    'cala','calado','calou','boca','otario','otário','burro','burra','feio','feia',
    'idiota','doente','fala','falar','falando','quero','quer','pode','sabe','sei','olha',
    'olhar','vem','sai','sair','saiu','fica','ficar','deixa','faz','fazer','fez','deu',
    'dar','ver','viu','tava','tinha','tenho','gosto','gosta','amo','odeio','mito','lenda',
    'bot','fake','alt','conta','quarto','mimic','copia','copiar','copiando','imita',
    'imitar','imitando','muta','mutar','mutado','mute','ban','kick','staff','vip','claro',
    'obvio','óbvio','vdd','verdade','mentira','oi','oie','ola','olá','tchau','flw','vlw',
    'obg','pfv','ajuda','calma','medo','corre','correu','fugiu','voltou','entrou','chegou',
    'né','neh','msm','mesmo','mesma','tb','tbm','tambem','também','so','só','ja','já','nem',
    'sem','ate','até','pelo','pela','entre','sobre','depois','dps','antes','sempre','nunca',
    'talvez','ainda','pouco','todo','toda','todos','todas','outro','outra','outros','algum',
    'alguma','ninguem','ninguém','alguem','alguém','gente','gnt','pessoal','galera','geral',
    'mundo','normal','invertido','reverso','ao','contrario','contrário','escreve','escrever',
    'escrevendo','digita','digitar','digitando','troca','trocar','desliga','desligar',
    'parar','pare','parece','coisa','texto','frase','palavra','chat','nick','nome','amigo',
    'amiga','amigos','chato','chata','ridiculo','ridículo','perdeu','ganhou','risada',
    'engracado','engraçado','serio','sério','jura','duvido','tenta','tentar','tentando',
    'consegue','consigo','nossa','parceiro','irmao','irmão','bro','man','tipo','assim',
    'entao','então','dai','daí','pois','porem','porém','achei','acho','penso','sinto',
    'queria','quiser','posso','vamos','bora','partiu','volta','voltar','espera','relaxa',
    'suave','tranquilo','deboa','blz','beleza','sucesso','top','massa','legal','daora',
    'ruim','pessimo','péssimo','horrivel','horrível','toma','tomar','leva','levar','pega',
    'pegar','bota','botar','coloca','colocar','tira','tirar','manda','mandar','mandando',
    'envia','enviar','estou','estava','estao','estão','tenha','seja','fosse','dizer',
    'disse','falei','falou','mandei','mandou','passa','passou','cria','criar','criou',
    'usa','usar','usando','usou','script','claro','certo','errado','cuidado','cair','caiu',
    'fica','quieto','quieta','para','parou','muda','mudar','mudou','copiou','imitou'
]);

export const DEFAULT_CONFIG = {
    wsUrlFilter: 'game',
    perfilAntiMute: 'turbo',
    customMinGapMs: 380,
    customMaxCurta: 5,
    customJanelaCurtaMs: 3200,
    customMaxLonga: 10,
    customJanelaLongaMs: 8500,

    delayMs: 80,
    agruparRajada: true,
    antiBait: true,
    bloquearComandos: true,
    bloquearLinks: true,
    variarRepetida: true,

    autoCacaAtivo: false,
    cacaCaps: true,
    cacaMencao: true,
    cacaGrito: false,
    cacaFlood: true,
    antiFake: true,
    trocarSeCalar: true,
    autoCutucarCalado: false,
    tempoCaladoSeg: 20,
    palavrasChave: '',
    textoCutucada: 'calou?',
    whitelist: '',
    persistirAlvos: true,
    alvosSalvos: [],

    modoTexto: 'sarcasmo',
    antiReverso: true,
    copiarBalao: true,
    copiarVisual: false,
    visualCooldownMs: 450,
    copiarGrito: true,
    imitarSussurro: false,
    modoEco: false,
    mimicGeral: false,
    prefixo: '',
    sufixo: '',
    estiloBalaoFallback: 0,

    autoReplyAtivo: false,
    autoReplyRegras: '',
    autoReplyCooldownMs: 4000,

    dispCanal: 'talk',
    dispNick: '',
    dispMensagens: '',
    dispOrdem: 'seq',
    dispLoop: true,
    dispQtd: 10,
    dispAplicarEstilo: false,
    dispBalao: 0,
    dispApenasNaSala: true,
    dispPacks: {},

    hopRoomId: '',
    hopRoomPass: '',
    hopFalarAoEntrar: true,
    hopCanal: 'talk',
    hopNick: '',
    hopMensagens: '',
    hopOrdem: 'seq',
    hopBalao: 0,
    hopDelayFalarMs: 10,
    hopDelaySairMs: 35,
    hopDelayForaMs: 60,
    hopIntervaloFalaMs: 1600,
    hopLoop: true,
    hopQtd: 50,
    hopAntiMute: true,
    hopAntiRep: true,
    hopModoEspera: 'continuo',

    headerOverrides: {},
    abaAtiva: 'mimic',
    panelVisible: true,
    ballPos: null,
    panelPos: null,
    _v140Migrated: true,
    _v150Migrated: true
};
