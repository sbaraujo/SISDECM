import { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { apiFetch, setToken } from '../lib/api';

export interface SessionUser {
  id: string;
  nome: string;
  email: string;
  perfil: string;
  cargo?: string;
  orgao?: string;
}

export function LoginModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (user: SessionUser) => void;
}) {
  const [email, setEmail] = useState('coordenador@sygma.gov.br');
  const [senha, setSenha] = useState('Sygma@2026');
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErro(null);
    try {
      const res = await apiFetch<{ token: string; usuario: SessionUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, senha }),
      });
      setToken(res.token);
      onSuccess(res.usuario);
      onClose();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha na autenticação.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0B2545] px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4" />
            <h2 className="text-sm font-bold">Autenticação RBAC Local</h2>
          </div>
          <button type="button" onClick={onClose} className="text-white/70 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-4">
          {erro && <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{erro}</div>}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">E-mail Institucional</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4E89] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Senha</label>
            <input
              type="password"
              required
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-[#1D4E89] focus:outline-none"
            />
          </div>
          <div className="rounded bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-700">Perfis locais pré-cadastrados (senha: Sygma@2026):</p>
            <p className="font-mono">admin@sygma.gov.br · coordenador@sygma.gov.br</p>
            <p className="font-mono">operador@sygma.gov.br · auditor@sygma.gov.br</p>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-md bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#133661] disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Validando...' : 'Entrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
