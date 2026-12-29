import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch, exportRowsToCsv, exportRowsToXlsx, formatDateBR } from '../lib/api';
import { StatusText } from '../components/StatusText';

interface Evento {
  id: string;
  codigo: string;
  titulo: string;
  natureza?: string;
  codar_codigo?: string;
  cobrade_codigo?: string;
  classe_emergencia?: string;
  gravidade: string;
  prioridade: string;
  nivel_resposta: string;
  situacao: string;
  bairro?: string;
  endereco?: string;
  latitude?: number;
  longitude?: number;
  pessoas_afetadas?: number;
  desalojados?: number;
  desabrigados?: number;
  evacuados?: number;
  feridos?: number;
  desaparecidos?: number;
  obitos?: number;
  imoveis_atingidos?: number;
  imoveis_interditados?: number;
  imoveis_destruidos?: number;
  descricao?: string;
  solicitante_nome?: string;
  data_inicio?: string;
  is_demo?: number;
}

const EMPTY_FORM: Partial<Evento> & { justificativa?: string } = {
  titulo: '',
  natureza: 'Hidrológica',
  codar_codigo: 'NE.12101',
  cobrade_codigo: '1.2.1.0.0',
  classe_emergencia: 'CL-05',
  gravidade: 'MODERADA',
  prioridade: 'MEDIA',
  nivel_resposta: 'NIVEL_I',
  situacao: 'EM_ATENDIMENTO',
  bairro: '',
  endereco: '',
  latitude: -21.762,
  longitude: -43.349,
  pessoas_afetadas: 0,
  desalojados: 0,
  desabrigados: 0,
  evacuados: 0,
  feridos: 0,
  desaparecidos: 0,
  obitos: 0,
  imoveis_atingidos: 0,
  imoveis_interditados: 0,
  imoveis_destruidos: 0,
  descricao: '',
  solicitante_nome: '',
  justificativa: '',
};

export function EventosPage({
  fieldMode = false,
  onDataChanged,
  openNewTrigger = 0,
}: {
  fieldMode?: boolean;
  onDataChanged?: () => void;
  openNewTrigger?: number;
}) {
  const [items, setItems] = useState<Evento[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [modalOpen, setModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'dados' | 'local' | 'impacto'>('dados');
  const [editing, setEditing] = useState<Evento | null>(null);
  const [form, setForm] = useState<Partial<Evento> & { justificativa?: string }>(EMPTY_FORM);
  const [codarOpts, setCodarOpts] = useState<Array<{ codigo: string; descricao: string }>>([]);
  const [cobradeOpts, setCobradeOpts] = useState<Array<{ codigo: string; descricao: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
      const res = await apiFetch<{ items: Evento[] }>(`/api/crud/eventos${qs}`);
      setItems(res.items || []);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 150);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    Promise.all([
      apiFetch<{ items: Array<{ codigo: string; descricao: string }> }>('/api/crud/codar?limit=300'),
      apiFetch<{ items: Array<{ codigo: string; descricao: string }> }>('/api/crud/cobrade?limit=300'),
    ]).then(([c1, c2]) => {
      setCodarOpts(c1.items || []);
      setCobradeOpts(c2.items || []);
    });
  }, []);

  useEffect(() => {
    if (openNewTrigger > 0) {
      setEditing(null);
      setForm(EMPTY_FORM);
      setActiveTab('dados');
      setModalOpen(true);
    }
  }, [openNewTrigger]);

  const filtered = items.filter((e) => statusFilter === 'TODOS' || e.situacao === statusFilter);

  const openEdit = (ev: Evento) => {
    setEditing(ev);
    setForm({ ...ev, justificativa: '' });
    setActiveTab('dados');
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiFetch(`/api/crud/eventos/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/crud/eventos', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setModalOpen(false);
      await load();
      onDataChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar evento.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ev: Evento) => {
    if (!window.confirm(`Deseja excluir logicamente o evento ${ev.codigo}?`)) return;
    await apiFetch(`/api/crud/eventos/${ev.id}`, { method: 'DELETE' });
    await load();
    onDataChanged?.();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Eventos e Desastres (DCM)</h1>
          <p className="mt-1 text-sm text-slate-600">
            Índice único automático <span className="font-mono text-xs">DCM-AAAA-000001</span> · Separação estrita entre CODAR, COBRADE, gravidade e nível de resposta
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => exportRowsToCsv(filtered as unknown as Array<Record<string, unknown>>, 'sygma_eventos')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => exportRowsToXlsx(filtered as unknown as Array<Record<string, unknown>>, 'sygma_eventos', 'Eventos')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> XLSX
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setForm(EMPTY_FORM);
              setActiveTab('dados');
              setError(null);
              setModalOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 rounded-md bg-[#0B2545] px-4 text-xs font-semibold text-white hover:bg-[#133661] cursor-pointer ${fieldMode ? 'py-3 text-sm' : 'py-2'}`}
          >
            <Plus className="h-4 w-4" /> Registrar Evento DCM
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center no-print">
        <div className="flex flex-1 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar por código DCM, título, bairro, COBRADE ou CODAR..."
            className="w-full bg-transparent text-sm focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {[
            ['TODOS', 'Todos'],
            ['EM_ATENDIMENTO', 'Atendimento'],
            ['EM_MONITORAMENTO', 'Monitoramento'],
            ['ENCERRADO', 'Encerrados'],
          ].map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === val ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabela */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Código DCM</th>
                <th className="px-4 py-3">Evento / Bairro</th>
                <th className="px-4 py-3">CODAR / COBRADE</th>
                <th className="px-4 py-3">Gravidade</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3 text-right">Afetados</th>
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3 text-right no-print">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">Carregando eventos...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">Nenhum evento encontrado.</td></tr>
              ) : (
                filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0B2545] whitespace-nowrap">
                      {ev.codigo}
                      {ev.is_demo === 1 && <span className="ml-1.5 text-[10px] font-normal text-amber-700">(Demo)</span>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{ev.titulo}</p>
                      <p className="text-xs text-slate-500">{ev.bairro || '—'} · {ev.natureza || '—'}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      <div>{ev.codar_codigo || '—'}</div>
                      <div className="text-slate-500">{ev.cobrade_codigo || '—'}</div>
                    </td>
                    <td className="px-4 py-3"><StatusText value={ev.gravidade} /></td>
                    <td className="px-4 py-3"><StatusText value={ev.situacao} /></td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                      {Number(ev.pessoas_afetadas ?? 0).toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatDateBR(ev.data_inicio)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap no-print">
                      <button type="button" onClick={() => openEdit(ev)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer" title="Editar">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => void handleDelete(ev)} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer" title="Excluir">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal com abas */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editing ? `Editar Evento — ${editing.codigo}` : 'Registrar Novo Evento (DCM Automático)'}
                </h2>
                <p className="text-xs text-slate-500">Alimentará automaticamente Painel, Mapa GIS, Diário e SITREP</p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-1 border-b border-slate-200 bg-slate-50 px-5 pt-2">
              {[
                ['dados', 'Dados & Classificação'],
                ['local', 'Georreferenciamento'],
                ['impacto', 'Impacto Humano e Material'],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setActiveTab(k as 'dados' | 'local' | 'impacto')}
                  className={`border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer ${
                    activeTab === k ? 'border-[#0B2545] text-[#0B2545]' : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {error && <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>}

              {activeTab === 'dados' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Título Descritivo do Evento *</label>
                    <input
                      required
                      type="text"
                      value={form.titulo ?? ''}
                      onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Natureza</label>
                    <select
                      value={form.natureza ?? 'Hidrológica'}
                      onChange={(e) => setForm({ ...form, natureza: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="Hidrológica">Hidrológica</option>
                      <option value="Geológica">Geológica</option>
                      <option value="Meteorológica">Meteorológica</option>
                      <option value="Climatológica">Climatológica</option>
                      <option value="Incêndio Florestal">Incêndio Florestal</option>
                      <option value="Tecnológica">Tecnológica</option>
                      <option value="Biológica">Biológica</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Situação Administrativa</label>
                    <select
                      value={form.situacao ?? 'EM_ATENDIMENTO'}
                      onChange={(e) => setForm({ ...form, situacao: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="EM_ATENDIMENTO">Em atendimento</option>
                      <option value="EM_MONITORAMENTO">Em monitoramento</option>
                      <option value="ENCERRADO">Encerrado</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Classificação CODAR (Histórico)</label>
                    <select
                      value={form.codar_codigo ?? ''}
                      onChange={(e) => setForm({ ...form, codar_codigo: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                    >
                      <option value="">Selecionar CODAR...</option>
                      {codarOpts.map((c) => (
                        <option key={c.codigo} value={c.codigo}>{c.codigo} — {c.descricao}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Classificação COBRADE (IN 36/2020)</label>
                    <select
                      value={form.cobrade_codigo ?? ''}
                      onChange={(e) => setForm({ ...form, cobrade_codigo: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                    >
                      <option value="">Selecionar COBRADE...</option>
                      {cobradeOpts.map((c) => (
                        <option key={c.codigo} value={c.codigo}>{c.codigo} — {c.descricao}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Gravidade</label>
                    <select
                      value={form.gravidade ?? 'MODERADA'}
                      onChange={(e) => setForm({ ...form, gravidade: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="BAIXA">Baixa</option>
                      <option value="MODERADA">Moderada</option>
                      <option value="ALTA">Alta</option>
                      <option value="CRITICA">Crítica</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Nível Operacional de Resposta</label>
                    <select
                      value={form.nivel_resposta ?? 'NIVEL_I'}
                      onChange={(e) => setForm({ ...form, nivel_resposta: e.target.value })}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="NIVEL_I">Nível I — Local</option>
                      <option value="NIVEL_II">Nível II — Apoio Complementar</option>
                      <option value="NIVEL_III">Nível III — Grande Porte</option>
                      <option value="NIVEL_IV">Nível IV — Calamidade / S2ID</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Descrição Técnica</label>
                    <textarea
                      rows={3}
                      value={form.descricao ?? ''}
                      onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  {editing && (
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Justificativa da Alteração (para Auditoria e Diário)</label>
                      <input
                        type="text"
                        value={form.justificativa ?? ''}
                        onChange={(e) => setForm({ ...form, justificativa: e.target.value })}
                        placeholder="Ex: Reclassificação após vistoria geotécnica"
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'local' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Bairro / Localidade</label>
                    <input type="text" value={form.bairro ?? ''} onChange={(e) => setForm({ ...form, bairro: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Solicitante / Origem</label>
                    <input type="text" value={form.solicitante_nome ?? ''} onChange={(e) => setForm({ ...form, solicitante_nome: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Endereço / Referência</label>
                    <input type="text" value={form.endereco ?? ''} onChange={(e) => setForm({ ...form, endereco: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Latitude (WGS84 / SIRGAS 2000)</label>
                    <input type="number" step="any" value={form.latitude ?? ''} onChange={(e) => setForm({ ...form, latitude: Number(e.target.value) })} className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Longitude (WGS84 / SIRGAS 2000)</label>
                    <input type="number" step="any" value={form.longitude ?? ''} onChange={(e) => setForm({ ...form, longitude: Number(e.target.value) })} className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
                  </div>
                </div>
              )}

              {activeTab === 'impacto' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {[
                    ['pessoas_afetadas', 'Pessoas afetadas'],
                    ['desalojados', 'Desalojados'],
                    ['desabrigados', 'Desabrigados'],
                    ['evacuados', 'Evacuados'],
                    ['feridos', 'Feridos'],
                    ['desaparecidos', 'Desaparecidos'],
                    ['obitos', 'Óbitos'],
                    ['imoveis_atingidos', 'Imóveis atingidos'],
                    ['imoveis_interditados', 'Imóveis interditados'],
                    ['imoveis_destruidos', 'Imóveis destruídos'],
                  ].map(([key, label]) => (
                    <div key={key}>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">{label}</label>
                      <input
                        type="number"
                        min={0}
                        value={Number((form as Record<string, unknown>)[key] ?? 0)}
                        onChange={(e) => setForm({ ...form, [key]: Math.max(0, Number(e.target.value)) })}
                        className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" disabled={saving} className="rounded-md bg-[#0B2545] px-5 py-2 text-xs font-semibold text-white hover:bg-[#133661] disabled:opacity-60 cursor-pointer">
                  {saving ? 'Salvando...' : editing ? 'Salvar Alterações' : 'Gerar DCM e Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
