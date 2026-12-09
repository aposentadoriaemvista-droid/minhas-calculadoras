// Visão Geral: gráficos, rebalanceamento, detalhamento por ativo e troca de abas.

const ABA_DA_CLASSE = {
    "Renda Variavel Brasil": "aba-rv-brasil", "Renda Fixa Brasil": "aba-rf-brasil", "Multimercado": "aba-multimercado",
    "Renda Variavel Global": "aba-rv-global", "Renda Fixa Global": "aba-rf-global", "Alternativo": "aba-alternativo",
    "Fundos Imobiliários": "aba-fiis", "Caixa": "aba-caixa"
};

function renderDashboard(estrategia, subclasses, detalhe) {
    realTxtTotal = formatarReais(totalPatrimonio);
    aplicarMascaraVisibilidade();

    // Ordena os ativos uma única vez (maior valor primeiro) para que os índices usados
    // nos botões de excluir/editar e no arrastar fiquem iguais em todas as listas
    Object.values(detalhe).forEach(d => d.assets.sort((a, b) => b.valor - a.valor));
    aplicarMemoriaGrupos(detalhe);

    const labels = Object.keys(estrategia).filter(k => estrategia[k] > 0);
    const percentuais = labels.map(k => ((estrategia[k] / (totalPatrimonio || 1)) * 100).toFixed(1));

    renderEstrategiaChart(labels, percentuais);
    renderSubclassChart(subclasses);
    atualizarRebalanceamento();
    renderAssetAccordion(detalhe);
    renderizarAbasEspecificas(detalhe);
}

function renderEstrategiaChart(labels, data) {
    const ctx = document.getElementById('chartEstrategia').getContext('2d');
    if (chartEstrategia) chartEstrategia.destroy();
    chartEstrategia = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels.map((l, i) => `${l} (${formatarPerc(parseFloat(data[i]))}%)`),
            datasets: [{ data, backgroundColor: CORES_GRAFICO, borderColor: corTema('--card-bg'), borderWidth: 3 }]
        },
        options: { maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'bottom', labels: { padding: 14, font: { size: 12 } } } } }
    });
}

function renderSubclassChart(subclasses) {
    const ctx = document.getElementById('chartSubclasses').getContext('2d');
    if (chartSubclasses) chartSubclasses.destroy();

    const cores = {
        "Pós-fixada": PALETA.petroleo, "Prefixada": PALETA.agua, "Inflação": PALETA.dourado, "Fundo Imobiliário": PALETA.salvia,
        "Ibov": PALETA.azul, "Dólar": PALETA.areia, "Multimercado": PALETA.roxo, "Alternativo": PALETA.coral
    };
    const chaves = Object.keys(subclasses);

    chartSubclasses = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: chaves.map(k => `${k} (${formatarPerc((subclasses[k] / (totalPatrimonio || 1)) * 100)}%)`),
            datasets: [{
                label: 'Volume R$',
                data: Object.values(subclasses),
                backgroundColor: chaves.map(k => cores[k] || PALETA.cinza),
                borderRadius: 6, maxBarThickness: 70
            }]
        },
        options: {
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: (c) => formatarReais(c.parsed.y) } }
            }
        }
    });
}

// ---- Alvos e rebalanceamento ----

function somaDosAlvos() {
    return [...document.querySelectorAll('.target-input')].reduce((s, i) => s + (parseFloat(i.value) || 0), 0);
}

// Mostra a soma dos alvos na barra lateral e o aviso na tabela quando não fecha 100%
function atualizarSomaAlvos() {
    const soma = Math.round(somaDosAlvos() * 100) / 100;
    const ok = Math.abs(soma - 100) < 0.01;
    const vazio = soma === 0;
    const texto = vazio ? "Defina os alvos (soma deve ser 100%)"
        : ok ? "Soma dos alvos: 100% ✓"
        : `Soma dos alvos: ${soma.toLocaleString('pt-BR')}% — ${soma < 100 ? 'faltam' : 'sobram'} ${Math.abs(100 - soma).toLocaleString('pt-BR')}%`;

    const lateral = document.getElementById('somaAlvos');
    if (lateral) {
        lateral.textContent = texto;
        lateral.className = 'soma-alvos ' + (ok ? 'soma-ok' : (vazio ? 'soma-vazia' : 'soma-erro'));
    }
    const aviso = document.getElementById('avisoAlvos');
    if (aviso) {
        aviso.style.display = (!ok && !vazio) ? 'block' : 'none';
        aviso.textContent = `⚠️ Os alvos somam ${soma.toLocaleString('pt-BR')}%, não 100%. As sugestões abaixo não vão fechar a conta até você ajustar.`;
    }
    return ok;
}

function atualizarRebalanceamento() {
    const aporte = parseFloat(document.getElementById('valorAporte').value) || 0;
    renderRebalanceTable(currentPortfolio, aporte, totalPatrimonio + aporte);
    atualizarSomaAlvos();
}

function renderRebalanceTable(estrategia, aporteTotal, totalFuturo) {
    const linhas = CATEGORIAS.map(cat => {
        const targetInput = document.querySelector(`.target-input[data-cat="${cat}"]`);
        if (!targetInput) return "";
        const alvo = parseFloat(targetInput.value) || 0;
        const atual = estrategia[cat] || 0;
        const atualPerc = (atual / (totalPatrimonio || 1)) * 100;
        const diff = (alvo / 100) * totalFuturo - atual;

        let acao = `<span class="acao-ok">✓ Dentro do alvo</span>`;
        if (diff > 0.01) {
            acao = (aporteTotal > 0 ? `<span class="badge badge-aporte">APORTE</span>` : `<span class="badge badge-ajuste">AJUSTE</span>`)
                + ` <span class="action-text">Alocar <strong>${formatarReais(diff)}</strong></span>`;
        } else if (diff < -0.01) {
            acao = `<span class="badge badge-venda">EXCEDENTE</span> <span class="action-text">Reduzir <strong>${formatarReais(Math.abs(diff))}</strong></span>`;
        }
        return `<tr><td>${cat}</td><td>${formatarPerc(atualPerc)}%</td><td>${formatarPerc(alvo, Number.isInteger(alvo) ? 0 : 1)}%</td><td>${acao}</td></tr>`;
    });
    document.getElementById('rebalanceBody').innerHTML = linhas.join('');
}

// Alvos e aporte atualizam a tabela na hora, sem precisar clicar em "Analisar"
document.querySelectorAll('.target-input').forEach(i => i.addEventListener('input', atualizarRebalanceamento));
document.getElementById('valorAporte').addEventListener('input', atualizarRebalanceamento);

// ---- Detalhamento por ativo ----

function renderAssetAccordion(detalhe) {
    const container = document.getElementById('accordionAtivos');
    const cats = Object.keys(detalhe).filter(c => detalhe[c].assets.length > 0).sort((a, b) => detalhe[b].total - detalhe[a].total);

    container.innerHTML = `<div class="titulo-com-acao"><h3>Detalhamento por ativo</h3>${cats.length ? `<button type="button" class="btn-copiar" onclick="copiarTabela(this, '#accordionAtivos')" title="Copiar todos os ativos para colar no Excel">📋 Copiar tudo</button>` : ''}</div>` + (cats.length ? "" :
        `<p class="texto-vazio">Nenhum ativo carregado. Use o Relatório Excel, a importação de planilhas ou "Adicionar Único".</p>`);

    container.innerHTML += cats.map(cat => {
        const linhas = montarLinhasAgrupadas(cat, detalhe[cat].assets, 2, (a, index) => `
            <tr>
                <td>${escaparHtml(a.nome)}${etiquetaOrigem(a)}</td>
                <td class="col-valor">
                    ${formatarReais(a.valor)}
                    <button class="btn-delete" onclick="excluirAtivo('${cat}', ${index})" title="Excluir ativo">×</button>
                </td>
            </tr>`);
        return `
            <div class="acc-item">
                <div class="acc-header" onclick="toggleAcc(this)">
                    <span class="acc-header-titulo">${cat} <span class="acc-qtd">${detalhe[cat].assets.length}</span></span>
                    <span class="acc-total">${formatarReais(detalhe[cat].total)}</span>
                </div>
                <div class="acc-content" data-acc-key="geral::${cat}">
                    ${htmlBarraGrupos(cat)}
                    <table class="data-table">${linhas}</table>
                </div>
            </div>`;
    }).join('');
}

// Etiqueta discreta com a fonte do ativo (XP, Avenue, manual...)
function etiquetaOrigem(a) {
    const nomes = { xp: 'XP', avenue: 'Avenue', manual: 'Manual', xml: 'XML', offshore: 'Offshore' };
    return a.origem && nomes[a.origem] ? ` <span class="tag-origem tag-${a.origem}">${nomes[a.origem]}</span>` : '';
}

// ---- Abas ----

function abrirAba(evento, idAba) {
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(idAba).classList.add('active');
    evento.currentTarget.classList.add('active');
}

function renderizarAbasEspecificas(detalhe) {
    Object.entries(ABA_DA_CLASSE).forEach(([cat, id]) => {
        const tabEl = document.getElementById(id);
        if (tabEl) tabEl.innerHTML = `<div class="card"><h3>${cat}</h3><p class="texto-vazio">Nenhum ativo nesta categoria.</p></div>`;
    });

    const construtores = {
        "Fundos Imobiliários": renderizarAbaFII,
        "Renda Variavel Brasil": renderizarAbaRV,
        "Renda Variavel Global": renderizarAbaGlobal,
        "Renda Fixa Global": renderizarAbaGlobal,
        "Renda Fixa Brasil": renderizarAbaRF
    };

    Object.keys(detalhe).forEach(cat => {
        const tabEl = document.getElementById(ABA_DA_CLASSE[cat]);
        if (!tabEl || detalhe[cat].assets.length === 0) return;
        (construtores[cat] || renderizarAbaPadrao)(cat, detalhe[cat], tabEl);
    });
}
