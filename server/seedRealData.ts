import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { all, get, normalizeText, persistDatabase, run, transaction } from './db.ts';

const UF_INFO: Record<string, { nome: string; regiao: string }> = {
  AC: { nome: 'Acre', regiao: 'Norte' },
  AL: { nome: 'Alagoas', regiao: 'Nordeste' },
  AP: { nome: 'Amapá', regiao: 'Norte' },
  AM: { nome: 'Amazonas', regiao: 'Norte' },
  BA: { nome: 'Bahia', regiao: 'Nordeste' },
  CE: { nome: 'Ceará', regiao: 'Nordeste' },
  DF: { nome: 'Distrito Federal', regiao: 'Centro-Oeste' },
  ES: { nome: 'Espírito Santo', regiao: 'Sudeste' },
  GO: { nome: 'Goiás', regiao: 'Centro-Oeste' },
  MA: { nome: 'Maranhão', regiao: 'Nordeste' },
  MT: { nome: 'Mato Grosso', regiao: 'Centro-Oeste' },
  MS: { nome: 'Mato Grosso do Sul', regiao: 'Centro-Oeste' },
  MG: { nome: 'Minas Gerais', regiao: 'Sudeste' },
  PA: { nome: 'Pará', regiao: 'Norte' },
  PB: { nome: 'Paraíba', regiao: 'Nordeste' },
  PR: { nome: 'Paraná', regiao: 'Sul' },
  PE: { nome: 'Pernambuco', regiao: 'Nordeste' },
  PI: { nome: 'Piauí', regiao: 'Nordeste' },
  RJ: { nome: 'Rio de Janeiro', regiao: 'Sudeste' },
  RN: { nome: 'Rio Grande do Norte', regiao: 'Nordeste' },
  RS: { nome: 'Rio Grande do Sul', regiao: 'Sul' },
  RO: { nome: 'Rondônia', regiao: 'Norte' },
  RR: { nome: 'Roraima', regiao: 'Norte' },
  SC: { nome: 'Santa Catarina', regiao: 'Sul' },
  SP: { nome: 'São Paulo', regiao: 'Sudeste' },
  SE: { nome: 'Sergipe', regiao: 'Nordeste' },
  TO: { nome: 'Tocantins', regiao: 'Norte' },
};

export function seedAllIfNeeded(): void {
  const now = new Date().toISOString();

  // 1. Configurações iniciais
  const cfgCount = Number(get<{ c: number }>('SELECT COUNT(*) as c FROM configuracoes')?.c ?? 0);
  if (cfgCount === 0) {
    const configs = [
      ['municipio_ativo_nome', 'Defesa Civil Municipal', 'Nome institucional da Coordenadoria Municipal configurada'],
      ['municipio_ativo_uf', 'BR', 'UF da instalação municipal'],
      ['municipio_ativo_ibge', 'Pendente', 'Código oficial IBGE (configurar nas Configurações)'],
      ['versao_app', '1.0.0', 'Versão atual do SYGMA DEFESA CIVIL AI'],
      ['modo_operacao', 'OFFLINE_FIRST', 'Modo de operação local prioritário'],
      ['alerta_ocupacao_abrigo_pct', '80', 'Percentual para alerta de proximidade de lotação'],
      ['alerta_sitrep_horas', '12', 'Prazo máximo recomendado entre SITREPs em eventos ativos'],
    ];
    for (const [k, v, d] of configs) {
      run('INSERT OR IGNORE INTO configuracoes (chave, valor, descricao, updated_at) VALUES (?, ?, ?, ?)', [k, v, d, now], true);
    }
  }

  // 2. Usuários e perfis RBAC padrão
  const userCount = Number(get<{ c: number }>('SELECT COUNT(*) as c FROM usuarios')?.c ?? 0);
  if (userCount === 0) {
    const defaultPass = bcrypt.hashSync('Sygma@2026', 10);
    const users = [
      ['Administrador Geral', 'admin@sygma.gov.br', 'ADMINISTRADOR', 'Diretor de TI e Sistemas', 'COMPDEC'],
      ['Carlos Eduardo Mendes', 'coordenador@sygma.gov.br', 'COORDENADOR', 'Coordenador Municipal de Defesa Civil', 'COMPDEC'],
      ['Mariana Oliveira Costa', 'operador@sygma.gov.br', 'SUPERVISOR', 'Supervisor de Operações de Emergência', 'Centro de Operações'],
      ['Roberto Almeida Neto', 'auditor@sygma.gov.br', 'AUDITOR', 'Auditor Interno e Compliance', 'Controladoria Municipal'],
      ['Fernanda Ribeiro Lima', 'gis@sygma.gov.br', 'ANALISTA_GIS', 'Analista de Geoprocessamento', 'Núcleo GIS'],
    ];
    for (const [nome, email, perfil, cargo, orgao] of users) {
      run(
        `INSERT OR IGNORE INTO usuarios (id, nome, email, senha_hash, perfil, cargo, orgao, ativo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [uuidv4(), nome, email, defaultPass, perfil, cargo, orgao, now, now],
        true
      );
    }
  }

  // 3. Importação REAL das 27 Siglas de UF do anexo Siglas_UF_s_13564366.txt
  const ufCount = Number(get<{ c: number }>('SELECT COUNT(*) as c FROM estados')?.c ?? 0);
  if (ufCount === 0) {
    const ufPath = path.resolve(process.cwd(), 'public/assets/aistudio/Siglas_UF_s_13564366.txt');
    let siglas: string[] = [];
    if (fs.existsSync(ufPath)) {
      siglas = fs
        .readFileSync(ufPath, 'utf8')
        .split(/\r?\n/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length === 2 && UF_INFO[s]);
    }
    if (siglas.length === 0) {
      siglas = Object.keys(UF_INFO);
    }
    for (const sigla of siglas) {
      const info = UF_INFO[sigla];
      run(
        'INSERT OR IGNORE INTO estados (sigla, nome, regiao, fonte, created_at) VALUES (?, ?, ?, ?, ?)',
        [sigla, info.nome, info.regiao, 'Anexo: Siglas_UF_s_13564366.txt', now],
        true
      );
    }
  }

  // 4. Importação REAL de todos os 5.570 municípios do anexo Munic_pios_BR_07111ba5.txt
  const munCount = Number(get<{ c: number }>('SELECT COUNT(*) as c FROM municipios')?.c ?? 0);
  if (munCount === 0) {
    const munPath = path.resolve(process.cwd(), 'public/assets/aistudio/Munic_pios_BR_07111ba5.txt');
    if (fs.existsSync(munPath)) {
      const lines = fs
        .readFileSync(munPath, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      let inseridos = 0;
      transaction(() => {
        for (const nome of lines) {
          const norm = normalizeText(nome);
          run(
            `INSERT INTO municipios (id, codigo_ibge, nome_oficial, nome_normalizado, uf, regiao, ano_referencia, fonte, is_demo, created_at, updated_at, version)
             VALUES (?, NULL, ?, ?, NULL, NULL, 'Anexo TXT', 'Anexo: Munic_pios_BR_07111ba5.txt', 0, ?, ?, 1)`,
            [uuidv4(), nome, norm, now, now],
            true
          );
          inseridos += 1;
        }
        run(
          `INSERT INTO importacoes_historico (id, catalogo, arquivo_nome, total_linhas, inseridos, atualizados, ignorados, erros, usuario_nome, created_at)
           VALUES (?, 'municipios', 'Munic_pios_BR_07111ba5.txt', ?, ?, 0, 0, 0, 'Carga Inicial Automática', ?)`,
          [uuidv4(), lines.length, inseridos, now],
          true
        );
      });
    }
  }

  // 5. Catálogos de Referência (claramente marcados com fonte e versão)
  seedReferenceCatalogs(now);

  // Banco operacional mantido em branco por padrão (sem eventos/exemplos fictícios)
  run('INSERT OR IGNORE INTO sequencias (chave, ultimo_numero, updated_at) VALUES (?, 0, ?)', ['DCM-2026', now], true);

  persistDatabase();
}

function seedReferenceCatalogs(now: string) {
  // 44 Tipos de Logradouro brasileiros
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM tipos_logradouro')?.c ?? 0) === 0) {
    const logradouros: Array<[string, string]> = [
      ['AL', 'Alameda'], ['AREA', 'Área'], ['AV', 'Avenida'], ['BC', 'Beco'], ['BL', 'Bloco'],
      ['CAM', 'Caminho'], ['CH', 'Chácara'], ['COL', 'Colônia'], ['COND', 'Condomínio'], ['CJ', 'Conjunto'],
      ['DIST', 'Distrito'], ['ESC', 'Escadaria'], ['ESP', 'Esplanada'], ['EST', 'Estação'], ['ETR', 'Estrada'],
      ['FAV', 'Favela'], ['FAZ', 'Fazenda'], ['FEI', 'Feira'], ['JDM', 'Jardim'], ['LD', 'Ladeira'],
      ['LGO', 'Lago'], ['LGA', 'Lagoa'], ['LRG', 'Largo'], ['LOT', 'Loteamento'], ['MRR', 'Morro'],
      ['NUC', 'Núcleo'], ['PRQ', 'Parque'], ['PSA', 'Passarela'], ['PAT', 'Pátio'], ['PC', 'Praça'],
      ['PR', 'Praia'], ['QD', 'Quadra'], ['REC', 'Recanto'], ['RES', 'Residencial'], ['ROD', 'Rodovia'],
      ['R', 'Rua'], ['ST', 'Setor'], ['SIT', 'Sítio'], ['TV', 'Travessa'], ['TRE', 'Trecho'],
      ['TRV', 'Trevo'], ['VAL', 'Vale'], ['VER', 'Vereda'], ['V', 'Via'],
    ];
    for (const [sigla, nome] of logradouros) {
      run(
        'INSERT OR IGNORE INTO tipos_logradouro (id, sigla, nome, fonte, created_at) VALUES (?, ?, ?, ?, ?)',
        [uuidv4(), sigla, nome, 'Referência Correios/DNE (44 tipos)', now],
        true
      );
    }
  }

  // 17 Classes de Emergência
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM classes_emergencia')?.c ?? 0) === 0) {
    const classes: Array<[string, string, string, string, string]> = [
      ['CL-01', 'Observação / Normalidade', 'Nível 0', 'Condições normais sem anormalidade registrada.', '#15803D'],
      ['CL-02', 'Atenção Hidrológica', 'Nível I', 'Elevação moderada de chuvas ou níveis fluviométricos.', '#CA8A04'],
      ['CL-03', 'Atenção Geotécnica', 'Nível I', 'Saturação de solo em encostas monitoradas.', '#CA8A04'],
      ['CL-04', 'Alagamento Localizado', 'Nível I', 'Acúmulo pontual de águas em vias urbanas.', '#D97706'],
      ['CL-05', 'Inundação Gradual (Nível I)', 'Nível I', 'Transbordamento em área restrita sem desalojados.', '#D97706'],
      ['CL-06', 'Inundação Severa (Nível II)', 'Nível II', 'Exige mobilização intermunicipal ou de múltiplos órgãos.', '#EA580C'],
      ['CL-07', 'Enxurrada com Risco de Vida', 'Nível III', 'Escoamento de alta energia em drenagem urbana ou rural.', '#DC2626'],
      ['CL-08', 'Deslizamento de Encosta', 'Nível II', 'Movimento de massa afetando vias ou edificações.', '#EA580C'],
      ['CL-09', 'Deslizamento de Grande Porte', 'Nível III', 'Comprometimento severo de área habitada ou infraestrutura.', '#B91C1C'],
      ['CL-10', 'Colapso Estrutural', 'Nível III', 'Desabamento parcial ou total de edificação ou obra de arte.', '#B91C1C'],
      ['CL-11', 'Vendaval / Granizo Severo', 'Nível II', 'Danos múltiplos a telhados, árvores e rede elétrica.', '#EA580C'],
      ['CL-12', 'Incêndio Florestal / Vegetação', 'Nível II', 'Foco de grande extensão com ameaça a comunidades ou fauna.', '#C2410C'],
      ['CL-13', 'Incêndio Urbano / Industrial', 'Nível II', 'Sinistro com fumaça densa ou risco de propagação.', '#DC2626'],
      ['CL-14', 'Acidente com Produtos Perigosos', 'Nível III', 'Vazamento químico, biológico ou radiológico.', '#991B1B'],
      ['CL-15', 'Emergência em Barragem', 'Nível IV', 'Anomalia estrutural ou risco de rompimento em maciço.', '#7F1D1D'],
      ['CL-16', 'Estiagem / Desabastecimento', 'Nível II', 'Déficit hídrico prolongado afetando abastecimento humano.', '#B45309'],
      ['CL-17', 'Situação de Emergência / Calamidade (S2ID)', 'Nível IV', 'Enquadramento formal para reconhecimento federal/estadual.', '#7F1D1D'],
    ];
    for (const [cod, nome, nivel, desc, cor] of classes) {
      run(
        'INSERT OR IGNORE INTO classes_emergencia (id, codigo, nome, nivel, descricao, cor_referencia, fonte, versao, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [uuidv4(), cod, nome, nivel, desc, cor, 'Referência Operacional (Importar planilha original)', '1.0-ref', now],
        true
      );
    }
  }

  // 7 Disponibilidades
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM disponibilidades')?.c ?? 0) === 0) {
    const disps: Array<[string, string, string, number]> = [
      ['DISP-01', 'Disponível Imediato', 'Recurso pronto para emprego imediato sem restrições.', 1],
      ['DISP-02', 'Em Prontidão / Reserva', 'Operacional e reservado para contingência.', 1],
      ['DISP-03', 'Mobilizado / Em Operação', 'Atualmente alocado em atendimento de evento.', 0],
      ['DISP-04', 'Em Manutenção Preventiva', 'Temporariamente fora de operação por revisão.', 0],
      ['DISP-05', 'Em Manutenção Corretiva', 'Avariado ou aguardando peça/reparo.', 0],
      ['DISP-06', 'Indisponível / Baixado', 'Fora de serviço por tempo indeterminado.', 0],
      ['DISP-07', 'Requisitado / Externo', 'Aguardando cessão de órgão parceiro ou locação.', 0],
    ];
    for (const [cod, nome, desc, op] of disps) {
      run(
        'INSERT OR IGNORE INTO disponibilidades (id, codigo, nome, descricao, operacional, fonte, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [uuidv4(), cod, nome, desc, op, 'Referência Disponibilidade (7 classificações)', now],
        true
      );
    }
  }

  // Unidades de medida
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM unidades')?.c ?? 0) === 0) {
    const units: Array<[string, string, string]> = [
      ['UN', 'Unidade', 'Contagem'], ['CX', 'Caixa', 'Embalagem'], ['PCT', 'Pacote', 'Embalagem'],
      ['KIT', 'Kit', 'Conjunto'], ['CEST', 'Cesta Básica', 'Humanitário'], ['KG', 'Quilograma', 'Massa'],
      ['T', 'Tonelada', 'Massa'], ['L', 'Litro', 'Volume'], ['M3', 'Metro Cúbico', 'Volume'],
      ['M', 'Metro', 'Comprimento'], ['KM', 'Quilômetro', 'Distância'], ['M2', 'Metro Quadrado', 'Área'],
      ['HA', 'Hectare', 'Área'], ['HR', 'Hora-Máquina', 'Tempo'], ['DIAR', 'Diária', 'Tempo'], ['GL', 'Galão', 'Volume'],
    ];
    for (const [sigla, nome, cat] of units) {
      run(
        'INSERT OR IGNORE INTO unidades (id, sigla, nome, categoria, fonte, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [uuidv4(), sigla, nome, cat, 'Referência Logística Nacional', now],
        true
      );
    }
  }

  // CODAR (Catálogo Referencial — pronto para importar planilha original completa de 154 itens)
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM codar')?.c ?? 0) === 0) {
    const codarRows: Array<[string, string, string, string]> = [
      ['NE.12101', 'Enchentes ou inundações graduais', 'Naturais', 'Hídricos'],
      ['NE.12102', 'Enxurradas ou inundações bruscas', 'Naturais', 'Hídricos'],
      ['NE.12103', 'Alagamentos', 'Naturais', 'Hídricos'],
      ['NE.12104', 'Inundações litorâneas provocadas por invasão do mar', 'Naturais', 'Hídricos'],
      ['NE.12201', 'Estiagem', 'Naturais', 'Climáticos'],
      ['NE.12202', 'Seca', 'Naturais', 'Climáticos'],
      ['NE.12301', 'Vendaval', 'Naturais', 'Eólicos'],
      ['NE.12302', 'Ciclone extratropical', 'Naturais', 'Eólicos'],
      ['NE.12304', 'Tornado', 'Naturais', 'Eólicos'],
      ['NE.12305', 'Vendaval muito intenso ou ciclone tropical', 'Naturais', 'Eólicos'],
      ['NE.12401', 'Granizo', 'Naturais', 'Meteóricos'],
      ['NE.12402', 'Geada', 'Naturais', 'Térmicos'],
      ['NE.12403', 'Onda de frio', 'Naturais', 'Térmicos'],
      ['NE.12404', 'Onda de calor', 'Naturais', 'Térmicos'],
      ['NE.12405', 'Tempestade de raios', 'Naturais', 'Elétricos'],
      ['NE.13101', 'Terremoto / Abalo sísmico', 'Naturais', 'Sismológicos'],
      ['NE.13201', 'Escorregamento ou deslizamento de solo/rocha', 'Naturais', 'Geológicos'],
      ['NE.13202', 'Queda de blocos e matacões', 'Naturais', 'Geológicos'],
      ['NE.13203', 'Corrida de lama / massa', 'Naturais', 'Geológicos'],
      ['NE.13204', 'Erosão fluvial (terras caídas)', 'Naturais', 'Geológicos'],
      ['NE.13205', 'Voçoroca / Ravina', 'Naturais', 'Geológicos'],
      ['NE.13206', 'Subsidência e colapso de solo', 'Naturais', 'Geológicos'],
      ['NE.14101', 'Epidemia viral / bacteriana', 'Naturais', 'Biológicos'],
      ['NE.14201', 'Pragas vegetais', 'Naturais', 'Biológicos'],
      ['HU.21101', 'Incêndio urbano em edificação', 'Humanos', 'Incêndios'],
      ['HU.21102', 'Incêndio industrial ou depósito', 'Humanos', 'Incêndios'],
      ['HU.21201', 'Incêndio florestal em área protegida', 'Humanos', 'Incêndios'],
      ['HU.21202', 'Incêndio em área rural / pastagem', 'Humanos', 'Incêndios'],
      ['HU.22101', 'Vazamento de produto químico perigoso', 'Humanos', 'Tecnológicos'],
      ['HU.22201', 'Contaminação de recursos hídricos', 'Humanos', 'Tecnológicos'],
      ['HU.23101', 'Rompimento de barragem ou dique', 'Humanos', 'Estruturais'],
      ['HU.23102', 'Colapso ou desabamento de edificação', 'Humanos', 'Estruturais'],
      ['HU.23103', 'Queda de ponte ou viaduto', 'Humanos', 'Estruturais'],
      ['HU.24101', 'Acidente rodoviário grave / produto perigoso', 'Humanos', 'Transportes'],
      ['HU.25101', 'Interrupção de fornecimento de energia elétrica', 'Humanos', 'Serviços Essenciais'],
      ['HU.25102', 'Interrupção de abastecimento de água potável', 'Humanos', 'Serviços Essenciais'],
    ];
    for (const [cod, desc, cat, grupo] of codarRows) {
      run(
        `INSERT OR IGNORE INTO codar (id, codigo, descricao, categoria, grupo, fonte, versao, vigencia, situacao, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'Catálogo Base Referencial (Importar planilha CODAR 154 itens)', 'Histórico-Ref', 'Referência Histórica', 'ATIVO', ?, ?)`,
        [uuidv4(), cod, desc, cat, grupo, now, now],
        true
      );
    }
  }

  // COBRADE (IN nº 36/2020 — independente do CODAR)
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM cobrade')?.c ?? 0) === 0) {
    const cobradeRows: Array<[string, string, string, string, string, string | null, string]> = [
      ['1.1.3.1.1', 'Queda de blocos', 'Natural', 'Geológico', 'Movimento de Massa', 'NE.13202', 'Equivalência aproximada'],
      ['1.1.3.2.1', 'Deslizamentos', 'Natural', 'Geológico', 'Movimento de Massa', 'NE.13201', 'Equivalência direta'],
      ['1.1.3.3.1', 'Corridas de Massa - Solo/Lama', 'Natural', 'Geológico', 'Movimento de Massa', 'NE.13203', 'Equivalência aproximada'],
      ['1.1.3.4.0', 'Subsidências e colapsos', 'Natural', 'Geológico', 'Movimento de Massa', 'NE.13206', 'Equivalência direta'],
      ['1.1.4.1.0', 'Erosão Costeira / Marinha', 'Natural', 'Geológico', 'Erosão', null, 'Sem equivalente direto'],
      ['1.1.4.2.0', 'Erosão de Margem Fluvial', 'Natural', 'Geológico', 'Erosão', 'NE.13204', 'Equivalência direta'],
      ['1.1.4.3.2', 'Erosão Continental - Voçorocas', 'Natural', 'Geológico', 'Erosão', 'NE.13205', 'Equivalência direta'],
      ['1.2.1.0.0', 'Inundações', 'Natural', 'Hidrológico', 'Inundações', 'NE.12101', 'Equivalência direta'],
      ['1.2.2.0.0', 'Enxurradas', 'Natural', 'Hidrológico', 'Enxurradas', 'NE.12102', 'Equivalência direta'],
      ['1.2.3.0.0', 'Alagamentos', 'Natural', 'Hidrológico', 'Alagamentos', 'NE.12103', 'Equivalência direta'],
      ['1.3.2.1.4', 'Chuvas Intensas', 'Natural', 'Meteorológico', 'Tempestades', null, 'Novo código COBRADE'],
      ['1.3.2.1.3', 'Granizo', 'Natural', 'Meteorológico', 'Tempestades', 'NE.12401', 'Equivalência direta'],
      ['1.3.2.1.1', 'Tornados', 'Natural', 'Meteorológico', 'Tempestades', 'NE.12304', 'Equivalência direta'],
      ['1.3.2.1.5', 'Vendaval', 'Natural', 'Meteorológico', 'Tempestades', 'NE.12301', 'Equivalência direta'],
      ['1.3.3.1.0', 'Onda de Calor', 'Natural', 'Meteorológico', 'Temperaturas Extremas', 'NE.12404', 'Equivalência direta'],
      ['1.3.3.2.1', 'Friagem / Geada', 'Natural', 'Meteorológico', 'Temperaturas Extremas', 'NE.12402', 'Equivalência aproximada'],
      ['1.4.1.1.0', 'Estiagem', 'Natural', 'Climatológico', 'Seca', 'NE.12201', 'Equivalência direta'],
      ['1.4.1.2.0', 'Seca', 'Natural', 'Climatológico', 'Seca', 'NE.12202', 'Equivalência direta'],
      ['1.4.1.3.2', 'Incêndio Florestal em áreas não protegidas', 'Natural', 'Climatológico', 'Incêndio Florestal', 'HU.21202', 'Reclassificado em Natural no COBRADE'],
      ['1.5.1.1.0', 'Doenças infecciosas virais', 'Natural', 'Biológico', 'Epidemias', 'NE.14101', 'Equivalência aproximada'],
      ['2.2.1.2.0', 'Liberação de produtos químicos em acidente industrial', 'Tecnológico', 'Produtos Perigosos', 'Substâncias Químicas', 'HU.22101', 'Equivalência aproximada'],
      ['2.3.2.0.0', 'Incêndios em plantas e distritos industriais', 'Tecnológico', 'Incêndios Urbanos', 'Incêndios', 'HU.21102', 'Equivalência direta'],
      ['2.4.1.0.0', 'Colapso de edificações', 'Tecnológico', 'Obras Civis', 'Colapso', 'HU.23102', 'Equivalência direta'],
      ['2.4.2.0.0', 'Rompimento/colapso de barragens', 'Tecnológico', 'Obras Civis', 'Barragens', 'HU.23101', 'Equivalência direta'],
      ['2.5.1.0.0', 'Transporte rodoviário', 'Tecnológico', 'Passageiros/Cargas', 'Acidentes', 'HU.24101', 'Equivalência aproximada'],
    ];
    for (const [cod, desc, cat, grupo, sub, eq, obs] of cobradeRows) {
      run(
        `INSERT OR IGNORE INTO cobrade (id, codigo, descricao, categoria, grupo, subgrupo, codar_equivalente, observacao_equivalencia, fonte, versao, situacao, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'COBRADE — IN nº 36/2020 (MDR/MIDR)', '2020/Vigente', 'ATIVO', ?, ?)`,
        [uuidv4(), cod, desc, cat, grupo, sub, eq, obs, now, now],
        true
      );
    }
  }

  // 50 Categorias de Recursos_DC
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM categorias_recursos')?.c ?? 0) === 0) {
    const cats = [
      'Apoio Logístico', 'Abrigo Temporário', 'Água e Saneamento', 'Alimentação Humanitária', 'Atendimento Pré-Hospitalar',
      'Barcos e Embarcações', 'Bombas de Sucção e Drenagem', 'Caminhões Basculantes', 'Caminhões-Pipa', 'Caminhões Munck / Guindaste',
      'Cobertores e Agasalhos', 'Colchões e Camas', 'Combustíveis e Lubrificantes', 'Comunicação e Rádio (VHF/UHF)', 'Cordas e Ancoragem',
      'Desencarceradores', 'Drones / VANTs', 'Eletrodomésticos de Abrigo', 'EPI — Proteção Individual', 'EPC — Proteção Coletiva',
      'Escadas e Plataformas', 'Escavadeiras e Retroescavadeiras', 'Ferramentas Manuais', 'Geradores de Energia', 'Gêneros de Higiene Pessoal',
      'GPS e Topografia', 'Iluminação Portátil / Torres', 'Informática e TI de Campo', 'Kits de Dormitório', 'Kits de Limpeza',
      'Kits Médicos e Primeiros Socorros', 'Lonagem e Cobertura Provisória', 'Materiais de Construção', 'Medicamentos Básicos', 'Motosserras e Poda',
      'Motoniveladoras', 'Pás-Carregadeiras', 'Placas e Sinalização de Risco', 'Químicos e Absorventes', 'Ração / Apoio Animal',
      'Roupas e Calçados', 'Salvamento Aquático', 'Salvamento em Altura', 'Salvamento Terrestre / BREC', 'Sistemas de Alerta / Sirenes',
      'Tendas e Coberturas', 'Tratores Agrícolas / Esteira', 'Utensílios de Cozinha', 'Veículos de Transporte Coletivo', 'Viaturas Operacionais 4x4',
    ];
    cats.forEach((nome, idx) => {
      const cod = `RDC-${String(idx + 1).padStart(2, '0')}`;
      run(
        'INSERT OR IGNORE INTO categorias_recursos (id, codigo, nome, grupo, fonte, versao, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [uuidv4(), cod, nome, 'Recursos_DC', 'Referência Recursos_DC (50 categorias — Importar planilha original)', '1.0-ref', now],
        true
      );
    });
  }

  // Tipologias de Instalações (amostra estruturada — pronta para importar as 195 linhas originais)
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM tipologias_instalacoes')?.c ?? 0) === 0) {
    const tips: Array<[string, string, string, string]> = [
      ['INS-001', 'Hospital Geral', 'Saúde', 'CRITICA'],
      ['INS-002', 'Unidade de Pronto Atendimento (UPA)', 'Saúde', 'CRITICA'],
      ['INS-003', 'Posto / Unidade Básica de Saúde (UBS)', 'Saúde', 'ALTA'],
      ['INS-004', 'Escola Municipal / Estadual', 'Educação / Abrigo', 'ALTA'],
      ['INS-005', 'Creche / Educação Infantil', 'Educação', 'ALTA'],
      ['INS-006', 'Ginásio Poliesportivo', 'Abrigo / Apoio', 'ALTA'],
      ['INS-007', 'Centro Comunitário / CRAS', 'Assistência Social', 'ALTA'],
      ['INS-008', 'Quartel do Corpo de Bombeiros', 'Segurança / Resposta', 'CRITICA'],
      ['INS-009', 'Delegacia / Batalhão PM', 'Segurança', 'ALTA'],
      ['INS-010', 'Sede COMPDEC / Defesa Civil', 'Comando', 'CRITICA'],
      ['INS-011', 'Barragem de Contenção / Água', 'Infraestrutura Hídrica', 'CRITICA'],
      ['INS-012', 'Estação de Tratamento de Água (ETA)', 'Saneamento', 'CRITICA'],
      ['INS-013', 'Estação de Tratamento de Esgoto (ETE)', 'Saneamento', 'ALTA'],
      ['INS-014', 'Subestação de Energia Elétrica', 'Energia', 'CRITICA'],
      ['INS-015', 'Ponte / Viaduto', 'Mobilidade', 'CRITICA'],
      ['INS-016', 'Rodoviária / Terminal', 'Transporte', 'ALTA'],
      ['INS-017', 'Heliponto / Aeródromo', 'Transporte Aéreo', 'ALTA'],
      ['INS-018', 'Centro de Distribuição / Galpão Logístico', 'Logística', 'ALTA'],
      ['INS-019', 'Torre de Telecomunicações / Rádio', 'Comunicação', 'ALTA'],
      ['INS-020', 'Indústria / Armazenamento de Químicos', 'Risco Tecnológico', 'CRITICA'],
    ];
    for (const [cod, nome, cat, crit] of tips) {
      run(
        'INSERT OR IGNORE INTO tipologias_instalacoes (id, codigo, nome, categoria, criticidade, fonte, versao, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [uuidv4(), cod, nome, cat, crit, 'Catálogo Base (Importar planilha original 195 tipologias)', '1.0-ref', now],
        true
      );
    }
  }

  // Consequências (amostra estruturada — pronta para importar as 105 linhas originais)
  if (Number(get<{ c: number }>('SELECT COUNT(*) as c FROM consequencias')?.c ?? 0) === 0) {
    const cons: Array<[string, string, string]> = [
      ['CSQ-001', 'Desalojamento temporário de famílias', 'Humana'],
      ['CSQ-002', 'Desabrigamento com necessidade de abrigo público', 'Humana'],
      ['CSQ-003', 'Ferimentos leves ou graves em vítimas', 'Humana'],
      ['CSQ-004', 'Pessoas desaparecidas em área de risco', 'Humana'],
      ['CSQ-005', 'Óbitos decorrentes do desastre', 'Humana'],
      ['CSQ-006', 'Comprometimento estrutural de residências', 'Material'],
      ['CSQ-007', 'Destruição total ou parcial de pontes e passarelas', 'Material'],
      ['CSQ-008', 'Interdição de rodovias e vias urbanas', 'Infraestrutura'],
      ['CSQ-009', 'Interrupção de abastecimento de água potável', 'Serviços Essenciais'],
      ['CSQ-010', 'Queda prolongada de energia elétrica', 'Serviços Essenciais'],
      ['CSQ-011', 'Falha em telecomunicações e telefonia', 'Serviços Essenciais'],
      ['CSQ-012', 'Contaminação de solo ou curso d’água', 'Ambiental'],
      ['CSQ-013', 'Perda de produção agrícola ou pecuária', 'Econômica'],
      ['CSQ-014', 'Paralisação de unidades escolares', 'Social'],
      ['CSQ-015', 'Sobrecarga de unidades de saúde', 'Social'],
    ];
    for (const [cod, desc, cat] of cons) {
      run(
        'INSERT OR IGNORE INTO consequencias (id, codigo, descricao, categoria, fonte, versao, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [uuidv4(), cod, desc, cat, 'Catálogo Base (Importar planilha original 105 consequências)', '1.0-ref', now],
        true
      );
    }
  }
}

export function getCatalogSummary() {
  const tables = [
    'estados', 'municipios', 'codar', 'cobrade', 'classes_emergencia',
    'tipos_logradouro', 'consequencias', 'unidades', 'disponibilidades',
    'categorias_recursos', 'tipologias_instalacoes',
  ];
  const counts: Record<string, number> = {};
  for (const t of tables) {
    counts[t] = Number(get<{ c: number }>(`SELECT COUNT(*) as c FROM ${t}`)?.c ?? 0);
  }
  const recentImports = all('SELECT * FROM importacoes_historico ORDER BY created_at DESC LIMIT 10');
  return { counts, recentImports };
}
