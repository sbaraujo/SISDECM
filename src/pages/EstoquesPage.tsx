import { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, AlertTriangle, Plus, X } from 'lucide-react';
import { apiFetch, exportRowsToXlsx, formatDateBR } from '../lib/api';

interface EstoqueItem {
  id: string;
  codigo: string;
  categoria: string;
  item: string;
  unidade: string;
  lote?: string;
  validade?: string;
  local_armazenamento?: string;
  saldo_atual: number;
  estoque_minimo: number;
}

export function EstoquesPage({ onDataChanged }: { onDataChanged?: () => void }) {
  const [items, setItems] = useState<EstoqueItem[]>([]);
  const [movs, setMovs] = useState<Array<Record<string, unknown>>>([]);
  const [movModal, setMovModal] = useState<EstoqueItem | null>(null);
  const [tipo, setTipo] = useState('SAIDA');
  const [qtd, setQtd] = useState(1);
  const [destino, setDestino] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [e, m] = await Promise.all([
      apiFetch<{ items: EstoqueItem[] }>('/api/crud/estoques'),
      apiFetch<{ items: Array<Record<string, unknown>> }>('/api/crud/movimentacoes_estoque?limit=25'),
    ]);
    setItems(e.items || []);
    setMovs(m.items || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleMovimentar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movModal) return;
    setErro(null);
    try {
      await apiFetch('/api/estoques/movimentar', {
        method: 'POST',
        body: JSON.stringify({
          estoque_id: movModal.id,
          tipo,
          quantidade: Number(qtd),
          destinatario: destino || null,
          observacoes: obs || null,
        }),
      });
      setMovModal(null);
      setDestino('');
      setObs('');
      setQtd(1);
      await load();
      onDataChanged?.();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro na movimentação.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Estoques e Logística Humanitária</h1>
          <p className="mt-1 text-sm text-slate-600">
            Controle de lotes, validades, mínimos críticos e movimentações transacionais com bloqueio de saldo negativo
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportRowsToXlsx(items as unknown as Array<Record<string, unknown>>, 'sygma_estoques', 'Estoques')}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Exportar XLSX
        </button>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Item / Lote</th>
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3 text-right">Saldo</th>
                <th className="px-4 py-3 text-right">Mínimo</th>
                <th className="px-4 py-3">Validade</th>
                <th className="px-4 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {items.map((it) => {
                const critico = it.saldo_atual <= it.estoque_minimo;
                return (
                  <tr key={it.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{it.codigo}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-medium text-slate-900">
                        {critico && <AlertTriangle className="h-3.5 w-3.5 text-red-700 shrink-0" />}
                        {it.item}
                      </div>
                      <p className="text-xs text-slate-500">Lote: {it.lote || '—'} · {it.local_armazenamento || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{it.categoria}</td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${critico ? 'text-red-700' : 'text-slate-900'}`}>
                      {it.saldo_atual} {it.unidade}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-500">
                      {it.estoque_minimo} {it.unidade}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{formatDateBR(it.validade)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => { setMovModal(it); setErro(null); }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#0B2545] hover:bg-slate-100 cursor-pointer"
                      >
                        <ArrowDownUp className="h-3 w-3" />
                        Movimentar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Últimas movimentações */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-700">
          Histórico de Movimentações Recentes
        </div>
        {movs.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-slate-500">Nenhuma movimentação registrada ainda nesta sessão.</div>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {movs.map((m) => (
              <div key={String(m.id)} className="flex items-center justify-between px-5 py-2.5">
                <div>
                  <span className="font-mono font-semibold text-slate-800">{String(m.tipo)}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span className="text-slate-700">Qtd: {String(m.quantidade)} → Saldo: {String(m.saldo_resultante)}</span>
                  {m.destinatario ? <span className="text-slate-500"> · Destino: {String(m.destinatario)}</span> : null}
                </div>
                <span className="font-mono text-slate-400">{formatDateBR(String(m.data_movimento), true)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal movimentação */}
      {movModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-bold text-slate-900">Movimentar — {movModal.item}</h2>
              <button type="button" onClick={() => setMovModal(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleMovimentar} className="p-5 space-y-3">
              <p className="text-xs text-slate-600">
                Saldo atual: <strong className="font-mono">{movModal.saldo_atual} {movModal.unidade}</strong>
              </p>
              {erro && <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{erro}</div>}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Tipo</label>
                <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="ENTRADA">Entrada / Aquisição</option>
                  <option value="DOACAO">Doação Recebida</option>
                  <option value="SAIDA">Saída / Distribuição</option>
                  <option value="PERDA">Perda / Avaria</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Quantidade</label>
                <input type="number" min={1} required value={qtd} onChange={(e) => setQtd(Number(e.target.value))} className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Destino / Abrigo / Evento</label>
                <input type="text" value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Ex: ABR-02 / DCM-2026-000001" className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Observações</label>
                <input type="text" value={obs} onChange={(e) => setObs(e.target.value)} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setMovModal(null)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" className="inline-flex items-center gap-1 rounded-md bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                  <Plus className="h-3.5 w-3.5" /> Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
