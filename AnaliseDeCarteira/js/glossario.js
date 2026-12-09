// Glossário online (Google Sheets) e regras de classificação dos ativos.

const norm = (txt) => txt ? txt.toString().replace(/\s+/g, ' ').trim() : "";

// Classifica pela seção da planilha da XP quando o ativo não está no glossário
const mapToSeven = (subclasseXp, ativo) => {
    const s = (subclasseXp || "").toLowerCase();
    const a = (ativo || "").toUpperCase();

    if (s.includes("fii") || s.includes("imobiliário") || s.includes("listados")) return "Fundos Imobiliários";

    const exata = normalizarClasse(subclasseXp);
    if (exata) return exata;

    if (a.includes("IVVB11") || a.includes("NASD11") || a.includes("WRLD11") || a.includes("BNDX11")) return "Renda Variavel Global";
    if (s.includes("ações") || s.includes("variável brasil") || s.includes("renda variável")) return "Renda Variavel Brasil";
    if (s.includes("pós-fixado") || s.includes("inflação") || s.includes("fixa") || s.includes("prefixada")) return "Renda Fixa Brasil";
    if (s.includes("multimercado")) return "Multimercado";
    if (s.includes("alternativo")) return "Alternativo";
    return "Caixa";
};

// Converte o texto de uma classe ("RV Brasil", "renda variável brasil", "FIIs"...) para uma das 8 classes oficiais.
// Devolve null se não reconhecer.
function normalizarClasse(texto) {
    if (!texto) return null;
    const t = texto.toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
    if (!t) return null;
    const exata = CATEGORIAS.find(c => c.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase() === t);
    if (exata) return exata;
    if (t.includes("FII") || t.includes("IMOBILIARIO")) return "Fundos Imobiliários";
    if (t === "RF BRASIL" || t === "RENDA FIXA") return "Renda Fixa Brasil";
    if (t === "RV BRASIL" || t === "ACOES" || t === "RENDA VARIAVEL") return "Renda Variavel Brasil";
    if (t === "RF GLOBAL" || t === "RENDA FIXA INTERNACIONAL") return "Renda Fixa Global";
    if (t === "RV GLOBAL" || t === "RENDA VARIAVEL INTERNACIONAL") return "Renda Variavel Global";
    if (t.includes("MULTIMERCADO")) return "Multimercado";
    if (t.includes("ALTERNATIVO")) return "Alternativo";
    if (t === "CAIXA") return "Caixa";
    return null;
}

const URL_GLOSSARIO = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQwj0rEui2phiCxHiXMKh6mR-X2q0VkUQMUgWBNslaYnYuQs3rEfuyuiebd8drxq9n1ZzC_dVnQXVAe/pub";
const ABAS_GLOSSARIO = {
    geral:    `${URL_GLOSSARIO}?output=csv`,
    fiis:     `${URL_GLOSSARIO}?gid=747525089&single=true&output=csv`,
    acoes:    `${URL_GLOSSARIO}?gid=1207477292&single=true&output=csv`,
    exterior: `${URL_GLOSSARIO}?gid=644052208&single=true&output=csv`,
    clientes: `${URL_GLOSSARIO}?gid=2133570502&single=true&output=csv`
};

// Lê uma aba publicada como CSV. Devolve null se a aba não estiver acessível (ex.: deixou de ser publicada).
async function lerAbaGlossario(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const texto = await res.text();
    if (/^\s*<!DOCTYPE html|^\s*<html/i.test(texto)) return null; // página de login/erro do Google, não CSV
    const wb = XLSX.read(texto, { type: 'string' });
    return wb.Sheets[wb.SheetNames[0]];
}

// Monta o dicionário { nomeDoAtivo: { cat, subclasse, extras } } e os alvos por conta (globalGlossarioClientes).
// Cada aba é lida separadamente: se uma falhar, as outras continuam valendo.
async function loadGlossaryFromDrive() {
    const dict = {};
    const falhas = [];
    const abas = {};
    await Promise.all(Object.entries(ABAS_GLOSSARIO).map(async ([nome, url]) => {
        try { abas[nome] = await lerAbaGlossario(url); }
        catch (e) { abas[nome] = null; }
        if (!abas[nome]) falhas.push(nome);
    }));
    const linhas = (nome) => abas[nome] ? XLSX.utils.sheet_to_json(abas[nome], { header: 1 }).slice(1) : [];

    // 1. Aba Geral: Ativos | Classe | Subclasse
    if (abas.geral) {
        XLSX.utils.sheet_to_json(abas.geral).forEach(row => {
            const ativo = norm(row["Ativos"] || row["ATIVOS"] || row["Ativo"]);
            if (ativo) dict[ativo] = { cat: row["Classe"] || row["CLASSE"] || "", subclasse: row["Subclasse"] || row["SUBCLASSE"] || "Outros", extras: {} };
        });
    }

    // 2. FIIs: A nome | D classe | E gestora | G-J composição (% IPCA, CDI, FOF, Equity)
    linhas('fiis').forEach(row => {
        const ativo = norm(row?.[0]);
        if (!ativo) return;
        if (!dict[ativo]) dict[ativo] = { cat: "Fundos Imobiliários", subclasse: "Fundo Imobiliário", extras: {} };
        dict[ativo].extras = {
            classeFii: row[3] || "-",
            gestora: row[4] || "-",
            comp: { ipca: lerPercentual(row[6]), cdi: lerPercentual(row[7]), fof: lerPercentual(row[8]), equity: lerPercentual(row[9]) }
        };
    });

    // 3. Ações: A nome | B setor | G caps
    linhas('acoes').forEach(row => {
        const ativo = norm(row?.[0]);
        if (!ativo) return;
        if (!dict[ativo]) dict[ativo] = { cat: "Renda Variavel Brasil", subclasse: "Ibov", extras: {} };
        dict[ativo].extras = { ...(dict[ativo].extras || {}), classeRV: row[1] || "Não Classificado", caps: row[6] || "Não Classificado" };
    });

    // 4. Exterior: A nome | B código | C setor | D país | E classe  (a Avenue identifica pelo código)
    linhas('exterior').forEach(row => {
        const nome = norm(row?.[0]);
        const codigo = norm(row?.[1]);
        const chave = (codigo || nome).toUpperCase();
        if (!chave) return;
        if (!dict[chave]) dict[chave] = { cat: normalizarClasse(row[4]) || "Renda Variavel Global", subclasse: "Dólar", extras: {} };
        dict[chave].extras = { ...(dict[chave].extras || {}), setor: row[2] || "Não Classificado", localizacao: traduzirPaisParaRegiao(row[3]) };
    });

    // 5. Clientes: alocação alvo por número de conta
    if (abas.clientes) {
        globalGlossarioClientes = {};
        XLSX.utils.sheet_to_json(abas.clientes).forEach(row => {
            const conta = row["CLIENTES"] ? row["CLIENTES"].toString().trim() : "";
            if (!conta) return;
            globalGlossarioClientes[conta] = {
                "Renda Variavel Brasil": lerPercentual(row["RV BRASIL"]),
                "Renda Fixa Brasil": lerPercentual(row["RF BRASIL"]),
                "Multimercado": lerPercentual(row["MULTIMERCADO"]),
                "Renda Variavel Global": lerPercentual(row["RV GLOBAL"]),
                "Renda Fixa Global": lerPercentual(row["RF GLOBAL"]),
                "Alternativo": lerPercentual(row["ALTERNATIVO"]),
                "Fundos Imobiliários": lerPercentual(row["FIIS"]),
                "Caixa": lerPercentual(row["CAIXA"])
            };
        });
    }

    // A aba Clientes pode ter sido tirada da publicação de propósito (privacidade): não é erro
    const falhasRelevantes = falhas.filter(f => f !== 'clientes');
    if (falhasRelevantes.length) {
        mostrarAviso(`Não consegui ler parte do glossário online (${falhasRelevantes.join(', ')}). Os ativos dessas abas serão classificados pela planilha.`, 'alerta');
    }
    const status = document.getElementById('statusGlossario');
    if (status) {
        const ok = falhasRelevantes.length === 0;
        status.textContent = ok ? `Glossário online: ✓ ${Object.keys(dict).length} ativos` : `Glossário online: ⚠ falhou (${falhasRelevantes.join(', ')})`;
        status.classList.toggle('erro', !ok);
    }
    return dict;
}

// Filtro Inteligente para as 8 Subclasses Oficiais
function padronizarSubclasse(subRaw, categoriaMain) {
    const s = (subRaw || "").toString().toLowerCase();
    
    // 1. Regras de Fundo Imobiliário
    if (s.includes("fii") || s.includes("imobiliári") || s.includes("imobiliari")) return "Fundo Imobiliário";
    
    // 2. Regras de Renda Fixa / Caixa
    if (s.includes("pós") || s.includes("pos") || s.includes("cdi") || s.includes("selic") || s.includes("di")) return "Pós-fixada";
    if (s.includes("pré") || s.includes("pre") || s.includes("fixado")) return "Prefixada";
    if (s.includes("ipca") || s.includes("inflação") || s.includes("inflacao") || s.includes("ima-b")) return "Inflação";
    
    // 3. Regras de Renda Variável Brasil
    if (s.includes("ibov") || s.includes("açõe") || s.includes("acoe") || s.includes("variável") || s.includes("variavel")) return "Ibov";
    
    // 4. Regras Globais
    if (s.includes("dólar") || s.includes("dolar") || s.includes("global") || s.includes("exterior") || s.includes("s&p") || s.includes("nasdaq")) return "Dólar";
    
    // 5. Regras Multimercado
    if (s.includes("multi")) return "Multimercado";
    
    // 6. Regras Alternativo
    if (s.includes("alternativo") || s.includes("cripto") || s.includes("coe")) return "Alternativo";

    // 7. Fallback (Plano B): Se não achou palavras-chave, usa a Categoria Principal para decidir
    switch (categoriaMain) {
        case "Fundos Imobiliários": return "Fundo Imobiliário";
        case "Renda Fixa Brasil": return "Pós-fixada"; 
        case "Renda Variavel Brasil": return "Ibov";
        case "Renda Variavel Global": 
        case "Renda Fixa Global": return "Dólar";
        case "Multimercado": return "Multimercado";
        case "Alternativo": return "Alternativo";
        case "Caixa": return "Pós-fixada";
        default: return "Pós-fixada"; // Valor seguro padrão
    }
}


// ==========================================
// MÓDULO: IMPORTAÇÃO OFFSHORE (PLANILHA EXTERNA)
// ==========================================

// 1. Dicionário de Países para as 6 Regiões do Cliente
function traduzirPaisParaRegiao(pais) {
    if (!pais) return "Não Classificado";
    const p = pais.toLowerCase().trim();
    
    const americaNorte = ['eua', 'estados unidos', 'usa', 'united states', 'canadá', 'canada', 'méxico', 'mexico'];
    const europa = ['alemanha', 'inglaterra', 'reino unido', 'uk', 'frança', 'espanha', 'itália', 'suíça', 'europa', 'holanda', 'irlanda'];
    const amLatina = ['brasil', 'argentina', 'chile', 'colômbia', 'peru', 'uruguai', 'américa latina'];
    const asia = ['china', 'japão', 'japan', 'índia', 'india', 'coreia', 'singapura', 'ásia', 'asia', 'taiwan'];
    const oceania = ['austrália', 'australia', 'nova zelândia', 'oceania'];
    const africa = ['áfrica', 'africa', 'áfrica do sul', 'nigeria', 'egito'];

    if (americaNorte.some(x => p.includes(x))) return "América do Norte";
    if (europa.some(x => p.includes(x))) return "Europa";
    if (amLatina.some(x => p.includes(x))) return "América Latina";
    if (asia.some(x => p.includes(x))) return "Ásia";
    if (oceania.some(x => p.includes(x))) return "Oceania";
    if (africa.some(x => p.includes(x))) return "África";

    return "Não Classificado"; 
}
