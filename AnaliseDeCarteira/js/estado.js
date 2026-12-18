// Estado global compartilhado: carteira carregada, gráficos, cotação do dólar e listas fixas.

// ---- Listas fixas (uma fonte só para a tela, os importadores e o PDF) ----
const CATEGORIAS = [
    "Renda Variavel Brasil", "Renda Fixa Brasil", "Multimercado", "Renda Variavel Global",
    "Renda Fixa Global", "Alternativo", "Fundos Imobiliários", "Caixa"
];
const CATEGORIAS_DOLAR = ["Renda Variavel Global", "Renda Fixa Global"];
const SETORES = [
    "Agro", "Construção civil", "Diversificado", "Educação", "Eletrica", "Financeiro", "Holding",
    "Industria", "Locadoras", "Metalurgia", "Mineração", "Papel e Celulose", "Petroleo Gas E Energia",
    "Sidelurgia", "Tecnologia", "Telecomunicação", "Varejo", "Varejo Turismo", "Alimentacao", "Tesouro", "Outros"
];
// Setores de FII: sugestões ao editar (o glossário pode trazer outros, que também valem)
const SETORES_FII = [
    "Agro", "Infra", "Recebíveis", "Híbrido", "Logística", "Lajes Corporativas", "Shoppings", "Renda Urbana",
    "Hospitalar", "Residencial", "Desenvolvimento", "Hotelaria", "FOF", "Tijolo", "Papel"
];
const REGIOES = ["América do Norte", "América Latina", "Europa", "África", "Ásia", "Oceania"];
const PLANEJAMENTO_ITENS = {
    seguro_vida: "Seguro de Vida", previdencia: "Previdência", seguro_auto: "Seguro Auto",
    financiamento: "Financiamento", consorcio: "Consórcio"
};

function novoMapaCategorias() {
    const mapa = {};
    CATEGORIAS.forEach(c => mapa[c] = 0);
    return mapa;
}

// ---- Carteira carregada ----
let globalDetalheMap = {};        // { classe: { total, assets: [{ nome, valor (R$), valorUSD?, sub, extras, origem, grupo? }] } }
let globalSubclassesMap = {};
let currentPortfolio = {};        // total em R$ por classe
let totalPatrimonio = 0;
let globalGlossarioClientes = {}; // alvos por número de conta (aba Clientes do glossário)
let contaAtual = null;            // número da conta do cliente aberto

// ---- Gráficos ----
let chartEstrategia = null;
let chartSubclasses = null;
let chartGestorasFII = null;
let chartSetorFII = null;
let chartSetorGlobalRV = null;
let chartSetorGlobalRF = null;
let chartAcoesRV = null;
let chartFundosRV = null;
let chartExposicaoFII = null;

// Carrega o pacote de Mapas do Google
google.charts.load('current', { 'packages': ['geochart'] });

// ---- Dólar ----
// Ativos em dólar guardam valorUSD; o valor em R$ (a.valor) é sempre valorUSD × cotação atual.
let cotacaoDolarGlobal = 5.00;    // valor de segurança até a cotação online chegar
let origemCotacao = "padrao";     // 'padrao' | 'online' | 'manual' | 'arquivo'
