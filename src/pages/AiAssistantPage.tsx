import { useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface AiResponse {
  disponivel: boolean;
  modo: string;
  resposta?: string;
  modelo?: string;
  erro?: string;
  limitacoes: string[];
}

const PRESETS = [
  { task: 'Resumo Operacional', prompt: 'Elabore um resumo executivo da situação atual com base nos eventos ativos, abrigos, equipes e alertas registrados no banco local.' },
  { task: 'Minuta de SITREP', prompt: 'Redija uma minuta técnica de SITREP para o evento crítico mais recente, separando danos confirmados, ações em curso e recomendações para as próximas 12h.' },
  { task: 'Inteligência Logística', prompt: 'Analise os itens de estoque abaixo do mínimo e a ocupação dos abrigos. Aponte lacunas prioritárias e critérios objetivos de reposição.' },
  { task: 'Análise de Cenário', prompt: 'Simule qualitativamente o impacto operacional de novas chuvas intensas (>80 mm/24h) considerando os abrigos e equipes atualmente mobilizados.' },
];

export function AiAssistantPage() {
  const [prompt, setPrompt] = useState(PRESETS[0].prompt);
  const [taskType, setTaskType] = useState(PRESETS[0].task);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch<AiResponse>('/api/ai/assist', {
        method: 'POST',
        body: JSON.stringify({ prompt: prompt.trim(), taskType }),
      });
      setResult(res);
    } catch (err) {
      setResult({
        disponivel: false,
        modo: 'indisponivel',
        erro: err instanceof Error ? err.message : 'Erro ao consultar o assistente.',
        limitacoes: ['Os módulos locais permanecem 100% operacionais offline.'],
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Inteligência Artificial Assistiva</h1>
        <p className="mt-1 text-sm text-slate-600">
          Camada opcional de apoio à decisão baseada nos dados reais do banco SQLite local · Nunca declara emergências nem substitui autoridades
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.task}
            type="button"
            onClick={() => { setTaskType(p.task); setPrompt(p.prompt); }}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
              taskType === p.task
                ? 'border-[#0B2545] bg-[#0B2545] text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {p.task}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <label className="block text-xs font-semibold text-slate-700">
          Consulta Operacional ({taskType})
        </label>
        <textarea
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Descreva o resumo, minuta ou análise desejada com base nos registros locais..."
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4E89] focus:outline-none"
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Envia apenas o snapshot operacional anonimizado do banco local para apoio analítico.
          </p>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#133661] disabled:opacity-60 cursor-pointer shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            {loading ? 'Analisando...' : 'Consultar IA'}
          </button>
        </div>
      </form>

      {result && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-[#1D4E89]" />
              {result.disponivel ? `Análise Assistiva (${result.modelo})` : 'Serviço de IA Indisponível'}
            </div>
            <span className="font-mono text-xs text-slate-500">{result.modo}</span>
          </div>
          {result.erro ? (
            <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{result.erro}</div>
          ) : (
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{result.resposta}</div>
          )}
          <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 space-y-1">
            <p className="font-semibold text-slate-700">Salvaguardas e Limitações:</p>
            {result.limitacoes.map((l, i) => (
              <p key={i}>· {l}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
