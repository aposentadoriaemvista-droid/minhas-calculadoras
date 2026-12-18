// Relatório em PDF (fundo branco): capa, resumo e rebalanceamento, uma página por classe,
// detalhes da Renda Fixa (FGC e juros) e o Planejamento do Cliente.

const ESTILO_PDF = `
    <style>
        .pdf-container { font-family: 'Segoe UI', sans-serif; color: #1f2937; background: #ffffff; width: 100%; }
        .pdf-page { padding: 40px; box-sizing: border-box; page-break-after: always; }
        .pdf-cover { display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; min-height: 800px; }
        .pdf-subtitle { font-size: 18pt; color: #6b7280; margin-bottom: 50px; text-transform: uppercase; letter-spacing: 2px; }
        .pdf-value { font-size: 36pt; color: #c5a059; font-weight: bold; margin-top: 10px; }
        .pdf-h2 { color: #0ea5e9; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px; font-size: 18pt; margin-bottom: 20px; text-transform: uppercase; }
        .pdf-h3 { color: #1f2937; margin: 25px 0 8px; font-size: 13pt; }
        .pdf-nota { font-size: 9pt; color: #6b7280; margin: -4px 0 10px; }
        .pdf-table { width: 100%; border-collapse: collapse; margin-bottom: 25px; font-size: 10pt; }
        .pdf-table th { background: #f8fafc; color: #374151; padding: 10px; text-align: left; border-bottom: 2px solid #cbd5e1; font-weight: bold; }
        .pdf-table td { padding: 9px 10px; border-bottom: 1px solid #e5e7eb; color: #1f2937; }
        .pdf-chart-box { text-align: center; margin: 25px 0; display: flex; justify-content: center; gap: 20px; align-items: center; height: 250px; }
        .pdf-chart-box img { max-width: 100%; max-height: 250px; object-fit: contain; }
        .text-right { text-align: right !important; }
        .status-sim { color: #059669; font-weight: bold; }
        .status-nao { color: #dc2626; font-weight: bold; }
        .status-indefinido { color: #9ca3af; }
    </style>`;

function imagemDoGrafico(grafico) {
    if (!grafico) return '';
    try { return `<img src="${grafico.toBase64Image()}">`; }
    catch (e) { console.warn("Gráfico pulado na exportação.", e); return ''; }
}

function paginaPlanejamentoPDF() {
    const specs = lerPlanejamento();
    const linhas = Object.entries(PLANEJAMENTO_ITENS).map(([chave, rotulo]) => {
        const s = specs[chave] || { status: 'Indefinido', note: '' };
        const classe = s.status === 'Sim' ? 'status-sim' : (s.status === 'Não' ? 'status-nao' : 'status-indefinido');
        const texto = s.status === 'Sim' ? 'Possui' : (s.status === 'Não' ? 'Não possui' : 'A conversar');
        return `<tr><td><strong>${rotulo}</strong></td><td class="${classe}">${texto}</td><td>${escaparHtml(s.note || '')}</td></tr>`;
    }).join('');
    return `
        <div class="pdf-page">
            <h2 class="pdf-h2">Planejamento do Cliente</h2>
            <p class="pdf-nota">Proteção e crédito que complementam a estratégia de investimentos.</p>
            <table class="pdf-table">
                <thead><tr><th>Item</th><th>Situação</th><th>Observações</th></tr></thead>
                <tbody>${linhas}</tbody>
            </table>
        </div>`;
}

function detalhesRendaFixaPDF(ativos) {
    let html = '';
    const fgc = calcularExposicaoFGC(ativos);
    if (fgc.length) {
        const rotulo = paramsRF.anoAlvo === "MAX" ? "Potencial de aporte hoje" : `Aporte p/ ${paramsRF.anoAlvo}`;
        html += `
            <h3 class="pdf-h3">Exposição ao FGC por instituição</h3>
            <p class="pdf-nota">Teto de ${formatarReais(LIMITE_FGC)} por instituição. Projeções: CDI ${paramsRF.cdi}%, IPCA ${paramsRF.ipca}% a.a.; novo aporte a ${paramsRF.taxaSimulacao}% a.a.</p>
            <table class="pdf-table">
                <thead><tr><th>Instituição</th><th class="text-right">Total</th><th class="text-right">% do teto</th><th class="text-right">${rotulo}</th></tr></thead>
                <tbody>${fgc.map(b => `<tr><td>${escaparHtml(b.banco)}</td><td class="text-right">${formatarReais(b.total)}</td><td class="text-right">${b.percentualUso.toFixed(1)}%</td><td class="text-right">${formatarReais(b.potencialAporte)}</td></tr>`).join('')}</tbody>
            </table>`;
    }
    const juros = calcularJurosMensais(ativos);
    if (juros.length) {
        const total = juros.reduce((s, j) => s + j.liquido, 0);
        html += `
            <h3 class="pdf-h3">Juros mensais estimados (líquidos de IR)</h3>
            <table class="pdf-table">
                <thead><tr><th>Ativo</th><th>IR</th><th class="text-right">Por mês</th></tr></thead>
                <tbody>${juros.map(j => `<tr><td>${escaparHtml(j.ativo.nome)}</td><td>${j.isento ? 'Isento' : j.aliquota.toLocaleString('pt-BR') + '%'}</td><td class="text-right">${formatarReais(j.liquido)}</td></tr>`).join('')}
                    <tr><td colspan="2"><strong>Total</strong></td><td class="text-right"><strong>${formatarReais(total)}</strong></td></tr></tbody>
            </table>`;
    }
    return html;
}

async function gerarPDF() {
    if (!temAtivosNaCarteira()) return mostrarAviso("Carregue uma carteira antes de gerar o relatório.", 'alerta');
    mostrarCarregando("Montando o relatório em PDF...");

    // Mostra todas as abas por um instante para os gráficos terem tamanho real na foto
    const abas = document.querySelectorAll('.tab-content');
    abas.forEach(aba => aba.style.display = 'block');
    [chartEstrategia, chartSetorFII, chartGestorasFII, chartExposicaoFII, chartAcoesRV, chartFundosRV, chartSetorGlobalRV, chartSetorGlobalRF, refChartFluxoAnual]
        .forEach(g => { if (g) g.resize(); });
    await new Promise(r => setTimeout(r, 500));

    try {
        const cliente = realClientName && realClientName !== '---' ? realClientName : 'Cliente';
        const aporte = parseFloat(document.getElementById('valorAporte').value) || 0;
        const temDolar = CATEGORIAS_DOLAR.some(c => globalDetalheMap[c]?.assets.length);

        let html = `<div class="pdf-container">${ESTILO_PDF}`;

        // Capa
        html += `
            <div class="pdf-page pdf-cover">
                <img src="AEV.png" alt="AEV" style="max-width: 280px; max-height: 120px; margin-bottom: 40px; object-fit: contain;">
                <div class="pdf-subtitle">Planejamento Estratégico de Alocação</div>
                <div style="font-size: 12pt; color: #9ca3af; margin-top: 60px; text-transform: uppercase;">Conta / Cliente</div>
                <div style="font-size: 24pt; font-weight: bold; color: #111827; margin-top: 5px;">${escaparHtml(cliente)}</div>
                <div style="font-size: 12pt; color: #9ca3af; margin-top: 40px; text-transform: uppercase;">Patrimônio Consolidado</div>
                <div class="pdf-value">${formatarReais(totalPatrimonio)}</div>
                <div style="margin-top: 100px; font-size: 10pt; color: #9ca3af;">
                    Documento gerado em ${new Date().toLocaleDateString('pt-BR')}
                    ${temDolar ? `<br>Ativos em dólar convertidos a R$ ${formatarCotacao(cotacaoDolarGlobal)}` : ''}
                </div>
            </div>`;

        // Resumo e rebalanceamento
        const linhasRebal = CATEGORIAS.map(cat => {
            const alvo = parseFloat(document.querySelector(`.target-input[data-cat="${cat}"]`)?.value) || 0;
            const atual = currentPortfolio[cat] || 0;
            const diff = (alvo / 100) * (totalPatrimonio + aporte) - atual;
            let status = "✓ OK", cor = "#374151";
            if (diff > 0.01) { status = `Alocar ${formatarReais(diff)}`; cor = "#0ea5e9"; }
            else if (diff < -0.01) { status = `Reduzir ${formatarReais(Math.abs(diff))}`; cor = "#ef4444"; }
            return `<tr><td><strong>${cat}</strong></td><td>${(totalPatrimonio > 0 ? atual / totalPatrimonio * 100 : 0).toFixed(1)}%</td><td>${alvo}%</td><td style="color: ${cor}; font-weight: bold;">${status}</td></tr>`;
        }).join('');
        const somaAlvos = somaDosAlvos();

        html += `
            <div class="pdf-page">
                <h2 class="pdf-h2">Resumo Estratégico</h2>
                <div class="pdf-chart-box">${imagemDoGrafico(chartEstrategia)}</div>
                <h3 class="pdf-h3">Plano de Execução (Rebalanceamento)</h3>
                <p class="pdf-nota">Simulação com aporte de ${formatarReais(aporte)}${Math.abs(somaAlvos - 100) > 0.01 ? ` · Atenção: os alvos somam ${somaAlvos.toLocaleString('pt-BR')}%` : ''}</p>
                <table class="pdf-table">
                    <thead><tr><th>Categoria</th><th>Atual %</th><th>Alvo %</th><th>Ação Sugerida</th></tr></thead>
                    <tbody>${linhasRebal}</tbody>
                </table>
            </div>`;

        // Uma página por classe
        const graficosDaClasse = {
            "Fundos Imobiliários": [chartSetorFII, chartGestorasFII, chartExposicaoFII],
            "Renda Variavel Brasil": [chartAcoesRV, chartFundosRV],
            "Renda Variavel Global": [chartSetorGlobalRV],
            "Renda Fixa Global": [chartSetorGlobalRF],
            "Renda Fixa Brasil": [refChartFluxoAnual]
        };
        CATEGORIAS.forEach(cat => {
            const dadosCat = globalDetalheMap[cat];
            if (!dadosCat || dadosCat.assets.length === 0) return;
            const graficos = (graficosDaClasse[cat] || []).map(imagemDoGrafico).join('');
            const totalUSD = CATEGORIAS_DOLAR.includes(cat) ? ` (${formatarDolar(dadosCat.assets.reduce((s, a) => s + valorEmUSD(a), 0))})` : '';
            html += `
                <div class="pdf-page">
                    <h2 class="pdf-h2">${cat}</h2>
                    <p style="font-size: 11pt; color: #4b5563;"><strong>Total Alocado:</strong> ${formatarReais(dadosCat.total)}${totalUSD}</p>
                    ${graficos ? `<div class="pdf-chart-box">${graficos}</div>` : ''}
                    <table class="pdf-table">
                        <thead><tr><th>Ativo</th><th>Detalhe/Subclasse</th><th class="text-right">Valor (R$)</th><th class="text-right">Peso</th></tr></thead>
                        <tbody>${linhasPdfAgrupadas(cat, dadosCat)}</tbody>
                    </table>
                    ${cat === "Renda Fixa Brasil" ? detalhesRendaFixaPDF(dadosCat.assets) : ''}
                </div>`;
        });

        html += paginaPlanejamentoPDF();
        html += `</div>`;

        const nomeArquivo = `Relatorio_Alocacao_${(contaAtual || cliente).replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
        await html2pdf().set({
            margin: 10,
            filename: nomeArquivo,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
            pagebreak: { mode: ['css', 'legacy'] }
        }).from(html).save();
        mostrarAviso("Relatório gerado: " + nomeArquivo, 'sucesso');
    } catch (err) {
        console.error("Erro ao gerar o PDF:", err);
        mostrarAviso("Não consegui gerar o PDF. Tente de novo; se continuar, recarregue a página.", 'erro');
    } finally {
        abas.forEach(aba => aba.style.display = '');
        esconderCarregando();
    }
}
