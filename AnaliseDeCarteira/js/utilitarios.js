// Funções auxiliares: datas, números, nomes de emissores.

// Função para traduzir a data "quebrada" do Excel
// Função auxiliar para traduzir a data do Excel
function formatarDataExcel(valor) {
    if (!valor) return "-";
    if (typeof valor === 'number') {
        const data = new Date(Math.round((valor - 25569) * 86400 * 1000));
        data.setMinutes(data.getMinutes() + data.getTimezoneOffset());
        return `${data.getDate().toString().padStart(2, '0')}/${(data.getMonth()+1).toString().padStart(2, '0')}/${data.getFullYear()}`;
    }
    return valor.toString().trim();
}

// Corretor Inteligente de Porcentagens e Decimais (Para Alocação Alvo)
function lerPercentual(valor) {
    if (valor === undefined || valor === null || valor === "") return 0;
    
    let str = valor.toString().trim();
    
    // 1. Se a pessoa digitou com "%" (Ex: "40%" ou "17,5%")
    if (str.includes('%')) {
        str = str.replace('%', ''); // Arranca o símbolo para não atrapalhar
    } 
    // 2. Se o Excel transformou matematicamente "40%" em "0.4"
    else if (typeof valor === 'number' && valor > 0 && valor < 1) {
        return valor * 100; // Multiplica para voltar a ser 40
    }

    // 3. Lida com o problema da vírgula brasileira (transforma "17,5" em "17.5")
    str = str.replace(',', '.');

    // 4. Converte o texto limpo para número real com segurança
    return parseFloat(str) || 0;
}
// Corretor Inteligente de Datas (Coloca as barras "/" automaticamente)
function formatarDataMascara(str) {
    if (!str || str === "-") return "-";
    let nums = str.replace(/\D/g, ''); // Arranca tudo que não for número
    if (nums.length === 8) {
        return `${nums.substring(0,2)}/${nums.substring(2,4)}/${nums.substring(4,8)}`;
    } else if (nums.length === 6) {
        return `${nums.substring(0,2)}/${nums.substring(2,4)}/20${nums.substring(4,6)}`;
    }
    return str; // Retorna original se já tiver formatado certo
}

// 1. Dicionário Inteligente que une diferentes formas de escrever o mesmo banco
function limparNomeEmissor(emissor) {
    if (!emissor || emissor === "-") return "Indefinido";
    let nome = emissor.toString().toUpperCase();
    
    // Remove siglas de produtos que poluem o nome (CDB, LCA, LCI, etc.)
    const siglas = ['CDB', 'LCI', 'LCA', 'LCD', 'LC', 'RDB', 'CRA', 'CRI', 'DEB', 'LF', 'LIG', 'CDCA'];
    siglas.forEach(sigla => {
        const regex = new RegExp(`\\b${sigla}\\b`, 'g');
        nome = nome.replace(regex, '');
    });
    
    // Limpa caracteres especiais, hífens soltos e espaços duplos
    nome = nome.replace(/^[-/\s]+/, '').replace(/[-/\s]+$/, '').replace(/\s+/g, ' ').trim();
    
    // Dicionário de Agrupamento Institucional
    if (nome.includes("MASTER") || nome.includes("WILL")) return "BANCO MASTER";
    if (nome.includes("C6")) return "BANCO C6";
    if (nome.includes("BTG")) return "BTG PACTUAL";
    if (nome.includes("XP") || nome.includes("X P")) return "XP INVESTIMENTOS";
    if (nome.includes("ITAU") || nome.includes("ITAÚ")) return "ITAÚ UNIBANCO";
    if (nome.includes("BRADESCO")) return "BANCO BRADESCO";
    if (nome.includes("SANTANDER")) return "BANCO SANTANDER";
    if (nome.includes("SAFRA")) return "BANCO SAFRA";
    if (nome.includes("DAYCOVAL")) return "BANCO DAYCOVAL";
    if (nome.includes("PINE")) return "BANCO PINE";
    if (nome.includes("BMG")) return "BANCO BMG";
    if (nome.includes("BV") || nome.includes("VOTORANTIM")) return "BANCO BV";
    if (nome.includes("PAN")) return "BANCO PAN";
    if (nome.includes("ORIGINAL")) return "BANCO ORIGINAL";
    if (nome.includes("INTER")) return "BANCO INTER";
    if (nome.includes("BRB")) return "BANCO BRB";
    if (nome.includes("FIBRA")) return "BANCO FIBRA";
    if (nome.includes("ABC")) return "BANCO ABC";
    if (nome.includes("ALFA")) return "BANCO ALFA";
    if (nome.includes("RICO")) return "RICO INVESTIMENTOS";
    if (nome.includes("NUBANK") || nome.includes("NU PAGAMENTOS") || nome.includes("NU")) return "NUBANK";
    if (nome.includes("CAIXA") || nome.includes("CEF")) return "CAIXA ECONOMICA FEDERAL";
    if (nome.includes("BANCO DO BRASIL")) return "BANCO DO BRASIL";
    if (nome.includes("ANDBANK")) return "ANDBANK";
    if (nome.includes("BNDES")) return "BNDES";
    if (nome.includes("TESOURO") || nome.includes("NTN") || nome.includes("LTN") || nome.includes("LFT")) return "TESOURO NACIONAL";

    return nome || "Outros";
}

// 2. Extrai o banco do Excel e já aplica a limpeza
function extrairBanco(nome) { 
    if (!nome) return "Outros";
    let nomeLimpo = nome.toUpperCase()
        .replace(/\s*-\s*\d{2}\/\d{2}\/\d{2,4}/g, '') // Tira datas como "- 12/12/2025"
        .replace(/\s*-\s*[A-ZÇ]{3}\s*[\/-]\s*\d{2,4}/gi, '') // Tira "- MAI/2025"
        .replace(/\s+-\s+$/, '') // Tira hífens no final
        .trim();

    return limparNomeEmissor(nomeLimpo); // Passa no filtro de agrupamento
}

// ---- Formatação de dinheiro ----
function formatarReais(v) {
    return `R$ ${(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatarDolar(v) {
    return `US$ ${(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// Percentual com vírgula: 58,1
function formatarPerc(v, casas = 1) {
    return (Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

// Converte "R$ 1.234,56" ou número para número
function cleanV(v) {
    if (v === undefined || v === null) return 0;
    if (typeof v === 'number') return v;
    let s = v.toString().replace('R$', '').replace(/\./g, '').replace(',', '.').trim();
    return parseFloat(s) || 0;
}

function toggleAcc(el) {
    const content = el.nextElementSibling;
    content.style.display = content.style.display === 'block' ? 'none' : 'block';
}


// 1. MATEMÁTICA FINANCEIRA
function parseDataBR(dataStr) { 
    if (!dataStr || dataStr === "-") return null; 
    const p = dataStr.toString().split('/'); 
    if (p.length === 3) return new Date(p[2], p[1]-1, p[0]); 
    if (dataStr.toString().includes('-')) return new Date(dataStr);
    return null; 
}

function diffMeses(d1, d2) {
    let months = (d2.getFullYear() - d1.getFullYear()) * 12;
    months -= d1.getMonth();
    months += d2.getMonth();
    return months <= 0 ? 0 : months;
}
