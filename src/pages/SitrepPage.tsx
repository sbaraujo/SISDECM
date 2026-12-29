import { useCallback, useEffect, useState } from 'react';
import { FileDown, Plus } from 'lucide-react';
import { apiFetch, formatDateBR } from '../lib/api';
import { generateSitrepPdf, type SitrepRecord } from '../lib/pdfGenerator';

export function SitrepPage({
  municipioNome,
  municipioUf,
}: {
  municipioNome: string;
  municipioUf: string;
}) {
  const [items, setItems] = useState<SitrepRecord[]>([]);
  const [eventos, setEventos] = useState<Array<{ codigo: string; titulo: string }>>([]);
  const [eventoCodigo, setEventoCodigo] = useState('');
  const [tendencia, setTendencia] = useState('ESTAVEL');
  const [situacaoGeral, setSituacaoGeral] = useState('');
  const [prognostico12h, setPrognostico12h] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const [s, e] = await Promise.all([
      apiFetch<{ items: SitrepRecord[] }>('/api/crud/sitreps'),
      apiFetch<{ items: Array<{ codigo: string; titulo: string }> }>('/api/crud/eventos'),
    ]);
    setItems(s.items || []);
    setEventos(e.items || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await apiFetch<{ item: SitrepRecord }>('/api/sitreps/gerar', {
        method: 'POST',
        body: JSON.stringify({
          evento_codigo: eventoCodigo || null,
          tendencia,
          situacao_geral: situacaoGeral || undefined,
          prognostico_12h: prognostico12h || undefined,
        }),
      });
      setSituacaoGeral('');
      setPrognostico12h('');
      await load();
      if (res.item) generateSitrepPdf(res.item, municipioNome, municipioUf);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Relatórios de Situação — SITREP</h1>
        <p className="mt-1 text-sm text-slate-600">
          Geração versionada local (SITREP-001, 002...) com PDF institucional A4, hash SHA-256 e sem sobrescrita de versões finalizadas
        </p>
      </div>

      {/* Formulário de nova versão */}
      <form onSubmit={handleGenerate} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Emitir Nova Versão de SITREP</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Escopo (Evento DCM ou Consolidado)</label>
            <select
              value={eventoCodigo}
              onChange={(e) => setEventoCodigo(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Consolidado Municipal (Todos os eventos)</option>
              {eventos.map((ev) => (
                <option key={ev.codigo} value={ev.codigo}>
                  {ev.codigo} — {ev.titulo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Tendência Operacional</label>
            <select
              value={tendencia}
              onChange={(e) => setTendencia(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="ESTAVEL">Estável</option>
              <option value="AGRAVAMENTO">Em agravamento</option>
              <option value="MELHORA">Em melhora / Recessão</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Síntese da Situação Geral (opcional — puxa descrição do evento se vazio)</label>
            <textarea
              rows={2}
              value={situacaoGeral}
              onChange={(e) => setSituacaoGeral(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Prognóstico e Ações para as próximas 12h</label>
            <input
              type="text"
              value={prognostico12h}
              onChange={(e) => setPrognostico12h(e.target.value)}
              placeholder="Ex: Manter monitoramento fluviométrico e equipes em prontidão."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#133661] disabled:opacity-60 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {creating ? 'Gerando PDF...' : 'Gerar Versão e Baixar PDF'}
          </button>
        </div>
      </form>

      {/* Histórico versionado */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-700">
          Histórico de Versões Finalizadas ({items.length})
        </div>
        <div className="divide-y divide-slate-100">
          {items.map((s) => (
            <div key={s.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  <span className="font-mono text-[#0B2545]">{s.numero_versao}</span> · {s.titulo}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Evento: <span className="font-mono">{s.evento_codigo || 'Consolidado'}</span> · Tendência: {s.tendencia} · Emissão: {formatDateBR(s.created_at, true)}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                  SHA-256: {(s.hash_sha256 || '').slice(0, 40)}...
                </p>
              </div>
              <button
                type="button"
                onClick={() => generateSitrepPdf(s, municipioNome, municipioUf)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-[#0B2545] hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <FileDown className="h-3.5 w-3.5" />
                Baixar PDF A4
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
