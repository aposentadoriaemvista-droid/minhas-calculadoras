// Cotação do dólar: busca online, edição manual e conversão dos ativos guardados em US$.
//
// Regra: ativo em dólar guarda a.valorUSD (o valor do extrato). O valor em R$ (a.valor)
// é sempre recalculado como valorUSD × cotação. Assim, mudar a cotação não altera o valor em US$.

let detalheOrigemCotacao = "";    // texto que aparece embaixo da cotação

function formatarCotacao(v) {
    return (v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

// Valor do ativo em US$ (para ativos que vieram em reais, converte pela cotação atual)
function valorEmUSD(a) {
    return (typeof a.valorUSD === 'number') ? a.valorUSD : (a.valor || 0) / cotacaoDolarGlobal;
}

async function buscarCotacaoOnline() {
    const res = await fetch('https://economia.awesomeapi.com.br/json/last/USD-BRL', { cache: 'no-store' });
    const data = await res.json();
    const valor = parseFloat(data.USDBRL.bid);
    if (!(valor > 0)) throw new Error("Cotação inválida");
    return valor;
}

/**
 * Troca a cotação usada em toda a carteira.
 * origem: 'online' | 'manual' | 'arquivo' | 'padrao'; detalhe: texto livre (ex.: data do arquivo)
 */
function definirCotacao(valor, origem, detalhe = "") {
    if (!(valor > 0)) return;
    const mudou = Math.abs(valor - cotacaoDolarGlobal) > 1e-9;
    cotacaoDolarGlobal = valor;
    origemCotacao = origem;
    detalheOrigemCotacao = detalhe;
    atualizarPainelCotacao();
    if (mudou && temAtivosNaCarteira()) rerenderizarMantendoTela();
}

function atualizarPainelCotacao() {
    const input = document.getElementById('cotacaoDolar');
    const info = document.getElementById('cotacaoOrigem');
    if (input && document.activeElement !== input) input.value = cotacaoDolarGlobal.toFixed(4);
    if (!info) return;
    const textos = {
        online: `Online ${detalheOrigemCotacao}`,
        manual: "Digitada manualmente",
        arquivo: `Do arquivo salvo ${detalheOrigemCotacao}`,
        padrao: "⚠️ Online indisponível: valor padrão, confira"
    };
    info.textContent = textos[origemCotacao] || "";
    info.className = 'cotacao-origem' + (origemCotacao === 'padrao' ? ' cotacao-alerta' : '');
}

// Botão "↻ Hoje"
async function atualizarCotacaoHoje(silencioso = false) {
    const btn = document.getElementById('btnCotacaoHoje');
    if (btn) btn.disabled = true;
    try {
        const valor = await buscarCotacaoOnline();
        const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        definirCotacao(valor, 'online', `às ${hora}`);
        if (!silencioso) mostrarAviso(`Cotação atualizada: R$ ${formatarCotacao(valor)}.`, 'sucesso');
    } catch (e) {
        console.warn("Cotação online indisponível:", e);
        if (!silencioso) mostrarAviso("Não consegui buscar a cotação online. Digite o valor no campo do dólar.", 'erro');
        atualizarPainelCotacao();
    } finally {
        if (btn) btn.disabled = false;
    }
}

// Campo de cotação editado à mão
function aoEditarCotacao(input) {
    const valor = parseFloat(input.value.toString().replace(',', '.'));
    if (!(valor > 0)) {
        mostrarAviso("Digite uma cotação válida (ex.: 5,4321).", 'alerta');
        input.value = cotacaoDolarGlobal.toFixed(4);
        return;
    }
    definirCotacao(valor, 'manual');
}

// Ao abrir o site: busca a cotação do dia, sem sobrescrever uma cotação que já veio de um arquivo aberto
(async () => {
    atualizarPainelCotacao();
    try {
        const valor = await buscarCotacaoOnline();
        if (origemCotacao === 'padrao') {
            const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            definirCotacao(valor, 'online', `às ${hora}`);
        }
    } catch (e) {
        console.warn("API de Dólar falhou. Usando R$ 5,00 até ser corrigida.");
        atualizarPainelCotacao();
    }
})();
