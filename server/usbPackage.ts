import JSZip from 'jszip';
import { v4 as uuidv4 } from 'uuid';
import { all, get, getInstallationId, logAudit, run, sha256, transaction } from './db.ts';

export const SYNC_TABLES = [
  'eventos',
  'ocorrencias',
  'diario_operacional',
  'equipes',
  'agentes',
  'viaturas',
  'recursos',
  'estoques',
  'abrigos',
  'instalacoes',
  'setores_risco',
  'vistorias',
  'interdicoes',
  'evacuacoes',
  'danos_prejuizos',
  'alertas',
  'sitreps',
  'planos_contingencia',
  'simulados',
  'monitoramento_hidromet',
  'documentos',
  'financeiro_contratos',
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

export interface SgodcmManifest {
  formato: 'SGODCM';
  versao_formato: '1.0';
  versao_app: string;
  pacote_id: string;
  tipo_exportacao: 'COMPLETA' | 'POR_MODULO' | 'POR_EVENTO' | 'APENAS_CADASTROS';
  municipio_origem: string;
  instalacao_origem: string;
  usuario: string;
  criado_em: string;
  tabelas: Record<string, number>;
  total_registros: number;
  hash_dados_sha256: string;
}

export async function exportSgodcmPackage(params: {
  tipoExportacao: SgodcmManifest['tipo_exportacao'];
  tabelasSelecionadas?: string[];
  eventoCodigo?: string;
  usuarioNome: string;
}): Promise<{ buffer: Buffer; filename: string; manifest: SgodcmManifest }> {
  const municipioOrigem =
    get<{ valor: string }>("SELECT valor FROM configuracoes WHERE chave = 'municipio_ativo_nome'")?.valor ??
    'Município Local';
  const versaoApp =
    get<{ valor: string }>("SELECT valor FROM configuracoes WHERE chave = 'versao_app'")?.valor ?? '1.0.0';

  const tablesToExport =
    params.tipoExportacao === 'POR_MODULO' && params.tabelasSelecionadas?.length
      ? SYNC_TABLES.filter((t) => params.tabelasSelecionadas!.includes(t))
      : params.tipoExportacao === 'APENAS_CADASTROS'
      ? (['equipes', 'agentes', 'viaturas', 'recursos', 'abrigos', 'instalacoes', 'setores_risco'] as SyncTable[])
      : [...SYNC_TABLES];

  const payloadData: Record<string, Array<Record<string, unknown>>> = {};
  const counts: Record<string, number> = {};
  let total = 0;

  for (const table of tablesToExport) {
    let rows: Array<Record<string, unknown>> = [];
    if (params.tipoExportacao === 'POR_EVENTO' && params.eventoCodigo) {
      if (table === 'eventos') {
        rows = all(`SELECT * FROM ${table} WHERE codigo = ?`, [params.eventoCodigo]);
      } else if (
        ['diario_operacional', 'equipes', 'viaturas', 'vistorias', 'interdicoes', 'evacuacoes', 'danos_prejuizos', 'sitreps', 'documentos'].includes(table)
      ) {
        rows = all(`SELECT * FROM ${table} WHERE evento_codigo = ?`, [params.eventoCodigo]);
      }
    } else {
      rows = all(`SELECT * FROM ${table}`);
    }
    payloadData[table] = rows;
    counts[table] = rows.length;
    total += rows.length;
  }

  const dadosJson = JSON.stringify(payloadData);
  const hashDados = sha256(dadosJson);
  const pacoteId = uuidv4();
  const createdAt = new Date().toISOString();

  const manifest: SgodcmManifest = {
    formato: 'SGODCM',
    versao_formato: '1.0',
    versao_app: versaoApp,
    pacote_id: pacoteId,
    tipo_exportacao: params.tipoExportacao,
    municipio_origem: municipioOrigem,
    instalacao_origem: getInstallationId(),
    usuario: params.usuarioNome,
    criado_em: createdAt,
    tabelas: counts,
    total_registros: total,
    hash_dados_sha256: hashDados,
  };

  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('dados.json', dadosJson);

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const dateTag = createdAt.slice(0, 10).replace(/-/g, '');
  const filename = `sygma_pacote_${params.tipoExportacao.toLowerCase()}_${dateTag}_${pacoteId.slice(0, 6)}.sgodcm`;

  run(
    `INSERT INTO pacotes_sincronizacao (id, nome_arquivo, direcao, tipo_exportacao, municipio_origem, instalacao_origem, hash_sha256, total_registros, conflitos_detectados, status, created_at)
     VALUES (?, ?, 'EXPORTACAO', ?, ?, ?, ?, ?, 0, 'CONCLUIDO', ?)`,
    [pacoteId, filename, params.tipoExportacao, municipioOrigem, manifest.instalacao_origem, hashDados, total, createdAt]
  );

  logAudit({
    usuario_nome: params.usuarioNome,
    acao: 'EXPORTACAO_USB',
    entidade: 'pacotes_sincronizacao',
    entidade_id: pacoteId,
    depois: { filename, total_registros: total, hash_dados_sha256: hashDados },
  });

  return { buffer, filename, manifest };
}

export interface ConflictPreviewItem {
  tabela: string;
  id: string;
  identificador: string;
  local_updated_at: string | null;
  recebido_updated_at: string | null;
  local_version: number;
  recebido_version: number;
}

export async function previewSgodcmPackage(buffer: Buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const manifestFile = zip.file('manifest.json');
  const dadosFile = zip.file('dados.json');
  if (!manifestFile || !dadosFile) {
    throw new Error('Pacote .sgodcm inválido: manifest.json ou dados.json ausentes.');
  }

  const manifest = JSON.parse(await manifestFile.async('string')) as SgodcmManifest;
  const dadosStr = await dadosFile.async('string');
  const computedHash = sha256(dadosStr);
  const integridadeOk = computedHash === manifest.hash_dados_sha256;

  const jaImportado = Boolean(
    get('SELECT id FROM pacotes_sincronizacao WHERE id = ? AND direcao = ?', [manifest.pacote_id, 'IMPORTACAO'])
  );

  const dados = JSON.parse(dadosStr) as Record<string, Array<Record<string, unknown>>>;
  let novos = 0;
  let identicos = 0;
  const conflitos: ConflictPreviewItem[] = [];

  for (const [table, rows] of Object.entries(dados)) {
    if (!SYNC_TABLES.includes(table as SyncTable)) continue;
    for (const row of rows) {
      const id = String(row.id ?? '');
      if (!id) continue;
      const local = get<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
      if (!local) {
        novos += 1;
      } else {
        const localVer = Number(local.version ?? 1);
        const recVer = Number(row.version ?? 1);
        const localUpd = String(local.updated_at ?? '');
        const recUpd = String(row.updated_at ?? '');
        if (localVer === recVer && localUpd === recUpd) {
          identicos += 1;
        } else {
          conflitos.push({
            tabela: table,
            id,
            identificador: String(row.codigo ?? row.numero ?? row.protocolo ?? row.identificacao ?? row.nome ?? row.titulo ?? id),
            local_updated_at: localUpd || null,
            recebido_updated_at: recUpd || null,
            local_version: localVer,
            recebido_version: recVer,
          });
        }
      }
    }
  }

  return {
    manifest,
    integridadeOk,
    jaImportado,
    resumo: {
      novos,
      identicos,
      conflitos: conflitos.length,
    },
    conflitos: conflitos.slice(0, 50),
  };
}

export async function applySgodcmPackage(params: {
  buffer: Buffer;
  filename: string;
  estrategiaConflito: 'MANTER_LOCAL' | 'ACEITAR_RECEBIDO';
  usuarioNome: string;
}) {
  const preview = await previewSgodcmPackage(params.buffer);
  if (!preview.integridadeOk) {
    throw new Error('Falha de integridade SHA-256! O pacote pode estar corrompido ou adulterado.');
  }
  if (preview.jaImportado) {
    return {
      status: 'IDEMPOTENTE',
      mensagem: 'Este pacote já foi importado anteriormente. Nenhum registro duplicado foi criado.',
      inseridos: 0,
      atualizados: 0,
      mantidos: 0,
    };
  }

  const zip = await JSZip.loadAsync(params.buffer);
  const dados = JSON.parse(await zip.file('dados.json')!.async('string')) as Record<
    string,
    Array<Record<string, unknown>>
  >;

  let inseridos = 0;
  let atualizados = 0;
  let mantidos = 0;

  transaction(() => {
    for (const [table, rows] of Object.entries(dados)) {
      if (!SYNC_TABLES.includes(table as SyncTable)) continue;
      for (const row of rows) {
        const id = String(row.id ?? '');
        if (!id) continue;
        const local = get<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
        const cols = Object.keys(row).filter((c) => /^[a-zA-Z0-9_]+$/.test(c));
        const vals = cols.map((c) => (row[c] === undefined ? null : (row[c] as string | number | null)));

        if (!local) {
          const placeholders = cols.map(() => '?').join(', ');
          run(`INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`, vals, true);
          inseridos += 1;
        } else if (params.estrategiaConflito === 'ACEITAR_RECEBIDO') {
          const sets = cols.filter((c) => c !== 'id').map((c) => `${c} = ?`).join(', ');
          const updateVals = cols.filter((c) => c !== 'id').map((c) => (row[c] === undefined ? null : (row[c] as string | number | null)));
          run(`UPDATE ${table} SET ${sets} WHERE id = ?`, [...updateVals, id], true);
          atualizados += 1;
        } else {
          mantidos += 1;
        }
      }
    }

    run(
      `INSERT INTO pacotes_sincronizacao (id, nome_arquivo, direcao, tipo_exportacao, municipio_origem, instalacao_origem, hash_sha256, total_registros, conflitos_detectados, status, created_at)
       VALUES (?, ?, 'IMPORTACAO', ?, ?, ?, ?, ?, ?, 'CONCLUIDO', ?)`,
      [
        preview.manifest.pacote_id,
        params.filename,
        preview.manifest.tipo_exportacao,
        preview.manifest.municipio_origem,
        preview.manifest.instalacao_origem,
        preview.manifest.hash_dados_sha256,
        preview.manifest.total_registros,
        preview.resumo.conflitos,
        new Date().toISOString(),
      ],
      true
    );

    logAudit({
      usuario_nome: params.usuarioNome,
      acao: 'IMPORTACAO_USB',
      entidade: 'pacotes_sincronizacao',
      entidade_id: preview.manifest.pacote_id,
      depois: { inseridos, atualizados, mantidos, estrategia: params.estrategiaConflito },
      skipPersist: true,
    });
  });

  return {
    status: 'CONCLUIDO',
    mensagem: `Importação concluída: ${inseridos} inseridos, ${atualizados} atualizados, ${mantidos} mantidos.`,
    inseridos,
    atualizados,
    mantidos,
    manifest: preview.manifest,
  };
}
