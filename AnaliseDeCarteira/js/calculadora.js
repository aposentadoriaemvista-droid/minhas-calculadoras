// Calculadora de aporte por ativo: o usuário escolhe ativos, a meta de cada um (% ou R$, com uma meta padrão) e, se quiser, o aporte.
// Sem aporte: diz quanto precisa investir. Com aporte: diz como dividir e avisa se sobra ou falta.
// Só considera compras; quem já passou da meta não recebe nada e aparece com aviso.

const estadoCalculadora = {}; // últimas escolhas por classe: { ativos: [{ nome, meta }], meta (padrão), tipoMeta, aporte }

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

// Quanto é preciso investir para que cada ativo chegue à sua fração p[i] de uma base que também cresce
// com o investimento. Quem já está acima da própria meta fica de fora. Supõe soma das metas < 100%.
function necessarioParaPercentual(valores, ps, base) {
    let ativos = valores.map((v, i) => i);
    for (let volta = 0; volta <= valores.length; volta++) {
        if (!ativos.length) return 0;
        const somaP = ativos.reduce((s, i) => s + ps[i], 0);
        const somaV = ativos.reduce((s, i) => s + valores[i], 0);
        const total = (somaP * base - somaV) / (1 - somaP);
        const acima = ativos.filter(i => valores[i] > ps[i] * (base + total) + 0.005);
        if (!acima.length) return Math.max(0, total);
        ativos = ativos.filter(i => !acima.includes(i));
    }
    return 0;
}

// Aporte curto: acha a fração λ (0 a 1) em que todos sobem juntos até λ × a própria meta, gastando "dinheiro".
function fracaoDeEnchimento(valores, alvos, dinheiro) {
    const custo = (l) => valores.reduce((s, v, i) => s + Math.max(0, l * alvos[i] - v), 0);
    if (custo(1) <= dinheiro) return 1;
    let baixo = 0, alto = 1;
    for (let i = 0; i < 80; i++) {
        const meio = (baixo + alto) / 2;
        if (custo(meio) > dinheiro) alto = meio; else baixo = meio;
    }
    return baixo;
}

function textoMeta(meta, tipoMeta) {
    return tipoMeta === 'reais' ? formatarReais(meta) : `${formatarPerc(meta, 2)}%`;
}

// itens: [{ nome, valor, meta, novo? }]; meta em % (tipo classe/carteira) ou em R$ (tipo reais), uma por ativo
function calcularMetaAtivos({ itens, totalClasse, totalCarteira, tipoMeta, aporte }) {
    const avisos = [];
    const valores = itens.map(it => it.valor);
    const usaCarteira = tipoMeta === 'carteira';
    const emReais = tipoMeta === 'reais';
    const base = usaCarteira ? totalCarteira : totalClasse;
    const ps = itens.map(it => it.meta / 100);
    const temAporte = aporte !== null && aporte > 0;

    if (!emReais) {
        const somaMetas = itens.reduce((s, it) => s + it.meta, 0);
        if (somaMetas >= 100) {
            avisos.push({ tipo: 'erro', texto: `Impossível: as metas somam ${formatarPerc(somaMetas, 2)}%, 100% ou mais da ${usaCarteira ? 'carteira' : 'classe'}. Diminua as metas ou a quantidade de ativos.` });
            return { linhas: [], necessario: Infinity, investido: 0, avisos, usaCarteira };
        }
    }

    // 1. Mínimo para bater todas as metas (sem aporte informado é a resposta)
    const minimo = emReais
        ? valores.reduce((s, v, i) => s + Math.max(0, itens[i].meta - v), 0)
        : necessarioParaPercentual(valores, ps, base);

    // 2. Com aporte, ele entra todo nesta classe (e na carteira): a meta em % vale sobre o total já com o aporte,
    //    e o que sobrar fica para os outros ativos da classe.
    const baseFinal = base + (temAporte ? aporte : minimo);
    const alvos = itens.map((it, i) => emReais ? it.meta : ps[i] * baseFinal);
    const necessarioComAporte = valores.reduce((s, v, i) => s + Math.max(0, alvos[i] - v), 0);
    const curto = temAporte && aporte < necessarioComAporte - 0.005;
    const investir = temAporte ? Math.min(aporte, necessarioComAporte) : minimo;
    const fracao = curto ? fracaoDeEnchimento(valores, alvos, aporte) : 1;
    // Aporte curto: o número que importa é o mínimo para bater a meta (o total cresce junto com o investimento)
    const necessario = !temAporte || curto ? minimo : necessarioComAporte;

    const entra = temAporte ? aporte : investir;
    const totalClasseFinal = totalClasse + entra;
    const totalCarteiraFinal = totalCarteira + entra;
    const pesoNaBase = (v, final) => {
        const b = usaCarteira ? (final ? totalCarteiraFinal : totalCarteira) : (final ? totalClasseFinal : totalClasse);
        return b > 0 ? v / b * 100 : 0;
    };

    const linhas = itens.map((it, i) => {
        const alvo = alvos[i];
        const comprar = Math.max(0, fracao * alvo - it.valor);
        const depois = it.valor + comprar;
        let situacao;
        if (it.valor > alvo + 0.005) situacao = { tipo: 'acima', excesso: it.valor - alvo };
        else if (comprar < 0.005 && depois >= alvo - 0.5) situacao = { tipo: 'ok' };
        else if (depois < alvo - 0.5) situacao = { tipo: 'parcial', faltam: alvo - depois };
        else situacao = { tipo: 'compra' };
        return { ...it, comprar, depois, pesoAntes: pesoNaBase(it.valor, false), pesoDepois: pesoNaBase(depois, true), situacao };
    });

    // 3. Avisos
    const novos = itens.filter(it => it.novo);
    if (novos.length) avisos.push({ tipo: 'info', texto: `${novos.map(n => n.nome).join(', ')} não ${novos.length > 1 ? 'estão' : 'está'} na carteira: ${novos.length > 1 ? 'entraram' : 'entrou'} no cálculo como ativo novo, com R$ 0 hoje.` });

    const acima = linhas.filter(l => l.situacao.tipo === 'acima');
    if (acima.length) {
        const lista = acima.map(l => `${l.nome} (${formatarReais(l.situacao.excesso)})`).join(', ');
        avisos.push({ tipo: 'alerta', texto: `Já ${acima.length > 1 ? 'estão' : 'está'} acima da meta e não ${acima.length > 1 ? 'recebem' : 'recebe'} aporte: ${lista}. O valor entre parênteses é o que precisaria vender para ficar exatamente na meta.` });
    }

    if (!temAporte) {
        if (necessario > 0.005) avisos.push({ tipo: 'sucesso', texto: `Para bater as metas você precisa investir ${formatarReais(necessario)}.` });
    } else if (!curto) {
        const sobra = aporte - necessarioComAporte;
        if (necessarioComAporte < 0.005) avisos.push({ tipo: 'sucesso', texto: `Nenhum ativo escolhido fica abaixo da meta: o aporte de ${formatarReais(aporte)} fica todo para os outros ativos.` });
        else if (sobra > 0.005) avisos.push({ tipo: 'sucesso', texto: `O aporte é suficiente. Vão ${formatarReais(necessarioComAporte)} para os ativos escolhidos e sobram ${formatarReais(sobra)} para os outros ativos da classe. As porcentagens já contam com o aporte inteiro entrando na classe.` });
        else avisos.push({ tipo: 'sucesso', texto: `O aporte é exatamente o necessário para bater as metas.` });
        if (!emReais && sobra > 0.005 && minimo > 0.005) avisos.push({ tipo: 'info', texto: `Se o aporte fosse só para esses ativos, sem entrar mais nada na classe, bastariam ${formatarReais(minimo)}.` });
    } else {
        avisos.push({ tipo: 'alerta', texto: `O aporte não basta. Para bater as metas seriam ${formatarReais(minimo)}, faltam ${formatarReais(minimo - aporte)}. Com ${formatarReais(aporte)}, o dinheiro vai primeiro para quem está mais longe da própria meta: todos ficam com pelo menos ${formatarPerc(fracao * 100, 0)}% da meta de cada um.` });
    }

    return { linhas, necessario, investido: investir, avisos, usaCarteira, totalClasseFinal, totalCarteiraFinal };
}

// ---- Janela ----

function ativosDaClasse(cat) {
    return globalDetalheMap[cat]?.assets || [];
}

// Separa o texto digitado em pedidos { nome, meta }. Aceita "VALE3, FLRY3", "VALE3 2,6; FLRY3 3",
// "VALE3 = 2,6" e uma linha por ativo. A vírgula só separa ativos quando vem antes de uma letra (2,6 é número).
function lerPedidosCalc(texto, acharAtivo) {
    const pedidos = [];
    (texto || "").split(/[;\n]+|,(?=\s*[A-Za-zÀ-ú])/).map(s => s.trim()).filter(Boolean).forEach(parte => {
        if (acharAtivo(parte)) return pedidos.push({ nome: parte, meta: '' });
        const m = parte.match(/^(.*?)\s*[\s:=]\s*(\d[\d.,]*)\s*%?$/);
        if (m && m[1].trim() && !/^\d/.test(m[1].trim())) return pedidos.push({ nome: m[1].trim(), meta: m[2] });
        // "VALE3 FLRY3" separados por espaço: aceita se cada pedaço for um ativo da aba ou parecer um código
        const pedacos = parte.split(/\s+/);
        if (pedacos.length > 1 && pedacos.every(p => acharAtivo(p) || /^[A-Z]{4}\d{1,2}$/i.test(p))) {
            pedacos.forEach(p => pedidos.push({ nome: p, meta: '' }));
        } else {
            pedidos.push({ nome: parte, meta: '' });
        }
    });
    return pedidos;
}

function abrirCalculadora(cat) {
    const dadosCat = globalDetalheMap[cat];
    if (!dadosCat || !dadosCat.assets?.length) return mostrarAviso("Carregue uma carteira com ativos nesta aba antes de usar a calculadora.", 'alerta');

    const salvo = estadoCalculadora[cat] || { ativos: [], meta: '', tipoMeta: 'classe', aporte: '' };
    // escolhidos: [{ nome, meta }] (meta em texto, vazia = usa a meta padrão)
    const escolhidos = salvo.ativos.map(a => typeof a === 'string' ? { nome: a, meta: '' } : { ...a });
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
            <p class="modal-texto">Escolha os ativos e a meta de cada um. Quem ficar sem meta própria usa a meta padrão. Deixe o aporte vazio para saber quanto precisa investir, ou informe o aporte para ver como dividir.</p>

            <div>
                <span class="rotulo-campo">Ativos</span>
                <div class="calc-linha-add">
                    <input type="text" id="calcNomeAtivo" list="calcListaAtivos" placeholder="Ativo e meta, ex: VALE3 2,6; FLRY3 3 (Enter)" autocomplete="off">
                    <button type="button" class="btn-upload secondary calc-btn-add" id="calcAdd">＋ Adicionar</button>
                </div>
                <datalist id="calcListaAtivos">${ativos.map(a => `<option value="${escaparHtml(a.nome)}">`).join('')}</datalist>
                <div class="calc-atalhos">${atalhos}</div>
                <div class="calc-lista" id="calcLista"></div>
            </div>

            <div class="grade-2">
                <div>
                    <span class="rotulo-campo">Meta padrão (para quem ficar sem meta)</span>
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

    const acharAtivo = (txt) => ativos.find(a => normalizarNomeAtivo(a.nome) === normalizarNomeAtivo(txt));
    const acharEscolhido = (nome) => escolhidos.find(e => normalizarNomeAtivo(e.nome) === normalizarNomeAtivo(nome));

    const desenharLista = () => {
        const tipo = $('calcTipoMeta').value;
        const usaCarteira = tipo === 'carteira';
        const base = usaCarteira ? (totalPatrimonio || dadosCat.total) : dadosCat.total;
        const sufixo = tipo === 'reais' ? 'R$' : '%';
        const padrao = $('calcMeta').value.trim();
        if (!escolhidos.length) {
            $('calcLista').innerHTML = `<span class="texto-vazio">Nenhum ativo escolhido.</span>`;
            return;
        }
        $('calcLista').innerHTML = `
            <div class="calc-lista-cab"><span>Ativo</span><span class="text-right">Hoje</span><span class="text-right">Hoje ${usaCarteira ? '% carteira' : '% classe'}</span><span>Meta (${sufixo})</span><span></span></div>
            ${escolhidos.map((e, i) => {
                const a = acharAtivo(e.nome);
                const valor = a ? (a.valor || 0) : 0;
                return `
                <div class="calc-lista-linha">
                    <span class="calc-lista-nome"><strong>${escaparHtml(e.nome)}</strong>${a ? '' : ' <span class="tag-origem tag-manual">novo</span>'}</span>
                    <span class="text-right texto-mudo">${formatarReais(valor)}</span>
                    <span class="text-right texto-mudo">${formatarPerc(base > 0 ? valor / base * 100 : 0, 2)}%</span>
                    <input type="text" inputmode="decimal" class="calc-meta-ativo" data-i="${i}" value="${escaparHtml(e.meta)}" placeholder="${padrao ? escaparHtml(padrao) + ' (padrão)' : 'padrão'}">
                    <button type="button" class="btn-delete" data-tirar="${i}" title="Tirar da lista">×</button>
                </div>`;
            }).join('')}`;
    };

    const incluir = (nome, meta = '') => {
        const real = acharAtivo(nome)?.nome || nome.toUpperCase();
        const ja = acharEscolhido(real);
        if (ja) { if (meta) ja.meta = meta; }
        else escolhidos.push({ nome: real, meta });
    };

    const usarLista = (lista) => { lista.forEach(a => incluir(a.nome)); desenharLista(); };

    $('calcLista').addEventListener('click', (e) => {
        const i = e.target.dataset?.tirar;
        if (i !== undefined) { escolhidos.splice(Number(i), 1); desenharLista(); }
    });
    $('calcLista').addEventListener('input', (e) => {
        if (e.target.classList.contains('calc-meta-ativo')) escolhidos[Number(e.target.dataset.i)].meta = e.target.value;
    });
    $('calcLista').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.classList.contains('calc-meta-ativo')) calcular();
    });
    $('calcTipoMeta').addEventListener('change', desenharLista);
    $('calcMeta').addEventListener('input', () => {
        const padrao = $('calcMeta').value.trim();
        dialog.querySelectorAll('.calc-meta-ativo').forEach(inp => inp.placeholder = padrao ? `${padrao} (padrão)` : 'padrão');
    });

    dialog.querySelector('.calc-atalhos').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-atalho]');
        if (!btn) return;
        const tipo = btn.dataset.atalho;
        if (tipo === 'limpar') { escolhidos.length = 0; desenharLista(); }
        else if (tipo === 'todos') usarLista(ativos);
        else if (tipo === 'acoes') usarLista(ativos.filter(a => !ehFundoRV(a.nome)));
        else if (tipo === 'fundos') usarLista(ativos.filter(a => ehFundoRV(a.nome)));
        else if (tipo === 'grupo') usarLista(ativos.filter(a => a.grupo === btn.dataset.grupo));
    });

    const addDoCampo = () => {
        lerPedidosCalc($('calcNomeAtivo').value, acharAtivo).forEach(p => incluir(p.nome, p.meta));
        desenharLista();
        $('calcNomeAtivo').value = '';
        $('calcNomeAtivo').focus();
    };
    $('calcAdd').onclick = addDoCampo;
    $('calcNomeAtivo').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addDoCampo(); } });

    const fechar = () => {
        estadoCalculadora[cat] = { ativos: escolhidos.map(e => ({ ...e })), meta: $('calcMeta').value, tipoMeta: $('calcTipoMeta').value, aporte: $('calcAporte').value };
        document.removeEventListener('keydown', teclas);
        dialog.remove();
    };
    const teclas = (e) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('keydown', teclas);
    $('calcFechar').onclick = fechar;
    dialog.addEventListener('mousedown', (e) => { if (e.target === dialog) fechar(); });

    const calcular = (silencioso = false) => {
        const avisar = (msg) => { if (!silencioso) mostrarAviso(msg, 'alerta'); };
        if ($('calcNomeAtivo').value.trim()) addDoCampo();
        if (!escolhidos.length) return avisar("Escolha pelo menos um ativo.");
        const tipoMeta = $('calcTipoMeta').value;
        const padraoTxt = $('calcMeta').value.trim();
        const padrao = padraoTxt ? lerNumeroCalc(padraoTxt) : null;
        if (padraoTxt && (padrao === null || padrao <= 0)) return avisar("A meta padrão não é um número válido.");

        const itens = [];
        for (const e of escolhidos) {
            const propria = e.meta.trim() ? lerNumeroCalc(e.meta) : null;
            if (e.meta.trim() && (propria === null || propria <= 0)) return avisar(`A meta de ${e.nome} não é um número válido.`);
            const meta = propria ?? padrao;
            if (meta === null) return avisar(`Falta a meta de ${e.nome}. Preencha a meta dele ou a meta padrão.`);
            if (tipoMeta !== 'reais' && meta >= 100) return avisar(`A meta de ${e.nome} precisa ser menor que 100%.`);
            const a = acharAtivo(e.nome);
            itens.push({ nome: a ? a.nome : e.nome, valor: a ? (a.valor || 0) : 0, novo: !a, meta });
        }

        const aporteTxt = $('calcAporte').value.trim();
        const aporte = aporteTxt ? lerNumeroCalc(aporteTxt) : null;
        if (aporteTxt && (aporte === null || aporte < 0)) return avisar("O aporte não é um número válido.");

        const r = calcularMetaAtivos({ itens, totalClasse: dadosCat.total || 0, totalCarteira: totalPatrimonio || dadosCat.total || 0, tipoMeta, aporte });
        $('calcResultado').innerHTML = htmlResultadoCalc(cat, r, { tipoMeta, aporte });
    };
    $('calcCalcular').onclick = () => calcular();
    ['calcMeta', 'calcAporte'].forEach(id => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') calcular(); }));

    desenharLista();
    if (escolhidos.length) calcular(true);
    $('calcNomeAtivo').focus();
}

function htmlResultadoCalc(cat, r, { tipoMeta, aporte }) {
    const icones = { sucesso: '✅', alerta: '⚠️', erro: '⛔', info: 'ℹ️' };
    const avisosHtml = r.avisos.map(a => `<div class="calc-aviso calc-aviso-${a.tipo}"><span>${icones[a.tipo] || ''}</span><span>${escaparHtml(a.texto)}</span></div>`).join('');
    if (!r.linhas.length) return `<div class="calc-resultado">${avisosHtml}</div>`;

    const emDolar = CATEGORIAS_DOLAR.includes(cat);
    const usd = (v) => emDolar ? `<small>${formatarDolar(v / cotacaoDolarGlobal)}</small>` : '';
    const rotuloPeso = r.usaCarteira ? '% carteira' : '% classe';
    const metas = [...new Set(r.linhas.map(l => l.meta))];
    const metaTxt = metas.length === 1 ? textoMeta(metas[0], tipoMeta) : 'Por ativo';

    const situacaoHtml = (s) => {
        if (s.tipo === 'acima') return `<span class="badge badge-venda" title="Precisaria vender ${formatarReais(s.excesso)} para ficar na meta">Acima da meta</span>`;
        if (s.tipo === 'ok') return `<span class="badge badge-sub">Já na meta</span>`;
        if (s.tipo === 'parcial') return `<span class="badge badge-ajuste" title="Faltam ${formatarReais(s.faltam)}">Parcial</span>`;
        return `<span class="badge badge-aporte">Bate a meta</span>`;
    };

    const linhas = r.linhas.map(l => `
        <tr>
            <td><strong>${escaparHtml(l.nome)}</strong>${l.novo ? ' <span class="tag-origem tag-manual">novo</span>' : ''}</td>
            <td class="text-right calc-meta-col">${textoMeta(l.meta, tipoMeta)}</td>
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
                    <thead><tr><th>Ativo</th><th class="text-right">Meta</th><th class="text-right">Hoje (R$)</th><th class="col-perc">Hoje ${rotuloPeso}</th><th class="col-valor">Comprar (R$)</th><th class="text-right">Depois (R$)</th><th class="col-perc">Depois ${rotuloPeso}</th><th>Situação</th></tr></thead>
                    <tbody>${linhas}</tbody>
                    <tfoot><tr><td><strong>Total</strong></td><td></td><td></td><td></td><td class="col-valor">${formatarReais(r.investido)}${usd(r.investido)}</td><td></td><td></td><td></td></tr></tfoot>
                </table>
            </div>
            <p class="modal-texto calc-rodape">Total da classe depois: ${formatarReais(r.totalClasseFinal)} · Carteira depois: ${formatarReais(r.totalCarteiraFinal)}. A calculadora só compra; não sugere vendas.</p>
        </div>`;
}
