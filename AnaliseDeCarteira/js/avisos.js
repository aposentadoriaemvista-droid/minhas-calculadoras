// Avisos na tela (substituem alert/confirm/prompt do navegador) e indicador de "carregando".

function escaparHtml(txt) {
    return (txt ?? "").toString()
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function containerAvisos() {
    let el = document.getElementById('avisos');
    if (!el) {
        el = document.createElement('div');
        el.id = 'avisos';
        el.setAttribute('aria-live', 'polite');
        document.body.appendChild(el);
    }
    return el;
}

/**
 * Mostra um aviso no canto da tela.
 * tipo: 'info' | 'sucesso' | 'alerta' | 'erro'
 * duracao em ms (0 = fica até clicar no ×). Erros ficam até fechar.
 */
function mostrarAviso(mensagem, tipo = 'info', duracao) {
    if (duracao === undefined) duracao = tipo === 'erro' ? 0 : (tipo === 'alerta' ? 8000 : 4500);
    const icones = { info: 'ℹ️', sucesso: '✅', alerta: '⚠️', erro: '⛔' };
    const aviso = document.createElement('div');
    aviso.className = `aviso aviso-${tipo}`;
    aviso.innerHTML = `
        <span class="aviso-icone">${icones[tipo] || ''}</span>
        <span class="aviso-texto">${escaparHtml(mensagem).replace(/\n/g, '<br>')}</span>
        <button type="button" class="aviso-fechar" title="Fechar">×</button>`;
    const fechar = () => { aviso.classList.add('saindo'); setTimeout(() => aviso.remove(), 250); };
    aviso.querySelector('.aviso-fechar').onclick = fechar;
    containerAvisos().appendChild(aviso);
    if (duracao > 0) setTimeout(fechar, duracao);
    return fechar;
}

// ---- Carregando ----
let contadorCarregando = 0;

function mostrarCarregando(mensagem = "Carregando...") {
    contadorCarregando++;
    let el = document.getElementById('carregando');
    if (!el) {
        el = document.createElement('div');
        el.id = 'carregando';
        el.innerHTML = `<div class="carregando-caixa"><div class="carregando-roda"></div><span class="carregando-texto"></span></div>`;
        document.body.appendChild(el);
    }
    el.querySelector('.carregando-texto').textContent = mensagem;
    el.style.display = 'flex';
}

function esconderCarregando() {
    contadorCarregando = Math.max(0, contadorCarregando - 1);
    const el = document.getElementById('carregando');
    if (el && contadorCarregando === 0) el.style.display = 'none';
}

// ---- Janelas de diálogo ----

/**
 * Pergunta com botões. Devolve uma Promise com o valor do botão clicado (ou null se cancelar/Esc).
 * botoes: [{ texto, valor, estilo: 'primario' | 'perigo' | 'neutro' }]
 */
function perguntar(titulo, mensagem, botoes) {
    return new Promise(resolve => {
        const dialog = document.createElement('div');
        dialog.className = 'modal-overlay';
        dialog.style.display = 'flex';
        dialog.innerHTML = `
            <div class="modal-content">
                <h3>${escaparHtml(titulo)}</h3>
                <p class="modal-texto">${escaparHtml(mensagem).replace(/\n/g, '<br>')}</p>
                <div class="modal-actions"></div>
            </div>`;
        const acoes = dialog.querySelector('.modal-actions');
        const fechar = (valor) => {
            document.removeEventListener('keydown', teclas);
            dialog.remove();
            resolve(valor);
        };
        botoes.forEach(b => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-upload' + (b.estilo === 'perigo' ? ' danger' : (b.estilo === 'neutro' ? ' secondary' : ''));
            btn.textContent = b.texto;
            btn.onclick = () => fechar(b.valor);
            acoes.appendChild(btn);
        });
        const teclas = (e) => { if (e.key === 'Escape') fechar(null); };
        document.addEventListener('keydown', teclas);
        document.body.appendChild(dialog);
        acoes.querySelector('button')?.focus();
    });
}

// Sim/Não simples. Devolve Promise<boolean>.
async function confirmar(titulo, mensagem, textoSim = "Confirmar", perigo = false) {
    const r = await perguntar(titulo, mensagem, [
        { texto: textoSim, valor: true, estilo: perigo ? 'perigo' : 'primario' },
        { texto: "Cancelar", valor: false, estilo: 'neutro' }
    ]);
    return r === true;
}

/**
 * Caixa de texto. aoConfirmar(texto) pode devolver false para manter a janela aberta (ex.: valor inválido).
 * opcoes: { placeholder, opcoes: [lista para escolher] }
 */
function pedirTexto(titulo, valorInicial, aoConfirmar, opcoes = {}) {
    const dialog = document.createElement('div');
    dialog.className = 'modal-overlay';
    dialog.style.display = 'flex';
    const listaId = 'listaPedirTexto';
    const datalist = opcoes.opcoes
        ? `<datalist id="${listaId}">${opcoes.opcoes.map(o => `<option value="${escaparHtml(o)}">`).join('')}</datalist>`
        : '';
    dialog.innerHTML = `
        <div class="modal-content">
            <h3>${escaparHtml(titulo)}</h3>
            ${opcoes.subtitulo ? `<p class="modal-texto">${escaparHtml(opcoes.subtitulo)}</p>` : ''}
            <input type="text" class="campo-modal" placeholder="${escaparHtml(opcoes.placeholder || '')}" value="${escaparHtml(valorInicial)}" ${opcoes.opcoes ? `list="${listaId}"` : ''}>
            ${datalist}
            <div class="modal-actions">
                <button type="button" class="btn-upload btn-salvar">Salvar</button>
                <button type="button" class="btn-upload danger btn-cancelar">Cancelar</button>
            </div>
        </div>`;
    document.body.appendChild(dialog);
    const input = dialog.querySelector('input');
    input.focus();
    input.select();

    const fechar = () => dialog.remove();
    const salvar = () => {
        const texto = input.value.trim().replace(/\s+/g, ' ');
        if (!texto) { mostrarAviso("Preencha o campo antes de salvar.", 'alerta'); return; }
        if (aoConfirmar(texto) !== false) fechar();
    };
    dialog.querySelector('.btn-salvar').onclick = salvar;
    dialog.querySelector('.btn-cancelar').onclick = fechar;
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') salvar();
        if (e.key === 'Escape') fechar();
    });
}

// ---- Copiar para a área de transferência ----

async function copiarTexto(texto) {
    try {
        await navigator.clipboard.writeText(texto);
    } catch (e) {
        // Página dentro de iframe (Wix) ou sem permissão: usa o método antigo
        const area = document.createElement('textarea');
        area.value = texto;
        area.style.cssText = 'position:fixed;opacity:0;';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
    }
}

function textoDaCelula(celula) {
    const copia = celula.cloneNode(true);
    copia.querySelectorAll('button, .tag-origem, .tag-isento, .alca-arraste, .grupo-seta, .grupo-qtd, .acc-qtd').forEach(e => e.remove());
    return copia.textContent.replace(/\s+/g, ' ').trim();
}

/**
 * Copia as tabelas da área do botão (aba, cartão ou o seletor informado) em formato de colunas
 * separadas por tabulação: colando no Excel ou no Google Planilhas, cada valor cai numa célula.
 */
function copiarTabela(botao, seletor) {
    const area = seletor ? document.querySelector(seletor) : (botao.closest('.tab-content:not(#aba-geral)') || botao.closest('.card, .asset-grid'));
    if (!area) return;
    const blocos = [];
    area.querySelectorAll('table').forEach(tabela => {
        const cabTitulo = tabela.closest('.acc-item')?.querySelector('.acc-header-titulo, .acc-header > span');
        const titulo = cabTitulo ? textoDaCelula(cabTitulo) : '';
        // Coluna do valor: a marcada no cabeçalho, ou a 2ª nas listas simples da Visão Geral
        const colValor = Math.max(1, [...tabela.querySelectorAll('thead th')].findIndex(th => th.classList.contains('col-valor')));
        const linhas = [...tabela.querySelectorAll('tr')].map(tr => {
            if (tr.classList.contains('grupo-row')) {
                const cel = Array(colValor + 2).fill('');
                cel[0] = `📁 ${tr.dataset.grupo}`;
                cel[colValor] = textoDaCelula(tr.querySelector('.grupo-total'));
                cel[colValor + 1] = textoDaCelula(tr.querySelector('.grupo-perc'));
                return cel.join('\t');
            }
            const celulas = [...tr.children].filter(c => !c.classList.contains('col-acao')).map(textoDaCelula);
            return celulas.some(c => c) ? celulas.join('\t') : null;
        }).filter(Boolean);
        if (linhas.length) blocos.push((titulo ? titulo + '\n' : '') + linhas.join('\n'));
    });
    if (!blocos.length) return mostrarAviso("Não há nada para copiar aqui.", 'alerta');
    copiarTexto(blocos.join('\n\n')).then(() => mostrarAviso("Tabela copiada. Cole no Excel ou em qualquer lugar (Ctrl+V).", 'sucesso', 2500));
}
