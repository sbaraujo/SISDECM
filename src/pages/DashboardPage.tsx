import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowRight, Database, FileDown, MapPin, Plus, ShieldAlert } from 'lucide-react';
import { apiFetch, formatCurrencyBRL } from '../lib/api';
import { generateDashboardExecutivePdf } from '../lib/pdfGenerator';
import { StatusText } from '../components/StatusText';

interface DiarioRow {
  data: string;
  label: string;
  abertas: number;
  emAtendimento: number;
  concluidas: number;
  eventos: number;
  total: number;
}

interface DashboardData {
  kpis: Record<string, number>;
  danosConsolidados: {
    totalEstimado: number;
    totalConfirmado: number;
    totalGeral: number;
  };
  catalogos: Record<string, number>;
  graficos: {
    ocorrenciasDiarias: DiarioRow[];
    porNatureza: Array<{ name: string; value: number }>;
    porGravidade: Array<{ name: string; value: number }>;
    porBairro: Array<{ name: string; value: number }>;
    porMes: Array<{ mes: string; total: number }>;
    ocupacaoAbrigos: Array<{ nome: string; ocupado: number; capacidade: number }>;
  };
  situacaoCritica: {
    eventosCriticos: Array<Record<string, unknown>>;
    alertasAtivos: Array<Record<string, unknown>>;
    estoquesCriticos: Array<Record<string, unknown>>;
    abrigosProximosLotacao: Array<Record<string, unknown>>;
    viaturasManutencao: Array<Record<string, unknown>>;
  };
}

const GRAV_COLORS: Record<string, string> = {
  CRITICA: '#B91C1C',
  ALTA: '#D97706',
  MODERADA: '#FCA311',
  BAIXA: '#003580',
};

const PERIODO_LABELS: Record<'7' | '15' | '30' | 'todos', string> = {
  '7': 'Últimos 7 dias',
  '15': 'Últimos 15 dias',
  '30': 'Últimos 30 dias',
  todos: 'Histórico Completo',
};

export function DashboardPage({
  onNavigate,
  refreshKey,
  municipioNome = 'Defesa Civil Municipal',
  municipioUf = 'BR',
  userName = 'Administrador',
}: {
  onNavigate: (moduleKey: string) => void;
  refreshKey: number;
  municipioNome?: string;
  municipioUf?: string;
  userName?: string;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [periodo, setPeriodo] = useState<'7' | '15' | '30' | 'todos'>('30');
  const [tipoGraficoDiario, setTipoGraficoDiario] = useState<'barras' | 'area'>('barras');

  useEffect(() => {
    setLoading(true);
    apiFetch<DashboardData>('/api/dashboard')
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const serieDiariaFiltrada = useMemo(() => {
    const raw = data?.graficos.ocorrenciasDiarias ?? [];
    if (periodo === 'todos' || raw.length === 0) return raw;
    const dias = Number(periodo);
    return raw.slice(-dias);
  }, [data, periodo]);

  const handleExportPdf = async () => {
    if (!data || exportingPdf) return;
    setExportingPdf(true);
    try {
      await generateDashboardExecutivePdf({
        municipioNome,
        municipioUf,
        userName,
        periodoLabel: PERIODO_LABELS[periodo],
        kpis: data.kpis,
        danosConsolidados: data.danosConsolidados,
        catalogos: data.catalogos,
        graficos: {
          ...data.graficos,
          ocorrenciasDiarias: serieDiariaFiltrada,
        },
        situacaoCritica: data.situacaoCritica,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-72 animate-pulse rounded bg-[#003580]/15" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg border border-[#003580]/15 bg-white" />
          ))}
        </div>
      </div>
    );
  }

  const k = data.kpis;
  const bancoEmBranco =
    k.totalEventos === 0 && k.ocorrenciasTotal === 0 && k.abrigosTotal === 0;

  const kpiCards = [
    { label: 'Eventos ativos', value: k.eventosAtivos, sub: `${k.totalEventos} total · ${k.eventosEncerrados} encerrados`, action: () => onNavigate('eventos') },
    { label: 'Chamados abertos', value: k.ocorrenciasAbertas ?? 0, sub: `${k.ocorrenciasTotal ?? 0} ocorrências registradas`, action: () => onNavigate('ocorrencias') },
    { label: 'Eventos críticos', value: k.eventosCriticos, sub: `${k.eventosMonitoramento} em monitoramento`, highlight: k.eventosCriticos > 0, action: () => onNavigate('eventos') },
    { label: 'Pessoas afetadas', value: k.pessoasAfetadas, sub: `${k.desalojados} desaloj. · ${k.desabrigados} desabr.`, action: () => onNavigate('eventos') },
    { label: 'Abrigos / Ocupação', value: `${k.ocupacaoMediaAbrigosPct}%`, sub: `${k.pessoasAcolhidas} / ${k.capacidadeTotalAbrigos} vagas`, action: () => onNavigate('abrigos') },
    { label: 'Imóveis atingidos', value: k.imoveisAtingidos, sub: `${k.imoveisInterditados} interdições · ${k.imoveisDestruidos} destr.`, action: () => onNavigate('interdicoes') },
    { label: 'Equipes mobilizadas', value: `${k.equipesMobilizadas}/${k.equipesMobilizadas + k.equipesDisponiveis}`, sub: `${k.equipesDisponiveis} disponíveis para despacho`, action: () => onNavigate('equipes') },
    { label: 'Estoques críticos', value: k.estoquesCriticos, sub: `${k.vistoriasPendentes} vistorias pendentes`, highlight: k.estoquesCriticos > 0, action: () => onNavigate('estoques') },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-xl border border-[#FCA311]/60 bg-gradient-to-r from-[#001F4D] via-[#003580] to-[#002255] px-5 py-4 text-white shadow-md sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Dashboard Executivo e Operacional
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-blue-100/90">
            Indicadores reais lidos diretamente do banco SQLite local
            {bancoEmBranco && (
              <>
                <span className="mx-2 text-[#FCA311]">·</span>
                <span className="font-semibold text-[#FFD166]">
                  Base operacional em branco (pronta para produção)
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FCA311] px-3.5 py-2 text-xs font-bold text-[#002255] shadow-sm hover:bg-[#FFB829] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            {exportingPdf ? 'Gerando PDF...' : 'Exportar Resumo (PDF)'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('gis')}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer whitespace-nowrap"
          >
            <MapPin className="h-3.5 w-3.5 text-[#FFD166]" />
            Abrir Mapa GIS
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sitrep')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#FCA311]/70 bg-[#001B42] px-3.5 py-2 text-xs font-semibold text-[#FFD166] hover:bg-[#002B66] cursor-pointer whitespace-nowrap"
          >
            Emitir SITREP
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={c.action}
            className="text-left rounded-lg border border-[#003580]/20 bg-white/95 p-4 shadow-xs hover:border-[#FCA311] transition-colors cursor-pointer"
          >
            <p className="text-xs font-semibold text-[#003580]/75">{c.label}</p>
            <p className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${c.highlight ? 'text-red-700' : 'text-[#002255]'}`}>
              {typeof c.value === 'number' ? c.value.toLocaleString('pt-BR') : c.value}
            </p>
            <p className="mt-1 text-xs text-slate-600">{c.sub}</p>
          </button>
        ))}
      </div>

      {/* NOVO: Gráfico Interativo de Distribuição Diária de Ocorrências e Chamados Abertos */}
      <div className="rounded-lg border border-[#003580]/20 bg-white/95 p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-base font-bold text-[#002255]">
              Distribuição Diária de Ocorrências e Chamados Abertos
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Acompanhamento interativo por dia de abertura (chamados abertos, em atendimento, concluídos e eventos DCM)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-md bg-[#003580]/10 p-1">
              {([
                ['7', '7 dias'],
                ['15', '15 dias'],
                ['30', '30 dias'],
                ['todos', 'Todos'],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setPeriodo(val)}
                  className={`rounded px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    periodo === val ? 'bg-[#003580] text-[#FCA311]' : 'text-[#003580] hover:bg-white/70'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 rounded-md bg-[#FCA311]/25 p-1">
              {([
                ['barras', 'Barras'],
                ['area', 'Área'],
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setTipoGraficoDiario(val)}
                  className={`rounded px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    tipoGraficoDiario === val ? 'bg-[#003580] text-white' : 'text-[#002255] hover:bg-white/70'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 h-72">
          {serieDiariaFiltrada.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-[#003580]/25 bg-[#FFF9E6] p-6 text-center">
              <p className="text-sm font-bold text-[#002255]">
                Nenhuma ocorrência ou chamado registrado no banco local
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-600">
                O banco operacional está em branco conforme solicitado. Assim que você registrar chamados ou eventos DCM, a distribuição diária aparecerá automaticamente neste gráfico.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('ocorrencias')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#FCA311] px-4 py-2 text-xs font-bold text-[#002255] hover:bg-[#FFB829] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Registrar Primeiro Chamado
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('eventos')}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#003580] px-4 py-2 text-xs font-semibold text-white hover:bg-[#002255] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Registrar Evento DCM
                </button>
              </div>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              {tipoGraficoDiario === 'barras' ? (
                <BarChart data={serieDiariaFiltrada} margin={{ top: 8, right: 16, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#002255' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#002255' }} />
                  <Tooltip
                    formatter={(val, name) => [String(val), String(name)]}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.data ? `Data: ${String(payload[0].payload.data)}` : ''
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="abertas" name="Chamados Abertos" stackId="a" fill="#FCA311" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="emAtendimento" name="Em Atendimento" stackId="a" fill="#0B4A9E" />
                  <Bar dataKey="concluidas" name="Concluídos" stackId="a" fill="#15803D" />
                  <Bar dataKey="eventos" name="Eventos DCM" fill="#002255" radius={[3, 3, 0, 0]} />
                </BarChart>
              ) : (
                <AreaChart data={serieDiariaFiltrada} margin={{ top: 8, right: 16, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#002255' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#002255' }} />
                  <Tooltip
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.data ? `Data: ${String(payload[0].payload.data)}` : ''
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="abertas" name="Chamados Abertos" stroke="#D97706" fill="#FCA311" fillOpacity={0.35} />
                  <Area type="monotone" dataKey="emAtendimento" name="Em Atendimento" stroke="#003580" fill="#003580" fillOpacity={0.22} />
                  <Area type="monotone" dataKey="eventos" name="Eventos DCM" stroke="#B91C1C" fill="#B91C1C" fillOpacity={0.18} />
                </AreaChart>
              )}
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Painel de Situação Crítica + Danos Consolidados */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-[#003580]/20 bg-white/95 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-red-700" />
              <h2 className="text-sm font-bold text-[#002255]">Painel de Situação Crítica</h2>
            </div>
            <span className="font-mono text-xs text-slate-500">
              {data.situacaoCritica.alertasAtivos.length} alertas · {data.situacaoCritica.estoquesCriticos.length} itens abaixo do mínimo
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {data.situacaoCritica.eventosCriticos.map((ev) => (
              <div key={String(ev.id)} className="flex items-start justify-between gap-4 px-5 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{String(ev.titulo)}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <span className="font-mono">{String(ev.codigo)}</span> · {String(ev.bairro)} · COBRADE{' '}
                    <span className="font-mono">{String(ev.cobrade_codigo ?? '—')}</span>
                  </p>
                </div>
                <StatusText value={ev.gravidade} />
              </div>
            ))}
            {data.situacaoCritica.alertasAtivos.slice(0, 3).map((al) => (
              <div key={String(al.id)} className="flex items-start justify-between gap-4 px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">{String(al.tipo)} — {String(al.area)}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{String(al.mensagem)}</p>
                </div>
                <StatusText value={al.severidade} />
              </div>
            ))}
            {data.situacaoCritica.estoquesCriticos.map((es) => (
              <div key={String(es.id)} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                  <p className="text-xs font-medium text-slate-800">
                    Estoque crítico: {String(es.item)} ({String(es.saldo_atual)} / mín. {String(es.estoque_minimo)} {String(es.unidade)})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('estoques')}
                  className="text-xs font-medium text-[#003580] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Movimentar
                </button>
              </div>
            ))}
            {data.situacaoCritica.eventosCriticos.length === 0 &&
              data.situacaoCritica.alertasAtivos.length === 0 &&
              data.situacaoCritica.estoquesCriticos.length === 0 && (
                <div className="px-5 py-10 text-center text-sm text-slate-500">
                  Nenhuma situação crítica ativa registrada no momento.
                </div>
              )}
          </div>
        </div>

        {/* Consolidação Financeira de Danos + Base Nacional Real */}
        <div className="space-y-4">
          <div className="rounded-lg border border-[#003580]/20 bg-white/95 p-5 shadow-xs">
            <h2 className="text-sm font-bold text-[#002255]">Danos e Prejuízos Consolidados</h2>
            <p className="mt-0.5 text-xs text-slate-500">Separação estrita entre estimativas e valores validados</p>
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-600">Validados / Confirmados</span>
                <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                  {formatCurrencyBRL(data.danosConsolidados.totalConfirmado)}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-600">Estimados (em análise)</span>
                <span className="font-mono text-sm font-semibold text-amber-700 tabular-nums">
                  {formatCurrencyBRL(data.danosConsolidados.totalEstimado)}
                </span>
              </div>
              <div className="flex items-baseline justify-between border-t border-slate-200 pt-2.5">
                <span className="text-xs font-semibold text-[#002255]">Total Consolidado</span>
                <span className="font-mono text-base font-bold text-[#002255] tabular-nums">
                  {formatCurrencyBRL(data.danosConsolidados.totalGeral)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#003580]/20 bg-white/95 p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#003580]" />
              <h2 className="text-sm font-bold text-[#002255]">Base Brasileira Carregada</h2>
            </div>
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">Municípios BR (anexo TXT)</span>
                <span className="font-mono font-semibold tabular-nums text-[#002255]">
                  {(data.catalogos.municipios ?? 0).toLocaleString('pt-BR')}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">Unidades Federativas (UFs)</span>
                <span className="font-mono font-semibold tabular-nums text-[#002255]">{data.catalogos.estados ?? 0}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">Catálogo CODAR / COBRADE</span>
                <span className="font-mono font-semibold tabular-nums text-[#002255]">
                  {data.catalogos.codar ?? 0} / {data.catalogos.cobrade ?? 0}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">Classes · Logradouros · Rec. DC</span>
                <span className="font-mono font-semibold tabular-nums text-[#002255]">
                  {data.catalogos.classes_emergencia ?? 0} · {data.catalogos.tipos_logradouro ?? 0} · {data.catalogos.categorias_recursos ?? 0}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('importador')}
              className="mt-3 w-full rounded-md bg-[#FCA311] py-2 text-xs font-bold text-[#002255] hover:bg-[#FFB829] cursor-pointer"
            >
              Importar Planilhas Originais (IBGE / CODAR)
            </button>
          </div>
        </div>
      </div>

      {/* Gráficos complementares */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-[#003580]/20 bg-white/95 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-[#002255]">Ocupação de Abrigos vs. Capacidade Operacional</h3>
          <p className="mt-0.5 text-xs text-slate-500">Pessoas acolhidas por unidade</p>
          <div className="mt-4 h-60">
            {data.graficos.ocupacaoAbrigos.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-200 text-xs text-slate-500">
                Nenhum abrigo cadastrado ainda.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.graficos.ocupacaoAbrigos} margin={{ top: 8, right: 12, left: -12, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="nome" tick={{ fontSize: 11, fill: '#334155' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="ocupado" name="Pessoas acolhidas" fill="#003580" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="capacidade" name="Capacidade operacional" fill="#FCA311" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-[#003580]/20 bg-white/95 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-[#002255]">Eventos por Gravidade</h3>
          <p className="mt-0.5 text-xs text-slate-500">Distribuição operacional registrada no banco local</p>
          <div className="mt-4 h-60">
            {data.graficos.porGravidade.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded border border-dashed border-slate-200 text-xs text-slate-500">
                Nenhum evento registrado ainda.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.graficos.porGravidade} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip />
                  <Bar dataKey="value" name="Eventos" radius={[3, 3, 0, 0]}>
                    {data.graficos.porGravidade.map((entry) => (
                      <Cell key={entry.name} fill={GRAV_COLORS[entry.name] || '#003580'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
