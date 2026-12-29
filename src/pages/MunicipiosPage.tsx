import { useCallback, useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { apiFetch, exportRowsToCsv } from '../lib/api';

interface MunicipioRow {
  id: string;
  codigo_ibge: string | null;
  nome_oficial: string;
  uf: string | null;
  regiao: string | null;
  populacao_2010: number | null;
  ano_referencia: string | null;
  fonte: string;
}

export function MunicipiosPage({ onOpenImporter }: { onOpenImporter: () => void }) {
  const [items, setItems] = useState<MunicipioRow[]>([]);
  const [ufs, setUfs] = useState<Array<{ sigla: string; nome: string; regiao: string }>>([]);
  const [q, setQ] = useState('');
  const [uf, setUf] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ items: Array<{ sigla: string; nome: string; regiao: string }> }>('/api/crud/estados').then((r) =>
      setUfs(r.items || [])
    );
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: '40',
        ...(q.trim() ? { q: q.trim() } : {}),
        ...(uf ? { uf } : {}),
      });
      const res = await apiFetch<{
        items: MunicipioRow[];
        total: number;
        totalPages: number;
      }>(`/api/municipios?${qs.toString()}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } finally {
      setLoading(false);
    }
  }, [q, uf, page]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 180);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Municípios Brasileiros e UFs</h1>
          <p className="mt-1 text-sm text-slate-600">
            Base real importada dos anexos <span className="font-mono text-xs">Munic_pios_BR_07111ba5.txt</span> ({total.toLocaleString('pt-BR')} encontrados) e{' '}
            <span className="font-mono text-xs">Siglas_UF_s_13564366.txt</span> ({ufs.length} UFs)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportRowsToCsv(items as unknown as Array<Record<string, unknown>>, 'sygma_municipios_pagina')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Exportar Página CSV
          </button>
          <button
            type="button"
            onClick={onOpenImporter}
            className="rounded-md bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#133661] cursor-pointer whitespace-nowrap"
          >
            Importar Planilha IBGE / UF
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900">
        Os anexos fornecidos contêm a lista oficial de nomes de municípios e as 27 siglas de UF, mas não incluem os códigos IBGE nem o vínculo Município–UF. Nenhum código oficial foi inventado: importe a planilha oficial IBGE no módulo Importador para preencher automaticamente o código IBGE e a UF.
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex flex-1 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Pesquisar município (sem necessidade de acentos) ou código IBGE..."
            className="w-full bg-transparent text-sm focus:outline-none"
          />
        </div>
        <select
          value={uf}
          onChange={(e) => {
            setUf(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Todas as UFs ({ufs.length})</option>
          {ufs.map((u) => (
            <option key={u.sigla} value={u.sigla}>
              {u.sigla} — {u.nome}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Código IBGE</th>
                <th className="px-4 py-3">Nome Oficial</th>
                <th className="px-4 py-3">UF</th>
                <th className="px-4 py-3 text-right">População 2010 (Histórica)</th>
                <th className="px-4 py-3">Fonte</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">Carregando municípios...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">Nenhum município encontrado.</td></tr>
              ) : (
                items.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">
                      {m.codigo_ibge ? m.codigo_ibge : <span className="text-amber-700">Pendente IBGE</span>}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{m.nome_oficial}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{m.uf || '—'}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-xs text-slate-600">
                      {m.populacao_2010 ? m.populacao_2010.toLocaleString('pt-BR') : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{m.fonte}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Página {page} de {totalPages} · {total.toLocaleString('pt-BR')} municípios
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              Próxima
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
