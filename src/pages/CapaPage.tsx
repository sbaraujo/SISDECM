import {
  ChevronRight,
  ClipboardCheck,
  FileText,
  HelpCircle,
  Home,
  Map,
  Settings,
  Shield,
  Siren,
  TrendingUp,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';
import { formatDateBR } from '../lib/api';

interface CapaStatus {
  bancoAtivo: boolean;
  municipioNome: string;
  municipioUf: string;
  versaoApp: string;
  ultimoBackup: { arquivo: string; created_at: string } | null;
  alertasAtivos: number;
  eventosCriticos: number;
}

const PILLARS = [
  {
    key: 'gis',
    title: 'Prevenção',
    desc: 'Mapeamento de riscos e monitoramento',
    icon: Shield,
    gradient: 'from-[#0047AB] to-[#002861]',
    border: 'border-[#FCA311]/70',
  },
  {
    key: 'planos_contingencia',
    title: 'Preparação',
    desc: 'Planejamento e recursos',
    icon: ClipboardCheck,
    gradient: 'from-[#15803D] to-[#0D4F26]',
    border: 'border-[#86EFAC]/50',
  },
  {
    key: 'eventos',
    title: 'Resposta',
    desc: 'Operações e atendimento',
    icon: Siren,
    gradient: 'from-[#B91C1C] to-[#7F1D1D]',
    border: 'border-[#FCA5A5]/50',
  },
  {
    key: 'abrigos',
    title: 'Recuperação',
    desc: 'Assistência e reconstrução',
    icon: Home,
    gradient: 'from-[#D97706] to-[#92400E]',
    border: 'border-[#FCD34D]/60',
  },
  {
    key: 'dashboard',
    title: 'Inteligência',
    desc: 'Análises, relatórios e decisões',
    icon: TrendingUp,
    gradient: 'from-[#4338CA] to-[#271F7A]',
    border: 'border-[#C4B5FD]/50',
  },
];

const QUICK_LINKS = [
  { key: 'gis', label: 'Mapa GIS', icon: Map },
  { key: 'equipes', label: 'Equipes', icon: Users },
  { key: 'viaturas', label: 'Viaturas', icon: Truck },
  { key: 'recursos', label: 'Recursos', icon: Wrench },
  { key: 'abrigos', label: 'Abrigos', icon: Home },
  { key: 'sitrep', label: 'Relatórios', icon: FileText },
  { key: 'config', label: 'Configurações', icon: Settings },
  { key: 'config', label: 'Ajuda', icon: HelpCircle },
];

export function CapaPage({
  status,
  online,
  userName,
  onNavigate,
}: {
  status: CapaStatus | null;
  online: boolean;
  userName: string;
  onNavigate: (moduleKey: string) => void;
}) {
  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col overflow-hidden rounded-xl border border-[#FCA311]/60 bg-[#001F4D] shadow-2xl">
      {/* Cabeçalho Institucional Azul Escuro + Amarelo */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#FCA311] bg-gradient-to-r from-[#001B42] via-[#003580] to-[#002255] px-6 py-4 text-white">
        <div className="flex items-center gap-4">
          <img
            src="/assets/aistudio/CivilDefence.svg_4bd82300.webp"
            alt="Logotipo Oficial Defesa Civil"
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-full object-contain shadow-md ring-2 ring-[#FCA311]"
          />
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight leading-none">
              <span className="text-white">SYGMA </span>
              <span className="text-[#FCA311]">DEFESA CIVIL</span>
              <span className="text-white"> AI</span>
            </h1>
            <p className="mt-1 text-xs text-blue-100/90 max-w-md">
              Sistema Integrado de Gestão, Inteligência e Operações de Proteção e Defesa Civil Municipal
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs">
          <div className="border-l border-white/20 pl-4">
            <p className="text-blue-200/80">Município</p>
            <p className="font-bold text-[#FCA311]">
              {status?.municipioNome ?? 'Defesa Civil Municipal'}
            </p>
          </div>
          <div className="border-l border-white/20 pl-4">
            <p className="text-blue-200/80">Modo</p>
            <p className="font-bold text-[#FCA311]">{online ? 'Online' : 'Offline'}</p>
          </div>
          <div className="border-l border-white/20 pl-4">
            <p className="text-blue-200/80">Usuário</p>
            <p className="font-bold text-[#FCA311]">{userName}</p>
          </div>
        </div>
      </div>

      {/* Hero com Imagem de Capa em Anexo + Sobreposição Legível */}
      <div className="relative flex-1 flex flex-col justify-between overflow-hidden">
        <img
          src="/assets/aistudio/Painel_SYGMA_de_Defesa_Civil_Municipal_d9b3a709.png"
          alt="Capa SYGMA Defesa Civil Municipal"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(0, 34, 82, 0.72) 0%, rgba(0, 34, 82, 0.45) 38%, rgba(0, 27, 66, 0.88) 78%, rgba(0, 27, 66, 0.96) 100%)',
          }}
        />

        {/* Título Central */}
        <div className="relative z-10 px-6 pt-10 pb-8 text-center">
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-md text-balance">
            DEFESA CIVIL MUNICIPAL
          </h2>
          <p className="mt-2 text-base sm:text-lg font-semibold tracking-wide text-[#FFD166] drop-shadow">
            Prevenir · Preparar · Responder · Recuperar
          </p>
          <div className="mx-auto mt-3 h-1 w-48 rounded-full bg-[#FCA311]" />
        </div>

        {/* 5 Pilares Principais (Links Interativos Reais) */}
        <div className="relative z-10 px-6 pb-6">
          <div className="mx-auto grid max-w-6xl grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {PILLARS.map((p) => {
              const Icon = p.icon;
              return (
                <button
                  key={p.title}
                  type="button"
                  onClick={() => onNavigate(p.key)}
                  className={`group flex flex-col items-center justify-between rounded-xl border ${p.border} bg-gradient-to-b ${p.gradient} px-4 py-6 text-center text-white shadow-lg transition-transform duration-150 hover:-translate-y-1 cursor-pointer`}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/30">
                    <Icon className="h-8 w-8 text-white" />
                  </div>
                  <div className="mt-4">
                    <p className="text-lg font-bold tracking-tight text-white">{p.title}</p>
                    <p className="mt-1 text-xs leading-snug text-blue-100/90">{p.desc}</p>
                  </div>
                  <span className="mt-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/60 text-white transition-colors group-hover:bg-[#FCA311] group-hover:border-[#FCA311] group-hover:text-[#002255]">
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>
              );
            })}
          </div>

          {/* 8 Atalhos Rápidos Inferiores */}
          <div className="mx-auto mt-5 grid max-w-6xl grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {QUICK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onNavigate(item.key)}
                  className="flex items-center justify-center gap-2 rounded-lg border border-[#FCA311]/40 bg-[#002255]/90 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#FCA311] hover:bg-[#FCA311] hover:text-[#002255] cursor-pointer whitespace-nowrap"
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Rodapé Institucional */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#FCA311]/50 bg-[#00183B] px-6 py-2.5 text-[11px] text-blue-100/90">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            Banco de Dados: <strong className="text-[#FCA311]">{status?.bancoAtivo ? 'Ativo (SQLite)' : 'Iniciando'}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Último Backup:{' '}
            <strong className="font-mono text-white">
              {status?.ultimoBackup ? formatDateBR(status.ultimoBackup.created_at, true) : 'Nenhum ainda'}
            </strong>
          </span>
        </div>
        <div className="text-blue-200/80">SYGMA SMS AI — Artificial Intelligence Systems</div>
        <div className="font-semibold italic text-[#FCA311]">Uma cidade mais segura para todos!</div>
      </div>
    </div>
  );
}
