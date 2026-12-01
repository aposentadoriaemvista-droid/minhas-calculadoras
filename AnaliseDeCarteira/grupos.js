// ==========================================
// MÓDULO: GRUPOS DE ATIVOS ("PASTINHAS")
// Agrupa ativos da mesma classe numa pasta com total próprio.
// O ativo guarda o nome da pasta em a.grupo.
// Carregado depois do script.js (usa globalDetalheMap, cotacaoDolarGlobal, recalcularTudoERenderizar).
// ==========================================

let globalGrupos = {};          // { classe: ["Nome da pasta", ...] } — guarda a ordem e as pastas vazias
let globalMemoriaGrupos = {};   // { classe: { nomeDoAtivo: "Nome da pasta" } } — reagrupa na próxima importação
const gruposAbertos = new Set(); // "classe::pasta" das pastas expandidas
let arrasteAtivo = null;        // { cat, idx } do ativo sendo arrastado

function chaveGrupo(cat, grupo) { return `${cat}::${grupo}`; }

function escaparHtml(txt) {
    return (txt ?? "").toString()
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Texto seguro para ir dentro de onclick="funcao('...')"
function textoParaOnclick(txt) {
    return escaparHtml((txt ?? "").toString().replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
}

function grupoValido(cat, grupo) {
    return !!grupo && (globalGrupos[cat] || []).includes(grupo);
}

// Recoloca nas pastas os ativos que vieram de uma nova importação
function aplicarMemoriaGrupos(detalhe) {
    Object.keys(detalhe).forEach(cat => {
        const memoria = globalMemoriaGrupos[cat] || {};
        detalhe[cat].assets.forEach(a => {
            if (!grupoValido(cat, a.grupo)) delete a.grupo;
            if (!a.grupo && grupoValido(cat, memoria[a.nome])) a.grupo = memoria[a.nome];
        });
    });
}

function definirGrupoDoAtivo(cat, ativo, grupo) {
    if (!globalMemoriaGrupos[cat]) globalMemoriaGrupos[cat] = {};
    if (grupo) {
        ativo.grupo = grupo;
        globalMemoriaGrupos[cat][ativo.nome] = grupo;
    } else {
        delete ativo.grupo;
        delete globalMemoriaGrupos[cat][ativo.nome];
    }
}

// Botão "Agrupar" que aparece no topo de cada lista
function htmlBarraGrupos(cat) {
    return `
        <div class="barra-grupos" data-cat="${escaparHtml(cat)}">
            <button type="button" class="btn-grupo" onclick="criarGrupo('${textoParaOnclick(cat)}')">📁 Agrupar</button>
            <span class="dica-grupos">Crie uma pasta e arraste os ativos para dentro dela. Para tirar, arraste de volta para a lista.</span>
        </div>`;
}

/**
 * Monta as linhas de uma tabela já com as pastas.
 * lista: ativos que pertencem a esta tabela (já filtrados)
 * gerarLinha(a, idx): devolve o <tr> do ativo (idx = posição em globalDetalheMap[cat].assets)
 * Devolve "" se não houver nada para mostrar.
 */
function montarLinhasAgrupadas(cat, lista, numCols, gerarLinha, opcoes = {}) {
    const moeda = opcoes.moeda || "R$";
    const dadosCat = globalDetalheMap[cat];
    if (!dadosCat) return "";
    const totalCat = dadosCat.total || 0;

    const fmt = (v) => moeda === "US$"
        ? `US$ ${(v / cotacaoDolarGlobal).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`
        : `R$ ${v.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;

    const linhaAtivo = (a, extraClasse, oculto) => {
        const idx = dadosCat.assets.indexOf(a);
        const attrs = `class="linha-ativo ${extraClasse}" draggable="true" title="Arraste para uma pasta" data-cat="${escaparHtml(cat)}" data-idx="${idx}"${oculto ? ' style="display:none;"' : ''}`;
        return gerarLinha(a, idx).replace('<tr', `<tr ${attrs}`);
    };

    // Junta pastas e ativos soltos para ordenar tudo pelo valor
    const itens = [];
    (globalGrupos[cat] || []).forEach(nomeGrupo => {
        const membros = lista.filter(a => a.grupo === nomeGrupo);
        const grupoVazio = dadosCat.assets.every(a => a.grupo !== nomeGrupo);
        if (membros.length === 0 && !grupoVazio) return; // a pasta só tem ativos em outra tabela desta aba
        itens.push({ tipo: 'grupo', nome: nomeGrupo, membros, valor: membros.reduce((s, a) => s + a.valor, 0), vazio: grupoVazio });
    });
    lista.filter(a => !grupoValido(cat, a.grupo)).forEach(a => itens.push({ tipo: 'ativo', ativo: a, valor: a.valor }));

    // Pastas vazias primeiro (para receber ativos), depois tudo pelo valor
    itens.sort((x, y) => (y.vazio === true) - (x.vazio === true) || y.valor - x.valor);

    return itens.map(item => {
        if (item.tipo === 'ativo') return linhaAtivo(item.ativo, '', false);

        const aberto = gruposAbertos.has(chaveGrupo(cat, item.nome));
        const perc = totalCat > 0 ? ((item.valor / totalCat) * 100).toFixed(1) : "0.0";
        const catJs = textoParaOnclick(cat);
        const nomeJs = textoParaOnclick(item.nome);
        const qtd = item.membros.length;
        const descricao = item.vazio
            ? 'pasta vazia — arraste ativos para cá'
            : `${qtd} ${qtd === 1 ? 'ativo' : 'ativos'}`;

        const cabecalho = `
            <tr class="grupo-row" data-cat="${escaparHtml(cat)}" data-grupo="${escaparHtml(item.nome)}">
                <td colspan="${numCols}">
                    <div class="grupo-linha">
                        <span class="grupo-titulo" onclick="alternarGrupo('${catJs}', '${nomeJs}')">
                            <span class="grupo-seta">${aberto ? '▼' : '▶'}</span> 📁 <strong>${escaparHtml(item.nome)}</strong>
                            <span class="grupo-qtd">${descricao}</span>
                        </span>
                        <span class="grupo-resumo">
                            <strong class="grupo-total">${fmt(item.valor)}</strong>
                            <span class="grupo-perc">${perc}%</span>
                            <button type="button" class="btn-grupo-acao" title="Renomear pasta" onclick="renomearGrupo('${catJs}', '${nomeJs}')">✏️</button>
                            <button type="button" class="btn-grupo-acao" title="Desfazer pasta (os ativos voltam para a lista)" onclick="desfazerGrupo('${catJs}', '${nomeJs}')">✕</button>
                        </span>
                    </div>
                </td>
            </tr>`;
        const filhos = item.membros.map(a => linhaAtivo(a, 'grupo-filho', !aberto)).join('');
        return cabecalho + filhos;
    }).join('');
}

// ---- Ações das pastas ----

function pedirNomeGrupo(titulo, valorInicial, aoConfirmar) {
    const dialog = document.createElement('div');
    dialog.className = 'modal-overlay';
    dialog.innerHTML = `
        <div class="modal-content">
            <h3>${escaparHtml(titulo)}</h3>
            <input type="text" id="tempNomeGrupo" placeholder="Ex: Fundo XPTO" value="${escaparHtml(valorInicial)}" style="background: var(--bg-dark); color: var(--text-main); border: 1px solid var(--border-color); padding: 12px; border-radius: 4px; margin: 15px 0;">
            <div class="modal-actions">
                <button class="btn-upload" id="btnSalvarNomeGrupo">Salvar</button>
                <button class="btn-upload danger" id="btnCancelarNomeGrupo">Cancelar</button>
            </div>
        </div>`;
    document.body.appendChild(dialog);
    const input = document.getElementById('tempNomeGrupo');
    input.focus();
    input.select();

    const fechar = () => dialog.remove();
    const salvar = () => {
        const nome = input.value.trim().replace(/\s+/g, ' ');
        if (!nome) return alert("Digite um nome para a pasta.");
        if (aoConfirmar(nome) !== false) fechar();
    };
    document.getElementById('btnSalvarNomeGrupo').onclick = salvar;
    document.getElementById('btnCancelarNomeGrupo').onclick = fechar;
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') salvar();
        if (e.key === 'Escape') fechar();
    });
}

function criarGrupo(cat) {
    pedirNomeGrupo(`Nova pasta em ${cat}`, "", (nome) => {
        if (!globalGrupos[cat]) globalGrupos[cat] = [];
        if (globalGrupos[cat].includes(nome)) { alert("Já existe uma pasta com esse nome nesta classe."); return false; }
        globalGrupos[cat].push(nome);
        gruposAbertos.add(chaveGrupo(cat, nome));
        rerenderizarMantendoTela();
    });
}

function renomearGrupo(cat, antigo) {
    pedirNomeGrupo("Renomear pasta", antigo, (novo) => {
        if (novo === antigo) return;
        const lista = globalGrupos[cat] || [];
        if (lista.includes(novo)) { alert("Já existe uma pasta com esse nome nesta classe."); return false; }
        lista[lista.indexOf(antigo)] = novo;
        (globalDetalheMap[cat]?.assets || []).forEach(a => { if (a.grupo === antigo) a.grupo = novo; });
        const memoria = globalMemoriaGrupos[cat] || {};
        Object.keys(memoria).forEach(k => { if (memoria[k] === antigo) memoria[k] = novo; });
        if (gruposAbertos.delete(chaveGrupo(cat, antigo))) gruposAbertos.add(chaveGrupo(cat, novo));
        rerenderizarMantendoTela();
    });
}

function desfazerGrupo(cat, nome) {
    if (!confirm(`Desfazer a pasta "${nome}"?\nOs ativos continuam na carteira, só saem da pasta.`)) return;
    globalGrupos[cat] = (globalGrupos[cat] || []).filter(g => g !== nome);
    (globalDetalheMap[cat]?.assets || []).forEach(a => { if (a.grupo === nome) delete a.grupo; });
    const memoria = globalMemoriaGrupos[cat] || {};
    Object.keys(memoria).forEach(k => { if (memoria[k] === nome) delete memoria[k]; });
    gruposAbertos.delete(chaveGrupo(cat, nome));
    rerenderizarMantendoTela();
}

function alternarGrupo(cat, nome) {
    const chave = chaveGrupo(cat, nome);
    if (gruposAbertos.has(chave)) gruposAbertos.delete(chave); else gruposAbertos.add(chave);
    rerenderizarMantendoTela();
}

// Redesenha tudo sem perder a posição da tela nem as listas abertas/fechadas
function rerenderizarMantendoTela() {
    const estados = {};
    document.querySelectorAll('.acc-content').forEach(el => {
        const chave = el.id || el.dataset.accKey;
        if (chave) estados[chave] = el.style.display;
    });
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;

    recalcularTudoERenderizar();

    document.querySelectorAll('.acc-content').forEach(el => {
        const chave = el.id || el.dataset.accKey;
        if (chave && estados[chave] !== undefined) el.style.display = estados[chave];
    });
    window.scrollTo(scrollX, scrollY);
}

// ---- Arrastar e soltar ----

document.addEventListener('dragstart', (e) => {
    const linha = e.target.closest && e.target.closest('tr.linha-ativo');
    if (!linha) return;
    arrasteAtivo = { cat: linha.dataset.cat, idx: parseInt(linha.dataset.idx, 10) };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', linha.dataset.idx);
    linha.classList.add('arrastando');
    document.body.classList.add('modo-arraste');
});

document.addEventListener('dragend', () => {
    document.querySelectorAll('.arrastando, .drop-alvo').forEach(el => el.classList.remove('arrastando', 'drop-alvo'));
    document.body.classList.remove('modo-arraste');
    arrasteAtivo = null;
});

// Onde se pode soltar: numa pasta (entra nela) ou numa linha solta / barra "Agrupar" da mesma classe (sai da pasta)
function alvoDoArraste(e) {
    if (!arrasteAtivo || !e.target.closest) return null;
    const alvo = e.target.closest('tr.grupo-row, tr.linha-ativo:not(.grupo-filho), .barra-grupos');
    if (!alvo || alvo.dataset.cat !== arrasteAtivo.cat) return null;
    return alvo;
}

document.addEventListener('dragover', (e) => {
    const alvo = alvoDoArraste(e);
    document.querySelectorAll('.drop-alvo').forEach(el => { if (el !== alvo) el.classList.remove('drop-alvo'); });
    if (!alvo) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    alvo.classList.add('drop-alvo');
});

document.addEventListener('drop', (e) => {
    const alvo = alvoDoArraste(e);
    if (!alvo) return;
    e.preventDefault();
    const { cat, idx } = arrasteAtivo;
    const ativo = globalDetalheMap[cat]?.assets[idx];
    if (!ativo) return;

    const novoGrupo = alvo.classList.contains('grupo-row') ? alvo.dataset.grupo : null;
    if ((ativo.grupo || null) === novoGrupo) return;
    definirGrupoDoAtivo(cat, ativo, novoGrupo);
    if (novoGrupo) gruposAbertos.add(chaveGrupo(cat, novoGrupo));
    rerenderizarMantendoTela();
});

// ---- PDF: linhas da tabela de cada classe com as pastas ----
function linhasPdfAgrupadas(cat, dadosCat) {
    const fmt = (v) => `R$ ${v.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
    const perc = (v) => dadosCat.total > 0 ? ((v / dadosCat.total) * 100).toFixed(1) : "0.0";
    const linha = (a, recuo) => `
        <tr>
            <td style="${recuo ? 'padding-left: 28px;' : ''}"><strong>${escaparHtml(a.nome)}</strong></td>
            <td style="color: #6b7280;">${escaparHtml(a.sub)}</td>
            <td class="text-right">${fmt(a.valor)}</td>
            <td class="text-right">${perc(a.valor)}%</td>
        </tr>`;

    const itens = [];
    (globalGrupos[cat] || []).forEach(nome => {
        const membros = dadosCat.assets.filter(a => a.grupo === nome);
        if (membros.length) itens.push({ nome, membros, valor: membros.reduce((s, a) => s + a.valor, 0) });
    });
    dadosCat.assets.filter(a => !grupoValido(cat, a.grupo)).forEach(a => itens.push({ ativo: a, valor: a.valor }));
    itens.sort((x, y) => y.valor - x.valor);

    return itens.map(item => {
        if (item.ativo) return linha(item.ativo, false);
        return `
            <tr style="background: #fdf8ec;">
                <td colspan="2"><strong>📁 ${escaparHtml(item.nome)}</strong> <span style="color: #6b7280; font-size: 9pt;">(${item.membros.length} ${item.membros.length === 1 ? 'ativo' : 'ativos'})</span></td>
                <td class="text-right"><strong>${fmt(item.valor)}</strong></td>
                <td class="text-right"><strong>${perc(item.valor)}%</strong></td>
            </tr>` + item.membros.map(a => linha(a, true)).join('');
    }).join('');
}
