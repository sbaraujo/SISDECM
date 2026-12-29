import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { apiFetch, formatDateBR } from '../lib/api';

const CATALOG_TABS = [
  { key: 'cobrade', label: 'COBRADE (IN 36/2020)' },
  { key: 'codar', label: 'CODAR (Histórico)' },
  { key: 'classes_emergencia', label: 'Classes de Emergência' },
  { key: 'tipos_logradouro', label: 'Tipos de Logradouro' },
  { key: 'categorias_recursos', label: 'Recursos_DC (50)' },
  { key: 'tipologias_instalacoes', label: 'Instalações' },
  { key: 'consequencias', label: 'Consequências' },
  { key: 'disponibilidades', label: 'Disponibilidades' },
  { key: 'unidades', label: 'Unidades' },
];

export function CatalogosImporterPage({ initialMode = 'catalogos' }: { initialMode?: 'catalogos' | 'importador' }) {
  const [mode, setMode] = useState<'catalogos' | 'importador'>(initialMode);
  const [tab, setTab] = useState('cobrade');
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [summary, setSummary] = useState<{ counts: Record<string, number>; recentImports: Array<Record<string, unknown>> }>({
    counts: {},
    recentImports: [],
  });

  // Importer state
  const [targetCatalog, setTargetCatalog] = useState('codar');
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<Array<Record<string, unknown>>>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [colMap, setColMap] = useState<Record<string, string>>({});
  const [importResult, setImportResult] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const loadSummary = useCallback(async () => {
    const s = await apiFetch<{ counts: Record<string, number>; recentImports: Array<Record<string, unknown>> }>('/api/catalogos/resumo');
    setSummary(s);
  }, []);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (mode !== 'catalogos') return;
    apiFetch<{ items: Array<Record<string, unknown>> }>(`/api/crud/${tab}?limit=300`).then((r) =>
      setRows(r.items || [])
    );
  }, [tab, mode]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setImportResult(null);

    if (file.name.endsWith('.txt')) {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const data = lines.map((l) => ({ nome_oficial: l }));
      setHeaders(['nome_oficial']);
      setParsedRows(data);
      setColMap({ nome_oficial: 'nome_oficial' });
      return;
    }

    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
    if (json.length > 0) {
      const cols = Object.keys(json[0]);
      setHeaders(cols);
      setParsedRows(json);
      const auto: Record<string, string> = {};
      cols.forEach((c) => {
        const cl = c.toLowerCase();
        if (cl.includes('ibge')) auto.codigo_ibge = c;
        if (cl.includes('cod') && !cl.includes('ibge')) auto.codigo = c;
        if (cl.includes('desc')) auto.descricao = c;
        if (cl.includes('mun') || cl.includes('nome')) auto.nome_oficial = c;
        if (cl === 'uf' || cl.includes('estado')) auto.uf = c;
        if (cl.includes('sigla')) auto.sigla = c;
        if (cl.includes('cat')) auto.categoria = c;
      });
      setColMap(auto);
    }
  };

  const handleCommitImport = async () => {
    if (parsedRows.length === 0) return;
    setImporting(true);
    setImportResult(null);
    try {
      const mapped = parsedRows.map((r) => {
        const obj: Record<string, unknown> = { ...r };
        if (colMap.codigo) obj.codigo = r[colMap.codigo];
        if (colMap.descricao) obj.descricao = r[colMap.descricao];
        if (colMap.nome_oficial) {
          obj.nome_oficial = r[colMap.nome_oficial];
          obj.nome = r[colMap.nome_oficial];
        }
        if (colMap.codigo_ibge) obj.codigo_ibge = r[colMap.codigo_ibge];
        if (colMap.uf) obj.uf = r[colMap.uf];
        if (colMap.sigla) obj.sigla = r[colMap.sigla];
        if (colMap.categoria) obj.categoria = r[colMap.categoria];
        return obj;
      });

      const res = await apiFetch<{ total: number; inseridos: number; atualizados: number; erros: number }>(
        '/api/importar/catalogo',
        {
          method: 'POST',
          body: JSON.stringify({
            catalogo: targetCatalog,
            arquivoNome: fileName,
            rows: mapped,
          }),
        }
      );
      setImportResult(
        `Importação transacional concluída: ${res.inseridos} inseridos, ${res.atualizados} atualizados, ${res.erros} erros de ${res.total} linhas.`
      );
      setParsedRows([]);
      await loadSummary();
    } catch (err) {
      setImportResult(`Erro na importação: ${err instanceof Error ? err.message : 'falha'}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Catálogos Oficiais e Importador de Planilhas</h1>
          <p className="mt-1 text-sm text-slate-600">
            CODAR e COBRADE mantidos como catálogos independentes · Assistente transacional XLSX / CSV / TXT
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setMode('catalogos')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${mode === 'catalogos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
          >
            Explorar Catálogos
          </button>
          <button
            type="button"
            onClick={() => setMode('importador')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${mode === 'importador' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
          >
            Importar Planilhas Originais
          </button>
        </div>
      </div>

      {mode === 'catalogos' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
            {CATALOG_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                  tab === t.key ? 'bg-[#0B2545] text-white' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.label} ({summary.counts[t.key] ?? 0})
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto max-h-[540px]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Código / Sigla</th>
                    <th className="px-4 py-3">Nome / Descrição</th>
                    <th className="px-4 py-3">Categoria / Grupo</th>
                    {tab === 'cobrade' && <th className="px-4 py-3">Eq. CODAR</th>}
                    <th className="px-4 py-3">Fonte</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {rows.map((r) => (
                    <tr key={String(r.id)} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#0B2545] whitespace-nowrap">
                        {String(r.codigo ?? r.sigla ?? '—')}
                      </td>
                      <td className="px-4 py-2.5 text-slate-900">{String(r.descricao ?? r.nome ?? '—')}</td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {String(r.categoria ?? r.grupo ?? r.nivel ?? '—')}
                      </td>
                      {tab === 'cobrade' && (
                        <td className="px-4 py-2.5 font-mono text-slate-600">
                          {r.codar_equivalente ? `${String(r.codar_equivalente)} (${String(r.observacao_equivalencia ?? '')})` : 'Sem eq.'}
                        </td>
                      )}
                      <td className="px-4 py-2.5 text-slate-500">{String(r.fonte ?? '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[#0B2545]" />
              <h2 className="text-sm font-bold text-slate-900">Assistente de Importação Transacional</h2>
            </div>
            <p className="text-xs text-slate-600">
              Envie suas planilhas originais (XLSX, CSV ou TXT) para carregar os registros oficiais completos: Lista de Municípios com IBGE, CODAR (154 itens), Instalações (195 tipologias), Consequências (105 itens), Recursos_DC (50 categorias), Classes de Emergência, Disponibilidades e Unidades.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Catálogo de Destino</label>
                <select
                  value={targetCatalog}
                  onChange={(e) => setTargetCatalog(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="municipios">Municípios (com Código IBGE / UF / Pop. 2010)</option>
                  <option value="codar">CODAR (Catálogo Histórico)</option>
                  <option value="cobrade">COBRADE (IN 36/2020)</option>
                  <option value="classes_emergencia">Classes de Emergência</option>
                  <option value="tipologias_instalacoes">Tipologias de Instalações</option>
                  <option value="categorias_recursos">Categorias Recursos_DC</option>
                  <option value="consequencias">Consequências</option>
                  <option value="disponibilidades">Disponibilidades</option>
                  <option value="unidades">Unidades de Medida</option>
                  <option value="tipos_logradouro">Tipos de Logradouro</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-[#1D4E89] bg-blue-50/50 px-4 py-2 text-xs font-semibold text-[#0B2545] hover:bg-blue-50 cursor-pointer">
                  <Upload className="h-4 w-4" />
                  {fileName ? `Arquivo: ${fileName}` : 'Selecionar Planilha (.xlsx, .csv, .txt)'}
                  <input type="file" accept=".xlsx,.xls,.csv,.txt" onChange={handleFileChange} className="hidden" />
                </label>
              </div>
            </div>

            {headers.length > 0 && (
              <div className="space-y-3 border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold text-slate-800">
                  Pré-visualização ({parsedRows.length} linhas detectadas) — Confirme a correspondência das colunas:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  {['codigo', 'codigo_ibge', 'nome_oficial', 'descricao', 'uf', 'sigla', 'categoria'].map((field) => (
                    <div key={field}>
                      <label className="mb-1 block font-mono text-[11px] text-slate-500">{field}</label>
                      <select
                        value={colMap[field] || ''}
                        onChange={(e) => setColMap((prev) => ({ ...prev, [field]: e.target.value }))}
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="">(ignorar)</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => void handleCommitImport()}
                    className="rounded-md bg-[#0B2545] px-5 py-2 text-xs font-semibold text-white hover:bg-[#133661] disabled:opacity-60 cursor-pointer"
                  >
                    {importing ? 'Importando...' : `Confirmar Importação (${parsedRows.length} linhas)`}
                  </button>
                </div>
              </div>
            )}

            {importResult && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {importResult}
              </div>
            )}
          </div>

          {/* Histórico de importações */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-700">
              Histórico de Importações Auditadas
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {summary.recentImports.map((imp) => (
                <div key={String(imp.id)} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <div>
                    <span className="font-mono font-semibold text-[#0B2545]">{String(imp.catalogo)}</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="font-medium text-slate-800">{String(imp.arquivo_nome)}</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="text-slate-600">
                      {String(imp.inseridos)} inseridos · {String(imp.atualizados)} atualizados · {String(imp.erros)} erros
                    </span>
                  </div>
                  <span className="font-mono text-slate-400">{formatDateBR(String(imp.created_at), true)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
