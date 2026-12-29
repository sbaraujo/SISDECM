/**
 * SYGMA DEFESA CIVIL AI — Fórmulas e Validações Matemáticas Centralizadas
 * Regras:
 * - Nunca dividir por zero
 * - Não aceitar quantidades negativas indevidas
 * - Tratar valores nulos com segurança
 * - Separar estimativas de valores confirmados
 */

export function calcularOcupacaoAbrigo(ocupacaoAtual: number | null | undefined, capacidadeOperacional: number | null | undefined) {
  const ocupacao = Math.max(0, Number(ocupacaoAtual ?? 0));
  const capacidade = Math.max(0, Number(capacidadeOperacional ?? 0));
  const vagasDisponiveis = capacidade - ocupacao;
  const percentual = capacidade > 0 ? Math.round((ocupacao / capacidade) * 1000) / 10 : 0;
  let statusCapacidade: 'DISPONIVEL' | 'ATENCAO' | 'LOTADO' | 'EXCEDIDO' | 'SEM_CAPACIDADE' = 'DISPONIVEL';
  if (capacidade === 0) statusCapacidade = 'SEM_CAPACIDADE';
  else if (ocupacao > capacidade) statusCapacidade = 'EXCEDIDO';
  else if (percentual >= 100) statusCapacidade = 'LOTADO';
  else if (percentual >= 80) statusCapacidade = 'ATENCAO';

  return {
    ocupacaoAtual: ocupacao,
    capacidadeOperacional: capacidade,
    vagasDisponiveis,
    percentual,
    statusCapacidade,
  };
}

export function calcularDisponibilidadeFrota(viaturasDisponiveis: number, frotaConsiderada: number) {
  const disp = Math.max(0, Number(viaturasDisponiveis || 0));
  const total = Math.max(0, Number(frotaConsiderada || 0));
  const percentual = total > 0 ? Math.round((disp / total) * 1000) / 10 : 0;
  return {
    disponiveis: disp,
    frotaConsiderada: total,
    percentual,
  };
}

export function calcularTempoRespostaMinutos(inicioIso: string | null | undefined, chegadaIso: string | null | undefined): number | null {
  if (!inicioIso || !chegadaIso) return null;
  const inicio = new Date(inicioIso).getTime();
  const chegada = new Date(chegadaIso).getTime();
  if (Number.isNaN(inicio) || Number.isNaN(chegada) || chegada < inicio) return null;
  return Math.round(((chegada - inicio) / 60000) * 10) / 10;
}

export function calcularSaldoEstoque(
  saldoInicial: number,
  entradas: number,
  saidas: number,
  perdasAjustesNegativos = 0
) {
  const si = Number(saldoInicial || 0);
  const ent = Math.max(0, Number(entradas || 0));
  const sai = Math.max(0, Number(saidas || 0));
  const per = Math.max(0, Number(perdasAjustesNegativos || 0));
  const saldoFinal = Math.round((si + ent - sai - per) * 1000) / 1000;
  return { saldoInicial: si, entradas: ent, saídas: sai, perdas: per, saldoFinal };
}

export function calcularTaxaRecorrencia(totalEventos: number, mesesPeriodo: number) {
  const eventos = Math.max(0, Number(totalEventos || 0));
  const meses = Math.max(0, Number(mesesPeriodo || 0));
  if (meses === 0) return 0;
  return Math.round((eventos / meses) * 100) / 100;
}

export function consolidarDanosValores(
  registros: Array<{
    categoria?: string | null;
    valor_estimado?: number | null;
    validacao_status?: string | null;
  }>
) {
  let totalEstimado = 0;
  let totalConfirmado = 0;
  const porCategoria: Record<string, { estimado: number; confirmado: number; registros: number }> = {};

  for (const r of registros) {
    const cat = r.categoria || 'NÃO CLASSIFICADO';
    const val = Math.max(0, Number(r.valor_estimado ?? 0));
    const confirmado = r.validacao_status === 'VALIDADO' || r.validacao_status === 'CONFIRMADO';
    if (!porCategoria[cat]) {
      porCategoria[cat] = { estimado: 0, confirmado: 0, registros: 0 };
    }
    porCategoria[cat].registros += 1;
    if (confirmado) {
      totalConfirmado += val;
      porCategoria[cat].confirmado += val;
    } else {
      totalEstimado += val;
      porCategoria[cat].estimado += val;
    }
  }

  return {
    totalEstimado: Math.round(totalEstimado * 100) / 100,
    totalConfirmado: Math.round(totalConfirmado * 100) / 100,
    totalGeral: Math.round((totalEstimado + totalConfirmado) * 100) / 100,
    porCategoria,
  };
}
