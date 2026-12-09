// Tema escuro/claro nas cores da AEV e cores dos gráficos.
// A escolha fica guardada no navegador. O atributo data-tema é aplicado já no <head> para a tela não piscar.

// Paleta dos gráficos: petróleo, dourado e tons que se distinguem bem nos dois temas
const PALETA = {
    petroleo: '#2a8a8e', dourado: '#c9a35a', azul: '#5b8fb9', coral: '#e07a5f',
    agua: '#7fc1c4', roxo: '#9b7fd1', salvia: '#7fae8f', areia: '#e3b778', cinza: '#8a9a99'
};
const CORES_GRAFICO = [PALETA.petroleo, PALETA.dourado, PALETA.azul, PALETA.coral, PALETA.agua, PALETA.roxo, PALETA.salvia, PALETA.areia];

function temaAtual() {
    return document.documentElement.dataset.tema === 'claro' ? 'claro' : 'escuro';
}

// Lê uma cor do CSS do tema atual (ex.: corTema('--card-bg'))
function corTema(variavel) {
    return getComputedStyle(document.documentElement).getPropertyValue(variavel).trim();
}

function aplicarTemaGraficos() {
    if (!window.Chart) return;
    Chart.defaults.color = corTema('--text-muted');
    Chart.defaults.borderColor = corTema('--border-color');
    Chart.defaults.font.family = "'Inter', 'Segoe UI', system-ui, sans-serif";
    Chart.defaults.plugins.legend.labels.boxWidth = 10;
    Chart.defaults.plugins.legend.labels.usePointStyle = true;
}

function atualizarBotaoTema() {
    const botao = document.getElementById('btnTema');
    if (!botao) return;
    const claro = temaAtual() === 'claro';
    botao.textContent = claro ? '🌙 Escuro' : '☀️ Claro';
    botao.title = claro ? 'Mudar para o tema escuro' : 'Mudar para o tema claro (bom para projetor e sala clara)';
}

function alternarTema() {
    const novo = temaAtual() === 'claro' ? 'escuro' : 'claro';
    if (novo === 'claro') document.documentElement.dataset.tema = 'claro';
    else delete document.documentElement.dataset.tema;
    try { localStorage.setItem('analisadorTema', novo); } catch (e) { /* navegador sem armazenamento */ }
    aplicarTemaGraficos();
    atualizarBotaoTema();
    // Os gráficos guardam as cores quando são desenhados: redesenha mantendo a tela onde está
    if (typeof temAtivosNaCarteira === 'function' && temAtivosNaCarteira()) rerenderizarMantendoTela();
}

aplicarTemaGraficos();
atualizarBotaoTema();
