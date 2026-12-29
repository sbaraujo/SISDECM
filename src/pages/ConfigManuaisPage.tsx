import { useEffect, useState } from 'react';
import { CheckCircle2, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function ConfigManuaisPage({
  onDataChanged,
}: {
  onDataChanged?: () => void;
}) {
  const [configs, setConfigs] = useState<Array<{ chave: string; valor: string; descricao: string }>>([]);
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = async () => {
    const [c, u] = await Promise.all([
      apiFetch<{ items: Array<{ chave: string; valor: string; descricao: string }> }>('/api/crud/configuracoes'),
      apiFetch<{ items: Array<Record<string, unknown>> }>('/api/usuarios'),
    ]);
    setConfigs(c.items || []);
    setUsers(u.items || []);
  };

  useEffect(() => {
    void load();
  }, []);

  const updateConfig = async (chave: string, valor: string) => {
    await apiFetch(`/api/crud/configuracoes/${encodeURIComponent(chave)}`, {
      method: 'PUT',
      body: JSON.stringify({ valor }),
    });
    setMsg(`Configuração "${chave}" salva no banco local.`);
    onDataChanged?.();
  };

  const clearDemo = async () => {
    if (!window.confirm('Remover TODOS os registros demonstrativos (is_demo=1)? Os 5.570 municípios reais, 27 UFs e catálogos oficiais serão integralmente preservados.')) return;
    const res = await apiFetch<{ removidos: number }>('/api/admin/limpar-demo', { method: 'POST' });
    setMsg(`${res.removidos} registros demonstrativos removidos. Base real de municípios e catálogos preservada.`);
    onDataChanged?.();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Configurações, Integrações e Manuais</h1>
        <p className="mt-1 text-sm text-slate-600">
          Identidade institucional municipal, perfis RBAC, compatibilidade S2ID/SINPDEC e diretrizes de empacotamento desktop Windows
        </p>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}

      {/* Configurações institucionais */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900">Parâmetros da Instalação Municipal</h2>
        <div className="divide-y divide-slate-100">
          {configs.map((c) => (
            <div key={c.chave} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
              <div>
                <p className="font-mono text-xs font-semibold text-slate-800">{c.chave}</p>
                <p className="text-xs text-slate-500">{c.descricao}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  defaultValue={c.valor}
                  onBlur={(e) => {
                    if (e.target.value !== c.valor) void updateConfig(c.chave, e.target.value);
                  }}
                  className="w-64 rounded border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Limpeza de dados demo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50/70 p-5">
        <div>
          <h2 className="text-sm font-bold text-amber-900">Transição para Produção (Remover Dados Demonstrativos)</h2>
          <p className="mt-0.5 text-xs text-amber-800">
            Exclui apenas eventos, abrigos, equipes e ocorrências marcados como Demonstração (is_demo = 1), mantendo intactos os 5.570 municípios reais, 27 UFs e catálogos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void clearDemo()}
          className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-white px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer shrink-0"
        >
          <Trash2 className="h-3.5 w-3.5" /> Limpar Dados Demo
        </button>
      </div>

      {/* Usuários RBAC */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-700">
          Contas e Perfis RBAC Locais (Senha inicial: Sygma@2026)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500">
                <th className="px-5 py-2.5">Nome</th>
                <th className="px-5 py-2.5">E-mail</th>
                <th className="px-5 py-2.5">Perfil</th>
                <th className="px-5 py-2.5">Órgão</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={String(u.id)}>
                  <td className="px-5 py-2.5 font-medium text-slate-900">{String(u.nome)}</td>
                  <td className="px-5 py-2.5 font-mono text-slate-600">{String(u.email)}</td>
                  <td className="px-5 py-2.5 font-mono font-semibold text-[#0B2545]">{String(u.perfil)}</td>
                  <td className="px-5 py-2.5 text-slate-600">{String(u.orgao ?? '—')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Integrações e Nota Técnica Electron/Windows */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2 text-xs text-slate-700">
          <h2 className="text-sm font-bold text-slate-900">Compatibilidade Institucional e Normativa</h2>
          <p>· <strong>Lei nº 12.608/2012</strong> e <strong>Lei nº 14.750/2023</strong> — Estrutura de prevenção, resposta e recuperação municipal.</p>
          <p>· <strong>SINPDEC / S2ID</strong> — Consolidação local de danos humanos, materiais e prejuízos com separação entre estimativa e validação.</p>
          <p>· <strong>IN nº 36/2020 (COBRADE)</strong> — Catálogo independente do CODAR histórico, com equivalências explícitas.</p>
          <p>· <strong>CENAD / CEMADEN / INMET / ANA / SGB-CPRM</strong> — Estrutura preparada para importação controlada; nenhuma integração automática externa é declarada sem credencial oficial.</p>
          <p>· <strong>LGPD</strong> — Controle de acesso, minimização de dados sensíveis e auditoria SHA-256.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2 text-xs text-slate-700">
          <h2 className="text-sm font-bold text-slate-900">Nota Técnica: Empacotamento Windows / Electron</h2>
          <p>· Nesta execução web, o banco SQLite opera de forma real e persistente via <span className="font-mono">sql.js (WASM)</span> gravando atomicamente em <span className="font-mono">data/database/sygma_defesa_civil.sqlite</span>.</p>
          <p>· A geração do instalador Windows (Electron Builder), a compilação nativa de dependências <span className="font-mono">better-sqlite3 / SQLCipher</span>, o hash <span className="font-mono">Argon2id</span> nativo e os testes físicos em pendrive devem ser executados e validados no ambiente Windows 10/11.</p>
          <p>· Os pacotes <span className="font-mono">.sgodcm</span> exportados aqui já são reais (ZIP com manifesto JSON e hash SHA-256) e podem ser transferidos e verificados entre instalações.</p>
        </div>
      </div>
    </div>
  );
}
