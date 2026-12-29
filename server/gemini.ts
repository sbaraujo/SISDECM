import { GoogleGenAI } from '@google/genai';

const MODEL_NAME = 'gemini-helium';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface AiAssistResult {
  disponivel: boolean;
  modo: 'online-gemini' | 'indisponivel';
  resposta?: string;
  modelo?: string;
  erro?: string;
  limitacoes: string[];
}

export async function runOperationalAi(
  prompt: string,
  contextSnapshot: string,
  taskType: string
): Promise<AiAssistResult> {
  const ai = getClient();
  if (!ai) {
    return {
      disponivel: false,
      modo: 'indisponivel',
      erro: 'Chave GEMINI_API_KEY não configurada neste ambiente. Todos os módulos locais permanecem 100% operacionais offline.',
      limitacoes: [
        'Motor de IA em nuvem indisponível no modo offline.',
        'Nenhuma recomendação ou dado foi inventado.',
        'Utilize as consultas estruturadas locais, fórmulas matemáticas e modelos de SITREP integrados.',
      ],
    };
  }

  const systemInstruction = `Você é o módulo assistivo de Inteligência Artificial do SYGMA DEFESA CIVIL AI (Sistema Integrado de Gestão, Inteligência e Operações de Proteção e Defesa Civil Municipal do Brasil).
Regras obrigatórias de segurança decisória:
1. Responda sempre em português brasileiro técnico, objetivo e claro.
2. Baseie-se estritamente nos dados fornecidos no contexto do banco de dados local. NUNCA invente números, nomes, endereços, óbitos ou ocorrências.
3. Você é estritamente assistivo: NUNCA declare oficialmente Situação de Emergência ou Estado de Calamidade Pública, NUNCA determine evacuação obrigatória, NUNCA emita laudo técnico de engenharia ou geologia em nome de profissionais.
4. Sempre separe claramente: (a) Dados confirmados no banco, (b) Estimativas ou hipóteses analíticas, e (c) Limitações e recomendações que dependem de validação da autoridade competente (Coordenador Municipal / Engenheiro / Geólogo).
5. Cite códigos DCM, COBRADE ou CODAR apenas quando presentes no contexto fornecido.`;

  const userInput = `Tipo de tarefa solicitada: ${taskType}

Dados atuais extraídos do banco SQLite local:
${contextSnapshot}

Solicitação do operador:
${prompt}`;

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      input: userInput,
      system_instruction: systemInstruction,
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      return {
        disponivel: false,
        modo: 'indisponivel',
        erro: 'O modelo não retornou conteúdo textual para esta solicitação.',
        limitacoes: ['Verifique a clareza da consulta e tente novamente.'],
      };
    }

    return {
      disponivel: true,
      modo: 'online-gemini',
      modelo: MODEL_NAME,
      resposta: text,
      limitacoes: [
        'Conteúdo gerado com apoio de IA para revisão humana obrigatória.',
        'Não substitui parecer técnico habilitado, laudo de engenharia ou ato administrativo oficial.',
        'Verifique sempre os dados-fonte no banco local antes de expedir SITREP ou alertas.',
      ],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro desconhecido ao contatar o serviço de IA.';
    return {
      disponivel: false,
      modo: 'indisponivel',
      erro: `Falha na chamada à IA (${msg}). Verifique conectividade ou cota da API.`,
      limitacoes: [
        'Todos os módulos operacionais locais seguem funcionando normalmente.',
        'Tente novamente quando houver conectividade ou utilize os relatórios locais.',
      ],
    };
  }
}
