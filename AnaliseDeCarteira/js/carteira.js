// Operações na carteira: adicionar/excluir ativos, recalcular, nova carteira, salvar e abrir.

const VERSAO_ARQUIVO = 2; // 2 = guarda conta, cotação, origem dos ativos e valorUSD

// ---- Consultas rápidas ----
function temAtivosNaCarteira() {
    return Object.values(globalDetalheMap).some(d => d.assets && d.assets.length > 0);
}

function contarAtivosDeOutrasOrigens(origem) {
    return Object.values(globalDetalheMap).reduce((n, d) => n + d.assets.filter(a => a.origem !== origem).length, 0);
}

// ---- Inclusão de ativos ----
function adicionarAtivoNaCarteira(cat, ativo) {
    if (!globalDetalheMap[cat]) globalDetalheMap[cat] = { total: 0, assets: [] };
    globalDetalheMap[cat].assets.push(ativo);
}

/**
 * Troca os ativos de uma fonte (ex.: 'xp') pelos novos, mantendo os das outras fontes.
 * Carteiras salvas antes da versão 2 não têm origem: nesses, um ativo de mesmo nome e classe é considerado da mesma fonte.
 * novos: [{ cat, ativo }]. Devolve quantos ativos antigos saíram.
 */
function substituirAtivosDaOrigem(origem, novos) {
    const nomesNovos = new Set(novos.map(n => `${n.cat}||${n.ativo.nome}`));
    let removidos = 0;
    Object.keys(globalDetalheMap).forEach(cat => {
        const d = globalDetalheMap[cat];
        const antes = d.assets.length;
        d.assets = d.assets.filter(a => !(a.origem === origem || (!a.origem && nomesNovos.has(`${cat}||${a.nome}`))));
        removidos += antes - d.assets.length;
    });
    novos.forEach(n => adicionarAtivoNaCarteira(n.cat, n.ativo));
    return removidos;
}

// ---- Modal "Adicionar ativo manual" ----
function abrirModalAtivo() {
    document.getElementById('modalAtivo').style.display = 'flex';
    verificarCamposExtras();
    document.getElementById('manNome').focus();
}

// Preenche os selects de setor e região a partir das listas únicas do estado.js
document.querySelectorAll('select.lista-setores').forEach(sel => sel.insertAdjacentHTML('beforeend', SETORES.map(s => `<option value="${s}">${s}</option>`).join('')));
document.querySelectorAll('select.lista-regioes').forEach(sel => sel.insertAdjacentHTML('beforeend', REGIOES.map(r => `<option value="${r}">${r}</option>`).join('')));

function verificarCamposExtras() {
    ['camposExtraFII', 'camposExtraRV', 'camposExtraGlobal', 'camposExtraRF'].forEach(id => document.getElementById(id).style.display = 'none');
    const classe = document.getElementById('manClasse').value;
    const mostrar = {
        "Fundos Imobiliários": 'camposExtraFII', "Renda Variavel Brasil": 'camposExtraRV',
        "Renda Variavel Global": 'camposExtraGlobal', "Renda Fixa Global": 'camposExtraGlobal', "Renda Fixa Brasil": 'camposExtraRF'
    }[classe];
    if (mostrar) document.getElementById(mostrar).style.display = 'flex';
    document.getElementById('manValor').placeholder = CATEGORIAS_DOLAR.includes(classe) ? "Valor em US$" : "Valor em R$";
}

function fecharModal() {
    document.getElementById('modalAtivo').style.display = 'none';
    ['manNome', 'manValor', 'manFiiClasse', 'manFiiGestora', 'manFiiIpca', 'manFiiCdi', 'manFiiFof', 'manFiiEquity',
     'manRfEmissor', 'manRfVencimento', 'manRfTaxaValor'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    ['manGlobalSetor', 'manGlobalLocal', 'manRvClasse', 'manRvCaps'].forEach(id => document.getElementById(id).value = 'Não Classificado');
    document.getElementById('manSub').value = '';
    document.getElementById('manRfTaxaTipo').value = '% CDI';
    const taxa = document.getElementById('manRfTaxaValor');
    taxa.type = 'number';
    taxa.placeholder = 'Valor (ex: 6)';
}

function aoTrocarTipoTaxaManual(select) {
    const campo = document.getElementById('manRfTaxaValor');
    const livre = select.value === 'OUTRO';
    campo.type = livre ? 'text' : 'number';
    campo.placeholder = livre ? 'Digite a taxa livre' : 'Valor (ex: 6)';
}

function adicionarAtivoManual() {
    const nome = document.getElementById('manNome').value.trim();
    const classe = document.getElementById('manClasse').value;
    const sub = document.getElementById('manSub').value;
    const valorInput = parseFloat(document.getElementById('manValor').value) || 0;
    const v = (id) => document.getElementById(id).value;

    if (!nome || !sub) return mostrarAviso("Preencha o nome do ativo e a subclasse.", 'alerta');

    let extras = {};
    if (CATEGORIAS_DOLAR.includes(classe)) {
        extras = { setor: v('manGlobalSetor') || "Não Classificado", localizacao: v('manGlobalLocal') || "Não Classificado" };
    } else if (classe === "Fundos Imobiliários") {
        const comp = { ipca: parseFloat(v('manFiiIpca')) || 0, cdi: parseFloat(v('manFiiCdi')) || 0, fof: parseFloat(v('manFiiFof')) || 0, equity: parseFloat(v('manFiiEquity')) || 0 };
        if (comp.ipca + comp.cdi + comp.fof + comp.equity > 100) {
            return mostrarAviso("A composição do FII (IPCA + CDI + FOF + Equity) não pode passar de 100%.", 'alerta');
        }
        extras = { classeFii: v('manFiiClasse') || "-", gestora: v('manFiiGestora') || "-", comp };
    } else if (classe === "Renda Variavel Brasil") {
        extras = { classeRV: v('manRvClasse') || "Não Classificado", caps: v('manRvCaps') || "Não Classificado" };
    } else if (classe === "Renda Fixa Brasil") {
        const tipoTaxa = v('manRfTaxaTipo');
        const textoTaxa = v('manRfTaxaValor');
        let taxa = "-";
        if (tipoTaxa === "OUTRO") taxa = textoTaxa || "-";
        else {
            const n = parseFloat(textoTaxa) || 0;
            if (n > 0) taxa = {
                "% CDI": `${n}% CDI`, "CDI +": `CDI + ${n}%`, "IPCA +": `IPCA + ${n}%`,
                "PRE": `${n}% PRE`, "SELIC +": `SELIC + ${n}%`, "IGPM +": `IGPM + ${n}%`
            }[tipoTaxa];
        }
        extras = { emissor: v('manRfEmissor') || "Indefinido", vencimento: formatarDataMascara(v('manRfVencimento')) || "-", taxa };
    }

    const ativo = { nome, sub, extras, origem: 'manual' };
    if (CATEGORIAS_DOLAR.includes(classe)) ativo.valorUSD = valorInput; else ativo.valor = valorInput;
    adicionarAtivoNaCarteira(classe, ativo);

    recalcularTudoERenderizar();
    fecharModal();
    mostrarAviso(`"${nome}" adicionado em ${classe}.`, 'sucesso');
}

async function excluirAtivo(classe, index) {
    const ativo = globalDetalheMap[classe]?.assets[index];
    if (!ativo) return;
    if (!await confirmar("Excluir ativo", `Excluir "${ativo.nome}" da carteira?`, "Excluir", true)) return;
    globalDetalheMap[classe].assets.splice(index, 1);
    rerenderizarMantendoTela();
}

// ---- Recálculo geral ----
function recalcularTudoERenderizar() {
    const novaEst = novoMapaCategorias();
    const novoSub = {};
    let novoTotal = 0;

    // Classes fora da lista oficial (arquivos antigos) são reclassificadas para não sumirem das contas
    Object.keys(globalDetalheMap).forEach(cat => {
        if (CATEGORIAS.includes(cat)) return;
        const destino = normalizarClasse(cat) || "Caixa";
        globalDetalheMap[cat].assets.forEach(a => adicionarAtivoNaCarteira(destino, a));
        delete globalDetalheMap[cat];
        mostrarAviso(`Ativos da classe "${cat}" foram movidos para "${destino}".`, 'alerta');
    });

    Object.keys(globalDetalheMap).forEach(cat => {
        const d = globalDetalheMap[cat];
        d.assets.forEach(a => {
            if (typeof a.valorUSD === 'number') a.valor = a.valorUSD * cotacaoDolarGlobal;
            if (typeof a.valor !== 'number' || isNaN(a.valor)) a.valor = 0;
        });
        d.total = d.assets.reduce((s, a) => s + a.valor, 0);
        novaEst[cat] = d.total;
        novoTotal += d.total;

        d.assets.forEach(a => {
            // FIIs com composição: a parte IPCA/CDI vai para Inflação/Pós-fixada; FOF, Equity e o resto ficam em Fundo Imobiliário
            const comp = a.extras && a.extras.comp;
            if (cat === "Fundos Imobiliários" && comp) {
                const valIpca = a.valor * (comp.ipca / 100);
                const valCdi = a.valor * (comp.cdi / 100);
                const alocado = (comp.ipca + comp.cdi + comp.fof + comp.equity) / 100;
                const valFii = a.valor * Math.max(0, 1 - alocado) + a.valor * ((comp.fof + comp.equity) / 100);
                if (valIpca > 0) novoSub["Inflação"] = (novoSub["Inflação"] || 0) + valIpca;
                if (valCdi > 0) novoSub["Pós-fixada"] = (novoSub["Pós-fixada"] || 0) + valCdi;
                if (valFii > 0) novoSub["Fundo Imobiliário"] = (novoSub["Fundo Imobiliário"] || 0) + valFii;
            } else {
                const sub = padronizarSubclasse(a.sub, cat);
                novoSub[sub] = (novoSub[sub] || 0) + a.valor;
            }
        });
    });

    totalPatrimonio = Number(novoTotal.toFixed(2));
    currentPortfolio = { ...novaEst };
    globalSubclassesMap = novoSub;

    renderDashboard(novaEst, novoSub, globalDetalheMap);
}

// ---- Nova carteira ----
function limparCarteira({ manterArquivoXP = false, buscarCotacao = true } = {}) {
    globalDetalheMap = {};
    globalSubclassesMap = {};
    currentPortfolio = {};
    totalPatrimonio = 0;
    globalGrupos = {};
    globalMemoriaGrupos = {};
    gruposAbertos.clear();
    definirConta(null);
    realClientName = "---";

    document.querySelectorAll('.target-input').forEach(i => i.value = 0);
    document.getElementById('valorAporte').value = 0;
    document.querySelectorAll('.client-spec-status').forEach(s => s.value = 'Indefinido');
    document.querySelectorAll('.client-spec-note').forEach(n => n.value = '');

    if (!manterArquivoXP) {
        document.getElementById('excelFile').value = '';
        const label = document.querySelector('label[for="excelFile"]');
        label.classList.remove('loaded');
        label.innerText = "📁 Relatório Excel";
    }
    // A cotação de um arquivo antigo não vale para a carteira nova
    if (buscarCotacao && origemCotacao === 'arquivo') atualizarCotacaoHoje(true);

    recalcularTudoERenderizar();
    atualizarSomaAlvos();
    document.querySelector('.tab-btn')?.click();
}

async function novaCarteira() {
    if (temAtivosNaCarteira()) {
        const escolha = await perguntar("Nova carteira",
            "Isso limpa todos os ativos, alvos, pastas e o planejamento do cliente da tela.\nQuer salvar a carteira atual antes?", [
                { texto: "Salvar e limpar", valor: 'salvar', estilo: 'primario' },
                { texto: "Limpar sem salvar", valor: 'limpar', estilo: 'perigo' },
                { texto: "Cancelar", valor: null, estilo: 'neutro' }
            ]);
        if (!escolha) return;
        if (escolha === 'salvar') exportarProjeto();
    }
    limparCarteira();
    mostrarAviso("Carteira limpa. Pode carregar o próximo cliente.", 'sucesso');
}

// ---- Salvar / abrir (JSON) ----
function lerPlanejamento() {
    const specs = {};
    document.querySelectorAll('.client-spec-status').forEach(select => {
        const key = select.dataset.key;
        const nota = document.querySelector(`.client-spec-note[data-key="${key}"]`);
        specs[key] = { status: select.value, note: nota ? nota.value : "" };
    });
    return specs;
}

function lerAlvos() {
    const alvos = {};
    document.querySelectorAll('.target-input').forEach(input => alvos[input.dataset.cat] = parseFloat(input.value) || 0);
    return alvos;
}

function exportarProjeto() {
    const projeto = {
        versao: VERSAO_ARQUIVO,
        conta: contaAtual,
        nomeConta: realClientName,
        cotacaoDolar: cotacaoDolarGlobal,
        detalhe: globalDetalheMap,
        targets: lerAlvos(),
        aporte: parseFloat(document.getElementById('valorAporte').value) || 0,
        clientSpecs: lerPlanejamento(),
        grupos: globalGrupos,
        memoriaGrupos: globalMemoriaGrupos,
        total: totalPatrimonio,
        dataExportacao: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(projeto, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const data = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
    a.download = `carteira_${contaAtual || 'sem-conta'}_${data}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    mostrarAviso("Carteira salva no arquivo " + a.download, 'sucesso');
}

async function importarProjeto(event) {
    const file = event.target.files[0];
    if (!file) return;
    try {
        const projeto = JSON.parse(await lerArquivo(file, 'texto'));
        if (!projeto || typeof projeto.detalhe !== 'object') throw new Error("Arquivo sem a carteira");

        if (temAtivosNaCarteira() && !await confirmar("Abrir carteira salva",
            "Abrir este arquivo substitui a carteira que está na tela.", "Abrir")) return;

        limparCarteira({ buscarCotacao: !(projeto.cotacaoDolar > 0) });

        // Cotação: a do arquivo, para os números baterem com os do dia em que foi salvo
        const dataArquivo = projeto.dataExportacao ? new Date(projeto.dataExportacao).toLocaleDateString('pt-BR') : "";
        if (projeto.cotacaoDolar > 0) definirCotacao(projeto.cotacaoDolar, 'arquivo', dataArquivo ? `em ${dataArquivo}` : "");

        globalDetalheMap = projeto.detalhe || {};

        // Arquivos antigos (sem valorUSD): estima o valor em US$ pela cotação atual
        let estimados = 0;
        if (!projeto.versao) {
            CATEGORIAS_DOLAR.forEach(cat => (globalDetalheMap[cat]?.assets || []).forEach(a => {
                if (typeof a.valorUSD !== 'number') { a.valorUSD = (a.valor || 0) / cotacaoDolarGlobal; estimados++; }
            }));
        }

        globalGrupos = projeto.grupos || {};
        globalMemoriaGrupos = projeto.memoriaGrupos || {};
        Object.entries(projeto.targets || {}).forEach(([cat, valor]) => {
            const input = document.querySelector(`.target-input[data-cat="${cat}"]`);
            if (input) input.value = valor;
        });
        if (projeto.aporte) document.getElementById('valorAporte').value = projeto.aporte;
        Object.entries(projeto.clientSpecs || {}).forEach(([key, spec]) => {
            const statusEl = document.querySelector(`.client-spec-status[data-key="${key}"]`);
            const noteEl = document.querySelector(`.client-spec-note[data-key="${key}"]`);
            if (statusEl && spec) statusEl.value = spec.status;
            if (noteEl && spec) noteEl.value = spec.note || "";
        });

        contaAtual = projeto.conta || null;
        realClientName = projeto.nomeConta || (contaAtual ? "Conta: " + contaAtual : "---");
        aplicarMascaraVisibilidade();

        recalcularTudoERenderizar();
        atualizarSomaAlvos();
        mostrarAviso("Carteira carregada.", 'sucesso');
        if (estimados > 0) {
            mostrarAviso(`Este arquivo é de uma versão anterior e não tinha o valor original em US$ de ${estimados} ativos. Estimei pela cotação de hoje (R$ ${formatarCotacao(cotacaoDolarGlobal)}). Confira os valores em dólar e salve de novo.`, 'alerta', 0);
        }
    } catch (err) {
        console.error("Erro na importação:", err);
        mostrarAviso("Não consegui abrir o arquivo. Confira se é uma carteira salva por esta ferramenta (.json).", 'erro');
    } finally {
        event.target.value = '';
    }
}

// ---- Botão do Excel na barra lateral ----
document.getElementById('excelFile').addEventListener('change', function () {
    if (this.files.length > 0) {
        const label = document.querySelector('label[for="excelFile"]');
        label.classList.add('loaded');
        label.innerText = "✓ " + this.files[0].name;
        label.title = this.files[0].name;
    }
});
