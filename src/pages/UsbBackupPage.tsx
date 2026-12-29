import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, HardDrive, RotateCcw, ShieldCheck, Upload, Usb } from 'lucide-react';
import { apiFetch, formatBytes, formatDateBR } from '../lib/api';

interface BackupRow {
  id: string;
  arquivo: string;
  motivo: string;
  tamanho_bytes: number;
  sha256_hash: string;
  created_at: string;
}

interface SyncRow {
  id: string;
  nome_arquivo: string;
  direcao: string;
  tipo_exportacao: string;
  municipio_origem: string;
  total_registros: number;
  conflitos_detectados: number;
  hash_sha256: string;
  created_at: string;
}

interface PreviewData {
  manifest: {
    pacote_id: string;
    municipio_origem: string;
    instalacao_origem: string;
    tipo_exportacao: string;
    total_registros: number;
    criado_em: string;
    hash_dados_sha256: string;
  };
  integridadeOk: boolean;
  jaImportado: boolean;
  resumo: { novos: number; identicos: number; conflitos: number };
  conflitos: Array<{
    tabela: string;
    id: string;
    identificador: string;
    local_version: number;
    recebido_version: number;
  }>;
}

export function UsbBackupPage({
  initialTab = 'usb',
  onDataChanged,
}: {
  initialTab?: 'usb' | 'backup';
  onDataChanged?: () => void;
}) {
  const [tab, setTab] = useState<'usb' | 'backup'>(initialTab);
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [syncs, setSyncs] = useState<SyncRow[]>([]);
  const [exportType, setExportType] = useState('COMPLETA');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Import state
  const [importFileB64, setImportFileB64] = useState<string | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [strategy, setStrategy] = useState<'MANTER_LOCAL' | 'ACEITAR_RECEBIDO'>('MANTER_LOCAL');
  const [auditResult, setAuditResult] = useState<{ integra: boolean; total: number } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const load = useCallback(async () => {
    const [b, s] = await Promise.all([
      apiFetch<{ items: BackupRow[] }>('/api/crud/backups'),
      apiFetch<{ items: SyncRow[] }>('/api/crud/pacotes_sincronizacao'),
    ]);
    setBackups(b.items || []);
    setSyncs(s.items || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExportUsb = async () => {
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch('/api/usb/exportar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipoExportacao: exportType }),
      });
      if (!res.ok) throw new Error('Falha ao gerar pacote .sgodcm');
      const filename = res.headers.get('X-Sgodcm-Filename') || 'sygma_pacote.sgodcm';
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setMsg(`Pacote portátil ${filename} gerado com manifesto JSON e verificação SHA-256.`);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Erro ao exportar pacote.');
    }
  };

  const handleSelectPackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    setMsg(null);
    setPreview(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
      const base64 = btoa(binary);
      setImportFileB64(base64);
      setImportFileName(file.name);
      const res = await apiFetch<PreviewData>('/api/usb/preview', {
        method: 'POST',
        body: JSON.stringify({ base64 }),
      });
      setPreview(res);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Pacote .sgodcm inválido.');
    }
  };

  const handleConfirmImport = async () => {
    if (!importFileB64) return;
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ mensagem: string }>('/api/usb/importar', {
        method: 'POST',
        body: JSON.stringify({
          base64: importFileB64,
          filename: importFileName,
          estrategiaConflito: strategy,
        }),
      });
      setMsg(res.mensagem);
      setPreview(null);
      setImportFileB64(null);
      await load();
      onDataChanged?.();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Erro ao importar pacote.');
    }
  };

  const handleCreateBackup = async () => {
    setErr(null);
    setMsg(null);
    try {
      const b = await apiFetch<{ arquivo: string; sha256Hash: string }>('/api/backups/criar', {
        method: 'POST',
        body: JSON.stringify({ motivo: 'manual' }),
      });
      setMsg(`Backup consistente criado: ${b.arquivo} (SHA-256: ${b.sha256Hash.slice(0, 16)}...)`);
      await load();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Erro ao criar backup.');
    }
  };

  const handleRestore = async (id: string, arquivo: string) => {
    if (!window.confirm(`Restaurar o backup ${arquivo}? Um backup automático de segurança do estado atual será criado antes.`)) return;
    setErr(null);
    setMsg(null);
    try {
      const r = await apiFetch<{ preBackup: string }>('/api/backups/restaurar', {
        method: 'POST',
        body: JSON.stringify({ id }),
      });
      setMsg(`Banco SQLite restaurado com sucesso! Cópia de segurança prévia: ${r.preBackup}`);
      await load();
      onDataChanged?.();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Erro na restauração.');
    }
  };

  const handleVerifyAudit = async () => {
    const res = await apiFetch<{ integra: boolean; total: number }>('/api/auditoria/verificar');
    setAuditResult(res);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Portabilidade USB (.sgodcm) e Backup SQLite</h1>
          <p className="mt-1 text-sm text-slate-600">
            Transporte seguro por pendrive com manifesto SHA-256, detecção de conflitos e backups consistentes do banco local
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setTab('usb')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${tab === 'usb' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
          >
            <Usb className="h-3.5 w-3.5" /> Portabilidade USB
          </button>
          <button
            type="button"
            onClick={() => setTab('backup')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer ${tab === 'backup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
          >
            <HardDrive className="h-3.5 w-3.5" /> Backup e Auditoria
          </button>
        </div>
      </div>

      {msg && <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"><CheckCircle2 className="h-4 w-4 shrink-0" />{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">{err}</div>}

      {tab === 'usb' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Exportar */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Exportar Pacote .sgodcm para Pendrive</h2>
              <p className="text-xs text-slate-600">
                Empacota os registros selecionados com manifesto JSON, UUIDs originais e assinatura de integridade SHA-256.
              </p>
              <select
                value={exportType}
                onChange={(e) => setExportType(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="COMPLETA">Exportação Completa (todos os módulos operacionais)</option>
                <option value="APENAS_CADASTROS">Apenas Cadastros (equipes, viaturas, abrigos, GIS)</option>
              </select>
              <button
                type="button"
                onClick={() => void handleExportUsb()}
                className="inline-flex items-center gap-2 rounded-md bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#133661] cursor-pointer"
              >
                <Download className="h-4 w-4" /> Gerar e Baixar Pacote .sgodcm
              </button>
            </div>

            {/* Importar */}
            <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Importar Pacote .sgodcm</h2>
              <p className="text-xs text-slate-600">
                Valida integridade SHA-256, evita duplicidades (idempotência) e detecta conflitos antes de gravar no SQLite.
              </p>
              <label className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-[#1D4E89] bg-blue-50/50 px-4 py-3 text-xs font-semibold text-[#0B2545] hover:bg-blue-50 cursor-pointer">
                <Upload className="h-4 w-4" /> Selecionar arquivo .sgodcm
                <input type="file" accept=".sgodcm,.zip" onChange={handleSelectPackage} className="hidden" />
              </label>

              {preview && (
                <div className="space-y-3 border-t border-slate-200 pt-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>Origem: <strong>{preview.manifest.municipio_origem}</strong></div>
                    <div>Integridade SHA-256: <strong className={preview.integridadeOk ? 'text-emerald-700' : 'text-red-700'}>{preview.integridadeOk ? 'VÁLIDA' : 'INVÁLIDA'}</strong></div>
                    <div>Novos: <strong className="font-mono">{preview.resumo.novos}</strong></div>
                    <div>Conflitos: <strong className="font-mono text-amber-700">{preview.resumo.conflitos}</strong></div>
                  </div>
                  {preview.jaImportado ? (
                    <p className="text-amber-700 font-medium">Pacote já importado anteriormente (idempotente).</p>
                  ) : (
                    <>
                      <select
                        value={strategy}
                        onChange={(e) => setStrategy(e.target.value as 'MANTER_LOCAL' | 'ACEITAR_RECEBIDO')}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="MANTER_LOCAL">Em caso de conflito: Manter versão local</option>
                        <option value="ACEITAR_RECEBIDO">Em caso de conflito: Aceitar versão recebida</option>
                      </select>
                      <button
                        type="button"
                        disabled={!preview.integridadeOk}
                        onClick={() => void handleConfirmImport()}
                        className="w-full rounded-md bg-emerald-700 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                      >
                        Confirmar Importação Transacional
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-bold text-slate-700">
              Histórico de Pacotes USB ({syncs.length})
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {syncs.length === 0 ? (
                <div className="p-6 text-center text-slate-500">Nenhum pacote exportado ou importado ainda.</div>
              ) : (
                syncs.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <div>
                      <span className="font-mono font-semibold text-[#0B2545]">{s.direcao}</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="font-medium text-slate-800">{s.nome_arquivo}</span>
                      <span className="mx-2 text-slate-300">·</span>
                      <span className="text-slate-600">{s.total_registros} registros · {s.conflitos_detectados} conflitos</span>
                    </div>
                    <span className="font-mono text-slate-400">{formatDateBR(s.created_at, true)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Cópias Consistentes do Banco SQLite</h2>
              <p className="text-xs text-slate-600">Arquivo: <span className="font-mono">data/database/sygma_defesa_civil.sqlite</span></p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleVerifyAudit()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-700" /> Verificar Cadeia SHA-256
              </button>
              <button
                type="button"
                onClick={() => void handleCreateBackup()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#133661] cursor-pointer"
              >
                <HardDrive className="h-4 w-4" /> Criar Backup Agora
              </button>
            </div>
          </div>

          {auditResult && (
            <div className={`rounded-lg border px-4 py-3 text-xs font-medium ${auditResult.integra ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'}`}>
              Cadeia de auditoria SHA-256: {auditResult.integra ? `ÍNTEGRA (${auditResult.total} eventos encadeados verificados sem adulteração)` : 'FALHA DE INTEGRIDADE DETECTADA'}
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="divide-y divide-slate-100 text-xs">
              {backups.length === 0 ? (
                <div className="p-6 text-center text-slate-500">Nenhum backup gerado ainda. Clique em "Criar Backup Agora".</div>
              ) : (
                backups.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="font-mono font-semibold text-slate-900">{b.arquivo}</p>
                      <p className="text-slate-500">
                        {b.motivo} · {formatBytes(b.tamanho_bytes)} · {formatDateBR(b.created_at, true)} · SHA-256: {b.sha256_hash.slice(0, 16)}...
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/backups/download/${b.id}`}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Baixar .sqlite
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleRestore(b.id, b.arquivo)}
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" /> Restaurar
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
