import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  BookOpen,
  Building2,
  ClipboardCheck,
  CloudRain,
  Compass,
  DollarSign,
  FileText,
  FolderOpen,
  HardDrive,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Map,
  MapPin,
  Menu,
  Package,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldBan,
  Sparkles,
  Truck,
  Upload,
  Usb,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch, setToken } from './lib/api';
import { generateVistoriaPdf } from './lib/pdfGenerator';
import { CRUD_MODULES } from './data/crudConfigs';
import { UniversalCrudPage } from './components/UniversalCrudPage';
import { CommandSearchModal } from './components/CommandSearchModal';
import { LoginModal, type SessionUser } from './components/LoginModal';
import { CapaPage } from './pages/CapaPage';
import { DashboardPage } from './pages/DashboardPage';
import { EventosPage } from './pages/EventosPage';
import { GisMapPage } from './pages/GisMapPage';
import { SitrepPage } from './pages/SitrepPage';
import { EstoquesPage } from './pages/EstoquesPage';
import { MunicipiosPage } from './pages/MunicipiosPage';
import { CatalogosImporterPage } from './pages/CatalogosImporterPage';
import { UsbBackupPage } from './pages/UsbBackupPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { ConfigManuaisPage } from './pages/ConfigManuaisPage';

interface SystemStatus {
  bancoAtivo: boolean;
  municipioNome: string;
  municipioUf: string;
  versaoApp: string;
  ultimoBackup: { arquivo: string; created_at: string } | null;
  ultimaSincronizacao: { nome_arquivo: string; created_at: string } | null;
  alertasAtivos: number;
  eventosCriticos: number;
  aiDisponivel: boolean;
}

interface NavItem {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Comando',
    items: [
      { key: 'capa', label: 'Capa / Início', icon: Shield },
      { key: 'dashboard', label: 'Dashboard Executivo', icon: LayoutDashboard },
      { key: 'gis', label: 'Centro de Operações / GIS', icon: Map },
      { key: 'diario_operacional', label: 'Diário Operacional', icon: Activity },
    ],
  },
  {
    title: 'Eventos & Campo',
    items: [
      { key: 'eventos', label: 'Eventos e Desastres', icon: AlertTriangle },
      { key: 'ocorrencias', label: 'Ocorrências e Chamados', icon: Compass },
      { key: 'vistorias', label: 'Vistorias e Inspeções', icon: ClipboardCheck },
      { key: 'interdicoes', label: 'Interdições', icon: ShieldBan },
      { key: 'evacuacoes', label: 'Evacuações', icon: Shield },
      { key: 'danos_prejuizos', label: 'Danos e Prejuízos', icon: DollarSign },
    ],
  },
  {
    title: 'Território',
    items: [
      { key: 'municipios', label: 'Municípios BR (5.570)', icon: MapPin },
      { key: 'instalacoes', label: 'Instalações Críticas', icon: Building2 },
      { key: 'monitoramento_hidromet', label: 'Monitoramento Hidro/Met', icon: CloudRain },
      { key: 'alertas', label: 'Alertas e Avisos', icon: AlertTriangle },
    ],
  },
  {
    title: 'Recursos & Abrigos',
    items: [
      { key: 'equipes', label: 'Equipes Operacionais', icon: Users },
      { key: 'agentes', label: 'Agentes e Voluntários', icon: Users },
      { key: 'viaturas', label: 'Viaturas e Frota', icon: Truck },
      { key: 'recursos', label: 'Recursos e Equipamentos', icon: Wrench },
      { key: 'estoques', label: 'Estoques e Logística', icon: Package },
      { key: 'abrigos', label: 'Abrigos e Acolhimento', icon: Home },
    ],
  },
  {
    title: 'Inteligência & Relatórios',
    items: [
      { key: 'sitrep', label: 'Relatórios SITREP (PDF)', icon: FileText },
      { key: 'planos_contingencia', label: 'Planos de Contingência', icon: BookOpen },
      { key: 'simulados', label: 'Simulados e Treinamentos', icon: ClipboardCheck },
      { key: 'ia', label: 'Inteligência Artificial', icon: Sparkles },
      { key: 'documentos', label: 'Gestão Documental', icon: FolderOpen },
      { key: 'financeiro_contratos', label: 'Financeiro e Contratos', icon: DollarSign },
    ],
  },
  {
    title: 'Sistema & Dados',
    items: [
      { key: 'catalogos', label: 'CODAR / COBRADE / Catálogos', icon: Archive },
      { key: 'importador', label: 'Importador de Planilhas', icon: Upload },
      { key: 'usb', label: 'Portabilidade USB', icon: Usb },
      { key: 'backup', label: 'Backup e Restauração', icon: HardDrive },
      { key: 'auditoria', label: 'Auditoria SHA-256', icon: Lock },
      { key: 'config', label: 'Configurações & Manuais', icon: Settings },
    ],
  },
];

export default function App() {
  const [activeModule, setActiveModule] = useState('capa');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [fieldMode, setFieldMode] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [newEventTrigger, setNewEventTrigger] = useState(0);

  const loadStatus = useCallback(async () => {
    try {
      const s = await apiFetch<SystemStatus>('/api/status');
      setStatus(s);
    } catch {
      // ignore if restarting
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    apiFetch<{ usuario: SessionUser | null }>('/api/auth/me')
      .then((r) => setUser(r.usuario))
      .catch(() => {});

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('keydown', onKey);
    };
  }, [loadStatus, refreshKey]);

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  const navigate = (key: string) => {
    setActiveModule(key);
    setSidebarOpen(false);
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setToken(null);
    setUser(null);
  };

  const activeNavLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.key === activeModule)?.label || 'SYGMA DEFESA CIVIL AI';

  const renderModule = () => {
    if (activeModule === 'capa') {
      return (
        <CapaPage
          status={status}
          online={online}
          userName={user ? user.nome : 'Administrador'}
          onNavigate={navigate}
        />
      );
    }
    if (activeModule === 'dashboard') {
      return (
        <DashboardPage
          onNavigate={navigate}
          refreshKey={refreshKey}
          municipioNome={status?.municipioNome ?? 'Defesa Civil Municipal'}
          municipioUf={status?.municipioUf ?? 'BR'}
          userName={user ? user.nome : 'Administrador'}
        />
      );
    }
    if (activeModule === 'eventos') {
      return <EventosPage fieldMode={fieldMode} onDataChanged={bumpRefresh} openNewTrigger={newEventTrigger} />;
    }
    if (activeModule === 'gis') {
      return <GisMapPage />;
    }
    if (activeModule === 'sitrep') {
      return (
        <SitrepPage
          municipioNome={status?.municipioNome ?? 'Defesa Civil Municipal'}
          municipioUf={status?.municipioUf ?? 'BR'}
        />
      );
    }
    if (activeModule === 'estoques') {
      return <EstoquesPage onDataChanged={bumpRefresh} />;
    }
    if (activeModule === 'municipios') {
      return <MunicipiosPage onOpenImporter={() => navigate('importador')} />;
    }
    if (activeModule === 'catalogos') {
      return <CatalogosImporterPage initialMode="catalogos" />;
    }
    if (activeModule === 'importador') {
      return <CatalogosImporterPage initialMode="importador" />;
    }
    if (activeModule === 'usb') {
      return <UsbBackupPage initialTab="usb" onDataChanged={bumpRefresh} />;
    }
    if (activeModule === 'backup') {
      return <UsbBackupPage initialTab="backup" onDataChanged={bumpRefresh} />;
    }
    if (activeModule === 'ia') {
      return <AiAssistantPage />;
    }
    if (activeModule === 'config') {
      return <ConfigManuaisPage onDataChanged={bumpRefresh} />;
    }

    const crudConfig = CRUD_MODULES[activeModule];
    if (crudConfig) {
      const enhancedConfig =
        activeModule === 'vistorias'
          ? {
              ...crudConfig,
              extraRowAction: {
                label: 'PDF Laudo',
                onClick: (row: Record<string, unknown>) =>
                  generateVistoriaPdf(row, status?.municipioNome ?? 'COMPDEC'),
              },
            }
          : crudConfig;
      return <UniversalCrudPage config={enhancedConfig} fieldMode={fieldMode} onDataChanged={bumpRefresh} />;
    }

    return <DashboardPage onNavigate={navigate} refreshKey={refreshKey} />;
  };

  return (
    <div className="flex h-screen overflow-hidden dc-workspace-bg">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#001533]/65 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar Institucional Azul Escuro & Amarelo Defesa Civil */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[#FCA311]/40 bg-[#002255] text-white shadow-xl transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 border-b border-[#FCA311]/35 bg-[#001A40] px-4 py-4">
          <button
            type="button"
            onClick={() => navigate('capa')}
            className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-[#FCA311] cursor-pointer"
            title="Ir para a Capa"
          >
            <img
              src="/assets/aistudio/CivilDefence.svg_4bd82300.webp"
              alt="Logotipo Oficial Defesa Civil"
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-full object-contain ring-2 ring-[#FCA311]"
            />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold tracking-tight text-white">
              SYGMA <span className="text-[#FCA311]">DEFESA CIVIL</span>
            </p>
            <p className="truncate text-[11px] text-blue-100/80">
              {status?.municipioNome ?? 'Defesa Civil Municipal'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="ml-auto text-white/75 hover:text-[#FCA311] lg:hidden cursor-pointer"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="mb-1 px-2 text-[11px] font-semibold tracking-wide text-[#FFD166]/80">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => navigate(item.key)}
                      className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FCA311] font-bold text-[#002255] shadow-sm'
                          : 'text-blue-100/90 hover:bg-[#003580] hover:text-white'
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#002255]' : 'text-[#FFD166]/90'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sessão & Info Local */}
        <div className="border-t border-[#FCA311]/35 bg-[#001A40] px-4 py-3 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">{user ? user.nome : 'Operador Local'}</p>
              <p className="truncate text-[11px] text-blue-200/80">
                {user ? user.perfil : 'Acesso Offline'} · v{status?.versaoApp ?? '1.0.0'}
              </p>
            </div>
            {user ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                title="Encerrar sessão"
                className="rounded p-1.5 text-[#FFD166] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="rounded border border-[#FCA311]/70 px-2 py-1 text-[11px] font-semibold text-[#FCA311] hover:bg-[#FCA311] hover:text-[#002255] transition-colors cursor-pointer shrink-0"
              >
                Entrar
              </button>
            )}
          </div>
          <label className="flex items-center justify-between text-[11px] text-blue-100/85 cursor-pointer">
            <span>Modo de Campo (tablet)</span>
            <input
              type="checkbox"
              checked={fieldMode}
              onChange={(e) => setFieldMode(e.target.checked)}
              className="accent-[#FCA311]"
            />
          </label>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top Bar limpa — exibida nos módulos operacionais (na Capa há cabeçalho institucional próprio) */}
        {activeModule !== 'capa' && (
          <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b-2 border-[#FCA311] bg-[#002B66] px-4 text-white shadow-sm lg:px-6 no-print">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded p-1.5 text-[#FFD166] hover:bg-white/10 lg:hidden cursor-pointer"
                aria-label="Abrir menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="truncate text-sm font-bold tracking-tight text-white whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-3 text-xs text-blue-100/85 whitespace-nowrap">
              <span>{status?.bancoAtivo ? 'Banco local ativo' : 'Conectando...'}</span>
              <span aria-hidden="true">·</span>
              <span>{online ? 'Rede online' : 'Modo offline'}</span>
              {status && status.eventosCriticos > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-red-300">{status.eventosCriticos} crítico(s)</span>
                </>
              )}
              {status && status.alertasAtivos > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#FFD166]">{status.alertasAtivos} alerta(s)</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-[#003580] px-2.5 py-1.5 text-xs text-white hover:border-[#FCA311] hover:bg-[#004099] cursor-pointer whitespace-nowrap"
                title="Pesquisa global (Ctrl+K)"
              >
                <Search className="h-3.5 w-3.5 text-[#FFD166]" />
                <span className="hidden sm:inline">Buscar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveModule('eventos');
                  setNewEventTrigger((t) => t + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#FCA311] px-3 py-1.5 text-xs font-bold text-[#002255] hover:bg-[#FFB733] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Novo Evento
              </button>
            </div>
          </header>
        )}

        {/* Viewport principal */}
        <main className={`flex-1 overflow-y-auto ${activeModule === 'capa' ? 'relative p-2 sm:p-4' : 'p-4 lg:p-6'}`}>
          {activeModule === 'capa' && (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="fixed left-4 top-4 z-30 inline-flex items-center justify-center rounded-md border border-[#FCA311] bg-[#002255]/95 p-2 text-[#FCA311] shadow-lg lg:hidden cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
          <div className={activeModule === 'capa' ? 'mx-auto max-w-[1600px]' : 'mx-auto max-w-[1440px]'}>
            {renderModule()}
          </div>
        </main>
      </div>

      <CommandSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={navigate} />
      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} onSuccess={(u) => setUser(u)} />
    </div>
  );
}
