import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface SearchResult {
  tipo: string;
  id: string;
  codigo: string;
  titulo: string;
  modulo: string;
}

export function CommandSearchModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (moduleKey: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      if (query.trim().length < 2) {
        setResults([]);
        return;
      }
      setLoading(true);
      try {
        const res = await apiFetch<{ resultados: SearchResult[] }>(
          `/api/search?q=${encodeURIComponent(query.trim())}`
        );
        setResults(res.resultados || []);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 pt-20 p-4" onClick={onClose}>
      <div
        className="w-full max-w-xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar evento (DCM), abrigo, COBRADE, CODAR ou município brasileiro..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {loading ? (
            <div className="p-5 text-center text-xs text-slate-500">Pesquisando no banco local...</div>
          ) : query.trim().length < 2 ? (
            <div className="p-5 text-center text-xs text-slate-500">
              Digite ao menos 2 caracteres para pesquisar em eventos, catálogos e 5.570 municípios.
            </div>
          ) : results.length === 0 ? (
            <div className="p-5 text-center text-xs text-slate-500">Nenhum resultado encontrado para "{query}".</div>
          ) : (
            results.map((r) => (
              <button
                key={`${r.tipo}-${r.id}`}
                type="button"
                onClick={() => {
                  onNavigate(r.modulo);
                  onClose();
                }}
                className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50 cursor-pointer"
              >
                <div className="min-w-0 pr-3">
                  <p className="truncate text-sm font-medium text-slate-900">{r.titulo}</p>
                  <p className="text-xs text-slate-500">
                    <span>{r.tipo}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono">{r.codigo}</span>
                  </p>
                </div>
                <span className="text-xs font-medium text-[#1D4E89] shrink-0">Abrir</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
