import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Pencil, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { apiFetch, exportRowsToCsv, exportRowsToXlsx, formatCurrencyBRL, formatDateBR } from '../lib/api';
import { StatusText } from './StatusText';

export interface CrudColumn {
  key: string;
  label: string;
  type?: 'text' | 'mono' | 'number' | 'currency' | 'date' | 'datetime' | 'status' | 'percent-abrigo';
  align?: 'left' | 'right';
}

export interface CrudField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'date' | 'select';
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
  colSpan?: 2;
}

export interface CrudModuleConfig {
  entity: string;
  title: string;
  subtitle: string;
  searchPlaceholder?: string;
  readOnly?: boolean;
  columns: CrudColumn[];
  fields: CrudField[];
  extraRowAction?: {
    label: string;
    onClick: (row: Record<string, unknown>) => void;
  };
  customToolbar?: React.ReactNode;
}

export function UniversalCrudPage({
  config,
  fieldMode = false,
  onDataChanged,
}: {
  config: CrudModuleConfig;
  fieldMode?: boolean;
  onDataChanged?: () => void;
}) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState<Record<string, string | number>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const data = await apiFetch<{ items: Array<Record<string, unknown>> }>(`/api/crud/${config.entity}${qs}`);
      setItems(data.items || []);
      setPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados do banco local.');
    } finally {
      setLoading(false);
    }
  }, [config.entity, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const pagedItems = useMemo(() => {
    const start = (page - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, page]);

  const openCreate = () => {
    const initial: Record<string, string | number> = {};
    config.fields.forEach((f) => {
      if (f.type === 'select' && f.options?.[0]) initial[f.key] = f.options[0].value;
      else if (f.type === 'number') initial[f.key] = 0;
      else initial[f.key] = '';
    });
    setEditing(null);
    setForm(initial);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (row: Record<string, unknown>) => {
    const initial: Record<string, string | number> = {};
    config.fields.forEach((f) => {
      initial[f.key] = row[f.key] === null || row[f.key] === undefined ? '' : (row[f.key] as string | number);
    });
    setEditing(row);
    setForm(initial);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const payload: Record<string, unknown> = {};
      config.fields.forEach((f) => {
        const val = form[f.key];
        payload[f.key] = f.type === 'number' ? (val === '' ? 0 : Number(val)) : val;
      });
      if (editing && editing.id) {
        await apiFetch(`/api/crud/${config.entity}/${String(editing.id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/crud/${config.entity}`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      await apiFetch(`/api/crud/${config.entity}/${String(deleteTarget.id)}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadData();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir.');
      setDeleteTarget(null);
    }
  };

  const renderCell = (col: CrudColumn, row: Record<string, unknown>) => {
    const val = row[col.key];
    if (col.type === 'percent-abrigo') {
      const cap = Number(row.capacidade_operacional ?? 0);
      const oc = Number(row.ocupacao_atual ?? 0);
      const pct = cap > 0 ? Math.round((oc / cap) * 1000) / 10 : 0;
      const vagas = cap - oc;
      return (
        <span className={`font-mono tabular-nums text-xs ${pct >= 90 ? 'text-red-700 font-semibold' : pct >= 80 ? 'text-amber-700 font-semibold' : 'text-slate-700'}`}>
          {oc}/{cap} ({pct}%) · {vagas} vagas
        </span>
      );
    }
    if (col.type === 'status') return <StatusText value={val} />;
    if (col.type === 'mono') return <span className="font-mono text-xs text-slate-800 whitespace-nowrap">{String(val ?? '—')}</span>;
    if (col.type === 'number') return <span className="font-mono tabular-nums text-slate-800">{Number(val ?? 0).toLocaleString('pt-BR')}</span>;
    if (col.type === 'currency') return <span className="font-mono tabular-nums text-slate-800 whitespace-nowrap">{formatCurrencyBRL(Number(val ?? 0))}</span>;
    if (col.type === 'date') return <span className="font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">{formatDateBR(String(val ?? ''))}</span>;
    if (col.type === 'datetime') return <span className="font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">{formatDateBR(String(val ?? ''), true)}</span>;
    const str = String(val ?? '—');
    return <span className="text-slate-800 line-clamp-2">{str}</span>;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{config.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {config.subtitle}
            <span className="mx-2 text-slate-300">·</span>
            <span className="font-mono tabular-nums text-xs text-slate-500">{items.length} registros</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          {config.customToolbar}
          <button
            type="button"
            onClick={() => exportRowsToCsv(items, `sygma_${config.entity}`)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportRowsToXlsx(items, `sygma_${config.entity}`, config.entity)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            XLSX
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir
          </button>
          {!config.readOnly && (
            <button
              type="button"
              onClick={openCreate}
              className={`inline-flex items-center gap-1.5 rounded-md bg-[#0B2545] px-4 text-xs font-semibold text-white hover:bg-[#133661] whitespace-nowrap shrink-0 cursor-pointer ${fieldMode ? 'py-3 text-sm' : 'py-2'}`}
            >
              <Plus className="h-4 w-4" />
              Novo Registro
            </button>
          )}
        </div>
      </div>

      {/* Barra de pesquisa */}
      <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 no-print">
        <Search className="h-4 w-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={config.searchPlaceholder || 'Pesquisar no banco local...'}
          className={`w-full bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none ${fieldMode ? 'text-base py-1' : 'text-sm'}`}
        />
        {search && (
          <button type="button" onClick={() => setSearch('')} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {/* Tabela principal */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                {config.columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-4 py-3 text-xs font-semibold text-slate-600 whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                  >
                    {col.label}
                  </th>
                ))}
                {(!config.readOnly || config.extraRowAction) && (
                  <th className="px-4 py-3 text-right text-xs font-semibold text-slate-600 whitespace-nowrap no-print">
                    Ações
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={config.columns.length + 1} className="px-4 py-3.5">
                      <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : pagedItems.length === 0 ? (
                <tr>
                  <td colSpan={config.columns.length + 1} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">Nenhum registro encontrado.</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {search ? 'Tente ajustar o termo de pesquisa.' : 'Utilize "Novo Registro" para cadastrar no banco SQLite local.'}
                    </p>
                  </td>
                </tr>
              ) : (
                pagedItems.map((row, idx) => (
                  <tr key={String(row.id ?? row.seq ?? row.sigla ?? idx)} className="hover:bg-slate-50/80 transition-colors">
                    {config.columns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-4 ${fieldMode ? 'py-4' : 'py-2.5'} ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                      >
                        {renderCell(col, row)}
                      </td>
                    ))}
                    {(!config.readOnly || config.extraRowAction) && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1.5">
                          {config.extraRowAction && (
                            <button
                              type="button"
                              onClick={() => config.extraRowAction!.onClick(row)}
                              className="rounded px-2 py-1 text-xs font-medium text-[#1D4E89] hover:bg-blue-50 cursor-pointer"
                            >
                              {config.extraRowAction.label}
                            </button>
                          )}
                          {!config.readOnly && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(row)}
                                title="Editar registro"
                                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(row)}
                                title="Excluir logicamente"
                                className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 no-print">
            <span className="font-mono tabular-nums">
              Página {page} de {totalPages} · {items.length} registros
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
        )}
      </div>

      {/* Modal Criar / Editar */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? `Editar — ${config.title}` : `Novo Registro — ${config.title}`}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {config.fields.map((field) => (
                  <div key={field.key} className={field.colSpan === 2 ? 'sm:col-span-2' : ''}>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      {field.label} {field.required && <span className="text-red-600">*</span>}
                    </label>
                    {field.type === 'textarea' ? (
                      <textarea
                        rows={3}
                        required={field.required}
                        placeholder={field.placeholder}
                        value={String(form[field.key] ?? '')}
                        onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4E89] focus:outline-none"
                      />
                    ) : field.type === 'select' ? (
                      <select
                        required={field.required}
                        value={String(form[field.key] ?? '')}
                        onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#1D4E89] focus:outline-none"
                      >
                        {field.options?.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type}
                        step={field.type === 'number' ? 'any' : undefined}
                        required={field.required}
                        placeholder={field.placeholder}
                        value={String(form[field.key] ?? '')}
                        onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4E89] focus:outline-none"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#133661] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Salvando...' : 'Salvar no Banco Local'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmação de exclusão lógica */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Confirmar exclusão lógica</h3>
            <p className="mt-2 text-sm text-slate-600">
              O registro será marcado como excluído (soft delete) e preservado na trilha de auditoria SHA-256.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                className="rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
              >
                Confirmar Exclusão
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
