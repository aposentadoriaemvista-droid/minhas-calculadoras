// Abas por classe: padrão (Multimercado, Alternativo, Caixa), FIIs, Renda Variável Brasil e Global.

const OPCOES_CAPS = ["Large", "Middle", "Small", "Híbrido", "Não Classificado"];

// ---- Peças comuns ----

function percNaClasse(valor, total) {
    return formatarPerc(total > 0 ? (valor / total) * 100 : 0);
}

function btnIcone(icone, titulo, onclick) {
    return `<button type="button" class="btn-icone" title="${titulo}" onclick="${onclick}">${icone}</button>`;
}

function btnExcluir(cat, index) {
    return `<button type="button" class="btn-delete" onclick="excluirAtivo('${cat}', ${index})" title="Excluir ativo">×</button>`;
}

function cabecalhoClasse(titulo, totalFormatado, rotulo = "Total na classe") {
    return `
        <div class="cab-classe">
            <h3>${titulo}</h3>
            <div class="cab-classe-lado">
                <button type="button" class="btn-copiar btn-calc" onclick="abrirCalculadora('${textoParaOnclick(titulo)}')" title="Calcular quanto aportar para levar ativos a uma meta">🧮 Calculadora</button>
                <button type="button" class="btn-copiar" onclick="copiarTabela(this)" title="Copiar a lista de ativos para colar no Excel">📋 Copiar</button>
                <div class="cab-classe-total"><span>${rotulo}</span><strong>${totalFormatado}</strong></div>
            </div>
        </div>`;
}

function cartaoGrafico(titulo, conteudo, cor, altura = 160, flex = 1) {
    return `
        <div class="card grafico-card" style="flex: ${flex}; border-top-color: ${cor};">
            <h4 class="grafico-titulo">${titulo}</h4>
            <div class="grafico-area" style="height: ${altura}px;">${conteudo}</div>
        </div>`;
}

function htmlTabelaBase(cat, totalFormatado, thsHTML, trsHTML, topoHTML = "") {
    return `
        <div class="card">
            ${cabecalhoClasse(cat, totalFormatado)}
            ${topoHTML}
            ${htmlBarraGrupos(cat)}
            <table class="data-table tabela-ativos">
                <thead><tr>${thsHTML}</tr></thead>
                <tbody>${trsHTML}</tbody>
            </table>
        </div>`;
}

function graficoRosca(canvas, dados, cores, legenda = 'bottom') {
    const labels = Object.keys(dados);
    const valores = Object.values(dados);
    const total = valores.reduce((s, v) => s + v, 0);
    if (!canvas || total === 0) return null;
    return new Chart(canvas.getContext('2d'), {
        type: 'doughnut',
        data: {
            labels: labels.map((nome, i) => `${nome} (${formatarPerc((valores[i] / total) * 100)}%)`),
            datasets: [{ data: valores, backgroundColor: cores, borderColor: corTema('--surface-2'), borderWidth: 2 }]
        },
        options: {
            maintainAspectRatio: false,
            plugins: { legend: { position: legenda, labels: { boxWidth: 10, font: { size: legenda === 'right' ? 10 : 9 }, padding: 10 } } }
        }
    });
}

// ---- Aba padrão ----

function renderizarAbaPadrao(cat, dadosCat, tabEl) {
    const linhas = montarLinhasAgrupadas(cat, dadosCat.assets, 5, (a, index) => `
        <tr>
            <td><strong>${escaparHtml(a.nome)}</strong>${etiquetaOrigem(a)}</td>
            <td><span class="badge badge-sub">${escaparHtml(a.sub)}</span></td>
            <td class="col-valor">${formatarReais(a.valor)}</td>
            <td class="col-perc">${percNaClasse(a.valor, dadosCat.total)}%</td>
            <td class="col-acao">${btnExcluir(cat, index)}</td>
        </tr>`);

    tabEl.innerHTML = htmlTabelaBase(cat, formatarReais(dadosCat.total),
        `<th>Ativo</th><th>Subclasse</th><th class="col-valor">Valor (R$)</th><th class="col-perc">Peso na Classe</th><th class="col-acao">Ação</th>`, linhas);
}

// ---- FIIs ----

function renderizarAbaFII(cat, dadosCat, tabEl) {
    const resumoGestoras = {}, resumoSetores = {};
    const resumoComposicao = { "IPCA": 0, "CDI": 0, "FOF": 0, "EQUITY": 0, "Outros": 0 };

    dadosCat.assets.forEach(a => {
        const gestora = a.extras?.gestora && a.extras.gestora !== "-" ? a.extras.gestora : "Outras";
        resumoGestoras[gestora] = (resumoGestoras[gestora] || 0) + a.valor;
        const setor = setorDoFII(a);
        resumoSetores[setor] = (resumoSetores[setor] || 0) + a.valor;
        const c = a.extras?.comp;
        if (c) {
            resumoComposicao.IPCA += a.valor * c.ipca / 100;
            resumoComposicao.CDI += a.valor * c.cdi / 100;
            resumoComposicao.FOF += a.valor * c.fof / 100;
            resumoComposicao.EQUITY += a.valor * c.equity / 100;
            resumoComposicao.Outros += a.valor * Math.max(0, 1 - (c.ipca + c.cdi + c.fof + c.equity) / 100);
        } else {
            resumoComposicao.Outros += a.valor;
        }
    });
    Object.keys(resumoComposicao).forEach(k => { if (resumoComposicao[k] <= 0) delete resumoComposicao[k]; });

    const topo = `
        <div class="painel-graficos">
            ${cartaoGrafico("Exposição por Setor", `<canvas id="canvasSetorFII"></canvas>`, PALETA.azul)}
            ${cartaoGrafico("Exposição por Gestora", `<canvas id="chartGestoras"></canvas>`, PALETA.petroleo)}
            ${cartaoGrafico("Composição Estratégica", `<canvas id="chartExposicaoFII"></canvas>`, PALETA.dourado)}
        </div>`;

    const etiquetasComp = (c) => {
        if (!c) return `<span class="texto-mudo">-</span>`;
        const partes = [['ipca', 'IPCA', 'comp-ipca'], ['cdi', 'CDI', 'comp-cdi'], ['fof', 'FOF', 'comp-fof'], ['equity', 'EQTY', 'comp-equity']]
            .filter(([k]) => c[k] > 0).map(([k, nome, classe]) => `<span class="tag-comp ${classe}">${c[k]}% ${nome}</span>`);
        return partes.join('') || `<span class="texto-mudo">-</span>`;
    };

    const linhas = montarLinhasAgrupadas(cat, dadosCat.assets, 8, (a, index) => `
        <tr>
            <td><strong>${escaparHtml(a.nome)}</strong>${etiquetaOrigem(a)}</td>
            <td><span class="badge badge-sub">${escaparHtml(a.sub)}</span></td>
            <td><div class="celula-editavel"><span class="badge badge-setor">${escaparHtml(setorDoFII(a))}</span>${btnIcone('✏️', 'Editar setor', `editarSetorFII('${cat}', ${index})`)}</div></td>
            <td class="texto-mudo">${escaparHtml(a.extras?.gestora || '-')}</td>
            <td><div class="celula-editavel"><div class="tags">${etiquetasComp(a.extras?.comp)}</div>${btnIcone('✏️', 'Editar composição', `editarComposicaoFII('${cat}', ${index})`)}</div></td>
            <td class="col-valor">${formatarReais(a.valor)}</td>
            <td class="col-perc">${percNaClasse(a.valor, dadosCat.total)}%</td>
            <td class="col-acao">${btnExcluir(cat, index)}</td>
        </tr>`);

    tabEl.innerHTML = htmlTabelaBase(cat, formatarReais(dadosCat.total),
        `<th>Ativo</th><th>Subclasse</th><th>Setor</th><th>Gestora</th><th>Composição</th><th class="col-valor">Valor (R$)</th><th class="col-perc">Peso</th><th class="col-acao">Ação</th>`,
        linhas, topo);

    if (chartSetorFII) chartSetorFII.destroy();
    chartSetorFII = graficoRosca(document.getElementById('canvasSetorFII'), resumoSetores, CORES_GRAFICO, 'right');
    if (chartGestorasFII) chartGestorasFII.destroy();
    chartGestorasFII = graficoRosca(document.getElementById('chartGestoras'), resumoGestoras, CORES_GRAFICO, 'right');
    if (chartExposicaoFII) chartExposicaoFII.destroy();
    chartExposicaoFII = graficoRosca(document.getElementById('chartExposicaoFII'), resumoComposicao, [PALETA.dourado, PALETA.petroleo, PALETA.roxo, PALETA.azul, PALETA.cinza]);
}

// Setor do FII (Agro, Infra, Recebíveis...): vem da coluna "Classe Fiis" do glossário, guardado em extras.classeFii
function setorDoFII(a) {
    const s = (a.extras?.classeFii || '').toString().trim();
    return s && s !== '-' ? s : 'Não Classificado';
}

function editarSetorFII(cat, index) {
    const ativo = globalDetalheMap[cat].assets[index];
    const atual = setorDoFII(ativo);
    const usados = globalDetalheMap[cat].assets.map(setorDoFII).filter(s => s !== 'Não Classificado');
    const opcoes = [...new Set([...SETORES_FII, ...usados])].sort((x, y) => x.localeCompare(y, 'pt-BR'));
    pedirTexto("Setor do FII", atual === 'Não Classificado' ? '' : atual, (valor) => {
        if (!ativo.extras) ativo.extras = {};
        ativo.extras.classeFii = valor;
        rerenderizarMantendoTela();
    }, { subtitulo: `Fundo: ${ativo.nome}`, opcoes, placeholder: "Ex: Agro, Logística, Recebíveis" });
}

function editarComposicaoFII(cat, index) {
    const ativo = globalDetalheMap[cat].assets[index];
    const c = ativo.extras?.comp || { ipca: 0, cdi: 0, fof: 0, equity: 0 };

    const dialog = document.createElement('div');
    dialog.className = 'modal-overlay';
    dialog.style.display = 'flex';
    const campo = (id, rotulo, valor) => `<div><label class="rotulo-campo">${rotulo}</label><input type="number" id="${id}" value="${valor}" class="campo-modal"></div>`;
    dialog.innerHTML = `
        <div class="modal-content">
            <h3>Editar Composição (%)</h3>
            <p class="modal-texto">Fundo: <strong>${escaparHtml(ativo.nome)}</strong></p>
            <div class="grade-2">
                ${campo('editFiiIpca', '% IPCA', c.ipca)}${campo('editFiiCdi', '% CDI', c.cdi)}
                ${campo('editFiiFof', '% FOF', c.fof)}${campo('editFiiEquity', '% EQUITY', c.equity)}
            </div>
            <div class="modal-actions">
                <button class="btn-upload" id="btnSalvarEditComp">Salvar</button>
                <button class="btn-upload danger" id="btnCancelarEditComp">Cancelar</button>
            </div>
        </div>`;
    document.body.appendChild(dialog);

    document.getElementById('btnSalvarEditComp').onclick = () => {
        const n = (id) => parseFloat(document.getElementById(id).value) || 0;
        const comp = { ipca: n('editFiiIpca'), cdi: n('editFiiCdi'), fof: n('editFiiFof'), equity: n('editFiiEquity') };
        if (comp.ipca + comp.cdi + comp.fof + comp.equity > 100) {
            return mostrarAviso("A soma das porcentagens não pode passar de 100%.", 'alerta');
        }
        if (!ativo.extras) ativo.extras = {};
        ativo.extras.comp = comp;
        dialog.remove();
        rerenderizarMantendoTela();
    };
    document.getElementById('btnCancelarEditComp').onclick = () => dialog.remove();
}

// ---- Renda Variável Brasil (ações × fundos) ----

function ehFundoRV(nome) {
    const n = nome.toUpperCase();
    return n.includes(" FIA") || n.includes("FUNDO") || n.includes("FIC ") || n.includes("CAPITAL") || (n.length > 6 && n.includes(" "));
}

function renderizarAbaRV(cat, dadosCat, tabEl) {
    const acoes = [], fundos = [];
    const resumoSetores = {}, resumoCaps = {};

    dadosCat.assets.forEach(a => {
        const caps = a.extras?.caps && a.extras.caps !== "-" ? a.extras.caps : "Não Classificado";
        resumoCaps[caps] = (resumoCaps[caps] || 0) + a.valor;
        if (ehFundoRV(a.nome)) fundos.push(a);
        else {
            acoes.push(a);
            const setor = a.extras?.classeRV && a.extras.classeRV !== "-" ? a.extras.classeRV : "Não Classificado";
            resumoSetores[setor] = (resumoSetores[setor] || 0) + a.valor;
        }
    });

    const tabela = (lista, isFundo) => {
        const cols = isFundo ? 5 : 6;
        const linhas = montarLinhasAgrupadas(cat, lista, cols, (a, index) => {
            const caps = `<div class="celula-editavel"><span class="badge badge-caps">${escaparHtml(a.extras?.caps || 'Não Classificado')}</span>${btnIcone('✏️', 'Editar caps', `editarCampoRV('${cat}', ${index}, 'caps')`)}</div>`;
            const setor = `<div class="celula-editavel"><span class="badge badge-setor">${escaparHtml(a.extras?.classeRV || 'Não Classificado')}</span>${btnIcone('✏️', 'Editar setor', `editarCampoRV('${cat}', ${index}, 'classeRV')`)}</div>`;
            return `
                <tr>
                    <td><strong>${escaparHtml(a.nome)}</strong>${etiquetaOrigem(a)}</td>
                    ${isFundo ? `<td>${caps}</td>` : `<td>${setor}</td><td>${caps}</td>`}
                    <td class="col-valor">${formatarReais(a.valor)}</td>
                    <td class="col-perc">${percNaClasse(a.valor, dadosCat.total)}%</td>
                    <td class="col-acao">${btnExcluir(cat, index)}</td>
                </tr>`;
        });
        return linhas || `<tr><td colspan="${cols}" class="texto-vazio centro">Nenhum ativo alocado.</td></tr>`;
    };

    const secao = (chave, titulo, cor, cabecalho, corpo) => `
        <div class="acc-item acc-secao">
            <div class="acc-header" onclick="toggleAcc(this)">
                <span class="acc-header-titulo" style="color: ${cor};">${titulo}</span>
            </div>
            <div class="acc-content acc-tabela" data-acc-key="${chave}" style="display: block;">
                <table class="data-table tabela-ativos"><thead><tr>${cabecalho}</tr></thead><tbody>${corpo}</tbody></table>
            </div>
        </div>`;

    tabEl.innerHTML = `
        <div class="card">
            ${cabecalhoClasse(cat, formatarReais(dadosCat.total))}
            <div class="painel-graficos">
                ${cartaoGrafico("Ações: Exposição por Setor", `<canvas id="chartSetoresRV"></canvas>`, PALETA.azul, 220)}
                ${cartaoGrafico("Carteira Total RV: Exposição por Caps", `<canvas id="chartCapsFundos"></canvas>`, PALETA.roxo, 220)}
            </div>
            ${htmlBarraGrupos(cat)}
            ${secao('rv::acoes', '📈 Ações Diretas', 'var(--azul)',
                `<th>Ação</th><th>Setor</th><th>Estratégia (Caps)</th><th class="col-valor">Valor (R$)</th><th class="col-perc">Peso</th><th class="col-acao">Ação</th>`, tabela(acoes, false))}
            ${secao('rv::fundos', '📊 Fundos de Ações (FIA)', 'var(--roxo)',
                `<th>Fundo</th><th>Estratégia (Caps)</th><th class="col-valor">Valor (R$)</th><th class="col-perc">Peso</th><th class="col-acao">Ação</th>`, tabela(fundos, true))}
        </div>`;

    const cores = CORES_GRAFICO;
    if (chartAcoesRV) chartAcoesRV.destroy();
    chartAcoesRV = graficoRosca(document.getElementById('chartSetoresRV'), resumoSetores, cores);
    if (chartFundosRV) chartFundosRV.destroy();
    chartFundosRV = graficoRosca(document.getElementById('chartCapsFundos'), resumoCaps, cores);
}

function editarCampoRV(cat, index, campo) {
    const ativo = globalDetalheMap[cat].assets[index];
    const ehCaps = campo === 'caps';
    pedirTexto(ehCaps ? "Capitalização (Caps)" : "Setor da ação", ativo.extras?.[campo] || '', (valor) => {
        if (!ativo.extras) ativo.extras = {};
        ativo.extras[campo] = valor;
        rerenderizarMantendoTela();
    }, { subtitulo: `Ativo: ${ativo.nome}`, opcoes: ehCaps ? OPCOES_CAPS : SETORES });
}

// ---- Globais (RV e RF em dólar, com mapa) ----

function renderizarAbaGlobal(cat, dadosCat, tabEl) {
    const resumoLocais = {}, resumoSetores = {};
    let totalUSD = 0;
    dadosCat.assets.forEach(a => {
        const usd = valorEmUSD(a);
        totalUSD += usd;
        const local = a.extras?.localizacao && a.extras.localizacao !== "-" ? a.extras.localizacao : "Não Classificado";
        const setor = a.extras?.setor && a.extras.setor !== "-" ? a.extras.setor : "Não Classificado";
        resumoLocais[local] = (resumoLocais[local] || 0) + usd;
        resumoSetores[setor] = (resumoSetores[setor] || 0) + usd;
    });

    const isRV = cat === "Renda Variavel Global";
    const idSetor = isRV ? "chartSetorRV" : "chartSetorRF";
    const idMapa = isRV ? "chartGeoRV" : "chartGeoRF";
    const cor = isRV ? PALETA.dourado : PALETA.azul;

    const topo = `
        <div class="painel-graficos">
            ${cartaoGrafico("Exposição por Setor", `<canvas id="${idSetor}"></canvas>`, cor, 300)}
            ${cartaoGrafico("Distribuição Geográfica", `<div id="${idMapa}" class="mapa"></div>`, cor, 300, 1.5)}
        </div>`;

    const linhas = montarLinhasAgrupadas(cat, dadosCat.assets, 6, (a, index) => `
        <tr>
            <td><strong>${escaparHtml(a.nome)}</strong>${etiquetaOrigem(a)}</td>
            <td><div class="celula-editavel"><span class="texto-mudo">${escaparHtml(a.extras?.setor || 'Não Classificado')}</span>${btnIcone('✏️', 'Alterar setor', `editarCampoGlobal('${cat}', ${index}, 'setor')`)}</div></td>
            <td><div class="celula-editavel"><span class="badge badge-sub">${escaparHtml(a.extras?.localizacao || 'Não Classificado')}</span>${btnIcone('✏️', 'Alterar localização', `editarCampoGlobal('${cat}', ${index}, 'localizacao')`)}</div></td>
            <td class="col-valor" title="${formatarReais(a.valor)}">${formatarDolar(valorEmUSD(a))}</td>
            <td class="col-perc">${percNaClasse(a.valor, dadosCat.total)}%</td>
            <td class="col-acao">${btnExcluir(cat, index)}</td>
        </tr>`, { moeda: "US$" });

    tabEl.innerHTML = htmlTabelaBase(cat, `${formatarDolar(totalUSD)}<small>${formatarReais(dadosCat.total)}</small>`,
        `<th>Ativo</th><th>Setor</th><th>Localização</th><th class="col-valor">Valor (US$)</th><th class="col-perc">Peso</th><th class="col-acao">Ação</th>`,
        linhas, topo);

    renderChartSetorGlobal(resumoSetores, idSetor);
    renderGeoChartGlobal(resumoLocais, idMapa);
}

// Mapa-múndi por região (valores em US$)
function renderGeoChartGlobal(dadosLocais, containerId) {
    if (!window.google || !google.visualization || !google.visualization.DataTable) {
        setTimeout(() => renderGeoChartGlobal(dadosLocais, containerId), 500);
        return;
    }
    const container = document.getElementById(containerId);
    if (!container) return;

    const regioes = {
        "América do Norte": { codes: ["021"], index: 1 },
        "América Latina": { codes: ["005", "013", "029"], index: 2 },
        "Europa": { codes: ["154", "155", "151", "039"], index: 3 },
        "África": { codes: ["015", "014", "011", "018", "017"], index: 4 },
        "Ásia": { codes: ["143", "030", "034", "035", "145"], index: 5 },
        "Oceania": { codes: ["053", "054", "057", "061"], index: 6 }
    };

    const data = new google.visualization.DataTable();
    data.addColumn('string', 'Região');
    data.addColumn('number', 'Alocado');
    let temDados = false;
    Object.entries(dadosLocais).forEach(([local, usd]) => {
        const cfg = regioes[local];
        if (!cfg || usd <= 0) return;
        cfg.codes.forEach(code => data.addRow([{ v: code, f: local }, { v: cfg.index, f: formatarDolar(usd) }]));
        temDados = true;
    });
    if (!temDados) data.addRow(['001', 0]);

    new google.visualization.GeoChart(container).draw(data, {
        displayMode: 'regions', resolution: 'subcontinents', backgroundColor: 'transparent', datalessRegionColor: corTema('--surface-3'),
        colorAxis: { values: [1, 2, 3, 4, 5, 6], colors: CORES_GRAFICO.slice(0, 6) },
        legend: 'none', tooltip: { textStyle: { color: '#1f2937' }, showColorCode: true }
    });
}

function renderChartSetorGlobal(dadosSetores, canvasId) {
    const cores = CORES_GRAFICO;
    const grafico = graficoRosca(document.getElementById(canvasId), dadosSetores, cores);
    if (canvasId === "chartSetorRV") { if (chartSetorGlobalRV) chartSetorGlobalRV.destroy(); chartSetorGlobalRV = grafico; }
    else { if (chartSetorGlobalRF) chartSetorGlobalRF.destroy(); chartSetorGlobalRF = grafico; }
}

function editarCampoGlobal(cat, index, campo) {
    const ativo = globalDetalheMap[cat].assets[index];
    const isSetor = campo === 'setor';
    const lista = isSetor ? SETORES : REGIOES;

    const dialog = document.createElement('div');
    dialog.className = 'modal-overlay';
    dialog.style.display = 'flex';
    dialog.innerHTML = `
        <div class="modal-content">
            <h3>Editar ${isSetor ? 'Setor' : 'Localização'}</h3>
            <p class="modal-texto">Ativo: <strong>${escaparHtml(ativo.nome)}</strong></p>
            <select id="tempEditSelect" class="campo-modal">
                <option value="Não Classificado">Não Classificado</option>
                ${lista.map(s => `<option value="${s}">${s}</option>`).join('')}
            </select>
            <div class="modal-actions">
                <button class="btn-upload" id="btnSalvarEdit">Salvar</button>
                <button class="btn-upload danger" id="btnCancelarEdit">Cancelar</button>
            </div>
        </div>`;
    document.body.appendChild(dialog);
    document.getElementById('tempEditSelect').value = ativo.extras?.[campo] || 'Não Classificado';

    document.getElementById('btnSalvarEdit').onclick = () => {
        if (!ativo.extras) ativo.extras = {};
        ativo.extras[campo] = document.getElementById('tempEditSelect').value;
        dialog.remove();
        rerenderizarMantendoTela();
    };
    document.getElementById('btnCancelarEdit').onclick = () => dialog.remove();
}
