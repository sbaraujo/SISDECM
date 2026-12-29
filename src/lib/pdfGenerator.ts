import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrencyBRL, formatDateBR } from './api';

// Paleta oficial Defesa Civil derivada do logotipo do aplicativo
const DC_BLUE_DARK: [number, number, number] = [0, 34, 85]; // #002255
const DC_BLUE_MID: [number, number, number] = [0, 53, 128]; // #003580
const DC_BLUE_LIGHT: [number, number, number] = [11, 74, 158]; // #0B4A9E
const DC_YELLOW: [number, number, number] = [252, 163, 17]; // #FCA311
const DC_YELLOW_SOFT: [number, number, number] = [255, 248, 225]; // #FFF8E1
const DC_BLUE_SOFT: [number, number, number] = [232, 240, 251]; // #E8F0FB
const DC_GREEN: [number, number, number] = [21, 128, 61]; // #15803D
const DC_RED: [number, number, number] = [185, 28, 28]; // #B91C1C
const DC_TEXT: [number, number, number] = [15, 23, 42];
const DC_MUTED: [number, number, number] = [71, 85, 105];

const OFFICIAL_LOGO_URL = '/assets/aistudio/CivilDefence.svg_4bd82300.webp';

export interface SitrepRecord {
  id: string;
  numero_versao: string;
  evento_codigo?: string | null;
  titulo: string;
  periodo_referencia?: string | null;
  responsavel?: string | null;
  classificacao_acesso?: string | null;
  situacao_geral?: string | null;
  tendencia?: string | null;
  danos_humanos_json?: string | null;
  danos_materiais_json?: string | null;
  operacoes_json?: string | null;
  assistencia_json?: string | null;
  prognostico_12h?: string | null;
  prognostico_24h?: string | null;
  prognostico_48h?: string | null;
  hash_sha256?: string | null;
  created_at?: string;
}

export interface DashboardPdfDiarioRow {
  data: string;
  label: string;
  abertas: number;
  emAtendimento: number;
  concluidas: number;
  eventos: number;
  total: number;
}

export interface DashboardPdfPayload {
  municipioNome: string;
  municipioUf: string;
  userName: string;
  periodoLabel: string;
  kpis: Record<string, number>;
  danosConsolidados: {
    totalEstimado: number;
    totalConfirmado: number;
    totalGeral: number;
  };
  catalogos: Record<string, number>;
  graficos: {
    ocorrenciasDiarias: DashboardPdfDiarioRow[];
    porNatureza: Array<{ name: string; value: number }>;
    porGravidade: Array<{ name: string; value: number }>;
    porBairro: Array<{ name: string; value: number }>;
    ocupacaoAbrigos: Array<{ nome: string; ocupado: number; capacidade: number }>;
  };
  situacaoCritica: {
    eventosCriticos: Array<Record<string, unknown>>;
    alertasAtivos: Array<Record<string, unknown>>;
    estoquesCriticos: Array<Record<string, unknown>>;
  };
}

function safeParse(str?: string | null): Record<string, unknown> {
  if (!str) return {};
  try {
    return JSON.parse(str) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function loadOfficialLogoDataUrl(): Promise<string | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Falha ao carregar logotipo'));
      img.src = OFFICIAL_LOGO_URL;
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, size, size);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function paintInstitutionalPageBackground(doc: jsPDF) {
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  // Fundo suave amarelo/azul coerente com o background do aplicativo e econômico para impressão
  doc.setFillColor(250, 249, 242);
  doc.rect(0, 0, w, h, 'F');
  // Faixa lateral sutil institucional à esquerda
  doc.setFillColor(...DC_BLUE_DARK);
  doc.rect(0, 0, 3, h, 'F');
  doc.setFillColor(...DC_YELLOW);
  doc.rect(3, 0, 1, h, 'F');
  // Moldura fina discreta
  doc.setDrawColor(210, 222, 238);
  doc.setLineWidth(0.3);
  doc.rect(8, 6, w - 14, h - 12);
}

function drawHeaderBanner(
  doc: jsPDF,
  logoDataUrl: string | null,
  title: string,
  subtitle: string,
  metaRight: string[]
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...DC_BLUE_DARK);
  doc.rect(0, 0, pageWidth, 34, 'F');
  // Faixa amarela oficial logo abaixo do cabeçalho
  doc.setFillColor(...DC_YELLOW);
  doc.rect(0, 34, pageWidth, 2.2, 'F');

  const textX = logoDataUrl ? 34 : 14;
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', 12, 6, 18, 18);
  } else {
    // Escudo vetorial de contingência se o arquivo de imagem não carregar
    doc.setFillColor(...DC_YELLOW);
    doc.circle(21, 16, 8, 'F');
    doc.setFillColor(...DC_BLUE_DARK);
    doc.triangle(21, 10, 14.5, 20.5, 27.5, 20.5, 'F');
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('SYGMA ', textX, 13);
  const sygmaWidth = doc.getTextWidth('SYGMA ');
  doc.setTextColor(...DC_YELLOW);
  doc.text('DEFESA CIVIL AI', textX + sygmaWidth, 13);

  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(subtitle, textX, 19.5);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(title, textX, 27.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(255, 235, 178);
  metaRight.forEach((line, idx) => {
    doc.text(line, pageWidth - 12, 12 + idx * 6.5, { align: 'right' });
  });
}

function drawSectionHeading(doc: jsPDF, numberLabel: string, title: string, y: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...DC_BLUE_MID);
  doc.roundedRect(14, y, pageWidth - 26, 7.5, 1, 1, 'F');
  doc.setFillColor(...DC_YELLOW);
  doc.rect(14, y, 2.8, 7.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`${numberLabel}  ${title}`, 20, y + 5.1);
  return y + 10.5;
}

function drawInstitutionalFooters(doc: jsPDF, leftLabel: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...DC_YELLOW);
    doc.setLineWidth(0.5);
    doc.line(14, pageHeight - 13, pageWidth - 12, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...DC_MUTED);
    doc.text(leftLabel, 14, pageHeight - 8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DC_BLUE_DARK);
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - 12, pageHeight - 8.5, { align: 'right' });
  }
}

function ensureSpace(doc: jsPDF, currentY: number, needed: number): number {
  if (currentY + needed > 274) {
    doc.addPage();
    paintInstitutionalPageBackground(doc);
    return 16;
  }
  return currentY;
}

function withInstitutionalPages(doc: jsPDF) {
  const painted = new Set<number>([doc.getNumberOfPages()]);
  return (data: { pageNumber: number }) => {
    if (!painted.has(data.pageNumber)) {
      painted.add(data.pageNumber);
      paintInstitutionalPageBackground(doc);
    }
  };
}

export async function generateDashboardExecutivePdf(payload: DashboardPdfPayload): Promise<void> {
  const logoDataUrl = await loadOfficialLogoDataUrl();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const now = new Date();
  const emissaoBR = formatDateBR(now.toISOString(), true);
  const fileDate = now.toISOString().slice(0, 10);

  paintInstitutionalPageBackground(doc);
  const paintPages = withInstitutionalPages(doc);
  drawHeaderBanner(
    doc,
    logoDataUrl,
    'RESUMO EXECUTIVO DO PAINEL DE DEFESA CIVIL',
    `${payload.municipioNome} / ${payload.municipioUf} — Coordenadoria Municipal de Proteção e Defesa Civil`,
    [
      `Emissão: ${emissaoBR}`,
      `Período: ${payload.periodoLabel}`,
      `Emitido por: ${payload.userName}`,
    ]
  );

  let y = 42;
  const k = payload.kpis;
  const bancoEmBranco =
    (k.totalEventos ?? 0) === 0 && (k.ocorrenciasTotal ?? 0) === 0 && (k.abrigosTotal ?? 0) === 0;

  // Banner informativo de status geral
  doc.setFillColor(...(bancoEmBranco ? DC_YELLOW_SOFT : DC_BLUE_SOFT));
  doc.setDrawColor(...(bancoEmBranco ? DC_YELLOW : DC_BLUE_MID));
  doc.setLineWidth(0.4);
  doc.roundedRect(14, y, pageWidth - 26, 11, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...DC_BLUE_DARK);
  doc.text(
    bancoEmBranco
      ? 'SITUACIONAL: Base operacional em branco — pronto para registro oficial de eventos, chamados e abrigos.'
      : `SITUACIONAL: ${k.eventosAtivos ?? 0} evento(s) ativo(s), ${k.ocorrenciasAbertas ?? 0} chamado(s) aberto(s) e ${k.eventosCriticos ?? 0} ocorrência(s) crítica(s).`,
    18,
    y + 4.8
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...DC_MUTED);
  doc.text(
    'Fonte: Banco SQLite local (offline-first). Documento formatado conforme identidade visual oficial Defesa Civil.',
    18,
    y + 8.9
  );
  y += 15;

  // 1. Indicadores-Chave Operacionais (grade 4x2)
  y = drawSectionHeading(doc, '1.', 'INDICADORES-CHAVE OPERACIONAIS (KPIs)', y);
  const kpiItems = [
    { label: 'Eventos Ativos', value: String(k.eventosAtivos ?? 0), sub: `${k.totalEventos ?? 0} total · ${k.eventosEncerrados ?? 0} encerr.` },
    { label: 'Chamados Abertos', value: String(k.ocorrenciasAbertas ?? 0), sub: `${k.ocorrenciasTotal ?? 0} ocorrências` },
    { label: 'Eventos Críticos', value: String(k.eventosCriticos ?? 0), sub: `${k.eventosMonitoramento ?? 0} monitor.`, alert: (k.eventosCriticos ?? 0) > 0 },
    { label: 'Pessoas Afetadas', value: String(k.pessoasAfetadas ?? 0), sub: `${k.desalojados ?? 0} desal. · ${k.desabrigados ?? 0} desabr.` },
    { label: 'Ocupação Abrigos', value: `${k.ocupacaoMediaAbrigosPct ?? 0}%`, sub: `${k.pessoasAcolhidas ?? 0}/${k.capacidadeTotalAbrigos ?? 0} vagas` },
    { label: 'Imóveis Atingidos', value: String(k.imoveisAtingidos ?? 0), sub: `${k.imoveisInterditados ?? 0} interd. · ${k.imoveisDestruidos ?? 0} destr.` },
    { label: 'Equipes Mobilizadas', value: `${k.equipesMobilizadas ?? 0}/${(k.equipesMobilizadas ?? 0) + (k.equipesDisponiveis ?? 0)}`, sub: `${k.equipesDisponiveis ?? 0} disponíveis` },
    { label: 'Estoques Críticos', value: String(k.estoquesCriticos ?? 0), sub: `${k.vistoriasPendentes ?? 0} vistorias pend.`, alert: (k.estoquesCriticos ?? 0) > 0 },
  ];

  const cardW = (pageWidth - 26 - 9) / 4;
  const cardH = 18;
  kpiItems.forEach((item, idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const cx = 14 + col * (cardW + 3);
    const cy = y + row * (cardH + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...(item.alert ? DC_RED : DC_BLUE_MID));
    doc.setLineWidth(0.35);
    doc.roundedRect(cx, cy, cardW, cardH, 1.5, 1.5, 'FD');
    doc.setFillColor(...(item.alert ? DC_RED : DC_YELLOW));
    doc.rect(cx, cy, cardW, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...DC_MUTED);
    doc.text(item.label, cx + 2.8, cy + 6.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...(item.alert ? DC_RED : DC_BLUE_DARK));
    doc.text(item.value, cx + 2.8, cy + 12.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...DC_MUTED);
    doc.text(item.sub, cx + 2.8, cy + 16);
  });
  y += cardH * 2 + 8;

  // 2. Distribuição Diária de Ocorrências e Chamados Abertos (mini gráfico + tabela)
  y = ensureSpace(doc, y, 56);
  y = drawSectionHeading(doc, '2.', `DISTRIBUIÇÃO DIÁRIA DE OCORRÊNCIAS E CHAMADOS (${payload.periodoLabel})`, y);

  const diaria = payload.graficos.ocorrenciasDiarias ?? [];
  if (diaria.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...DC_YELLOW);
    doc.roundedRect(14, y, pageWidth - 26, 16, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...DC_BLUE_DARK);
    doc.text('Nenhuma ocorrência ou chamado registrado no período selecionado.', pageWidth / 2 + 1, y + 6.8, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...DC_MUTED);
    doc.text('A distribuição diária será exibida automaticamente após o registro de ocorrências ou eventos DCM.', pageWidth / 2 + 1, y + 11.8, { align: 'center' });
    y += 20;
  } else {
    // Gráfico de barras nativo (cores idênticas ao Dashboard)
    const chartH = 34;
    const chartW = pageWidth - 26;
    const chartX = 14;
    const plotTop = y + 4;
    const plotBottom = y + chartH - 8;
    const maxVal = Math.max(
      1,
      ...diaria.map((r) => Math.max(r.abertas + r.emAtendimento + r.concluidas, r.eventos))
    );
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(chartX, y, chartW, chartH, 1.5, 1.5, 'FD');

    const visibleSlice = diaria.slice(-14);
    const slotW = (chartW - 14) / visibleSlice.length;
    const barW = Math.min(7, slotW * 0.42);
    const usableH = plotBottom - plotTop;

    // Linhas guia
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(chartX + 8, plotTop, chartX + chartW - 4, plotTop);
    doc.line(chartX + 8, plotBottom, chartX + chartW - 4, plotBottom);

    visibleSlice.forEach((d, idx) => {
      const gx = chartX + 10 + idx * slotW;
      let stackY = plotBottom;

      const drawSeg = (val: number, color: [number, number, number]) => {
        if (val <= 0) return;
        const h = (val / maxVal) * usableH;
        stackY -= h;
        doc.setFillColor(...color);
        doc.rect(gx, stackY, barW, h, 'F');
      };

      drawSeg(d.abertas, DC_YELLOW);
      drawSeg(d.emAtendimento, DC_BLUE_LIGHT);
      drawSeg(d.concluidas, DC_GREEN);

      if (d.eventos > 0) {
        const eh = (d.eventos / maxVal) * usableH;
        doc.setFillColor(...DC_BLUE_DARK);
        doc.rect(gx + barW + 0.8, plotBottom - eh, barW * 0.75, eh, 'F');
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(...DC_MUTED);
      doc.text(d.label, gx + barW, plotBottom + 3.5, { align: 'center' });
    });

    // Legenda
    const legY = y + chartH - 1.8;
    const legs: Array<[string, [number, number, number]]> = [
      ['Abertos', DC_YELLOW],
      ['Em Atendimento', DC_BLUE_LIGHT],
      ['Concluídos', DC_GREEN],
      ['Eventos DCM', DC_BLUE_DARK],
    ];
    let lx = chartX + 12;
    doc.setFontSize(6.4);
    legs.forEach(([txt, col]) => {
      doc.setFillColor(...col);
      doc.rect(lx, legY - 2, 3, 2.2, 'F');
      doc.setTextColor(...DC_TEXT);
      doc.text(txt, lx + 4.2, legY - 0.1);
      lx += 34;
    });
    y += chartH + 4;

    autoTable(doc, {
      startY: y,
      head: [['Data', 'Chamados Abertos', 'Em Atendimento', 'Concluídos', 'Eventos DCM', 'Total']],
      body: diaria.map((r) => [
        r.data,
        String(r.abertas),
        String(r.emAtendimento),
        String(r.concluidas),
        String(r.eventos),
        String(r.total),
      ]),
      theme: 'grid',
      headStyles: { fillColor: DC_BLUE_DARK, textColor: [255, 255, 255], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.4, textColor: DC_TEXT },
      alternateRowStyles: { fillColor: DC_BLUE_SOFT },
      margin: { left: 14, right: 12 },
      willDrawPage: paintPages,
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  // 3. Consolidação de Danos e Prejuízos + Situação Crítica
  y = ensureSpace(doc, y, 42);
  y = drawSectionHeading(doc, '3.', 'DANOS E PREJUÍZOS CONSOLIDADOS', y);
  autoTable(doc, {
    startY: y,
    head: [['Categoria Financeira', 'Valor Consolidado (BRL)', 'Situação de Validação']],
    body: [
      ['Danos Validados / Confirmados', formatCurrencyBRL(payload.danosConsolidados.totalConfirmado), 'Confirmado'],
      ['Danos Estimados (em análise)', formatCurrencyBRL(payload.danosConsolidados.totalEstimado), 'Estimativa Preliminar'],
      ['Total Consolidado Geral', formatCurrencyBRL(payload.danosConsolidados.totalGeral), 'Soma Total'],
    ],
    theme: 'grid',
    headStyles: { fillColor: DC_BLUE_MID, textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: DC_TEXT },
    alternateRowStyles: { fillColor: DC_YELLOW_SOFT },
    margin: { left: 14, right: 12 },
    willDrawPage: paintPages,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // 4. Painel de Situação Crítica
  y = ensureSpace(doc, y, 36);
  y = drawSectionHeading(doc, '4.', 'PAINEL DE SITUAÇÃO CRÍTICA E ALERTAS', y);
  const critRows: string[][] = [];
  payload.situacaoCritica.eventosCriticos.slice(0, 8).forEach((ev) => {
    critRows.push([
      'Evento Crítico',
      `${String(ev.codigo ?? '—')} — ${String(ev.titulo ?? '—')}`,
      String(ev.gravidade ?? '—'),
    ]);
  });
  payload.situacaoCritica.alertasAtivos.slice(0, 6).forEach((al) => {
    critRows.push([
      'Alerta Ativo',
      `${String(al.tipo ?? '—')} — ${String(al.area ?? '')}: ${String(al.mensagem ?? '')}`,
      String(al.severidade ?? '—'),
    ]);
  });
  payload.situacaoCritica.estoquesCriticos.slice(0, 6).forEach((es) => {
    critRows.push([
      'Estoque Crítico',
      `${String(es.item ?? '—')} (${String(es.saldo_atual ?? 0)} / mín. ${String(es.estoque_minimo ?? 0)} ${String(es.unidade ?? '')})`,
      'BAIXO',
    ]);
  });
  if (critRows.length === 0) {
    critRows.push(['Normalidade', 'Nenhuma situação crítica, alerta ativo ou estoque abaixo do mínimo registrado.', 'OK']);
  }

  autoTable(doc, {
    startY: y,
    head: [['Tipo', 'Descrição', 'Severidade']],
    body: critRows,
    theme: 'grid',
    headStyles: { fillColor: DC_BLUE_DARK, textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.7, textColor: DC_TEXT },
    columnStyles: { 0: { cellWidth: 28, fontStyle: 'bold' }, 2: { cellWidth: 24, halign: 'center' } },
    margin: { left: 14, right: 12 },
    willDrawPage: paintPages,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // 5. Abrigos e Gravidade
  y = ensureSpace(doc, y, 40);
  y = drawSectionHeading(doc, '5.', 'ABRIGOS, CAPACIDADE E GRAVIDADE DOS EVENTOS', y);
  const abrigoBody =
    payload.graficos.ocupacaoAbrigos.length > 0
      ? payload.graficos.ocupacaoAbrigos.map((a) => [
          a.nome,
          String(a.ocupado),
          String(a.capacidade),
          a.capacidade > 0 ? `${Math.round((a.ocupado / a.capacidade) * 100)}%` : '0%',
        ])
      : [['Nenhum abrigo cadastrado até o momento', '0', '0', '0%']];

  autoTable(doc, {
    startY: y,
    head: [['Abrigo Municipal', 'Acolhidos', 'Capacidade Operacional', 'Ocupação']],
    body: abrigoBody,
    theme: 'grid',
    headStyles: { fillColor: DC_BLUE_MID, textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.8, textColor: DC_TEXT },
    alternateRowStyles: { fillColor: DC_BLUE_SOFT },
    margin: { left: 14, right: 12 },
    willDrawPage: paintPages,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  const gravBody =
    payload.graficos.porGravidade.length > 0
      ? payload.graficos.porGravidade.map((g) => [g.name, String(g.value)])
      : [['Sem eventos registrados', '0']];

  autoTable(doc, {
    startY: y,
    head: [['Classificação de Gravidade', 'Quantidade de Eventos']],
    body: gravBody,
    theme: 'grid',
    headStyles: { fillColor: DC_YELLOW, textColor: DC_BLUE_DARK, fontSize: 8 },
    bodyStyles: { fontSize: 7.8, textColor: DC_TEXT },
    margin: { left: 14, right: 12 },
    willDrawPage: paintPages,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  // 6. Base Nacional Carregada
  y = ensureSpace(doc, y, 42);
  y = drawSectionHeading(doc, '6.', 'BASE BRASILEIRA E CATÁLOGOS OFICIAIS CARREGADOS', y);
  autoTable(doc, {
    startY: y,
    head: [['Catálogo de Referência', 'Registros', 'Catálogo de Referência', 'Registros']],
    body: [
      ['Municípios Brasileiros (TXT)', (payload.catalogos.municipios ?? 0).toLocaleString('pt-BR'), 'Unidades Federativas (UFs)', String(payload.catalogos.estados ?? 0)],
      ['Catálogo CODAR', String(payload.catalogos.codar ?? 0), 'Catálogo COBRADE', String(payload.catalogos.cobrade ?? 0)],
      ['Classes de Emergência', String(payload.catalogos.classes_emergencia ?? 0), 'Tipos de Logradouro', String(payload.catalogos.tipos_logradouro ?? 0)],
      ['Categorias Recursos DC', String(payload.catalogos.categorias_recursos ?? 0), 'Disponibilidades / Unidades', `${payload.catalogos.disponibilidades ?? 0} / ${payload.catalogos.unidades ?? 0}`],
    ],
    theme: 'grid',
    headStyles: { fillColor: DC_BLUE_DARK, textColor: [255, 255, 255], fontSize: 7.8 },
    bodyStyles: { fontSize: 7.8, textColor: DC_TEXT },
    alternateRowStyles: { fillColor: DC_YELLOW_SOFT },
    margin: { left: 14, right: 12 },
    willDrawPage: paintPages,
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;

  // Bloco de Assinaturas
  y = ensureSpace(doc, y, 22);
  doc.setDrawColor(...DC_BLUE_MID);
  doc.setLineWidth(0.35);
  doc.line(22, y, 92, y);
  doc.line(118, y, 188, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...DC_BLUE_DARK);
  doc.text('Responsável pela Emissão', 57, y + 4.5, { align: 'center' });
  doc.text('Coordenador Municipal de Defesa Civil', 153, y + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...DC_MUTED);
  doc.text(payload.userName, 57, y + 8.5, { align: 'center' });
  doc.text(`${payload.municipioNome} / ${payload.municipioUf}`, 153, y + 8.5, { align: 'center' });

  drawInstitutionalFooters(
    doc,
    `SYGMA DEFESA CIVIL AI — Resumo Executivo gerado localmente em ${emissaoBR}`
  );

  doc.save(`SYGMA_Resumo_Executivo_Defesa_Civil_${fileDate}.pdf`);
}

export function generateSitrepPdf(sitrep: SitrepRecord, municipioNome: string, municipioUf: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  paintInstitutionalPageBackground(doc);
  const paintPages = withInstitutionalPages(doc);
  drawHeaderBanner(
    doc,
    null,
    `RELATÓRIO DE SITUAÇÃO — ${sitrep.numero_versao}`,
    `${municipioNome} / ${municipioUf} — Coordenadoria Municipal de Proteção e Defesa Civil`,
    [
      `Classificação: ${sitrep.classificacao_acesso || 'INSTITUCIONAL'}`,
      `Emissão: ${formatDateBR(sitrep.created_at, true)}`,
      `Evento: ${sitrep.evento_codigo || 'Consolidado Municipal'}`,
    ]
  );

  let y = 44;
  doc.setTextColor(...DC_BLUE_DARK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(sitrep.titulo, 14, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(...DC_MUTED);
  doc.text(
    `Período de Referência: ${sitrep.periodo_referencia || '—'}   |   Tendência: ${sitrep.tendencia || 'ESTÁVEL'}   |   Responsável: ${sitrep.responsavel || 'COMPDEC'}`,
    14,
    y
  );
  y += 8;

  y = drawSectionHeading(doc, '1.', 'SITUAÇÃO GERAL', y);
  doc.setTextColor(...DC_TEXT);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const sitLines = doc.splitTextToSize(sitrep.situacao_geral || 'Sem observações registradas.', pageWidth - 28);
  doc.text(sitLines, 14, y);
  y += sitLines.length * 4.5 + 6;

  const dh = safeParse(sitrep.danos_humanos_json);
  autoTable(doc, {
    startY: y,
    head: [['2. Danos Humanos', 'Quantidade', '2. Danos Humanos (cont.)', 'Quantidade']],
    body: [
      ['Pessoas Afetadas', String(dh.afetados ?? 0), 'Feridos', String(dh.feridos ?? 0)],
      ['Desalojados', String(dh.desalojados ?? 0), 'Desaparecidos', String(dh.desaparecidos ?? 0)],
      ['Desabrigados', String(dh.desabrigados ?? 0), 'Óbitos', String(dh.obitos ?? 0)],
      ['Evacuados', String(dh.evacuados ?? 0), '—', '—'],
    ],
    theme: 'grid',
    headStyles: { fillColor: DC_BLUE_DARK, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 12 },
    willDrawPage: paintPages,
  });

  const dm = safeParse(sitrep.danos_materiais_json);
  const assist = safeParse(sitrep.assistencia_json);
  const ops = safeParse(sitrep.operacoes_json);
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  autoTable(doc, {
    startY: y,
    head: [['3. Danos Materiais', 'Qtd', '4. Assistência Humanitária', 'Valor']],
    body: [
      ['Imóveis Atingidos', String(dm.imoveis_atingidos ?? 0), 'Abrigos Ativos', String(assist.abrigos_ativos ?? 0)],
      ['Imóveis Interditados', String(dm.imoveis_interditados ?? 0), 'Pessoas Acolhidas', String(assist.pessoas_acolhidas ?? 0)],
      ['Imóveis Destruídos', String(dm.imoveis_destruidos ?? 0), 'Capacidade Operacional', String(assist.capacidade_operacional ?? '—')],
    ],
    theme: 'grid',
    headStyles: { fillColor: DC_BLUE_MID, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 12 },
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  const equipesArr = Array.isArray(ops.equipes) ? ops.equipes.join(', ') : 'Nenhuma registrada';
  const viaturasArr = Array.isArray(ops.viaturas) ? ops.viaturas.join(', ') : 'Nenhuma registrada';
  autoTable(doc, {
    startY: y,
    head: [['5. Forças e Recursos Mobilizados', 'Descrição']],
    body: [
      ['Equipes Atuando', equipesArr || '—'],
      ['Viaturas Empregadas', viaturasArr || '—'],
    ],
    theme: 'grid',
    headStyles: { fillColor: DC_YELLOW, textColor: DC_BLUE_DARK, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 12 },
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  autoTable(doc, {
    startY: y,
    head: [['6. Horizonte / Prognóstico', 'Ações Previstas e Riscos']],
    body: [
      ['Próximas 12 horas', sitrep.prognostico_12h || 'Manter monitoramento ativo.'],
      ['Próximas 24 horas', sitrep.prognostico_24h || 'Reavaliar cenários e necessidades logísticas.'],
      ['Próximas 48 horas', sitrep.prognostico_48h || 'Consolidar dados de danos e recuperação.'],
    ],
    theme: 'grid',
    headStyles: { fillColor: DC_BLUE_DARK, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 12 },
    willDrawPage: paintPages,
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  y = ensureSpace(doc, y, 20);

  doc.setDrawColor(...DC_BLUE_MID);
  doc.line(20, y, 90, y);
  doc.line(120, y, 190, y);
  doc.setFontSize(8);
  doc.setTextColor(...DC_MUTED);
  doc.text('Responsável pelo Registro', 55, y + 4.5, { align: 'center' });
  doc.text('Coordenador Municipal de Defesa Civil', 155, y + 4.5, { align: 'center' });

  drawInstitutionalFooters(
    doc,
    `Documento gerado localmente offline — Hash SHA-256: ${(sitrep.hash_sha256 || 'N/A').slice(0, 32)}...`
  );

  doc.save(`${sitrep.numero_versao}_${sitrep.evento_codigo || 'MUNICIPAL'}.pdf`);
}

export function generateVistoriaPdf(row: Record<string, unknown>, municipioNome: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  paintInstitutionalPageBackground(doc);
  drawHeaderBanner(
    doc,
    null,
    `LAUDO DE VISTORIA TÉCNICA — ${String(row.numero ?? '')}`,
    `${municipioNome} · SYGMA DEFESA CIVIL AI`,
    [`Data: ${formatDateBR(String(row.data_vistoria ?? ''))}`, `Situação: ${String(row.status ?? '—')}`]
  );

  autoTable(doc, {
    startY: 42,
    head: [['Campo', 'Informação']],
    body: [
      ['Número', String(row.numero ?? '—')],
      ['Evento Vinculado', String(row.evento_codigo ?? '—')],
      ['Data da Vistoria', formatDateBR(String(row.data_vistoria ?? ''))],
      ['Tipo de Imóvel / Estrutura', String(row.tipo_imovel ?? '—')],
      ['Endereço', `${String(row.endereco ?? '—')} — ${String(row.bairro ?? '')}`],
      ['Agente / Profissional', String(row.agente_nome ?? '—')],
      ['Classificação', String(row.classificacao ?? '—')],
      ['Situação', String(row.status ?? '—')],
      ['Constatações', String(row.constatacoes ?? '—')],
      ['Riscos Identificados', String(row.riscos_identificados ?? '—')],
      ['Providências Recomendadas', String(row.providencias ?? '—')],
    ],
    theme: 'grid',
    headStyles: { fillColor: DC_BLUE_DARK, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold' } },
    margin: { left: 14, right: 12 },
  });

  const y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;
  doc.setDrawColor(...DC_BLUE_MID);
  doc.line(60, y, 150, y);
  doc.setFontSize(8.5);
  doc.setTextColor(...DC_MUTED);
  doc.text(String(row.agente_nome ?? 'Assinatura do Responsável Técnico'), 105, y + 5, { align: 'center' });

  drawInstitutionalFooters(doc, `SYGMA DEFESA CIVIL AI — Laudo Técnico de Vistoria`);

  doc.save(`Vistoria_${String(row.numero ?? 'laudo')}.pdf`);
}
