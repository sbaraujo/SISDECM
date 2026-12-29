import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';

const STATUS_LABELS: Record<string, { label: string; color: string; icon?: 'alert' | 'ok' | 'warn' | 'clock' }> = {
  CRITICA: { label: 'Crítica', color: 'text-red-700 font-semibold', icon: 'alert' },
  URGENTE: { label: 'Urgente', color: 'text-red-700 font-semibold', icon: 'alert' },
  EMERGENCIA: { label: 'Emergência', color: 'text-red-700 font-semibold', icon: 'alert' },
  R4_MUITO_ALTO: { label: 'R4 Muito Alto', color: 'text-red-700 font-semibold', icon: 'alert' },
  RISCO_IMEDIATO: { label: 'Risco Imediato', color: 'text-red-700 font-semibold', icon: 'alert' },
  INTERDITADO_TOTAL: { label: 'Interdição Total', color: 'text-red-700 font-semibold', icon: 'alert' },
  EXCEDIDO: { label: 'Excedido', color: 'text-red-700 font-semibold', icon: 'alert' },

  ALTA: { label: 'Alta', color: 'text-orange-700 font-semibold', icon: 'warn' },
  ALERTA: { label: 'Alerta', color: 'text-orange-700 font-semibold', icon: 'warn' },
  R3_ALTO: { label: 'R3 Alto', color: 'text-orange-700 font-semibold', icon: 'warn' },
  ATENCAO_ESTRUTURAL: { label: 'Atenção Estrutural', color: 'text-orange-700 font-medium', icon: 'warn' },
  INTERDITADO_PARCIAL: { label: 'Interdição Parcial', color: 'text-orange-700 font-medium', icon: 'warn' },
  EM_MANUTENCAO: { label: 'Em manutenção', color: 'text-orange-700 font-medium', icon: 'warn' },

  MODERADA: { label: 'Moderada', color: 'text-amber-700 font-medium' },
  MEDIA: { label: 'Média', color: 'text-amber-700 font-medium' },
  ATENCAO: { label: 'Atenção', color: 'text-amber-700 font-semibold', icon: 'warn' },
  R2_MEDIO: { label: 'R2 Médio', color: 'text-amber-700 font-medium' },
  EM_ATENDIMENTO: { label: 'Em atendimento', color: 'text-blue-800 font-medium', icon: 'clock' },
  EM_MONITORAMENTO: { label: 'Em monitoramento', color: 'text-amber-700 font-medium', icon: 'clock' },
  EM_DESLOCAMENTO: { label: 'Em deslocamento', color: 'text-blue-800 font-medium', icon: 'clock' },
  EM_ANDAMENTO: { label: 'Em andamento', color: 'text-blue-800 font-medium', icon: 'clock' },
  NO_LOCAL: { label: 'No local', color: 'text-blue-900 font-semibold' },
  MOBILIZADO: { label: 'Mobilizado', color: 'text-blue-800 font-medium' },
  OCUPADO: { label: 'Ocupado', color: 'text-blue-800 font-medium' },
  PENDENTE: { label: 'Pendente', color: 'text-amber-700 font-medium', icon: 'clock' },
  ABERTA: { label: 'Aberta', color: 'text-amber-700 font-medium' },
  ESTIMADO: { label: 'Estimado', color: 'text-slate-600 font-medium' },
  PREPARADO_LOCAL: { label: 'Preparado localmente', color: 'text-slate-600 font-medium' },

  BAIXA: { label: 'Baixa', color: 'text-emerald-700 font-medium' },
  NORMAL: { label: 'Normal', color: 'text-emerald-700 font-medium', icon: 'ok' },
  DISPONIVEL: { label: 'Disponível', color: 'text-emerald-700 font-medium', icon: 'ok' },
  OPERACIONAL: { label: 'Operacional', color: 'text-emerald-700 font-medium', icon: 'ok' },
  CONCLUIDA: { label: 'Concluída', color: 'text-emerald-700 font-medium', icon: 'ok' },
  CONCLUIDO: { label: 'Concluído', color: 'text-emerald-700 font-medium', icon: 'ok' },
  ENCERRADO: { label: 'Encerrado', color: 'text-slate-600 font-medium' },
  VIGENTE: { label: 'Vigente', color: 'text-emerald-700 font-medium', icon: 'ok' },
  VALIDADO: { label: 'Validado', color: 'text-emerald-700 font-medium', icon: 'ok' },
  FINALIZADO: { label: 'Finalizado', color: 'text-emerald-700 font-medium', icon: 'ok' },
  ATIVO: { label: 'Ativo', color: 'text-emerald-700 font-medium' },
  ATIVO_ALERTA: { label: 'Ativo', color: 'text-red-700 font-semibold', icon: 'alert' },
  MEDIDO: { label: 'Medido', color: 'text-emerald-700 font-medium' },
  LOTADO: { label: 'Lotado', color: 'text-red-700 font-semibold', icon: 'alert' },
  INDISPONIVEL: { label: 'Indisponível', color: 'text-red-700 font-medium' },
};

export function StatusText({ value }: { value: unknown }) {
  const raw = String(value ?? '—');
  const meta = STATUS_LABELS[raw];
  if (!meta) {
    return <span className="text-slate-700">{raw.replace(/_/g, ' ')}</span>;
  }
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${meta.color}`}>
      {meta.icon === 'alert' && <ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
      {meta.icon === 'warn' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
      {meta.icon === 'ok' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
      {meta.icon === 'clock' && <Clock className="w-3.5 h-3.5 shrink-0" />}
      <span>{meta.label}</span>
    </span>
  );
}
