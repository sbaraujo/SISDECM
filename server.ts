import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import {
  all,
  createBackupFile,
  DB_PATH,
  get,
  getInstallationId,
  initDatabase,
  logAudit,
  nextEventCode,
  normalizeText,
  restoreBackupFile,
  run,
  sha256,
  transaction,
  verifyAuditChain,
} from './server/db.ts';
import { getCatalogSummary, seedAllIfNeeded } from './server/seedRealData.ts';
import {
  calcularDisponibilidadeFrota,
  calcularOcupacaoAbrigo,
  consolidarDanosValores,
} from './server/formulas.ts';
import { runOperationalAi } from './server/gemini.ts';
import {
  applySgodcmPackage,
  exportSgodcmPackage,
  previewSgodcmPackage,
} from './server/usbPackage.ts';

const PORT = Number(process.env.PORT ?? 3000);

const ALLOWED_CRUD_TABLES: Record<
  string,
  { pk?: string; softDelete?: boolean; searchCols: string[]; orderBy?: string }
> = {
  eventos: { softDelete: true, searchCols: ['codigo', 'titulo', 'bairro', 'codar_codigo', 'cobrade_codigo'], orderBy: 'created_at DESC' },
  ocorrencias: { softDelete: true, searchCols: ['protocolo', 'solicitante_nome', 'tipo', 'bairro', 'descricao'], orderBy: 'created_at DESC' },
  diario_operacional: { softDelete: true, searchCols: ['evento_codigo', 'tipo_registro', 'descricao', 'autor'], orderBy: 'data_hora DESC' },
  equipes: { softDelete: true, searchCols: ['codigo', 'nome', 'tipo', 'coordenador_nome'], orderBy: 'codigo ASC' },
  agentes: { softDelete: true, searchCols: ['nome', 'matricula', 'orgao', 'funcao', 'especialidades'], orderBy: 'nome ASC' },
  viaturas: { softDelete: true, searchCols: ['identificacao', 'placa', 'marca', 'modelo', 'tipo'], orderBy: 'identificacao ASC' },
  recursos: { softDelete: true, searchCols: ['codigo', 'descricao', 'categoria_nome', 'localizacao'], orderBy: 'codigo ASC' },
  estoques: { softDelete: true, searchCols: ['codigo', 'categoria', 'item', 'lote', 'local_armazenamento'], orderBy: 'categoria ASC, item ASC' },
  abrigos: { softDelete: true, searchCols: ['codigo', 'nome', 'tipo', 'bairro', 'endereco'], orderBy: 'codigo ASC' },
  instalacoes: { softDelete: true, searchCols: ['codigo', 'tipologia', 'nome', 'bairro'], orderBy: 'codigo ASC' },
  setores_risco: { softDelete: true, searchCols: ['codigo', 'nome', 'tipo_risco', 'grau_risco', 'bairro'], orderBy: 'codigo ASC' },
  vistorias: { softDelete: true, searchCols: ['numero', 'evento_codigo', 'tipo_imovel', 'endereco', 'bairro', 'agente_nome'], orderBy: 'data_vistoria DESC' },
  interdicoes: { softDelete: true, searchCols: ['numero', 'evento_codigo', 'local_imovel', 'bairro', 'motivo'], orderBy: 'data_interdicao DESC' },
  evacuacoes: { softDelete: true, searchCols: ['codigo', 'evento_codigo', 'area_origem', 'abrigo_destino'], orderBy: 'created_at DESC' },
  danos_prejuizos: { softDelete: true, searchCols: ['evento_codigo', 'categoria', 'descricao', 'localizacao'], orderBy: 'data_registro DESC' },
  monitoramento_hidromet: { softDelete: true, searchCols: ['estacao', 'parametro', 'fonte', 'tipo_dado'], orderBy: 'data_hora DESC' },
  alertas: { softDelete: true, searchCols: ['codigo', 'tipo', 'area', 'severidade', 'mensagem'], orderBy: 'created_at DESC' },
  planos_contingencia: { softDelete: true, searchCols: ['codigo', 'titulo', 'ameaca', 'areas_vulneraveis'], orderBy: 'codigo ASC' },
  simulados: { softDelete: true, searchCols: ['codigo', 'titulo', 'modalidade', 'plano_codigo'], orderBy: 'data_realizacao DESC' },
  sitreps: { softDelete: true, searchCols: ['numero_versao', 'evento_codigo', 'titulo', 'responsavel'], orderBy: 'created_at DESC' },
  documentos: { softDelete: true, searchCols: ['protocolo', 'titulo', 'categoria', 'evento_codigo'], orderBy: 'created_at DESC' },
  financeiro_contratos: { softDelete: true, searchCols: ['numero', 'tipo', 'descricao', 'fornecedor_orgao'], orderBy: 'created_at DESC' },
  bairros: { softDelete: true, searchCols: ['nome', 'zona', 'distrito'], orderBy: 'nome ASC' },
  codar: { softDelete: false, searchCols: ['codigo', 'descricao', 'categoria', 'grupo'], orderBy: 'codigo ASC' },
  cobrade: { softDelete: false, searchCols: ['codigo', 'descricao', 'categoria', 'grupo', 'subgrupo'], orderBy: 'codigo ASC' },
  classes_emergencia: { softDelete: false, searchCols: ['codigo', 'nome', 'nivel', 'descricao'], orderBy: 'codigo ASC' },
  tipos_logradouro: { softDelete: false, searchCols: ['sigla', 'nome'], orderBy: 'nome ASC' },
  consequencias: { softDelete: false, searchCols: ['codigo', 'descricao', 'categoria'], orderBy: 'codigo ASC' },
  unidades: { softDelete: false, searchCols: ['sigla', 'nome', 'categoria'], orderBy: 'sigla ASC' },
  disponibilidades: { softDelete: false, searchCols: ['codigo', 'nome', 'descricao'], orderBy: 'codigo ASC' },
  categorias_recursos: { softDelete: false, searchCols: ['codigo', 'nome', 'grupo'], orderBy: 'codigo ASC' },
  tipologias_instalacoes: { softDelete: false, searchCols: ['codigo', 'nome', 'categoria'], orderBy: 'codigo ASC' },
  estados: { pk: 'sigla', softDelete: false, searchCols: ['sigla', 'nome', 'regiao'], orderBy: 'sigla ASC' },
  auditoria: { softDelete: false, searchCols: ['acao', 'entidade', 'usuario_nome', 'entidade_id'], orderBy: 'seq DESC' },
  movimentacoes_estoque: { softDelete: false, searchCols: ['tipo', 'evento_codigo', 'abrigo_nome', 'destinatario'], orderBy: 'created_at DESC' },
  importacoes_historico: { softDelete: false, searchCols: ['catalogo', 'arquivo_nome', 'usuario_nome'], orderBy: 'created_at DESC' },
  backups: { softDelete: false, searchCols: ['arquivo', 'motivo', 'status'], orderBy: 'created_at DESC' },
  pacotes_sincronizacao: { softDelete: false, searchCols: ['nome_arquivo', 'direcao', 'municipio_origem'], orderBy: 'created_at DESC' },
  configuracoes: { pk: 'chave', softDelete: false, searchCols: ['chave', 'valor', 'descricao'], orderBy: 'chave ASC' },
};

function sanitizeIdent(name: string): boolean {
  return /^[a-zA-Z0-9_]+$/.test(name);
}

function getSessionUser(req: Request): { id: string; nome: string; email: string; perfil: string } | null {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) return null;
  const row = get<{ id: string; nome: string; email: string; perfil: string; expira_em: string }>(
    `SELECT u.id, u.nome, u.email, u.perfil, s.expira_em
     FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token = ? AND u.ativo = 1`,
    [token]
  );
  if (!row) return null;
  if (new Date(row.expira_em).getTime() < Date.now()) {
    run('DELETE FROM sessoes WHERE token = ?', [token]);
    return null;
  }
  return { id: row.id, nome: row.nome, email: row.email, perfil: row.perfil };
}

function actorName(req: Request): string {
  return getSessionUser(req)?.nome ?? 'Operador Local';
}

async function startServer() {
  await initDatabase();
  seedAllIfNeeded();

  const app = express();
  app.use(express.json({ limit: '30mb' }));

  // --- HEALTH & SYSTEM INFO ---
  app.get('/api/status', (_req: Request, res: Response) => {
    const lastBackup = get<{ arquivo: string; created_at: string; tamanho_bytes: number }>(
      'SELECT arquivo, created_at, tamanho_bytes FROM backups ORDER BY created_at DESC LIMIT 1'
    );
    const lastSync = get<{ nome_arquivo: string; created_at: string; direcao: string }>(
      'SELECT nome_arquivo, created_at, direcao FROM pacotes_sincronizacao ORDER BY created_at DESC LIMIT 1'
    );
    const dbSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
    const alertasAtivos = Number(
      get<{ c: number }>("SELECT COUNT(*) as c FROM alertas WHERE deleted_at IS NULL AND situacao = 'ATIVO'")?.c ?? 0
    );
    const eventosCriticos = Number(
      get<{ c: number }>(
        "SELECT COUNT(*) as c FROM eventos WHERE deleted_at IS NULL AND situacao != 'ENCERRADO' AND gravidade IN ('CRITICA','ALTA')"
      )?.c ?? 0
    );
    const municipioNome =
      get<{ valor: string }>("SELECT valor FROM configuracoes WHERE chave = 'municipio_ativo_nome'")?.valor ??
      'Defesa Civil Municipal';
    const municipioUf =
      get<{ valor: string }>("SELECT valor FROM configuracoes WHERE chave = 'municipio_ativo_uf'")?.valor ?? 'BR';
    const versaoApp =
      get<{ valor: string }>("SELECT valor FROM configuracoes WHERE chave = 'versao_app'")?.valor ?? '1.0.0';
    const aiDisponivel = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );

    res.json({
      bancoAtivo: true,
      engine: 'SQLite Local (sql.js / WASM)',
      dbSizeBytes,
      instalacaoId: getInstallationId(),
      municipioNome,
      municipioUf,
      versaoApp,
      ultimoBackup: lastBackup ?? null,
      ultimaSincronizacao: lastSync ?? null,
      alertasAtivos,
      eventosCriticos,
      aiDisponivel,
    });
  });

  // --- AUTH & RBAC ---
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const senha = String(req.body?.senha ?? '');
    if (!email || !senha) {
      res.status(400).json({ erro: 'Informe e-mail e senha.' });
      return;
    }
    const user = get<{
      id: string;
      nome: string;
      email: string;
      senha_hash: string;
      perfil: string;
      cargo: string;
      orgao: string;
      ativo: number;
      tentativas_falhas: number;
      bloqueado_ate: string | null;
    }>('SELECT * FROM usuarios WHERE lower(email) = ? AND deleted_at IS NULL', [email]);

    if (!user || !user.ativo) {
      res.status(401).json({ erro: 'Credenciais inválidas.' });
      return;
    }
    if (user.bloqueado_ate && new Date(user.bloqueado_ate).getTime() > Date.now()) {
      res.status(423).json({ erro: 'Conta temporariamente bloqueada por tentativas excessivas. Tente mais tarde.' });
      return;
    }

    const valid = bcrypt.compareSync(senha, user.senha_hash);
    if (!valid) {
      const tentativas = (user.tentativas_falhas ?? 0) + 1;
      const bloqueio = tentativas >= 5 ? new Date(Date.now() + 15 * 60000).toISOString() : null;
      run('UPDATE usuarios SET tentativas_falhas = ?, bloqueado_ate = ? WHERE id = ?', [tentativas, bloqueio, user.id]);
      logAudit({ usuario_id: user.id, usuario_nome: user.nome, acao: 'LOGIN_FALHA', entidade: 'usuarios', entidade_id: user.id });
      res.status(401).json({ erro: 'Credenciais inválidas.' });
      return;
    }

    const token = uuidv4() + '-' + uuidv4();
    const now = new Date().toISOString();
    const expira = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    run('UPDATE usuarios SET tentativas_falhas = 0, bloqueado_ate = NULL, ultimo_acesso = ? WHERE id = ?', [now, user.id], true);
    run('INSERT INTO sessoes (token, usuario_id, criada_em, expira_em) VALUES (?, ?, ?, ?)', [token, user.id, now, expira], true);
    logAudit({ usuario_id: user.id, usuario_nome: user.nome, acao: 'LOGIN_OK', entidade: 'usuarios', entidade_id: user.id });

    res.json({
      token,
      usuario: { id: user.id, nome: user.nome, email: user.email, perfil: user.perfil, cargo: user.cargo, orgao: user.orgao },
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (token) run('DELETE FROM sessoes WHERE token = ?', [token]);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = getSessionUser(req);
    res.json({ usuario: user });
  });

  app.get('/api/usuarios', (_req: Request, res: Response) => {
    const rows = all('SELECT id, nome, email, perfil, cargo, orgao, ativo, tentativas_falhas, ultimo_acesso, created_at FROM usuarios WHERE deleted_at IS NULL ORDER BY nome ASC');
    res.json({ items: rows });
  });

  // --- DASHBOARD EXECUTIVO ---
  app.get('/api/dashboard', (_req: Request, res: Response) => {
    const eventos = all<Record<string, unknown>>('SELECT * FROM eventos WHERE deleted_at IS NULL');
    const ocorrencias = all<Record<string, unknown>>('SELECT * FROM ocorrencias WHERE deleted_at IS NULL');
    const abrigos = all<Record<string, unknown>>('SELECT * FROM abrigos WHERE deleted_at IS NULL');
    const equipes = all<Record<string, unknown>>('SELECT * FROM equipes WHERE deleted_at IS NULL');
    const viaturas = all<Record<string, unknown>>('SELECT * FROM viaturas WHERE deleted_at IS NULL');
    const recursos = all<Record<string, unknown>>('SELECT * FROM recursos WHERE deleted_at IS NULL');
    const estoques = all<Record<string, unknown>>('SELECT * FROM estoques WHERE deleted_at IS NULL');
    const vistorias = all<Record<string, unknown>>('SELECT * FROM vistorias WHERE deleted_at IS NULL');
    const alertas = all<Record<string, unknown>>("SELECT * FROM alertas WHERE deleted_at IS NULL AND situacao = 'ATIVO'");
    const danos = all<Record<string, unknown>>('SELECT * FROM danos_prejuizos WHERE deleted_at IS NULL');
    const sitreps = all<Record<string, unknown>>('SELECT * FROM sitreps WHERE deleted_at IS NULL');

    const eventosAtivos = eventos.filter((e) => e.situacao !== 'ENCERRADO' && e.situacao !== 'CANCELADO');
    const eventosEncerrados = eventos.filter((e) => e.situacao === 'ENCERRADO');
    const eventosMonitoramento = eventos.filter((e) => e.situacao === 'EM_MONITORAMENTO');
    const eventosCriticos = eventosAtivos.filter((e) => e.gravidade === 'CRITICA');

    const sumField = (arr: Array<Record<string, unknown>>, f: string) =>
      arr.reduce((acc, row) => acc + Number(row[f] ?? 0), 0);

    const pessoasAcolhidas = sumField(abrigos, 'ocupacao_atual');
    const capacidadeTotalAbrigos = sumField(abrigos, 'capacidade_operacional');
    const abrigosProximosLotacao = abrigos.filter((a) => {
      const calc = calcularOcupacaoAbrigo(Number(a.ocupacao_atual), Number(a.capacidade_operacional));
      return calc.percentual >= 80;
    });

    const equipesDisponiveis = equipes.filter((e) => e.status_operacional === 'DISPONIVEL').length;
    const equipesMobilizadas = equipes.filter((e) =>
      ['ACIONADA', 'EM_DESLOCAMENTO', 'NO_LOCAL', 'EM_ATENDIMENTO'].includes(String(e.status_operacional))
    ).length;

    const viaturasDisp = viaturas.filter((v) => v.situacao === 'DISPONIVEL').length;
    const viaturasOp = viaturas.filter((v) => ['EM_DESLOCAMENTO', 'EM_ATENDIMENTO'].includes(String(v.situacao))).length;
    const viaturasManut = viaturas.filter((v) => ['EM_MANUTENCAO', 'INDISPONIVEL'].includes(String(v.situacao))).length;
    const frotaIndicador = calcularDisponibilidadeFrota(viaturasDisp, viaturas.length);

    const estoquesCriticos = estoques.filter((e) => Number(e.saldo_atual) <= Number(e.estoque_minimo));
    const vistoriasPendentes = vistorias.filter((v) => v.status === 'PENDENTE').length;

    // Agrupamentos para gráficos
    const porNaturezaMap: Record<string, number> = {};
    const porGravidadeMap: Record<string, number> = {};
    const porBairroMap: Record<string, number> = {};
    const porMesMap: Record<string, number> = {};

    for (const ev of eventos) {
      const nat = String(ev.natureza || 'Outras');
      porNaturezaMap[nat] = (porNaturezaMap[nat] ?? 0) + 1;
      const grav = String(ev.gravidade || 'MODERADA');
      porGravidadeMap[grav] = (porGravidadeMap[grav] ?? 0) + 1;
      const bairro = String(ev.bairro || 'Não informado');
      porBairroMap[bairro] = (porBairroMap[bairro] ?? 0) + 1;
      const mes = String(ev.data_inicio || ev.created_at || '').slice(0, 7) || '2026-12';
      porMesMap[mes] = (porMesMap[mes] ?? 0) + 1;
    }

    // Distribuição diária de ocorrências e chamados abertos
    const diarioMap: Record<
      string,
      { data: string; label: string; abertas: number; emAtendimento: number; concluidas: number; eventos: number; total: number }
    > = {};

    const ensureDay = (isoDate: string) => {
      const key = isoDate.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
      if (!diarioMap[key]) {
        const [, mm, dd] = key.split('-');
        diarioMap[key] = {
          data: key,
          label: `${dd}/${mm}`,
          abertas: 0,
          emAtendimento: 0,
          concluidas: 0,
          eventos: 0,
          total: 0,
        };
      }
      return diarioMap[key];
    };

    for (const oc of ocorrencias) {
      const dt = String(oc.data_abertura || oc.created_at || '');
      const bucket = ensureDay(dt);
      if (!bucket) continue;
      const sit = String(oc.situacao || 'ABERTA');
      if (sit === 'CONCLUIDA') bucket.concluidas += 1;
      else if (sit === 'EM_ATENDIMENTO') bucket.emAtendimento += 1;
      else bucket.abertas += 1;
      bucket.total += 1;
    }

    for (const ev of eventos) {
      const dt = String(ev.data_comunicacao || ev.data_inicio || ev.created_at || '');
      const bucket = ensureDay(dt);
      if (!bucket) continue;
      bucket.eventos += 1;
      bucket.total += 1;
    }

    const ocorrenciasDiarias = Object.values(diarioMap).sort((a, b) => a.data.localeCompare(b.data));
    const ocorrenciasAbertas = ocorrencias.filter((o) => String(o.situacao) !== 'CONCLUIDA').length;

    const consolidadoDanos = consolidarDanosValores(
      danos.map((d) => ({
        categoria: String(d.categoria ?? ''),
        valor_estimado: Number(d.valor_estimado ?? 0),
        validacao_status: String(d.validacao_status ?? 'ESTIMADO'),
      }))
    );

    const catalogos = getCatalogSummary().counts;
    const demoEventsCount = eventos.filter((e) => Number(e.is_demo) === 1).length;

    res.json({
      kpis: {
        totalEventos: eventos.length,
        eventosAtivos: eventosAtivos.length,
        eventosEncerrados: eventosEncerrados.length,
        eventosMonitoramento: eventosMonitoramento.length,
        eventosCriticos: eventosCriticos.length,
        ocorrenciasTotal: ocorrencias.length,
        ocorrenciasAbertas,
        pessoasAfetadas: sumField(eventos, 'pessoas_afetadas'),
        desalojados: sumField(eventos, 'desalojados'),
        desabrigados: sumField(eventos, 'desabrigados'),
        evacuados: sumField(eventos, 'evacuados'),
        feridos: sumField(eventos, 'feridos'),
        desaparecidos: sumField(eventos, 'desaparecidos'),
        obitos: sumField(eventos, 'obitos'),
        imoveisAtingidos: sumField(eventos, 'imoveis_atingidos'),
        imoveisInterditados: sumField(eventos, 'imoveis_interditados'),
        imoveisDestruidos: sumField(eventos, 'imoveis_destruidos'),
        abrigosTotal: abrigos.length,
        pessoasAcolhidas,
        capacidadeTotalAbrigos,
        ocupacaoMediaAbrigosPct: calcularOcupacaoAbrigo(pessoasAcolhidas, capacidadeTotalAbrigos).percentual,
        equipesDisponiveis,
        equipesMobilizadas,
        viaturasDisponiveis: viaturasDisp,
        viaturasOperacao: viaturasOp,
        viaturasManutencao: viaturasManut,
        disponibilidadeFrotaPct: frotaIndicador.percentual,
        recursosTotal: recursos.length,
        recursosMobilizados: recursos.filter((r) => r.disponibilidade_operacional === 'MOBILIZADO').length,
        estoquesCriticos: estoquesCriticos.length,
        vistoriasPendentes,
        alertasAtivos: alertas.length,
        sitrepsEmitidos: sitreps.length,
        demoEventsCount,
      },
      danosConsolidados: consolidadoDanos,
      catalogos,
      graficos: {
        ocorrenciasDiarias,
        porNatureza: Object.entries(porNaturezaMap).map(([name, value]) => ({ name, value })),
        porGravidade: Object.entries(porGravidadeMap).map(([name, value]) => ({ name, value })),
        porBairro: Object.entries(porBairroMap).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
        porMes: Object.entries(porMesMap).map(([mes, total]) => ({ mes, total })).sort((a, b) => a.mes.localeCompare(b.mes)),
        ocupacaoAbrigos: abrigos.map((a) => ({
          nome: String(a.codigo) + ' · ' + String(a.nome).slice(0, 18),
          ocupado: Number(a.ocupacao_atual ?? 0),
          capacidade: Number(a.capacidade_operacional ?? 0),
        })),
      },
      situacaoCritica: {
        eventosCriticos,
        alertasAtivos: alertas,
        estoquesCriticos,
        abrigosProximosLotacao,
        viaturasManutencao: viaturas.filter((v) => ['EM_MANUTENCAO', 'INDISPONIVEL'].includes(String(v.situacao))),
      },
    });
  });

  // --- BUSCA GLOBAL ---
  app.get('/api/search', (req: Request, res: Response) => {
    const q = String(req.query.q ?? '').trim();
    if (!q || q.length < 2) {
      res.json({ resultados: [] });
      return;
    }
    const like = `%${q}%`;
    const norm = `%${normalizeText(q)}%`;
    const results = [
      ...all<{ id: string; codigo: string; titulo: string }>(
        'SELECT id, codigo, titulo FROM eventos WHERE deleted_at IS NULL AND (codigo LIKE ? OR titulo LIKE ? OR bairro LIKE ?) LIMIT 6',
        [like, like, like]
      ).map((r) => ({ tipo: 'Evento', id: r.id, codigo: r.codigo, titulo: r.titulo, modulo: 'eventos' })),
      ...all<{ id: string; codigo: string; nome: string }>(
        'SELECT id, codigo, nome FROM abrigos WHERE deleted_at IS NULL AND (codigo LIKE ? OR nome LIKE ? OR bairro LIKE ?) LIMIT 4',
        [like, like, like]
      ).map((r) => ({ tipo: 'Abrigo', id: r.id, codigo: r.codigo, titulo: r.nome, modulo: 'abrigos' })),
      ...all<{ id: string; codigo: string; descricao: string }>(
        'SELECT id, codigo, descricao FROM cobrade WHERE codigo LIKE ? OR descricao LIKE ? LIMIT 5',
        [like, like]
      ).map((r) => ({ tipo: 'COBRADE', id: r.id, codigo: r.codigo, titulo: r.descricao, modulo: 'catalogos' })),
      ...all<{ id: string; codigo: string; descricao: string }>(
        'SELECT id, codigo, descricao FROM codar WHERE codigo LIKE ? OR descricao LIKE ? LIMIT 5',
        [like, like]
      ).map((r) => ({ tipo: 'CODAR', id: r.id, codigo: r.codigo, titulo: r.descricao, modulo: 'catalogos' })),
      ...all<{ id: string; nome_oficial: string; uf: string | null }>(
        'SELECT id, nome_oficial, uf FROM municipios WHERE deleted_at IS NULL AND nome_normalizado LIKE ? LIMIT 5',
        [norm]
      ).map((r) => ({ tipo: 'Município BR', id: r.id, codigo: r.uf ?? 'BR', titulo: r.nome_oficial, modulo: 'municipios' })),
    ];
    res.json({ resultados: results });
  });

  // --- MUNICÍPIOS (5.570 BR REAIS) ---
  app.get('/api/municipios', (req: Request, res: Response) => {
    const q = normalizeText(String(req.query.q ?? ''));
    const uf = String(req.query.uf ?? '').trim().toUpperCase();
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(200, Math.max(10, Number(req.query.pageSize ?? 50)));
    const offset = (page - 1) * pageSize;

    const where: string[] = ['deleted_at IS NULL'];
    const params: Array<string | number> = [];

    if (q) {
      where.push('(nome_normalizado LIKE ? OR codigo_ibge LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }
    if (uf) {
      where.push('uf = ?');
      params.push(uf);
    }

    const whereClause = where.join(' AND ');
    const total = Number(get<{ c: number }>(`SELECT COUNT(*) as c FROM municipios WHERE ${whereClause}`, params)?.c ?? 0);
    const items = all(
      `SELECT * FROM municipios WHERE ${whereClause} ORDER BY nome_oficial ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    res.json({ items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
  });

  app.get('/api/catalogos/resumo', (_req: Request, res: Response) => {
    res.json(getCatalogSummary());
  });

  // --- IMPORTADOR TRANSACIONAL DE PLANILHAS/CATÁLOGOS ---
  app.post('/api/importar/catalogo', (req: Request, res: Response) => {
    const catalogo = String(req.body?.catalogo ?? '').trim();
    const arquivoNome = String(req.body?.arquivoNome ?? 'importacao.csv').trim();
    const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Array<Record<string, unknown>>) : [];
    const usuarioNome = actorName(req);

    const allowed = ['municipios', 'codar', 'cobrade', 'classes_emergencia', 'tipos_logradouro', 'consequencias', 'unidades', 'disponibilidades', 'categorias_recursos', 'tipologias_instalacoes'];
    if (!allowed.includes(catalogo)) {
      res.status(400).json({ erro: 'Catálogo não suportado para importação.' });
      return;
    }
    if (rows.length === 0) {
      res.status(400).json({ erro: 'Nenhuma linha válida recebida para importação.' });
      return;
    }

    const now = new Date().toISOString();
    let inseridos = 0;
    let atualizados = 0;
    let ignorados = 0;
    let erros = 0;
    const detalhesErros: string[] = [];

    transaction(() => {
      rows.forEach((r, idx) => {
        try {
          if (catalogo === 'municipios') {
            const nome = String(r.nome_oficial ?? r.nome ?? '').trim();
            if (!nome) {
              ignorados += 1;
              return;
            }
            const ibge = r.codigo_ibge ? String(r.codigo_ibge).trim() : null;
            const uf = r.uf ? String(r.uf).trim().toUpperCase().slice(0, 2) : null;
            const norm = normalizeText(nome);
            const pop2010 = r.populacao_2010 ? Number(r.populacao_2010) : null;
            const existing = ibge
              ? get<{ id: string }>('SELECT id FROM municipios WHERE codigo_ibge = ?', [ibge])
              : get<{ id: string }>('SELECT id FROM municipios WHERE nome_normalizado = ? AND (uf IS NULL OR uf = ?)', [norm, uf ?? '']);

            if (existing) {
              run(
                'UPDATE municipios SET codigo_ibge = COALESCE(?, codigo_ibge), nome_oficial = ?, uf = COALESCE(?, uf), populacao_2010 = COALESCE(?, populacao_2010), fonte = ?, updated_at = ?, version = version + 1 WHERE id = ?',
                [ibge, nome, uf, pop2010, `Importação: ${arquivoNome}`, now, existing.id],
                true
              );
              atualizados += 1;
            } else {
              run(
                'INSERT INTO municipios (id, codigo_ibge, nome_oficial, nome_normalizado, uf, populacao_2010, ano_referencia, fonte, is_demo, created_at, updated_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 1)',
                [uuidv4(), ibge, nome, norm, uf, pop2010, pop2010 ? '2010 (Histórico)' : 'Importado', `Importação: ${arquivoNome}`, now, now],
                true
              );
              inseridos += 1;
            }
          } else if (catalogo === 'codar' || catalogo === 'cobrade') {
            const codigo = String(r.codigo ?? '').trim();
            const descricao = String(r.descricao ?? r.nome ?? '').trim();
            if (!codigo || !descricao) {
              ignorados += 1;
              return;
            }
            const cat = String(r.categoria ?? '').trim() || null;
            const grupo = String(r.grupo ?? '').trim() || null;
            const existing = get<{ id: string }>(`SELECT id FROM ${catalogo} WHERE codigo = ?`, [codigo]);
            if (existing) {
              run(`UPDATE ${catalogo} SET descricao = ?, categoria = COALESCE(?, categoria), grupo = COALESCE(?, grupo), fonte = ?, updated_at = ? WHERE id = ?`,
                [descricao, cat, grupo, `Importação: ${arquivoNome}`, now, existing.id], true);
              atualizados += 1;
            } else {
              run(`INSERT INTO ${catalogo} (id, codigo, descricao, categoria, grupo, fonte, versao, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [uuidv4(), codigo, descricao, cat, grupo, `Importação: ${arquivoNome}`, 'Importado', now, now], true);
              inseridos += 1;
            }
          } else if (catalogo === 'tipos_logradouro') {
            const nome = String(r.nome ?? '').trim();
            if (!nome) { ignorados += 1; return; }
            const sigla = r.sigla ? String(r.sigla).trim().toUpperCase() : null;
            run('INSERT OR IGNORE INTO tipos_logradouro (id, sigla, nome, fonte, created_at) VALUES (?, ?, ?, ?, ?)',
              [uuidv4(), sigla, nome, `Importação: ${arquivoNome}`, now], true);
            inseridos += 1;
          } else if (catalogo === 'unidades') {
            const sigla = String(r.sigla ?? r.codigo ?? '').trim().toUpperCase();
            const nome = String(r.nome ?? r.descricao ?? sigla).trim();
            if (!sigla) { ignorados += 1; return; }
            run('INSERT OR REPLACE INTO unidades (id, sigla, nome, categoria, fonte, created_at) VALUES (?, ?, ?, ?, ?, ?)',
              [uuidv4(), sigla, nome, String(r.categoria ?? 'Geral'), `Importação: ${arquivoNome}`, now], true);
            inseridos += 1;
          } else {
            const codigo = String(r.codigo ?? `${catalogo.slice(0, 3).toUpperCase()}-${String(idx + 1).padStart(3, '0')}`).trim();
            const nomeCol = ['consequencias'].includes(catalogo) ? 'descricao' : 'nome';
            const val = String(r.descricao ?? r.nome ?? '').trim();
            if (!val) { ignorados += 1; return; }
            const extraCols =
              catalogo === 'classes_emergencia'
                ? { nivel: r.nivel ? String(r.nivel) : 'Nível I', versao: 'Importado' }
                : catalogo === 'consequencias'
                ? { categoria: r.categoria ? String(r.categoria) : 'Geral', versao: 'Importado' }
                : catalogo === 'disponibilidades'
                ? { operacional: 1 }
                : catalogo === 'categorias_recursos'
                ? { grupo: r.grupo ? String(r.grupo) : 'Recursos_DC', versao: 'Importado' }
                : { categoria: r.categoria ? String(r.categoria) : 'Geral', versao: 'Importado' };
            const cols = ['id', 'codigo', nomeCol, 'fonte', 'created_at', ...Object.keys(extraCols)];
            const vals = [uuidv4(), codigo, val, `Importação: ${arquivoNome}`, now, ...Object.values(extraCols)];
            run(`INSERT OR REPLACE INTO ${catalogo} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, vals, true);
            inseridos += 1;
          }
        } catch (err) {
          erros += 1;
          detalhesErros.push(`Linha ${idx + 1}: ${err instanceof Error ? err.message : 'erro'}`);
        }
      });

      run(
        `INSERT INTO importacoes_historico (id, catalogo, arquivo_nome, total_linhas, inseridos, atualizados, ignorados, erros, relatorio_erros, usuario_nome, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), catalogo, arquivoNome, rows.length, inseridos, atualizados, ignorados, erros, detalhesErros.slice(0, 20).join('; '), usuarioNome, now],
        true
      );
      logAudit({
        usuario_nome: usuarioNome,
        acao: 'IMPORTACAO_CATALOGO',
        entidade: catalogo,
        depois: { arquivoNome, total: rows.length, inseridos, atualizados, erros },
        skipPersist: true,
      });
    });

    res.json({ ok: true, total: rows.length, inseridos, atualizados, ignorados, erros, detalhesErros });
  });

  // --- OPERAÇÕES ESPECÍFICAS: MOVIMENTAÇÃO DE ESTOQUE ---
  app.post('/api/estoques/movimentar', (req: Request, res: Response) => {
    const { estoque_id, tipo, quantidade, evento_codigo, abrigo_nome, destinatario, observacoes, autorizar_negativo } = req.body ?? {};
    const qtd = Number(quantidade);
    if (!estoque_id || !['ENTRADA', 'SAIDA', 'DOACAO', 'PERDA', 'AJUSTE'].includes(String(tipo)) || Number.isNaN(qtd) || qtd <= 0) {
      res.status(400).json({ erro: 'Dados inválidos para movimentação de estoque.' });
      return;
    }

    const item = get<Record<string, unknown>>('SELECT * FROM estoques WHERE id = ? AND deleted_at IS NULL', [estoque_id]);
    if (!item) {
      res.status(404).json({ erro: 'Item de estoque não encontrado.' });
      return;
    }

    const saldoAtual = Number(item.saldo_atual ?? 0);
    const isSaida = ['SAIDA', 'PERDA'].includes(String(tipo));
    const novoSaldo = isSaida ? saldoAtual - qtd : saldoAtual + qtd;

    if (novoSaldo < 0 && !autorizar_negativo) {
      res.status(400).json({
        erro: `Saldo insuficiente! Saldo atual: ${saldoAtual}. Não é permitido saldo negativo sem autorização formal.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const usuario = actorName(req);

    transaction(() => {
      run('UPDATE estoques SET saldo_atual = ?, updated_at = ?, version = version + 1 WHERE id = ?', [novoSaldo, now, estoque_id], true);
      run(
        `INSERT INTO movimentacoes_estoque (id, estoque_id, tipo, quantidade, saldo_resultante, evento_codigo, abrigo_nome, destinatario, responsavel, observacoes, data_movimento, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), estoque_id, tipo, qtd, novoSaldo, evento_codigo ?? null, abrigo_nome ?? null, destinatario ?? null, usuario, observacoes ?? null, now, now],
        true
      );
      logAudit({
        usuario_nome: usuario,
        acao: `ESTOQUE_${tipo}`,
        entidade: 'estoques',
        entidade_id: String(estoque_id),
        antes: { saldo_atual: saldoAtual },
        depois: { saldo_atual: novoSaldo, quantidade: qtd },
        justificativa: observacoes ?? null,
        skipPersist: true,
      });
    });

    res.json({ ok: true, saldoAnterior: saldoAtual, saldoResultante: novoSaldo });
  });

  // --- OPERAÇÕES ESPECÍFICAS: EMISSÃO VERSIONADA DE SITREP ---
  app.post('/api/sitreps/gerar', (req: Request, res: Response) => {
    const eventoCodigo = req.body?.evento_codigo ? String(req.body.evento_codigo) : null;
    const evento = eventoCodigo
      ? get<Record<string, unknown>>('SELECT * FROM eventos WHERE codigo = ? AND deleted_at IS NULL', [eventoCodigo])
      : undefined;

    const lastSeq = Number(get<{ m: number }>('SELECT COALESCE(MAX(sequencial), 0) as m FROM sitreps')?.m ?? 0);
    const nextSeq = lastSeq + 1;
    const numeroVersao = `SITREP-${String(nextSeq).padStart(3, '0')}`;
    const abrigos = all<Record<string, unknown>>('SELECT * FROM abrigos WHERE deleted_at IS NULL');
    const equipesAtivas = all<Record<string, unknown>>("SELECT codigo, nome, status_operacional FROM equipes WHERE deleted_at IS NULL AND status_operacional != 'DISPONIVEL'");
    const viaturasAtivas = all<Record<string, unknown>>("SELECT identificacao, modelo, situacao FROM viaturas WHERE deleted_at IS NULL AND situacao != 'DISPONIVEL'");

    const danosHumanos = {
      afetados: Number(evento?.pessoas_afetadas ?? all<{ p: number }>('SELECT COALESCE(SUM(pessoas_afetadas),0) as p FROM eventos WHERE deleted_at IS NULL')[0]?.p ?? 0),
      desalojados: Number(evento?.desalojados ?? 0),
      desabrigados: Number(evento?.desabrigados ?? 0),
      evacuados: Number(evento?.evacuados ?? 0),
      feridos: Number(evento?.feridos ?? 0),
      desaparecidos: Number(evento?.desaparecidos ?? 0),
      obitos: Number(evento?.obitos ?? 0),
    };
    const danosMateriais = {
      imoveis_atingidos: Number(evento?.imoveis_atingidos ?? 0),
      imoveis_interditados: Number(evento?.imoveis_interditados ?? 0),
      imoveis_destruidos: Number(evento?.imoveis_destruidos ?? 0),
    };
    const assistencia = {
      abrigos_ativos: abrigos.filter((a) => Number(a.ocupacao_atual ?? 0) > 0).length,
      pessoas_acolhidas: abrigos.reduce((acc, a) => acc + Number(a.ocupacao_atual ?? 0), 0),
      capacidade_operacional: abrigos.reduce((acc, a) => acc + Number(a.capacidade_operacional ?? 0), 0),
    };
    const operacoes = {
      equipes: equipesAtivas.map((e) => `${e.codigo} ${e.nome}`),
      viaturas: viaturasAtivas.map((v) => `${v.identificacao} (${v.situacao})`),
    };

    const titulo = req.body?.titulo || `${numeroVersao} — ${evento ? String(evento.titulo) : 'Consolidado Municipal'}`;
    const situacaoGeral = req.body?.situacao_geral || String(evento?.descricao ?? 'Consolidação operacional gerada diretamente do banco local SQLite.');
    const now = new Date().toISOString();
    const id = uuidv4();
    const hash = sha256(JSON.stringify({ numeroVersao, eventoCodigo, danosHumanos, danosMateriais, operacoes, assistencia, now }));

    run(
      `INSERT INTO sitreps (id, numero_versao, sequencial, evento_id, evento_codigo, titulo, periodo_referencia, responsavel, situacao_geral, tendencia, danos_humanos_json, danos_materiais_json, operacoes_json, assistencia_json, prognostico_12h, prognostico_24h, prognostico_48h, status, hash_sha256, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'FINALIZADO', ?, 0, ?)`,
      [
        id,
        numeroVersao,
        nextSeq,
        evento?.id ? String(evento.id) : null,
        eventoCodigo,
        titulo,
        req.body?.periodo_referencia || `${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR').slice(0, 5)}`,
        actorName(req),
        situacaoGeral,
        req.body?.tendencia || 'ESTAVEL',
        JSON.stringify(danosHumanos),
        JSON.stringify(danosMateriais),
        JSON.stringify(operacoes),
        JSON.stringify(assistencia),
        req.body?.prognostico_12h || 'Manter monitoramento hidrometeorológico e equipes mobilizadas.',
        req.body?.prognostico_24h || 'Reavaliar interdições e necessidade de abertura de abrigos adicionais.',
        req.body?.prognostico_48h || 'Consolidar levantamento de danos para eventual reconhecimento S2ID.',
        hash,
        now,
      ]
    );

    logAudit({ usuario_nome: actorName(req), acao: 'EMISSAO_SITREP', entidade: 'sitreps', entidade_id: id, depois: { numeroVersao, hash } });
    res.status(201).json({ item: get('SELECT * FROM sitreps WHERE id = ?', [id]) });
  });

  // --- GIS ANALYTICS (SERVER-SIDE GEOJSON) ---
  app.get('/api/gis/camadas', (_req: Request, res: Response) => {
    const eventos = all('SELECT id, codigo, titulo, natureza, gravidade, situacao, bairro, latitude, longitude, pessoas_afetadas, codar_codigo, cobrade_codigo FROM eventos WHERE deleted_at IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL');
    const abrigos = all('SELECT id, codigo, nome, tipo, bairro, latitude, longitude, ocupacao_atual, capacidade_operacional, situacao FROM abrigos WHERE deleted_at IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL');
    const equipes = all('SELECT id, codigo, nome, status_operacional, evento_codigo, latitude, longitude FROM equipes WHERE deleted_at IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL');
    const instalacoes = all('SELECT id, codigo, tipologia, nome, bairro, criticidade, condicao_operacional, latitude, longitude FROM instalacoes WHERE deleted_at IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL');
    const setoresRisco = all('SELECT * FROM setores_risco WHERE deleted_at IS NULL');
    res.json({ eventos, abrigos, equipes, instalacoes, setoresRisco });
  });

  // --- BACKUPS E AUDITORIA ---
  app.post('/api/backups/criar', (req: Request, res: Response) => {
    const motivo = String(req.body?.motivo ?? 'manual').replace(/[^a-zA-Z0-9_-]/g, '');
    const bkp = createBackupFile(motivo || 'manual');
    logAudit({ usuario_nome: actorName(req), acao: 'BACKUP_CRIADO', entidade: 'backups', entidade_id: bkp.id, depois: bkp });
    res.status(201).json(bkp);
  });

  app.post('/api/backups/restaurar', async (req: Request, res: Response) => {
    try {
      const id = String(req.body?.id ?? '');
      const result = await restoreBackupFile(id);
      logAudit({ usuario_nome: actorName(req), acao: 'BACKUP_RESTAURADO', entidade: 'backups', entidade_id: id, depois: result });
      res.json(result);
    } catch (err) {
      res.status(400).json({ erro: err instanceof Error ? err.message : 'Erro ao restaurar backup.' });
    }
  });

  app.get('/api/backups/download/:id', (req: Request, res: Response) => {
    const row = get<{ arquivo: string; caminho: string }>('SELECT arquivo, caminho FROM backups WHERE id = ?', [String(req.params.id)]);
    if (!row || !fs.existsSync(row.caminho)) {
      res.status(404).json({ erro: 'Backup não encontrado.' });
      return;
    }
    res.download(row.caminho, row.arquivo);
  });

  app.get('/api/auditoria/verificar', (_req: Request, res: Response) => {
    res.json(verifyAuditChain());
  });

  // --- PORTABILIDADE USB (.sgodcm) ---
  app.post('/api/usb/exportar', async (req: Request, res: Response) => {
    try {
      const tipoExportacao = String(req.body?.tipoExportacao ?? 'COMPLETA') as
        | 'COMPLETA'
        | 'POR_MODULO'
        | 'POR_EVENTO'
        | 'APENAS_CADASTROS';
      const { buffer, filename, manifest } = await exportSgodcmPackage({
        tipoExportacao,
        tabelasSelecionadas: req.body?.tabelasSelecionadas,
        eventoCodigo: req.body?.eventoCodigo,
        usuarioNome: actorName(req),
      });
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Sgodcm-Hash', manifest.hash_dados_sha256);
      res.setHeader('X-Sgodcm-Filename', filename);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ erro: err instanceof Error ? err.message : 'Erro ao exportar pacote USB.' });
    }
  });

  app.post('/api/usb/preview', async (req: Request, res: Response) => {
    try {
      const base64 = String(req.body?.base64 ?? '');
      if (!base64) {
        res.status(400).json({ erro: 'Nenhum arquivo .sgodcm enviado.' });
        return;
      }
      const buffer = Buffer.from(base64, 'base64');
      const preview = await previewSgodcmPackage(buffer);
      res.json(preview);
    } catch (err) {
      res.status(400).json({ erro: err instanceof Error ? err.message : 'Falha ao ler pacote .sgodcm.' });
    }
  });

  app.post('/api/usb/importar', async (req: Request, res: Response) => {
    try {
      const base64 = String(req.body?.base64 ?? '');
      const filename = String(req.body?.filename ?? 'pacote_importado.sgodcm');
      const estrategiaConflito = req.body?.estrategiaConflito === 'ACEITAR_RECEBIDO' ? 'ACEITAR_RECEBIDO' : 'MANTER_LOCAL';
      if (!base64) {
        res.status(400).json({ erro: 'Nenhum arquivo .sgodcm enviado.' });
        return;
      }
      const buffer = Buffer.from(base64, 'base64');
      const result = await applySgodcmPackage({
        buffer,
        filename,
        estrategiaConflito,
        usuarioNome: actorName(req),
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ erro: err instanceof Error ? err.message : 'Falha ao importar pacote .sgodcm.' });
    }
  });

  // --- INTELIGÊNCIA ARTIFICIAL (SERVER-SIDE GEMINI + SNAPSHOT LOCAL) ---
  app.post('/api/ai/assist', async (req: Request, res: Response) => {
    const prompt = String(req.body?.prompt ?? '').trim();
    const taskType = String(req.body?.taskType ?? 'Consulta Operacional');
    if (!prompt) {
      res.status(400).json({ erro: 'Digite uma solicitação para o assistente.' });
      return;
    }

    const eventos = all('SELECT codigo, titulo, natureza, gravidade, situacao, bairro, pessoas_afetadas, desalojados, desabrigados, cobrade_codigo, codar_codigo FROM eventos WHERE deleted_at IS NULL LIMIT 20');
    const abrigos = all('SELECT codigo, nome, ocupacao_atual, capacidade_operacional, situacao FROM abrigos WHERE deleted_at IS NULL');
    const estoquesCriticos = all('SELECT codigo, item, saldo_atual, estoque_minimo, unidade FROM estoques WHERE deleted_at IS NULL AND saldo_atual <= estoque_minimo');
    const equipes = all('SELECT codigo, nome, status_operacional, evento_codigo FROM equipes WHERE deleted_at IS NULL');
    const alertas = all("SELECT codigo, tipo, area, severidade, mensagem FROM alertas WHERE deleted_at IS NULL AND situacao = 'ATIVO'");

    const contextSnapshot = JSON.stringify({ eventos, abrigos, estoquesCriticos, equipes, alertas }, null, 2);
    const result = await runOperationalAi(prompt, contextSnapshot, taskType);
    logAudit({
      usuario_nome: actorName(req),
      acao: 'CONSULTA_IA',
      entidade: 'inteligencia_artificial',
      depois: { taskType, modo: result.modo, disponivel: result.disponivel },
    });
    res.json(result);
  });

  // --- LIMPAR DADOS DEMO (MANTÉM CATÁLOGOS REAIS E 5.570 MUNICÍPIOS) ---
  app.post('/api/admin/limpar-demo', (req: Request, res: Response) => {
    const demoTables = [
      'ocorrencias', 'diario_operacional', 'eventos', 'equipes', 'agentes', 'viaturas',
      'recursos', 'estoques', 'abrigos', 'instalacoes', 'setores_risco', 'vistorias',
      'interdicoes', 'evacuacoes', 'danos_prejuizos', 'monitoramento_hidromet',
      'alertas', 'planos_contingencia', 'simulados', 'sitreps', 'documentos',
      'financeiro_contratos', 'bairros',
    ];
    let removidos = 0;
    transaction(() => {
      for (const t of demoTables) {
        const count = Number(get<{ c: number }>(`SELECT COUNT(*) as c FROM ${t} WHERE is_demo = 1`)?.c ?? 0);
        removidos += count;
        run(`DELETE FROM ${t} WHERE is_demo = 1`, [], true);
      }
      logAudit({
        usuario_nome: actorName(req),
        acao: 'LIMPAR_DEMO',
        entidade: 'banco_local',
        depois: { registros_removidos: removidos },
        skipPersist: true,
      });
    });
    res.json({ ok: true, removidos });
  });

  // --- MOTOR CRUD UNIVERSAL ---
  app.get('/api/crud/:entity', (req: Request, res: Response) => {
    const entity = String(req.params.entity);
    const cfg = ALLOWED_CRUD_TABLES[entity];
    if (!cfg) {
      res.status(404).json({ erro: `Entidade não encontrada: ${entity}` });
      return;
    }

    const q = String(req.query.q ?? '').trim();
    const includeDeleted = req.query.includeDeleted === '1';
    const limit = Math.min(500, Math.max(1, Number(req.query.limit ?? 200)));
    const where: string[] = [];
    const params: Array<string | number> = [];

    if (cfg.softDelete && !includeDeleted) {
      where.push('deleted_at IS NULL');
    }
    if (q && cfg.searchCols.length > 0) {
      const or = cfg.searchCols.map((c) => `${c} LIKE ?`).join(' OR ');
      where.push(`(${or})`);
      cfg.searchCols.forEach(() => params.push(`%${q}%`));
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const orderSql = cfg.orderBy ? `ORDER BY ${cfg.orderBy}` : '';
    const items = all(`SELECT * FROM ${entity} ${whereSql} ${orderSql} LIMIT ?`, [...params, limit]);
    res.json({ items, total: items.length });
  });

  app.post('/api/crud/:entity', (req: Request, res: Response) => {
    const entity = String(req.params.entity);
    const cfg = ALLOWED_CRUD_TABLES[entity];
    if (!cfg || ['auditoria', 'movimentacoes_estoque', 'importacoes_historico', 'backups', 'pacotes_sincronizacao'].includes(entity)) {
      res.status(403).json({ erro: 'Operação de criação não permitida para esta entidade.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const now = new Date().toISOString();
    const usuario = actorName(req);

    // Regras de negócio específicas por entidade
    if (entity === 'eventos') {
      if (!body.codigo) {
        body.codigo = nextEventCode();
      }
      if (!body.data_comunicacao) body.data_comunicacao = now;
      if (!body.data_inicio) body.data_inicio = now;
      if (!body.responsavel_registro) body.responsavel_registro = usuario;
      body.source_installation_id = getInstallationId();
      body.created_by = usuario;
      body.is_demo = 0;
    }
    if (entity === 'ocorrencias' && !body.protocolo) {
      body.protocolo = `CHM-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      body.data_abertura = now;
    }
    if (entity === 'vistorias' && !body.numero) {
      body.numero = `VST-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      body.data_vistoria = body.data_vistoria || now.slice(0, 10);
    }
    if (entity === 'interdicoes' && !body.numero) {
      body.numero = `INT-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      body.data_interdicao = body.data_interdicao || now.slice(0, 10);
    }
    if (entity === 'evacuacoes' && !body.codigo) {
      body.codigo = `EVA-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`;
    }
    if (entity === 'alertas' && !body.codigo) {
      body.codigo = `ALR-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    }
    if (entity === 'documentos' && !body.protocolo) {
      body.protocolo = `DOC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      body.hash_sha256 = sha256(String(body.titulo ?? '') + now);
    }
    if (entity === 'abrigos') {
      const cap = Number(body.capacidade_operacional ?? 0);
      const oc = Number(body.ocupacao_atual ?? 0);
      if (oc > cap && !body.observacoes) {
        res.status(400).json({ erro: 'Ocupação acima da capacidade operacional exige justificativa no campo Observações.' });
        return;
      }
    }

    const tableCols = all<{ name: string }>(`PRAGMA table_info(${entity})`).map((c) => c.name);
    const pkCol = cfg.pk ?? 'id';
    const record: Record<string, unknown> = {};

    for (const col of tableCols) {
      if (col === 'id' && !body.id) record.id = uuidv4();
      else if (col === 'created_at') record.created_at = now;
      else if (col === 'updated_at') record.updated_at = now;
      else if (col === 'version') record.version = 1;
      else if (body[col] !== undefined) record[col] = body[col];
    }

    const cols = Object.keys(record).filter(sanitizeIdent);
    const vals = cols.map((c) => (record[c] === undefined || record[c] === '' ? null : (record[c] as string | number | null)));

    try {
      transaction(() => {
        run(`INSERT INTO ${entity} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, vals, true);

        if (entity === 'eventos') {
          run(
            `INSERT INTO diario_operacional (id, evento_id, evento_codigo, tipo_registro, descricao, autor, unidade, data_hora, is_demo, created_at)
             VALUES (?, ?, ?, 'REGISTRO', ?, ?, 'Centro de Operações', ?, 0, ?)`,
            [uuidv4(), String(record.id), String(record.codigo), `Evento cadastrado: ${String(record.titulo ?? '')}`, usuario, now, now],
            true
          );
        }

        logAudit({
          usuario_nome: usuario,
          acao: 'CRIAR',
          entidade: entity,
          entidade_id: String(record[pkCol] ?? ''),
          depois: record,
          skipPersist: true,
        });
      });

      const created = get(`SELECT * FROM ${entity} WHERE ${pkCol} = ?`, [record[pkCol] as string]);
      res.status(201).json({ item: created });
    } catch (err) {
      res.status(400).json({ erro: err instanceof Error ? err.message : 'Erro ao salvar registro.' });
    }
  });

  app.put('/api/crud/:entity/:id', (req: Request, res: Response) => {
    const entity = String(req.params.entity);
    const id = String(req.params.id);
    const cfg = ALLOWED_CRUD_TABLES[entity];
    if (!cfg || ['auditoria', 'movimentacoes_estoque', 'importacoes_historico', 'backups', 'pacotes_sincronizacao'].includes(entity)) {
      res.status(403).json({ erro: 'Operação de edição não permitida para esta entidade.' });
      return;
    }

    const pkCol = cfg.pk ?? 'id';
    const existing = get<Record<string, unknown>>(`SELECT * FROM ${entity} WHERE ${pkCol} = ?`, [id]);
    if (!existing) {
      res.status(404).json({ erro: 'Registro não encontrado.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (entity === 'abrigos') {
      const cap = body.capacidade_operacional !== undefined ? Number(body.capacidade_operacional) : Number(existing.capacidade_operacional ?? 0);
      const oc = body.ocupacao_atual !== undefined ? Number(body.ocupacao_atual) : Number(existing.ocupacao_atual ?? 0);
      if (oc > cap && !body.justificativa_excecao) {
        res.status(400).json({ erro: `Ocupação (${oc}) ultrapassa capacidade operacional (${cap}). Informe justificativa de exceção.` });
        return;
      }
    }

    const tableCols = all<{ name: string }>(`PRAGMA table_info(${entity})`).map((c) => c.name);
    const now = new Date().toISOString();
    const usuario = actorName(req);
    const updates: Record<string, unknown> = {};

    for (const col of tableCols) {
      if ([pkCol, 'created_at', 'seq'].includes(col)) continue;
      if (col === 'updated_at') updates.updated_at = now;
      else if (col === 'updated_by') updates.updated_by = usuario;
      else if (col === 'version') updates.version = Number(existing.version ?? 1) + 1;
      else if (body[col] !== undefined) updates[col] = body[col];
    }

    const cols = Object.keys(updates).filter(sanitizeIdent);
    const vals = cols.map((c) => (updates[c] === undefined || updates[c] === '' ? null : (updates[c] as string | number | null)));

    try {
      transaction(() => {
        run(`UPDATE ${entity} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE ${pkCol} = ?`, [...vals, id], true);

        if (entity === 'eventos' && body.situacao && body.situacao !== existing.situacao) {
          run(
            `INSERT INTO diario_operacional (id, evento_id, evento_codigo, tipo_registro, descricao, autor, unidade, data_hora, is_demo, created_at)
             VALUES (?, ?, ?, 'ATUALIZACAO', ?, ?, 'Centro de Operações', ?, 0, ?)`,
            [
              uuidv4(),
              id,
              String(existing.codigo),
              `Situação alterada de ${String(existing.situacao)} para ${String(body.situacao)}${body.justificativa ? ` — ${String(body.justificativa)}` : ''}`,
              usuario,
              now,
              now,
            ],
            true
          );
          run(
            `INSERT INTO eventos_historico (id, evento_id, campo, valor_anterior, valor_novo, justificativa, usuario_nome, created_at)
             VALUES (?, ?, 'situacao', ?, ?, ?, ?, ?)`,
            [uuidv4(), id, String(existing.situacao), String(body.situacao), body.justificativa ? String(body.justificativa) : null, usuario, now],
            true
          );
        }

        logAudit({
          usuario_nome: usuario,
          acao: 'EDITAR',
          entidade: entity,
          entidade_id: id,
          antes: existing,
          depois: updates,
          justificativa: body.justificativa ? String(body.justificativa) : null,
          skipPersist: true,
        });
      });

      res.json({ item: get(`SELECT * FROM ${entity} WHERE ${pkCol} = ?`, [id]) });
    } catch (err) {
      res.status(400).json({ erro: err instanceof Error ? err.message : 'Erro ao atualizar registro.' });
    }
  });

  app.delete('/api/crud/:entity/:id', (req: Request, res: Response) => {
    const entity = String(req.params.entity);
    const id = String(req.params.id);
    const cfg = ALLOWED_CRUD_TABLES[entity];
    if (!cfg || !cfg.softDelete) {
      res.status(403).json({ erro: 'Exclusão não permitida para esta entidade.' });
      return;
    }
    const existing = get<Record<string, unknown>>(`SELECT * FROM ${entity} WHERE id = ?`, [id]);
    if (!existing) {
      res.status(404).json({ erro: 'Registro não encontrado.' });
      return;
    }
    const now = new Date().toISOString();
    run(`UPDATE ${entity} SET deleted_at = ?, updated_at = ? WHERE id = ?`, [now, now, id]);
    logAudit({ usuario_nome: actorName(req), acao: 'EXCLUIR_LOGICO', entidade: entity, entidade_id: id, antes: existing });
    res.json({ ok: true });
  });

  // --- VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD) ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SYGMA DEFESA CIVIL AI] Servidor ativo na porta ${PORT} · Banco SQLite: ${DB_PATH}`);
  });
}

startServer().catch((err) => {
  console.error('Erro fatal ao iniciar servidor:', err);
  process.exit(1);
});
