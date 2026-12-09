// Aba de Renda Fixa Brasil: projeções, fluxo de vencimentos, exposição ao FGC, juros mensais e tabelas.

const LIMITE_FGC = 250000;

let refChartFluxoAnual = null;
let refChartFluxoMensal = null;

// Premissas da aba. Ficam guardadas aqui para não voltarem ao padrão quando a tela é redesenhada.
const paramsRF = {
    cdi: 13, ipca: 5, selic: 13, igpm: 5,
    taxaSimulacao: 15,      // taxa do novo aporte (% a.a.) usada no potencial de aporte do FGC
    anoAlvo: "MAX",         // vencimento do novo aporte
    aliquotaIR: 15          // IR dos juros dos títulos tributados
};

function atualizarParamRF(campo, valor, cat) {
    paramsRF[campo] = campo === 'anoAlvo' ? valor : (parseFloat(valor) || 0);
    atualizarGraficosRF(cat);
}

// ---- Matemática ----

// Taxa anual (decimal) a partir do texto da taxa: "110% CDI", "CDI + 2%", "IPCA + 6%", "12,5% PRE"...
function estimarTaxaAnual(taxaStr, p = paramsRF) {
    if (!taxaStr || taxaStr === "-") return p.cdi / 100;
    const t = taxaStr.toUpperCase().replace(/\s/g, '').replace(',', '.');
    const spread = () => { const m = t.match(/([+\-])(\d+\.?\d*)/); return m ? (m[1] === '-' ? -1 : 1) * parseFloat(m[2]) : 0; };

    if (t.includes('CDI')) {
        const pct = t.match(/(\d+\.?\d*)%CDI|CDI(\d+\.?\d*)%$/);
        if (pct && !t.includes('+')) return (p.cdi / 100) * (parseFloat(pct[1] || pct[2]) / 100);
        if (t.includes('+')) return (p.cdi + spread()) / 100;
        const soNumero = t.match(/(\d+\.?\d*)%/);
        return soNumero ? (p.cdi / 100) * (parseFloat(soNumero[1]) / 100) : p.cdi / 100;
    }
    if (t.includes('IPCA') || t.includes('IPC-A')) return (p.ipca + spread()) / 100;
    if (t.includes('SELIC') || t.includes('LFT')) return (p.selic + spread()) / 100;
    if (t.includes('IGPM') || t.includes('IGP-M')) return (p.igpm + spread()) / 100;

    const val = parseFloat(t.replace('%', ''));
    return isNaN(val) ? p.cdi / 100 : val / 100;
}

function pagaCupom(ativo) {
    const n = ativo.nome.toUpperCase();
    return n.includes("CUPOM") || n.includes("MENSAL") || n.includes("JUROS");
}

// Valor projetado de um ativo numa data futura (0 se já tiver vencido antes dela)
function calcularValorProjetadoEmData(ativo, dataFutura, p = paramsRF) {
    const hoje = new Date();
    const vencimento = parseDataBR(ativo.extras?.vencimento);
    if (!vencimento || vencimento < dataFutura) return 0;
    if (dataFutura <= hoje || pagaCupom(ativo)) return ativo.valor;
    const taxaMensal = Math.pow(1 + estimarTaxaAnual(ativo.extras?.taxa, p), 1 / 12) - 1;
    return ativo.valor * Math.pow(1 + taxaMensal, diffMeses(hoje, dataFutura));
}

function calcularValorNoVencimento(ativo, p = paramsRF) {
    const vencimento = parseDataBR(ativo.extras?.vencimento);
    if (!vencimento || vencimento <= new Date() || pagaCupom(ativo)) return ativo.valor;
    const taxaMensal = Math.pow(1 + estimarTaxaAnual(ativo.extras?.taxa, p), 1 / 12) - 1;
    return ativo.valor * Math.pow(1 + taxaMensal, diffMeses(new Date(), vencimento));
}

// FGC: CDB, LCI, LCA, LCD, LC, RDB | Crédito privado e Tesouro | Fundos e outros
function classificarAtivoRF(nome) {
    const n = nome.toUpperCase();
    if (/\b(CDB|LCI|LCA|LCD|LC|RDB)\b/.test(n)) return "FGC";
    if (/\b(CRA|CRI|DEB|DEBENTURE|LF|LFS|LIG|CDCA|NTN|NTN-B|NTN-F|LTN|LFT|TESOURO)\b/.test(n)) return "CP_TESOURO";
    return "FUNDOS";
}

// Pessoa física não paga IR em LCI, LCA, LCD, LIG, CRI, CRA e debêntures incentivadas
function ehIsentoIR(ativo) {
    const texto = `${ativo.nome} ${ativo.extras?.taxa || ''}`.toUpperCase();
    return /\b(LCI|LCA|LCD|LIG|CRI|CRA)\b/.test(texto) || texto.includes("INCENTIVAD") || texto.includes("12.431");
}

/**
 * Exposição ao FGC por instituição e quanto ainda cabe de aporte sem passar do teto,
 * considerando o crescimento dos títulos até cada vencimento.
 * Devolve [{ banco, total, percentualUso, potencialAporte }] do maior para o menor.
 */
function calcularExposicaoFGC(ativos, p = paramsRF) {
    const porBanco = {};
    ativos.filter(a => classificarAtivoRF(a.nome) === "FGC").forEach(a => {
        const banco = limparNomeEmissor(a.extras?.emissor || "Indefinido");
        if (!porBanco[banco]) porBanco[banco] = { total: 0, ativos: [] };
        porBanco[banco].total += a.valor;
        porBanco[banco].ativos.push(a);
    });

    const hoje = new Date();
    const dataAlvo = p.anoAlvo === "MAX" ? new Date(3000, 11, 31) : new Date(parseInt(p.anoAlvo, 10), 11, 31);
    const taxaSimMensal = Math.pow(1 + p.taxaSimulacao / 100, 1 / 12) - 1;

    return Object.entries(porBanco).filter(([, b]) => b.total > 0).map(([banco, b]) => {
        let potencial = Math.max(0, LIMITE_FGC - b.total);

        // Datas em que o saldo do banco é maior: cada vencimento até o ano alvo e o próprio vencimento do aporte
        let datas = b.ativos.map(a => parseDataBR(a.extras?.vencimento)).filter(d => d && d >= hoje && d <= dataAlvo);
        if (p.anoAlvo !== "MAX" && dataAlvo >= hoje) datas.push(dataAlvo);
        datas = [...new Set(datas.map(d => d.getTime()))].map(t => new Date(t));

        if (datas.length > 0) {
            potencial = Infinity;
            datas.forEach(data => {
                const saldo = b.ativos.reduce((s, a) => s + calcularValorProjetadoEmData(a, data, p), 0);
                const folga = Math.max(0, LIMITE_FGC - saldo);
                potencial = Math.min(potencial, folga / Math.pow(1 + taxaSimMensal, diffMeses(hoje, data)));
            });
        }
        return { banco, total: b.total, percentualUso: Math.min(100, (b.total / LIMITE_FGC) * 100), potencialAporte: Math.max(0, potencial) };
    }).sort((x, y) => y.total - x.total);
}

// Juros mensais líquidos dos títulos que pagam cupom
function calcularJurosMensais(ativos, p = paramsRF) {
    return ativos.filter(pagaCupom).map(a => {
        const isento = ehIsentoIR(a);
        const bruto = (a.valor * estimarTaxaAnual(a.extras?.taxa, p)) / 12;
        const aliquota = isento ? 0 : p.aliquotaIR;
        return { ativo: a, bruto, liquido: bruto * (1 - aliquota / 100), isento, aliquota };
    });
}

// ---- Tela ----

function campoParamRF(cat, campo, rotulo, destaque = false) {
    return `
        <div class="param-rf${destaque ? ' destaque' : ''}">
            <label>${rotulo}</label>
            <input type="number" step="0.1" value="${paramsRF[campo]}" onchange="atualizarParamRF('${campo}', this.value, '${cat}')">
        </div>`;
}

function renderizarAbaRF(cat, dadosCat, tabEl) {
    const anoAtual = new Date().getFullYear();
    const anos = Array.from({ length: 11 }, (_, i) => anoAtual + i);
    if (paramsRF.anoAlvo !== "MAX" && parseInt(paramsRF.anoAlvo, 10) < anoAtual) paramsRF.anoAlvo = "MAX";
    const opcoesAno = [`<option value="MAX">Sempre</option>`, ...anos.map(a => `<option value="${a}">${a}</option>`)].join('');
    const opcoesIR = [22.5, 20, 17.5, 15].map(v => `<option value="${v}">${v.toLocaleString('pt-BR')}%</option>`).join('');

    const secao = (id, titulo, cor) => `
        <div class="acc-item acc-secao">
            <div class="acc-header" onclick="toggleAcc(this)"><span class="acc-header-titulo" style="color: ${cor};">${titulo}</span></div>
            <div class="acc-content acc-tabela" id="${id}"></div>
        </div>`;

    tabEl.innerHTML = `
        <div class="card">
            ${cabecalhoClasse(cat, formatarReais(dadosCat.total), "Patrimônio presente")}
            <div class="params-rf">
                ${campoParamRF(cat, 'cdi', 'Projeção CDI (% a.a.)')}
                ${campoParamRF(cat, 'ipca', 'Projeção IPCA (% a.a.)')}
                ${campoParamRF(cat, 'selic', 'Projeção Selic (% a.a.)')}
                ${campoParamRF(cat, 'igpm', 'Projeção IGPM (% a.a.)')}
                <div class="param-rf">
                    <label title="Alíquota de IR dos títulos tributados (tabela regressiva pelo tempo de aplicação). LCI, LCA, CRI, CRA e incentivadas são isentos.">IR dos tributados</label>
                    <select id="aliquotaIR" onchange="atualizarParamRF('aliquotaIR', this.value, '${cat}')">${opcoesIR}</select>
                </div>
                <div class="separador-vertical"></div>
                ${campoParamRF(cat, 'taxaSimulacao', 'Taxa do Novo Aporte (% a.a.)', true)}
                <div class="param-rf destaque">
                    <label>Venc. do Aporte</label>
                    <select id="anoAlvoFGC" onchange="atualizarParamRF('anoAlvo', this.value, '${cat}')">${opcoesAno}</select>
                </div>
            </div>
        </div>

        <div class="linha-cards">
            <div class="card" style="flex: 2; min-width: 300px;">
                <div class="titulo-com-acao">
                    <h3>Fluxo de Vencimentos (Anual)</h3>
                    <button class="btn-upload btn-pequeno" onclick="abrirFluxoMensal('${cat}')">🔎 Ver Mensal</button>
                </div>
                <div style="height: 220px; position: relative;"><canvas id="chartFluxoAnual"></canvas></div>
            </div>
            <div class="card" style="flex: 1.2; min-width: 250px;">
                <h3 class="titulo-card">Exposição FGC (Risco Emissor)</h3>
                <div id="containerFGC"></div>
            </div>
        </div>

        <div class="card">
            <div class="titulo-com-acao">
                <h3>Previsão de Juros Mensais Estimados</h3>
                <div id="totalJurosBadge" class="badge-total">Total: R$ 0,00/mês</div>
            </div>
            <div id="containerRendimentos" class="grade-juros"></div>
        </div>

        ${htmlBarraGrupos(cat)}
        ${secao('tabelaAtivosFGC', '🛡️ Renda Fixa FGC (CDB, LCI, LCA...)', 'var(--accent-primary)')}
        ${secao('tabelaAtivosCP', '🏢 Crédito Privado e Tesouro (CRA, CRI, LF...)', 'var(--gold)')}
        ${secao('tabelaAtivosFundos', '📊 Fundos de Investimento e Outros', 'var(--roxo)')}
    `;
    document.getElementById('anoAlvoFGC').value = paramsRF.anoAlvo;
    document.getElementById('aliquotaIR').value = paramsRF.aliquotaIR;
    atualizarGraficosRF(cat);
}

function atualizarGraficosRF(cat) {
    const dadosCat = globalDetalheMap[cat];
    if (!dadosCat) return;
    const ativos = dadosCat.assets;

    // A) Fluxo anual (só títulos com vencimento)
    const porAno = {};
    ativos.forEach(a => {
        const dt = parseDataBR(a.extras?.vencimento);
        if (dt) porAno[dt.getFullYear()] = (porAno[dt.getFullYear()] || 0) + calcularValorNoVencimento(a);
    });
    const anos = Object.keys(porAno).sort();
    const canvas = document.getElementById('chartFluxoAnual');
    if (canvas) {
        if (refChartFluxoAnual) refChartFluxoAnual.destroy();
        refChartFluxoAnual = new Chart(canvas, {
            type: 'bar',
            data: { labels: anos, datasets: [{ label: 'Vencimentos Projetados (R$)', data: anos.map(a => porAno[a]), backgroundColor: PALETA.petroleo, borderRadius: 6, maxBarThickness: 60 }] },
            options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => formatarReais(c.parsed.y) } } } }
        });
    }

    // B) FGC
    const fgc = calcularExposicaoFGC(ativos);
    document.getElementById('containerFGC').innerHTML = fgc.length ? fgc.map(b => {
        const cor = b.percentualUso >= 100 ? 'var(--danger)' : (b.percentualUso > 80 ? 'var(--warning)' : 'var(--accent-primary)');
        const corAporte = b.potencialAporte > 0 ? 'var(--success)' : 'var(--danger)';
        const rotulo = paramsRF.anoAlvo === "MAX" ? "Potencial de Aporte Hoje" : `Aporte p/ ${paramsRF.anoAlvo}`;
        return `
            <div class="fgc-banco">
                <div class="fgc-linha"><span>${escaparHtml(b.banco)}</span><span style="color: ${cor};">${formatarReais(b.total)}</span></div>
                <div class="fgc-barra"><div style="width: ${b.percentualUso}%; background: ${cor};"></div></div>
                <div class="fgc-rodape"><span>${formatarPerc(b.percentualUso)}% do teto</span><span>${rotulo}: <strong style="color: ${corAporte};">${formatarReais(b.potencialAporte)}</strong></span></div>
            </div>`;
    }).join('') : '<p class="texto-vazio">Nenhum ativo com garantia do FGC.</p>';

    // C) Juros mensais líquidos
    const juros = calcularJurosMensais(ativos);
    const totalJuros = juros.reduce((s, j) => s + j.liquido, 0);
    document.getElementById('totalJurosBadge').textContent = `Total: ${formatarReais(totalJuros)}/mês`;
    document.getElementById('containerRendimentos').innerHTML = juros.length ? juros.map(j => `
        <div class="card-juros">
            <div class="card-juros-nome" title="${escaparHtml(j.ativo.nome)}">${escaparHtml(j.ativo.nome)}</div>
            <div class="card-juros-valor">
                <span>${formatarReais(j.liquido)}</span>
                <small>líq./mês · ${j.isento ? 'isento de IR' : `IR ${j.aliquota.toLocaleString('pt-BR')}%`}</small>
            </div>
        </div>`).join('')
        : '<p class="texto-vazio" style="grid-column: 1 / -1;">Nenhum ativo com pagamento de cupons mensais detectado.</p>';

    // D) Tabelas por tipo
    const grupos = { FGC: [], CP_TESOURO: [], FUNDOS: [] };
    ativos.forEach(a => grupos[classificarAtivoRF(a.nome)].push(a));
    const tabela = (lista) => {
        const linhas = montarLinhasAgrupadas(cat, lista, 7, (a, index) => `
            <tr>
                <td><strong>${escaparHtml(a.nome)}</strong>${etiquetaOrigem(a)}${ehIsentoIR(a) ? ' <span class="tag-isento">isento IR</span>' : ''}</td>
                <td class="texto-mudo">${escaparHtml(a.extras?.emissor || '-')}</td>
                <td class="texto-mudo">${escaparHtml(a.extras?.vencimento || '-')}</td>
                <td class="texto-mudo">${escaparHtml(a.extras?.taxa || '-')}</td>
                <td class="col-valor">${formatarReais(a.valor)}</td>
                <td class="col-perc">${percNaClasse(a.valor, dadosCat.total)}%</td>
                <td class="col-acao">
                    ${btnIcone('🏦', 'Editar emissor', `editarCampoRF('${cat}', ${index}, 'emissor')`)}
                    ${btnIcone('📅', 'Editar vencimento', `editarCampoRF('${cat}', ${index}, 'vencimento')`)}
                    ${btnIcone('📈', 'Editar taxa', `editarCampoRF('${cat}', ${index}, 'taxa')`)}
                    ${btnExcluir(cat, index)}
                </td>
            </tr>`);
        if (!linhas) return `<p class="texto-vazio" style="padding: 15px;">Nenhum ativo nesta categoria.</p>`;
        return `<table class="data-table tabela-ativos">
            <thead><tr><th>Ativo</th><th>Emissor</th><th>Venc.</th><th>Taxa</th><th class="col-valor">Presente (R$)</th><th class="col-perc">Peso</th><th class="col-acao">Ações</th></tr></thead>
            <tbody>${linhas}</tbody></table>`;
    };
    document.getElementById('tabelaAtivosFGC').innerHTML = tabela(grupos.FGC);
    document.getElementById('tabelaAtivosCP').innerHTML = tabela(grupos.CP_TESOURO);
    document.getElementById('tabelaAtivosFundos').innerHTML = tabela(grupos.FUNDOS);
}

// Janela com o fluxo de vencimentos mês a mês
function abrirFluxoMensal(cat) {
    document.getElementById('modalFluxoMensal').style.display = 'flex';
    const porMes = {};
    let min = null, max = null;
    (globalDetalheMap[cat]?.assets || []).forEach(a => {
        const dt = parseDataBR(a.extras?.vencimento);
        if (!dt) return;
        if (!min || dt < min) min = dt;
        if (!max || dt > max) max = dt;
        const chave = `${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
        porMes[chave] = (porMes[chave] || 0) + calcularValorNoVencimento(a);
    });

    const labels = [], dados = [];
    if (min) {
        for (let d = new Date(min.getFullYear(), min.getMonth(), 1); d <= max; d.setMonth(d.getMonth() + 1)) {
            const chave = `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
            labels.push(chave);
            dados.push(porMes[chave] || 0);
        }
    }

    if (refChartFluxoMensal) refChartFluxoMensal.destroy();
    refChartFluxoMensal = new Chart(document.getElementById('chartFluxoMensal'), {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Vencimento (R$)', data: dados, backgroundColor: PALETA.petroleo, borderRadius: 4 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => formatarReais(c.parsed.y) } } } }
    });
}

function editarCampoRF(cat, index, campo) {
    const ativo = globalDetalheMap[cat].assets[index];
    const titulos = { emissor: ['Emissor do Ativo', 'ex: Banco Master, Tesouro'], vencimento: ['Data de Vencimento', 'DD/MM/AAAA'], taxa: ['Taxa Contratada', 'ex: 110% CDI, IPCA + 6%'] };
    const [titulo, dica] = titulos[campo];
    pedirTexto(`Editar ${titulo}`, ativo.extras?.[campo] && ativo.extras[campo] !== '-' ? ativo.extras[campo] : '', (valor) => {
        if (!ativo.extras) ativo.extras = {};
        ativo.extras[campo] = campo === 'vencimento' ? formatarDataMascara(valor) : valor;
        rerenderizarMantendoTela();
    }, { placeholder: dica, subtitulo: `Ativo: ${ativo.nome}` });
}
