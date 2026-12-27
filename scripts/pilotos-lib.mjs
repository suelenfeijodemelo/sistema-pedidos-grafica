/**
 * Provisionamento assistido de piloto (Fase 5, Rodada 5B).
 *
 * Manual primeiro: esta biblioteca NÃO chama a Cloudflare, NÃO cria
 * Worker/D1/R2 e NÃO aceita segredo. Ela valida a entrada, faz o
 * pré-voo contra um inventário informado, gera o plano ordenado de
 * comandos manuais (um por vez, com conferência entre eles), o modelo
 * de wrangler sem segredo e o estado de simulação idempotente.
 * Executar de verdade é decisão posterior, com a dona atenta e
 * confirmação por etapa (docs/PILOTOS.md).
 */

export const VERSAO_SISTEMA_PILOTO = '1.0.0';
export const SCHEMA_PILOTO = 28;

const RESERVADOS = new Set([
  'cardgraf-sistema',
  'cardgraf-sistema-dev',
  'cardgraf-db',
  'cardgraf-db-dev',
  'cardgraf-arquivos',
  'cardgraf-arquivos-dev',
  'producao',
  'production',
  'prod',
]);

const CHAVES_SEGREDO =
  /(secret|token|password|senha|api[_-]?key|private|credential|auth)/i;

function recusar(mensagem) {
  const erro = new Error(mensagem);
  erro.codigo = 'PILOTO_RECUSADO';
  throw erro;
}

/** Slug seguro: minúsculas, números e hífen, 3–40, sem reservado. */
export function slugPiloto(valor) {
  const slug = String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  if (slug.length < 3) recusar('Informe um identificador de piloto com pelo menos 3 letras/números.');
  if (RESERVADOS.has(slug) || slug.includes('cardgraf')) {
    recusar(`Identificador recusado: "${slug}" colide com produção/dev ou com a CardGraf.`);
  }
  return slug;
}

export function nomesRecursos(slugBruto) {
  const slug = slugPiloto(slugBruto);
  return {
    slug,
    worker: `grafica-${slug}-sistema`,
    d1: `grafica-${slug}-db`,
    r2: `grafica-${slug}-arquivos`,
    urlEsperada: `https://grafica-${slug}-sistema.workers.dev`,
  };
}

/** Nenhum valor de segredo entra na entrada, no plano ou no estado. */
export function recusarSegredos(entrada, caminho = 'entrada') {
  if (!entrada || typeof entrada !== 'object') return;
  for (const [chave, valor] of Object.entries(entrada)) {
    if (CHAVES_SEGREDO.test(chave) && valor !== undefined && valor !== '' && valor !== null) {
      recusar(
        `Segredo recusado em ${caminho}.${chave}: segredo entra só pelo painel/secret put, nunca em arquivo, chat ou plano.`,
      );
    }
    if (valor && typeof valor === 'object') recusarSegredos(valor, `${caminho}.${chave}`);
  }
}

function validarIdentidadeMinima(identidade = {}) {
  const nome = String(identidade.businessName ?? '').trim();
  if (!nome) recusar('Identidade: informe businessName (nome da gráfica do piloto).');
  if (/cardgraf/i.test(nome)) recusar('Identidade recusada: piloto não nasce com a marca CardGraf.');
  const fuso = String(identidade.timezone ?? 'America/Sao_Paulo').trim();
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: fuso }).format(new Date(0));
  } catch {
    recusar(`Identidade: fuso inválido "${fuso}" (use um fuso IANA).`);
  }
  const catalogo = identidade.catalogMode ?? 'vazio';
  if (!['vazio', 'exemplo', 'importar'].includes(catalogo)) {
    recusar('Identidade: catalogMode deve ser vazio, exemplo ou importar.');
  }
  return {
    businessName: nome,
    shortName: String(identidade.shortName ?? nome).trim() || nome,
    city: String(identidade.city ?? '').trim(),
    state: String(identidade.state ?? '').trim().toUpperCase().slice(0, 2),
    timezone: fuso,
    orderPrefix: String(identidade.orderPrefix ?? 'PED').trim().toUpperCase().slice(0, 6) || 'PED',
    catalogMode: catalogo,
  };
}

/**
 * Pré-voo contra inventário informado (nomes que já existem na conta).
 * Recurso igual ao esperado = já feito (idempotente); recurso com o
 * mesmo nome mas dono/esperado divergente = parar, nunca sobrescrever.
 */
export function preVoo(nomes, inventario = {}) {
  const existentes = {
    worker: inventario.workers ?? [],
    d1: inventario.d1 ?? [],
    r2: inventario.r2 ?? [],
  };
  const resultado = {};
  for (const tipo of ['worker', 'd1', 'r2']) {
    const achado = existentes[tipo].find((r) =>
      typeof r === 'string' ? r === nomes[tipo] : r?.name === nomes[tipo],
    );
    if (!achado) {
      resultado[tipo] = 'criar';
      continue;
    }
    const dono = typeof achado === 'string' ? nomes.slug : achado.ownerSlug ?? achado.slug;
    if (dono && dono !== nomes.slug) {
      recusar(
        `Pré-voo parou: ${tipo} "${nomes[tipo]}" já existe e pertence a "${dono}", não a "${nomes.slug}". Nada foi alterado.`,
      );
    }
    resultado[tipo] = 'ja-existe';
  }
  return resultado;
}

/** Modelo de wrangler do piloto: sem segredo, canais desligados. */
export function modeloWrangler(nomes, identidade) {
  return [
    '# Modelo gerado pela Rodada 5B — SEM segredo. Revisar antes de usar.',
    '# Segredos (JWT_SECRET, SETUP_TOKEN) entram só por secret put/painel.',
    `name = "${nomes.worker}"`,
    'main = "src/index.ts"',
    'compatibility_date = "2025-11-01"',
    'compatibility_flags = ["nodejs_compat"]',
    '',
    '[assets]',
    'directory = "../web/dist"',
    'binding = "ASSETS"',
    'not_found_handling = "single-page-application"',
    'run_worker_first = ["/api/*"]',
    '',
    '[triggers]',
    'crons = ["*/30 * * * *"]',
    '',
    '[[d1_databases]]',
    'binding = "DB"',
    `database_name = "${nomes.d1}"`,
    'database_id = "PREENCHER-COM-O-ID-CRIADO-NO-PRE-VOO"',
    'migrations_dir = "migrations"',
    '',
    '[[r2_buckets]]',
    'binding = "FILES"',
    `bucket_name = "${nomes.r2}"`,
    '',
    '[vars]',
    `APP_NAME = ${JSON.stringify(identidade.shortName)}`,
    '# Canais DESLIGADOS no nascimento: sem EMAIL_PROVIDER/EMAIL_FROM',
    '# e sem WAHA_* até a gráfica configurar e testar o canal dela.',
    '',
  ].join('\n');
}

const ETAPAS = [
  ['pre-voo', 'Conferir conta, cotas D1/R2/Workers e inventário; parar se algo divergir'],
  ['criar-d1', 'Criar o D1 do piloto (nome padronizado) e anotar o ID fora do Git'],
  ['criar-r2', 'Criar o bucket R2 do piloto (nome padronizado)'],
  ['migrations', 'Aplicar migrations V1–V28 somente no D1 do piloto e conferir contagens zeradas'],
  ['segredos', 'Cadastrar JWT_SECRET e SETUP_TOKEN temporário por secret put/painel (nunca em arquivo/chat)'],
  ['wrangler', 'Gerar wrangler do piloto a partir do modelo, sem segredo, canais desligados'],
  ['publicar', 'Publicar o Worker do piloto e conferir bindings/Cron/assets/_headers'],
  ['fumaca', 'Rodar fumaça somente leitura na URL do piloto (health com versão, setup pendente)'],
  ['setup', 'A gráfica cria a administradora com o token temporário e escolhe o catálogo'],
  ['aceite', 'Checklist de nascimento/aceite assinado (docs/PILOTOS.md)'],
];

/**
 * Plano de provisionamento (simulação). Repetir com o mesmo estado não
 * duplica etapa: etapa concluída volta como "ja-feita".
 */
export function planoProvisionamento(entrada = {}, estadoAnterior = null) {
  recusarSegredos(entrada);
  const nomes = nomesRecursos(entrada.slug);
  const identidade = validarIdentidadeMinima(entrada.identity);
  const voo = preVoo(nomes, entrada.inventory ?? {});
  const feitas = new Set(estadoAnterior?.etapasConcluidas ?? []);
  if (estadoAnterior && estadoAnterior.slug !== nomes.slug) {
    recusar('Estado de simulação é de outro piloto; não misturar instalações.');
  }
  const comandos = {
    'criar-d1': `npx wrangler d1 create ${nomes.d1}`,
    'criar-r2': `npx wrangler r2 bucket create ${nomes.r2}`,
    migrations: `npx wrangler d1 migrations apply ${nomes.d1} --remote`,
    segredos: `npx wrangler secret put JWT_SECRET --name ${nomes.worker}  # e depois SETUP_TOKEN temporário, digitados no terminal`,
    publicar: 'npx wrangler deploy --config wrangler.piloto.toml',
    fumaca: `FUMACA_BASE_URL=${nomes.urlEsperada} npm run test:fumaca`,
  };
  const etapas = ETAPAS.map(([id, descricao]) => {
    let status = feitas.has(id) ? 'ja-feita' : 'pendente';
    if (id === 'criar-d1' && voo.d1 === 'ja-existe') status = 'ja-feita';
    if (id === 'criar-r2' && voo.r2 === 'ja-existe') status = 'ja-feita';
    if (id === 'publicar' && voo.worker === 'ja-existe' && feitas.has('publicar')) status = 'ja-feita';
    return { id, descricao, status, comandoManual: comandos[id] ?? null, exigeConfirmacao: true };
  });
  return {
    tipo: 'provisionamento-piloto',
    modo: 'simulacao',
    criaRecursoReal: false,
    versaoSistema: VERSAO_SISTEMA_PILOTO,
    schema: SCHEMA_PILOTO,
    nomes,
    identidade,
    canais: { email: false, whatsapp: false },
    preVoo: voo,
    etapas,
    wranglerModelo: modeloWrangler(nomes, identidade),
    estado: {
      slug: nomes.slug,
      etapasConcluidas: etapas.filter((e) => e.status === 'ja-feita').map((e) => e.id),
    },
  };
}

/** Avança a simulação uma etapa por vez; repetir não duplica. */
export function avancarSimulacao(plano, etapaId) {
  const etapa = plano.etapas.find((e) => e.id === etapaId);
  if (!etapa) recusar(`Etapa desconhecida: ${etapaId}`);
  const concluidas = new Set(plano.estado.etapasConcluidas);
  concluidas.add(etapaId);
  return {
    ...plano,
    etapas: plano.etapas.map((e) =>
      e.id === etapaId ? { ...e, status: 'ja-feita' } : e,
    ),
    estado: { slug: plano.nomes.slug, etapasConcluidas: [...concluidas] },
  };
}

/**
 * Plano de atualização por instalação: backup D1+R2 antes de migration,
 * piloto primeiro, conferência pós e rollback do Worker quando a
 * migration for compatível (aditiva). Nunca produção da CardGraf.
 */
export function planoAtualizacao(entrada = {}) {
  recusarSegredos(entrada);
  const nomes = nomesRecursos(entrada.slug);
  const de = String(entrada.fromVersion ?? '').trim();
  const para = String(entrada.toVersion ?? VERSAO_SISTEMA_PILOTO).trim();
  if (!de) recusar('Atualização: informe fromVersion (versão atual lida no /api/health).');
  const migrationAditiva = entrada.additiveMigration !== false;
  const etapas = [
    { id: 'ler-health', descricao: `Ler /api/health de ${nomes.urlEsperada} e registrar versão/schema atuais`, exigeConfirmacao: true },
    { id: 'backup-d1', descricao: `Exportar backup do D1 ${nomes.d1} para pasta privada, fora do Git`, comandoManual: `npx wrangler d1 export ${nomes.d1} --remote --output backup-${nomes.slug}-d1.sql`, exigeConfirmacao: true },
    { id: 'backup-r2', descricao: `Inventariar/copiar objetos do R2 ${nomes.r2} e registrar contagens`, exigeConfirmacao: true },
    { id: 'piloto-primeiro', descricao: 'Atualizar primeiro um piloto, nunca todas as instalações de uma vez', exigeConfirmacao: true },
    { id: 'migrations', descricao: 'Aplicar somente migrations novas/aditivas no D1 da instalação', comandoManual: `npx wrangler d1 migrations apply ${nomes.d1} --remote`, exigeConfirmacao: true },
    { id: 'publicar-worker', descricao: `Publicar Worker ${nomes.worker} preservando bindings/Cron/canais`, exigeConfirmacao: true },
    { id: 'conferir', descricao: 'Fumaça + health com versão nova + contagens antes/depois + login da administradora', exigeConfirmacao: true },
    { id: 'registrar', descricao: `Registrar atualização ${de} -> ${para} no controle operacional (sem dado comercial)`, exigeConfirmacao: true },
    {
      id: 'rollback',
      descricao: migrationAditiva
        ? 'Se falhar: voltar só o Worker para a versão anterior (migration aditiva fica, ignorada pelo código antigo)'
        : 'Migration NÃO aditiva: rollback exige restaurar backup D1+R2 em ambiente temporário e conferir antes de voltar',
      exigeConfirmacao: true,
    },
  ];
  return {
    tipo: 'atualizacao-instalacao',
    modo: 'simulacao',
    criaRecursoReal: false,
    nomes,
    de,
    para,
    migrationAditiva,
    etapas,
  };
}
