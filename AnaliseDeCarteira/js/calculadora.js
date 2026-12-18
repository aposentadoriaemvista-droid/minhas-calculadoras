// Calculadora de aporte por ativo: o usuário escolhe ativos, uma meta (% ou R$) e, se quiser, o aporte.
// Sem aporte: diz quanto precisa investir. Com aporte: diz como dividir e avisa se sobra ou falta.
// Só considera compras; quem já passou da meta não recebe nada e aparece com aviso.

const estadoCalculadora = {}; // últimas escolhas por classe: { ativos: [], meta, tipoMeta, aporte }

function normalizarNomeAtivo(nome) {
    return (nome || "").toString().trim().toUpperCase().replace(/\s+/g, ' ');
}

// Lê números digitados no formato brasileiro ou americano: "30.000", "30000", "2,6", "5.000,50"
function lerNumeroCalc(texto) {
    let s = (texto ?? "").toString().trim().replace(/R\$|%|\s/g, '');
    if (!s) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : null;
}

// ---- Matemática ----

// Divide "dinheiro" entre os valores, sempre subindo primeiro quem está mais baixo, sem passar de "teto".
// Devolve o nível que todos os que receberam atingem.
function nivelDeEnchimento(valores, dinheiro, teto) {
    const custo = (nivel) => valores.reduce((s, v) => s + Math.max(0, nivel - v), 0);
    if (custo(teto) <= dinheiro) return teto;
    let baixo = Math.min(...valores), alto = teto;
    for (let i = 0; i < 80; i++) {
        const meio = (baixo + alto) / 2;
        if (custo(meio) > dinheiro) alto = meio; else baixo = meio;
    }
    return baixo;
}

// Quanto é preciso investir para que todos os ativos escolhidos cheguem a "p" (fração) de uma base que
// também cresce com o investimento. Quem já está acima fica de fora.
function necessarioParaPercentual(valores, base, p) {
    let ativos = valores.map((v, i) => i);
    for (let volta = 0; volta < valores.length + 1; volta++) {
        const k = ativos.length;
        if (k === 0) return { total: 0, impossivel: false };
        if (k * p >= 1) return { total: Infinity, impossivel: true };
        const somaV = ativos.reduce((s, i) => s + valores[i], 0);
        const total = (k * p * base - somaV) / (1 - k * p);
        const acima = ativos.filter(i => valores[i] > p * (base + total) + 0.005);
        if (!acima.length) return { total: Math.max(0, total), impossivel: false };
        ativos = ativos.filter(i => !acima.includes(i));
    }
    return { total: 0, impossivel: false };
}

function calcularMetaAtivos({ itens, totalClasse, totalCarteira, tipoMeta, meta, aporte }) {
    const avisos = [];
    const valores = itens.map(it => it.valor);
    const usaCarteira = tipoMeta === 'carteira';
    const base = usaCarteira ? totalCarteira : totalClasse;
    const p = meta / 100;

    // 1. Quanto seria preciso para bater a meta em todos
    let necessario;
    if (tipoMeta === 'reais') {
        necessario = valores.reduce((s, v) => s + Math.max(0, meta - v), 0);
    } else {
        const r = necessarioParaPercentual(valores, base, p);
        if (r.impossivel) {
            const k = valores.filter(v => v < p * base).length || itens.length;
            avisos.push({ tipo: 'erro', texto: `Impossível: ${k} ativo(s) com ${formatarPerc(meta, 2)}% cada somam ${formatarPerc(k * meta, 1)}%, mais de 100% da ${usaCarteira ? 'carteira' : 'classe'}. Diminua a meta ou a quantidade de ativos.` });
            return { linhas: [], necessario: Infinity, investido: 0, avisos, base, usaCarteira };
        }
        necessario = r.total;
    }

    // 2. Com aporte, ele entra todo nesta classe (e na carteira): a meta em % vale sobre o total já com o aporte,
    //    e o que sobrar fica para os outros ativos da classe.
    const temAporte = aporte !== null && aporte > 0;
    const minimoSemAporte = necessario;
    const baseFinal = base + (temAporte ? aporte : necessario);
    if (temAporte && tipoMeta !== 'reais') {
        necessario = valores.reduce((s, v) => s + Math.max(0, p * baseFinal - v), 0);
    }
    const investir = temAporte ? Math.min(aporte, necessario) : necessario;

    // 3. Nível que cada ativo atinge (se o aporte não basta, sobe primeiro quem está mais longe)
    const teto = tipoMeta === 'reais' ? meta : p * baseFinal;
    const nivel = investir >= necessario - 0.005 ? teto : nivelDeEnchimento(valores, investir, teto);

    // Aporte curto: o número que importa é o mínimo para bater a meta (o total cresce junto com o investimento)
    if (temAporte && investir < necessario - 0.005) necessario = minimoSemAporte;
    const entra = temAporte ? aporte : investir;
    const totalClasseFinal = totalClasse + entra;
    const totalCarteiraFinal = totalCarteira + entra;
    const pesoNaBase = (v, final) => {
        const b = usaCarteira ? (final ? totalCarteiraFinal : totalCarteira) : (final ? totalClasseFinal : totalClasse);
        return b > 0 ? v / b * 100 : 0;
    };

    const linhas = itens.map(it => {
        const comprar = Math.max(0, nivel - it.valor);
        const depois = it.valor + comprar;
        const alvoValor = tipoMeta === 'reais' ? meta : p * baseFinal;
        let situacao;
        if (it.valor > alvoValor + 0.005) situacao = { tipo: 'acima', excesso: it.valor - alvoValor };
        else if (comprar < 0.005) situacao = { tipo: 'ok' };
        else if (depois < alvoValor - 0.5) situacao = { tipo: 'parcial', faltam: alvoValor - depois };
        else situacao = { tipo: 'compra' };
        return { ...it, comprar, depois, pesoAntes: pesoNaBase(it.valor, false), pesoDepois: pesoNaBase(depois, true), situacao };
    });

    // 4. Avisos
    const novos = itens.filter(it => it.novo);
    if (novos.length) avisos.push({ tipo: 'info', texto: `${novos.map(n => n.nome).join(', ')} não ${novos.length > 1 ? 'estão' : 'está'} na carteira: ${novos.length > 1 ? 'entraram' : 'entrou'} no cálculo como ativo novo, com R$ 0 hoje.` });

    const acima = linhas.filter(l => l.situacao.tipo === 'acima');
    if (acima.length) {
        const lista = acima.map(l => `${l.nome} (${formatarReais(l.situacao.excesso)})`).join(', ');
        avisos.push({ tipo: 'alerta', texto: `Já ${acima.length > 1 ? 'estão' : 'está'} acima da meta e não ${acima.length > 1 ? 'recebem' : 'recebe'} aporte: ${lista}. O valor entre parênteses é o que precisaria vender para ficar exatamente na meta.` });
    }

    if (!temAporte) {
        if (necessario > 0) avisos.push({ tipo: 'sucesso', texto: `Para bater a meta você precisa investir ${formatarReais(necessario)}.` });
    } else if (aporte >= necessario - 0.005) {
        const sobra = aporte - necessario;
        if (necessario < 0.005) avisos.push({ tipo: 'sucesso', texto: `Nenhum ativo escolhido fica abaixo da meta: o aporte de ${formatarReais(aporte)} fica todo para os outros ativos.` });
        else if (sobra > 0.005) avisos.push({ tipo: 'sucesso', texto: `O aporte é suficiente. Vão ${formatarReais(necessario)} para os ativos escolhidos e sobram ${formatarReais(sobra)} para os outros ativos da classe. As porcentagens já contam com o aporte inteiro entrando na classe.` });
        else avisos.push({ tipo: 'sucesso', texto: `O aporte é exatamente o necessário para bater a meta.` });
        if (tipoMeta !== 'reais' && sobra > 0.005 && minimoSemAporte > 0.005) avisos.push({ tipo: 'info', texto: `Se o aporte fosse só para esses ativos, sem entrar mais nada na classe, bastariam ${formatarReais(minimoSemAporte)}.` });
    } else {
        const falta = necessario - aporte;
        const nivelTxt = tipoMeta === 'reais' ? formatarReais(nivel) : `${formatarPerc(pesoNaBase(nivel, true), 2)}%`;
        avisos.push({ tipo: 'alerta', texto: `O aporte não basta. Para bater a meta seriam ${formatarReais(necessario)}, faltam ${formatarReais(falta)}. Com ${formatarReais(aporte)}, os ativos mais abaixo sobem primeiro e chegam a ${nivelTxt}.` });
    }

    return { linhas, necessario, investido: investir, avisos, base, usaCarteira, totalClasseFinal, totalCarteiraFinal };
}

// ---- Janela ----

function ativosDaClasse(cat) {
    return globalDetalheMap[cat]?.assets || [];
}

function abrirCalculadora(cat) {
    const dadosCat = globalDetalheMap[cat];
    if (!dadosCat || !dadosCat.assets?.length) return mostrarAviso("Carregue uma carteira com ativos nesta aba antes de usar a calculadora.", 'alerta');

    const salvo = estadoCalculadora[cat] || { ativos: [], meta: '', tipoMeta: 'classe', aporte: '' };
    const escolhidos = [...salvo.ativos];
    const ativos = ativosDaClasse(cat);
    const ehRV = cat === "Renda Variavel Brasil";
    const grupos = (globalGrupos[cat] || []).filter(g => ativos.some(a => a.grupo === g));

    const atalhos = [
        `<button type="button" class="btn-copiar" data-atalho="todos">Todos da aba (${ativos.length})</button>`,
        ...(ehRV ? [
            `<button type="button" class="btn-copiar" data-atalho="acoes">Todas as ações</button>`,
            `<button type="button" class="btn-copiar" data-atalho="fundos">Todos os fundos</button>`
        ] : []),
        ...grupos.map(g => `<button type="button" class="btn-copiar" data-atalho="grupo" data-grupo="${escaparHtml(g)}">📁 ${escaparHtml(g)}</button>`),
        `<button type="button" class="btn-copiar" data-atalho="limpar">Limpar</button>`
    ].join('');

    const dialog = document.createElement('div');
    dialog.className = 'modal-overlay';
    dialog.style.display = 'flex';
    dialog.innerHTML = `
        <div class="modal-content modal-calc">
            <h3>🧮 Calculadora de aporte · ${escaparHtml(cat)}</h3>
            <p class="modal-texto">Escolha os ativos e a meta. Deixe o aporte vazio para saber quanto precisa investir, ou informe o aporte para ver como dividir.</p>

            <div>
                <span class="rotulo-campo">Ativos</span>
                <div class="calc-chips" id="calcChips"></div>
                <div class="calc-linha-add">
                    <input type="text" id="calcNomeAtivo" list="calcListaAtivos" placeholder="Digite o ativo e Enter (ex: VALE3, FLRY3)" autocomplete="off">
                    <button type="button" class="btn-upload secondary calc-btn-add" id="calcAdd">＋ Adicionar</button>
                </div>
                <datalist id="calcListaAtivos">${ativos.map(a => `<option value="${escaparHtml(a.nome)}">`).join('')}</datalist>
                <div class="calc-atalhos">${atalhos}</div>
            </div>

            <div class="grade-2">
                <div>
                    <span class="rotulo-campo">Meta</span>
                    <div class="linha-campos">
                        <input type="text" inputmode="decimal" id="calcMeta" placeholder="ex: 2,6" value="${escaparHtml(salvo.meta)}">
                        <select id="calcTipoMeta">
                            <option value="classe">% da classe</option>
                            <option value="carteira">% da carteira toda</option>
                            <option value="reais">R$ por ativo</option>
                        </select>
                    </div>
                </div>
                <div>
                    <span class="rotulo-campo">Aporte (R$), opcional</span>
                    <input type="text" inputmode="decimal" id="calcAporte" placeholder="Vazio = quanto preciso?" value="${escaparHtml(salvo.aporte)}">
                </div>
            </div>

            <div class="modal-actions">
                <button type="button" class="btn-upload primario" id="calcCalcular">Calcular</button>
                <button type="button" class="btn-upload secondary" id="calcFechar">Fechar</button>
            </div>

            <div id="calcResultado"></div>
        </div>`;
    document.body.appendChild(dialog);

    const $ = (id) => dialog.querySelector('#' + id);
    $('calcTipoMeta').value = salvo.tipoMeta;

    const desenharChips = () => {
        $('calcChips').innerHTML = escolhidos.length
            ? escolhidos.map((n, i) => `<span class="calc-chip">${escaparHtml(n)}<button type="button" data-tirar="${i}" title="Tirar">×</button></span>`).join('')
            : `<span class="texto-vazio">Nenhum ativo escolhido.</span>`;
    };

    const acharAtivo = (txt) => ativos.find(a => normalizarNomeAtivo(a.nome) === normalizarNomeAtivo(txt));

    const adicionar = (texto) => {
        const partes = (texto || "").split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
        partes.forEach(parte => {
            // "VALE3 FLRY3" separados por espaço: aceita se cada pedaço for um ativo da aba
            let nomes = [parte];
            if (!acharAtivo(parte) && parte.includes(' ')) {
                const pedacos = parte.split(/\s+/);
                if (pedacos.every(p => acharAtivo(p) || /^[A-Z]{4}\d{1,2}$/i.test(p))) nomes = pedacos;
            }
            nomes.forEach(nome => {
                const real = acharAtivo(nome)?.nome || nome.toUpperCase();
                if (!escolhidos.some(e => normalizarNomeAtivo(e) === normalizarNomeAtivo(real))) escolhidos.push(real);
            });
        });
        desenharChips();
    };

    const usarLista = (lista) => {
        lista.forEach(a => { if (!escolhidos.includes(a.nome)) escolhidos.push(a.nome); });
        desenharChips();
    };

    $('calcChips').addEventListener('click', (e) => {
        const i = e.target.dataset?.tirar;
        if (i !== undefined) { escolhidos.splice(Number(i), 1); desenharChips(); }
    });
    dialog.querySelector('.calc-atalhos').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-atalho]');
        if (!btn) return;
        const tipo = btn.dataset.atalho;
        if (tipo === 'limpar') { escolhidos.length = 0; desenharChips(); }
        else if (tipo === 'todos') usarLista(ativos);
        else if (tipo === 'acoes') usarLista(ativos.filter(a => !ehFundoRV(a.nome)));
        else if (tipo === 'fundos') usarLista(ativos.filter(a => ehFundoRV(a.nome)));
        else if (tipo === 'grupo') usarLista(ativos.filter(a => a.grupo === btn.dataset.grupo));
    });

    const addDoCampo = () => { adicionar($('calcNomeAtivo').value); $('calcNomeAtivo').value = ''; $('calcNomeAtivo').focus(); };
    $('calcAdd').onclick = addDoCampo;
    $('calcNomeAtivo').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addDoCampo(); } });

    const fechar = () => {
        estadoCalculadora[cat] = { ativos: [...escolhidos], meta: $('calcMeta').value, tipoMeta: $('calcTipoMeta').value, aporte: $('calcAporte').value };
        document.removeEventListener('keydown', teclas);
        dialog.remove();
    };
    const teclas = (e) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('keydown', teclas);
    $('calcFechar').onclick = fechar;
    dialog.addEventListener('mousedown', (e) => { if (e.target === dialog) fechar(); });

    const calcular = () => {
        if ($('calcNomeAtivo').value.trim()) addDoCampo();
        if (!escolhidos.length) return mostrarAviso("Escolha pelo menos um ativo.", 'alerta');
        const meta = lerNumeroCalc($('calcMeta').value);
        const tipoMeta = $('calcTipoMeta').value;
        if (meta === null || meta <= 0) return mostrarAviso("Informe a meta (ex: 2,6 para 2,6% ou 5000 para R$ 5.000).", 'alerta');
        if (tipoMeta !== 'reais' && meta >= 100) return mostrarAviso("A meta em % precisa ser menor que 100.", 'alerta');
        const aporteTxt = $('calcAporte').value.trim();
        const aporte = aporteTxt ? lerNumeroCalc(aporteTxt) : null;
        if (aporteTxt && (aporte === null || aporte < 0)) return mostrarAviso("O aporte não é um número válido.", 'alerta');

        const itens = escolhidos.map(nome => {
            const a = acharAtivo(nome);
            return { nome: a ? a.nome : nome, valor: a ? (a.valor || 0) : 0, novo: !a };
        });
        const r = calcularMetaAtivos({ itens, totalClasse: dadosCat.total || 0, totalCarteira: totalPatrimonio || dadosCat.total || 0, tipoMeta, meta, aporte });
        $('calcResultado').innerHTML = htmlResultadoCalc(cat, r, { tipoMeta, meta, aporte });
    };
    $('calcCalcular').onclick = calcular;
    ['calcMeta', 'calcAporte'].forEach(id => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') calcular(); }));

    desenharChips();
    if (escolhidos.length && salvo.meta) calcular();
    $('calcNomeAtivo').focus();
}

function htmlResultadoCalc(cat, r, { tipoMeta, meta, aporte }) {
    const icones = { sucesso: '✅', alerta: '⚠️', erro: '⛔', info: 'ℹ️' };
    const avisosHtml = r.avisos.map(a => `<div class="calc-aviso calc-aviso-${a.tipo}"><span>${icones[a.tipo] || ''}</span><span>${escaparHtml(a.texto)}</span></div>`).join('');
    if (!r.linhas.length) return `<div class="calc-resultado">${avisosHtml}</div>`;

    const emDolar = CATEGORIAS_DOLAR.includes(cat);
    const usd = (v) => emDolar ? `<small>${formatarDolar(v / cotacaoDolarGlobal)}</small>` : '';
    const rotuloPeso = r.usaCarteira ? '% carteira' : '% classe';
    const metaTxt = tipoMeta === 'reais' ? formatarReais(meta) : `${formatarPerc(meta, 2)}%`;

    const situacaoHtml = (s) => {
        if (s.tipo === 'acima') return `<span class="badge badge-venda" title="Precisaria vender ${formatarReais(s.excesso)} para ficar na meta">Acima da meta</span>`;
        if (s.tipo === 'ok') return `<span class="badge badge-sub">Já na meta</span>`;
        if (s.tipo === 'parcial') return `<span class="badge badge-ajuste" title="Faltam ${formatarReais(s.faltam)}">Parcial</span>`;
        return `<span class="badge badge-aporte">Bate a meta</span>`;
    };

    const linhas = r.linhas.map(l => `
        <tr>
            <td><strong>${escaparHtml(l.nome)}</strong>${l.novo ? ' <span class="tag-origem tag-manual">novo</span>' : ''}</td>
            <td class="text-right">${formatarReais(l.valor)}</td>
            <td class="col-perc">${formatarPerc(l.pesoAntes, 2)}%</td>
            <td class="col-valor calc-comprar">${l.comprar > 0.005 ? formatarReais(l.comprar) : '-'}${l.comprar > 0.005 ? usd(l.comprar) : ''}</td>
            <td class="text-right">${formatarReais(l.depois)}</td>
            <td class="col-perc calc-peso-depois">${formatarPerc(l.pesoDepois, 2)}%</td>
            <td>${situacaoHtml(l.situacao)}</td>
        </tr>`).join('');

    const temAporte = aporte !== null && aporte > 0;
    const cartao = (rotulo, valor, classe = '') => `<div class="calc-cartao ${classe}"><span>${rotulo}</span><strong>${valor}</strong></div>`;
    let cartoes = cartao('Meta', metaTxt) + cartao('Precisa investir', formatarReais(r.necessario), 'destaque');
    if (temAporte) {
        const dif = aporte - r.necessario;
        cartoes += cartao('Aporte', formatarReais(aporte));
        cartoes += dif >= -0.005 ? cartao('Sobra', formatarReais(dif), 'positivo') : cartao('Falta', formatarReais(-dif), 'negativo');
    }

    return `
        <div class="calc-resultado">
            <div class="calc-cartoes">${cartoes}</div>
            ${avisosHtml}
            <div class="titulo-com-acao calc-titulo-tabela">
                <h3>Resultado</h3>
                <button type="button" class="btn-copiar" onclick="copiarTabela(this, '#calcResultado')" title="Copiar para colar no Excel">📋 Copiar</button>
            </div>
            <div class="calc-tabela-rolagem">
                <table class="data-table tabela-ativos">
                    <thead><tr><th>Ativo</th><th class="text-right">Hoje (R$)</th><th class="col-perc">Hoje ${rotuloPeso}</th><th class="col-valor">Comprar (R$)</th><th class="text-right">Depois (R$)</th><th class="col-perc">Depois ${rotuloPeso}</th><th>Situação</th></tr></thead>
                    <tbody>${linhas}</tbody>
                    <tfoot><tr><td><strong>Total</strong></td><td></td><td></td><td class="col-valor">${formatarReais(r.investido)}${usd(r.investido)}</td><td></td><td></td><td></td></tr></tfoot>
                </table>
            </div>
            <p class="modal-texto calc-rodape">Total da classe depois: ${formatarReais(r.totalClasseFinal)} · Carteira depois: ${formatarReais(r.totalCarteiraFinal)}. A calculadora só compra; não sugere vendas.</p>
        </div>`;
}
