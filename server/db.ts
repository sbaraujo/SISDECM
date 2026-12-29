import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const DB_DIR = path.join(DATA_ROOT, 'database');
const BACKUP_DIR = path.join(DATA_ROOT, 'backups');
const PACKAGES_DIR = path.join(DATA_ROOT, 'packages');
const DOCS_DIR = path.join(DATA_ROOT, 'documents');
const EXPORTS_DIR = path.join(DATA_ROOT, 'exports');

export const DB_PATH = path.join(DB_DIR, 'sygma_defesa_civil.sqlite');
export const INSTALLATION_ID_PATH = path.join(DATA_ROOT, 'installation.id');

export const DATA_PATHS = {
  root: DATA_ROOT,
  dbDir: DB_DIR,
  dbPath: DB_PATH,
  backupDir: BACKUP_DIR,
  packagesDir: PACKAGES_DIR,
  docsDir: DOCS_DIR,
  exportsDir: EXPORTS_DIR,
};

let dbInstance: Database | null = null;
let installationId = 'INST-LOCAL-001';

function ensureDirs() {
  for (const dir of [DATA_ROOT, DB_DIR, BACKUP_DIR, PACKAGES_DIR, DOCS_DIR, EXPORTS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  if (fs.existsSync(INSTALLATION_ID_PATH)) {
    installationId = fs.readFileSync(INSTALLATION_ID_PATH, 'utf8').trim() || installationId;
  } else {
    installationId = `SYGMA-${uuidv4().slice(0, 8).toUpperCase()}`;
    fs.writeFileSync(INSTALLATION_ID_PATH, installationId, 'utf8');
  }
}

export function getInstallationId(): string {
  return installationId;
}

export function sha256(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export async function initDatabase(): Promise<Database> {
  if (dbInstance) return dbInstance;
  ensureDirs();
  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    dbInstance = new SQL.Database(fileBuffer);
  } else {
    dbInstance = new SQL.Database();
  }

  dbInstance.run('PRAGMA foreign_keys = ON;');
  runMigrations(dbInstance);
  persistDatabase();
  return dbInstance;
}

export function getDb(): Database {
  if (!dbInstance) {
    throw new Error('Banco de dados SQLite ainda não inicializado.');
  }
  return dbInstance;
}

/**
 * Gravação atômica: escreve em arquivo temporário e renomeia,
 * evitando corrupção em caso de queda de energia ou interrupção.
 */
export function persistDatabase(): void {
  if (!dbInstance) return;
  const data = dbInstance.export();
  const buffer = Buffer.from(data);
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, DB_PATH);
}

export function createBackupFile(motivo = 'manual'): {
  id: string;
  arquivo: string;
  caminho: string;
  tamanhoBytes: number;
  sha256Hash: string;
  createdAt: string;
} {
  persistDatabase();
  const id = uuidv4();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const arquivo = `backup_sygma_${motivo}_${timestamp}.sqlite`;
  const caminho = path.join(BACKUP_DIR, arquivo);
  const buffer = fs.readFileSync(DB_PATH);
  fs.writeFileSync(caminho, buffer);
  const hash = sha256(buffer);
  const createdAt = new Date().toISOString();

  run(
    `INSERT INTO backups (id, arquivo, caminho, motivo, tamanho_bytes, sha256_hash, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'CONCLUIDO', ?)`,
    [id, arquivo, caminho, motivo, buffer.length, hash, createdAt]
  );

  return { id, arquivo, caminho, tamanhoBytes: buffer.length, sha256Hash: hash, createdAt };
}

export async function restoreBackupFile(backupIdOrPath: string): Promise<{ ok: boolean; preBackup: string }> {
  let targetPath = backupIdOrPath;
  if (!path.isAbsolute(backupIdOrPath)) {
    const row = get<{ caminho: string }>('SELECT caminho FROM backups WHERE id = ? OR arquivo = ?', [
      backupIdOrPath,
      backupIdOrPath,
    ]);
    if (!row) throw new Error('Arquivo de backup não encontrado.');
    targetPath = row.caminho;
  }
  if (!fs.existsSync(targetPath)) {
    throw new Error('Arquivo físico de backup não existe no disco.');
  }

  // Backup automático antes da restauração
  const pre = createBackupFile('pre_restauracao');

  const SQL = await initSqlJs();
  const buffer = fs.readFileSync(targetPath);
  const testDb = new SQL.Database(buffer);
  // Valida integridade mínima
  const res = testDb.exec('PRAGMA integrity_check;');
  const integrity = res[0]?.values?.[0]?.[0];
  if (integrity !== 'ok') {
    testDb.close();
    throw new Error(`Integridade do backup inválida: ${String(integrity)}`);
  }

  dbInstance?.close();
  dbInstance = testDb;
  dbInstance.run('PRAGMA foreign_keys = ON;');
  runMigrations(dbInstance);
  persistDatabase();

  return { ok: true, preBackup: pre.arquivo };
}

export function all<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): T[] {
  const db = getDb();
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return rows;
}

export function get<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): T | undefined {
  const rows = all<T>(sql, params);
  return rows[0];
}

export function run(sql: string, params: SqlValue[] = [], skipPersist = false): void {
  const db = getDb();
  db.run(sql, params);
  if (!skipPersist) {
    persistDatabase();
  }
}

export function transaction<T>(fn: () => T): T {
  const db = getDb();
  db.run('BEGIN TRANSACTION;');
  try {
    const result = fn();
    db.run('COMMIT;');
    persistDatabase();
    return result;
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

/**
 * Índice único transacional para eventos: DCM-AAAA-000001
 */
export function nextEventCode(ano?: number): string {
  const year = ano ?? new Date().getFullYear();
  const key = `DCM-${year}`;
  const existing = get<{ ultimo_numero: number }>('SELECT ultimo_numero FROM sequencias WHERE chave = ?', [key]);
  const next = (existing?.ultimo_numero ?? 0) + 1;
  if (existing) {
    run('UPDATE sequencias SET ultimo_numero = ?, updated_at = ? WHERE chave = ?', [
      next,
      new Date().toISOString(),
      key,
    ], true);
  } else {
    run(
      'INSERT INTO sequencias (chave, ultimo_numero, updated_at) VALUES (?, ?, ?)',
      [key, next, new Date().toISOString()],
      true
    );
  }
  return `DCM-${year}-${String(next).padStart(6, '0')}`;
}

/**
 * Trilha de auditoria com encadeamento SHA-256 (tamper-evident).
 */
export function logAudit(params: {
  usuario_id?: string | null;
  usuario_nome?: string | null;
  acao: string;
  entidade: string;
  entidade_id?: string | null;
  antes?: unknown;
  depois?: unknown;
  justificativa?: string | null;
  skipPersist?: boolean;
}): void {
  const id = uuidv4();
  const createdAt = new Date().toISOString();
  const last = get<{ hash_atual: string }>(
    'SELECT hash_atual FROM auditoria ORDER BY seq DESC LIMIT 1'
  );
  const hashAnterior = last?.hash_atual ?? 'GENESIS';
  const antesStr = params.antes !== undefined ? JSON.stringify(params.antes) : null;
  const depoisStr = params.depois !== undefined ? JSON.stringify(params.depois) : null;
  const payload = `${hashAnterior}|${id}|${createdAt}|${params.usuario_id ?? ''}|${params.acao}|${params.entidade}|${params.entidade_id ?? ''}|${antesStr ?? ''}|${depoisStr ?? ''}`;
  const hashAtual = sha256(payload);

  run(
    `INSERT INTO auditoria (id, usuario_id, usuario_nome, acao, entidade, entidade_id, dados_antes, dados_depois, justificativa, hash_anterior, hash_atual, source_installation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.usuario_id ?? null,
      params.usuario_nome ?? 'Sistema',
      params.acao,
      params.entidade,
      params.entidade_id ?? null,
      antesStr,
      depoisStr,
      params.justificativa ?? null,
      hashAnterior,
      hashAtual,
      installationId,
      createdAt,
    ],
    params.skipPersist
  );
}

export function verifyAuditChain(): { integra: boolean; total: number; falhaSeq?: number } {
  const rows = all<{
    seq: number;
    id: string;
    created_at: string;
    usuario_id: string | null;
    acao: string;
    entidade: string;
    entidade_id: string | null;
    dados_antes: string | null;
    dados_depois: string | null;
    hash_anterior: string;
    hash_atual: string;
  }>('SELECT * FROM auditoria ORDER BY seq ASC');

  let prevHash = 'GENESIS';
  for (const row of rows) {
    if (row.hash_anterior !== prevHash) {
      return { integra: false, total: rows.length, falhaSeq: row.seq };
    }
    const payload = `${row.hash_anterior}|${row.id}|${row.created_at}|${row.usuario_id ?? ''}|${row.acao}|${row.entidade}|${row.entidade_id ?? ''}|${row.dados_antes ?? ''}|${row.dados_depois ?? ''}`;
    const expected = sha256(payload);
    if (row.hash_atual !== expected) {
      return { integra: false, total: rows.length, falhaSeq: row.seq };
    }
    prevHash = row.hash_atual;
  }
  return { integra: true, total: rows.length };
}

function runMigrations(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      descricao TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sequencias (
      chave TEXT PRIMARY KEY,
      ultimo_numero INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS configuracoes (
      chave TEXT PRIMARY KEY,
      valor TEXT,
      descricao TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS estados (
      sigla TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      regiao TEXT NOT NULL,
      fonte TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS municipios (
      id TEXT PRIMARY KEY,
      codigo_ibge TEXT,
      nome_oficial TEXT NOT NULL,
      nome_normalizado TEXT NOT NULL,
      uf TEXT,
      regiao TEXT,
      populacao_2010 INTEGER,
      populacao_referencia INTEGER,
      ano_referencia TEXT,
      fonte TEXT NOT NULL,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS idx_mun_nome ON municipios(nome_normalizado);
    CREATE INDEX IF NOT EXISTS idx_mun_uf ON municipios(uf);
    CREATE INDEX IF NOT EXISTS idx_mun_ibge ON municipios(codigo_ibge);

    CREATE TABLE IF NOT EXISTS bairros (
      id TEXT PRIMARY KEY,
      municipio_id TEXT,
      nome TEXT NOT NULL,
      distrito TEXT,
      zona TEXT,
      setor_territorial TEXT,
      latitude REAL,
      longitude REAL,
      populacao_estimada INTEGER,
      fonte TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS usuarios (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      senha_hash TEXT NOT NULL,
      perfil TEXT NOT NULL,
      cargo TEXT,
      orgao TEXT,
      municipio_id TEXT,
      ativo INTEGER DEFAULT 1,
      tentativas_falhas INTEGER DEFAULT 0,
      bloqueado_ate TEXT,
      ultimo_acesso TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessoes (
      token TEXT PRIMARY KEY,
      usuario_id TEXT NOT NULL,
      criada_em TEXT NOT NULL,
      expira_em TEXT NOT NULL,
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
    );

    -- CATÁLOGOS
    CREATE TABLE IF NOT EXISTS codar (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      descricao TEXT NOT NULL,
      categoria TEXT,
      grupo TEXT,
      subgrupo TEXT,
      tipo TEXT,
      fonte TEXT NOT NULL,
      versao TEXT NOT NULL,
      vigencia TEXT,
      situacao TEXT DEFAULT 'ATIVO',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cobrade (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      descricao TEXT NOT NULL,
      categoria TEXT,
      grupo TEXT,
      subgrupo TEXT,
      tipo TEXT,
      subtipo TEXT,
      codar_equivalente TEXT,
      observacao_equivalencia TEXT,
      fonte TEXT NOT NULL,
      versao TEXT NOT NULL,
      situacao TEXT DEFAULT 'ATIVO',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classes_emergencia (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      nivel TEXT,
      descricao TEXT,
      cor_referencia TEXT,
      fonte TEXT NOT NULL,
      versao TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tipos_logradouro (
      id TEXT PRIMARY KEY,
      sigla TEXT,
      nome TEXT UNIQUE NOT NULL,
      fonte TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS consequencias (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      descricao TEXT NOT NULL,
      categoria TEXT,
      fonte TEXT NOT NULL,
      versao TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS unidades (
      id TEXT PRIMARY KEY,
      sigla TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      categoria TEXT,
      fonte TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS disponibilidades (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      descricao TEXT,
      operacional INTEGER DEFAULT 1,
      fonte TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categorias_recursos (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      grupo TEXT,
      fonte TEXT NOT NULL,
      versao TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tipologias_instalacoes (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      categoria TEXT,
      criticidade TEXT,
      fonte TEXT NOT NULL,
      versao TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- EVENTOS E OCORRÊNCIAS
    CREATE TABLE IF NOT EXISTS eventos (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      numero_externo TEXT,
      municipio_id TEXT,
      municipio_nome TEXT,
      titulo TEXT NOT NULL,
      tipo TEXT,
      codar_codigo TEXT,
      cobrade_codigo TEXT,
      classe_emergencia TEXT,
      natureza TEXT,
      descricao TEXT,
      causa_presumida TEXT,
      gravidade TEXT NOT NULL DEFAULT 'MODERADA',
      prioridade TEXT NOT NULL DEFAULT 'MEDIA',
      nivel_resposta TEXT NOT NULL DEFAULT 'NIVEL_I',
      situacao TEXT NOT NULL DEFAULT 'EM_ATENDIMENTO',
      data_comunicacao TEXT,
      data_inicio TEXT,
      data_constatacao TEXT,
      data_encerramento TEXT,
      solicitante_nome TEXT,
      solicitante_tipo TEXT,
      solicitante_contato TEXT,
      orgao_solicitante TEXT,
      origem_informacao TEXT,
      responsavel_registro TEXT,
      coordenador TEXT,
      bairro TEXT,
      endereco TEXT,
      ponto_referencia TEXT,
      latitude REAL,
      longitude REAL,
      precisao_gps REAL,
      area_atingida_m2 REAL,
      pessoas_afetadas INTEGER DEFAULT 0,
      desalojados INTEGER DEFAULT 0,
      desabrigados INTEGER DEFAULT 0,
      evacuados INTEGER DEFAULT 0,
      feridos INTEGER DEFAULT 0,
      desaparecidos INTEGER DEFAULT 0,
      obitos INTEGER DEFAULT 0,
      imoveis_atingidos INTEGER DEFAULT 0,
      imoveis_interditados INTEGER DEFAULT 0,
      imoveis_destruidos INTEGER DEFAULT 0,
      observacoes TEXT,
      origem_dado TEXT DEFAULT 'REAL',
      is_demo INTEGER DEFAULT 0,
      source_installation_id TEXT,
      created_by TEXT,
      updated_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS idx_evt_situacao ON eventos(situacao);
    CREATE INDEX IF NOT EXISTS idx_evt_codigo ON eventos(codigo);

    CREATE TABLE IF NOT EXISTS eventos_historico (
      id TEXT PRIMARY KEY,
      evento_id TEXT NOT NULL,
      campo TEXT,
      valor_anterior TEXT,
      valor_novo TEXT,
      justificativa TEXT,
      usuario_nome TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (evento_id) REFERENCES eventos(id)
    );

    CREATE TABLE IF NOT EXISTS ocorrencias (
      id TEXT PRIMARY KEY,
      protocolo TEXT UNIQUE NOT NULL,
      evento_id TEXT,
      solicitante_nome TEXT,
      solicitante_contato TEXT,
      tipo TEXT NOT NULL,
      descricao TEXT,
      endereco TEXT,
      bairro TEXT,
      latitude REAL,
      longitude REAL,
      prioridade TEXT DEFAULT 'MEDIA',
      responsavel TEXT,
      encaminhamento TEXT,
      prazo TEXT,
      situacao TEXT DEFAULT 'ABERTA',
      resposta TEXT,
      data_abertura TEXT NOT NULL,
      data_encerramento TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1,
      FOREIGN KEY (evento_id) REFERENCES eventos(id)
    );

    CREATE TABLE IF NOT EXISTS diario_operacional (
      id TEXT PRIMARY KEY,
      evento_id TEXT,
      evento_codigo TEXT,
      tipo_registro TEXT NOT NULL,
      descricao TEXT NOT NULL,
      autor TEXT,
      unidade TEXT,
      data_hora TEXT NOT NULL,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      deleted_at TEXT
    );

    -- OPERAÇÕES: AGENTES, EQUIPES, FROTA, RECURSOS, ESTOQUES
    CREATE TABLE IF NOT EXISTS agentes (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      matricula TEXT,
      orgao TEXT,
      unidade TEXT,
      cargo TEXT,
      funcao TEXT,
      telefone TEXT,
      email TEXT,
      especialidades TEXT,
      qualificacoes TEXT,
      disponibilidade TEXT DEFAULT 'DISPONIVEL',
      situacao_funcional TEXT DEFAULT 'ATIVO',
      tipo_vinculo TEXT DEFAULT 'SERVIDOR',
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS equipes (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      tipo TEXT,
      turno TEXT,
      coordenador_nome TEXT,
      qtd_membros INTEGER DEFAULT 0,
      membros_resumo TEXT,
      status_operacional TEXT DEFAULT 'DISPONIVEL',
      evento_id TEXT,
      evento_codigo TEXT,
      acionamento_em TEXT,
      chegada_em TEXT,
      base_localizacao TEXT,
      latitude REAL,
      longitude REAL,
      observacoes TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS viaturas (
      id TEXT PRIMARY KEY,
      identificacao TEXT UNIQUE NOT NULL,
      placa TEXT,
      marca TEXT,
      modelo TEXT,
      ano INTEGER,
      tipo TEXT,
      orgao_proprietario TEXT,
      responsavel TEXT,
      capacidade TEXT,
      combustivel TEXT,
      quilometragem INTEGER DEFAULT 0,
      situacao TEXT DEFAULT 'DISPONIVEL',
      evento_id TEXT,
      evento_codigo TEXT,
      equipe_nome TEXT,
      ultima_manutencao TEXT,
      equipamentos_embarcados TEXT,
      latitude REAL,
      longitude REAL,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS recursos (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      categoria_codigo TEXT,
      categoria_nome TEXT,
      descricao TEXT NOT NULL,
      fabricante_modelo TEXT,
      patrimonio TEXT,
      quantidade REAL DEFAULT 1,
      unidade TEXT DEFAULT 'UN',
      localizacao TEXT,
      responsavel TEXT,
      proprietario TEXT,
      estado_conservacao TEXT DEFAULT 'BOM',
      disponibilidade_cadastral TEXT DEFAULT 'DISPONIVEL',
      disponibilidade_operacional TEXT DEFAULT 'DISPONIVEL',
      evento_codigo TEXT,
      custo_unitario REAL DEFAULT 0,
      validade TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS estoques (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      categoria TEXT NOT NULL,
      item TEXT NOT NULL,
      unidade TEXT NOT NULL,
      lote TEXT,
      validade TEXT,
      local_armazenamento TEXT,
      saldo_atual REAL NOT NULL DEFAULT 0,
      estoque_minimo REAL NOT NULL DEFAULT 0,
      custo_unitario REAL DEFAULT 0,
      responsavel TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS movimentacoes_estoque (
      id TEXT PRIMARY KEY,
      estoque_id TEXT NOT NULL,
      tipo TEXT NOT NULL,
      quantidade REAL NOT NULL,
      saldo_resultante REAL NOT NULL,
      evento_codigo TEXT,
      abrigo_nome TEXT,
      destinatario TEXT,
      responsavel TEXT,
      observacoes TEXT,
      data_movimento TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (estoque_id) REFERENCES estoques(id)
    );

    -- ABRIGOS, EVACUAÇÕES, VISTORIAS, INTERDIÇÕES, DANOS
    CREATE TABLE IF NOT EXISTS abrigos (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      tipo TEXT,
      endereco TEXT,
      bairro TEXT,
      latitude REAL,
      longitude REAL,
      responsavel TEXT,
      telefone TEXT,
      capacidade_maxima INTEGER DEFAULT 0,
      capacidade_operacional INTEGER DEFAULT 0,
      ocupacao_atual INTEGER DEFAULT 0,
      familias_acolhidas INTEGER DEFAULT 0,
      criancas INTEGER DEFAULT 0,
      idosos INTEGER DEFAULT 0,
      pcd INTEGER DEFAULT 0,
      leitos INTEGER DEFAULT 0,
      banheiros INTEGER DEFAULT 0,
      agua_potavel INTEGER DEFAULT 1,
      energia INTEGER DEFAULT 1,
      acessibilidade INTEGER DEFAULT 1,
      cozinha INTEGER DEFAULT 1,
      situacao TEXT DEFAULT 'DISPONIVEL',
      evento_codigo TEXT,
      observacoes TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS instalacoes (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      tipologia TEXT NOT NULL,
      nome TEXT NOT NULL,
      endereco TEXT,
      bairro TEXT,
      latitude REAL,
      longitude REAL,
      responsavel TEXT,
      telefone TEXT,
      capacidade TEXT,
      condicao_operacional TEXT DEFAULT 'OPERACIONAL',
      vulnerabilidades TEXT,
      acessibilidade TEXT,
      criticidade TEXT DEFAULT 'ALTA',
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS setores_risco (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      nome TEXT NOT NULL,
      tipo_risco TEXT NOT NULL,
      grau_risco TEXT NOT NULL,
      bairro TEXT,
      populacao_estimada INTEGER DEFAULT 0,
      imoveis_estimados INTEGER DEFAULT 0,
      tipo_dado TEXT DEFAULT 'ESTIMADO',
      fonte TEXT,
      geojson_geometry TEXT NOT NULL,
      observacoes TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS vistorias (
      id TEXT PRIMARY KEY,
      numero TEXT UNIQUE NOT NULL,
      evento_id TEXT,
      evento_codigo TEXT,
      tipo_imovel TEXT NOT NULL,
      endereco TEXT,
      bairro TEXT,
      latitude REAL,
      longitude REAL,
      data_vistoria TEXT NOT NULL,
      agente_nome TEXT,
      solicitante TEXT,
      constatacoes TEXT,
      riscos_identificados TEXT,
      providencias TEXT,
      classificacao TEXT NOT NULL,
      status TEXT DEFAULT 'CONCLUIDA',
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS interdicoes (
      id TEXT PRIMARY KEY,
      numero TEXT UNIQUE NOT NULL,
      evento_codigo TEXT,
      local_imovel TEXT NOT NULL,
      endereco TEXT,
      bairro TEXT,
      latitude REAL,
      longitude REAL,
      motivo TEXT NOT NULL,
      responsavel TEXT,
      numero_laudo TEXT,
      data_interdicao TEXT NOT NULL,
      prazo_reavaliacao TEXT,
      situacao TEXT DEFAULT 'INTERDITADO_TOTAL',
      data_liberacao TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS evacuacoes (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      evento_codigo TEXT,
      area_origem TEXT NOT NULL,
      populacao_estimada INTEGER DEFAULT 0,
      populacao_evacuada INTEGER DEFAULT 0,
      pessoas_mobilidade_reduzida INTEGER DEFAULT 0,
      ponto_encontro TEXT,
      abrigo_destino TEXT,
      rota TEXT,
      equipe_responsavel TEXT,
      data_inicio TEXT,
      data_conclusao TEXT,
      situacao TEXT DEFAULT 'PLANEJADA',
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS danos_prejuizos (
      id TEXT PRIMARY KEY,
      evento_id TEXT,
      evento_codigo TEXT,
      categoria TEXT NOT NULL,
      subcategoria TEXT,
      descricao TEXT NOT NULL,
      localizacao TEXT,
      quantidade REAL DEFAULT 1,
      unidade TEXT DEFAULT 'UN',
      valor_estimado REAL DEFAULT 0,
      fonte_estimativa TEXT,
      validacao_status TEXT DEFAULT 'ESTIMADO',
      responsavel TEXT,
      data_registro TEXT NOT NULL,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    -- MONITORAMENTO E ALERTAS
    CREATE TABLE IF NOT EXISTS monitoramento_hidromet (
      id TEXT PRIMARY KEY,
      estacao TEXT NOT NULL,
      parametro TEXT NOT NULL,
      valor REAL NOT NULL,
      unidade TEXT NOT NULL,
      tipo_dado TEXT NOT NULL DEFAULT 'MEDIDO',
      fonte TEXT NOT NULL,
      confiabilidade TEXT DEFAULT 'ALTA',
      latitude REAL,
      longitude REAL,
      data_hora TEXT NOT NULL,
      observacoes TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS alertas (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL,
      area TEXT NOT NULL,
      severidade TEXT NOT NULL,
      mensagem TEXT NOT NULL,
      instrucoes TEXT,
      fonte TEXT,
      responsavel TEXT,
      validade_ate TEXT,
      situacao TEXT DEFAULT 'ATIVO',
      canal_status TEXT DEFAULT 'PREPARADO_LOCAL',
      latitude REAL,
      longitude REAL,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER DEFAULT 1
    );

    -- PLANEJAMENTO, SITREP, DOCUMENTOS, FINANCEIRO
    CREATE TABLE IF NOT EXISTS planos_contingencia (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      titulo TEXT NOT NULL,
      ameaca TEXT NOT NULL,
      versao TEXT DEFAULT '1.0',
      areas_vulneraveis TEXT,
      criterios_acionamento TEXT,
      niveis_alerta TEXT,
      orgaos_participantes TEXT,
      abrigos_referencia TEXT,
      rotas_evacuacao TEXT,
      procedimentos TEXT,
      responsavel TEXT,
      situacao TEXT DEFAULT 'VIGENTE',
      ultima_revisao TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS simulados (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      titulo TEXT NOT NULL,
      modalidade TEXT NOT NULL,
      plano_codigo TEXT,
      data_realizacao TEXT,
      participantes INTEGER DEFAULT 0,
      tempo_resposta_min REAL,
      falhas_identificadas TEXT,
      melhorias_propostas TEXT,
      situacao TEXT DEFAULT 'CONCLUIDO',
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sitreps (
      id TEXT PRIMARY KEY,
      numero_versao TEXT NOT NULL,
      sequencial INTEGER NOT NULL,
      evento_id TEXT,
      evento_codigo TEXT,
      titulo TEXT NOT NULL,
      periodo_referencia TEXT,
      responsavel TEXT,
      classificacao_acesso TEXT DEFAULT 'INSTITUCIONAL',
      situacao_geral TEXT,
      tendencia TEXT DEFAULT 'ESTAVEL',
      danos_humanos_json TEXT,
      danos_materiais_json TEXT,
      operacoes_json TEXT,
      assistencia_json TEXT,
      prognostico_12h TEXT,
      prognostico_24h TEXT,
      prognostico_48h TEXT,
      status TEXT DEFAULT 'FINALIZADO',
      hash_sha256 TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS documentos (
      id TEXT PRIMARY KEY,
      protocolo TEXT UNIQUE NOT NULL,
      titulo TEXT NOT NULL,
      categoria TEXT NOT NULL,
      evento_codigo TEXT,
      versao TEXT DEFAULT '1.0',
      formato TEXT,
      tamanho_bytes INTEGER DEFAULT 0,
      hash_sha256 TEXT,
      classificacao_acesso TEXT DEFAULT 'INTERNO',
      responsavel TEXT,
      descricao TEXT,
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS financeiro_contratos (
      id TEXT PRIMARY KEY,
      numero TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL,
      descricao TEXT NOT NULL,
      fornecedor_orgao TEXT,
      evento_codigo TEXT,
      fonte_recurso TEXT,
      valor_previsto REAL DEFAULT 0,
      valor_executado REAL DEFAULT 0,
      data_inicio TEXT,
      data_vencimento TEXT,
      situacao TEXT DEFAULT 'VIGENTE',
      is_demo INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    -- AUDITORIA, IMPORTAÇÕES, BACKUPS, SINCRONIZAÇÃO USB
    CREATE TABLE IF NOT EXISTS auditoria (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL,
      usuario_id TEXT,
      usuario_nome TEXT,
      acao TEXT NOT NULL,
      entidade TEXT NOT NULL,
      entidade_id TEXT,
      dados_antes TEXT,
      dados_depois TEXT,
      justificativa TEXT,
      hash_anterior TEXT NOT NULL,
      hash_atual TEXT NOT NULL,
      source_installation_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS importacoes_historico (
      id TEXT PRIMARY KEY,
      catalogo TEXT NOT NULL,
      arquivo_nome TEXT NOT NULL,
      total_linhas INTEGER DEFAULT 0,
      inseridos INTEGER DEFAULT 0,
      atualizados INTEGER DEFAULT 0,
      ignorados INTEGER DEFAULT 0,
      erros INTEGER DEFAULT 0,
      relatorio_erros TEXT,
      usuario_nome TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS backups (
      id TEXT PRIMARY KEY,
      arquivo TEXT NOT NULL,
      caminho TEXT NOT NULL,
      motivo TEXT NOT NULL,
      tamanho_bytes INTEGER DEFAULT 0,
      sha256_hash TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pacotes_sincronizacao (
      id TEXT PRIMARY KEY,
      nome_arquivo TEXT NOT NULL,
      direcao TEXT NOT NULL,
      tipo_exportacao TEXT,
      municipio_origem TEXT,
      instalacao_origem TEXT,
      hash_sha256 TEXT NOT NULL,
      total_registros INTEGER DEFAULT 0,
      conflitos_detectados INTEGER DEFAULT 0,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const hasMig = db.exec('SELECT COUNT(*) FROM schema_migrations WHERE version = 1');
  const count = Number(hasMig[0]?.values?.[0]?.[0] ?? 0);
  if (count === 0) {
    db.run(
      'INSERT INTO schema_migrations (version, descricao, applied_at) VALUES (1, ?, ?)',
      ['Esquema relacional completo SYGMA DEFESA CIVIL AI v1.0', new Date().toISOString()]
    );
  }
}
