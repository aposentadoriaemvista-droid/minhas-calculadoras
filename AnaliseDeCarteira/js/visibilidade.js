// Olhinhos de ocultar patrimônio e conta.

// ==========================================
// MÓDULO: CONTROLE DE VISIBILIDADE
// DOIS OLHINHOS INDEPENDENTES
// ==========================================

let patrimonioOculto = false;
let contaClienteOculta = false;

let realTxtTotal = "R$ 0,00";
let realClientName = "---";


// ==========================================
// OLHO DO PATRIMÔNIO
// ==========================================

function togglePatrimonio() {

    patrimonioOculto = !patrimonioOculto;

    const txtTotalEl = document.getElementById('txtTotal');

    const iconOpen = document.getElementById('icon-eye-patrimonio-open');
    const iconClosed = document.getElementById('icon-eye-patrimonio-closed');

    if (patrimonioOculto) {

        if (txtTotalEl) {
            txtTotalEl.innerText = "••••••••";
        }

        if (iconOpen) {
            iconOpen.style.display = 'none';
        }

        if (iconClosed) {
            iconClosed.style.display = 'inline';
        }

    } else {

        if (txtTotalEl) {
            txtTotalEl.innerText = realTxtTotal;
        }

        if (iconOpen) {
            iconOpen.style.display = 'inline';
        }

        if (iconClosed) {
            iconClosed.style.display = 'none';
        }
    }
}


// ==========================================
// OLHO DA CONTA / CLIENTE
// ==========================================

function toggleContaCliente() {

    contaClienteOculta = !contaClienteOculta;

    const clientNameEl = document.getElementById('clientName');

    const iconOpen = document.getElementById('icon-eye-conta-open');
    const iconClosed = document.getElementById('icon-eye-conta-closed');

    if (contaClienteOculta) {

        if (clientNameEl) {
            clientNameEl.innerText = "••••••••";
        }

        if (iconOpen) {
            iconOpen.style.display = 'none';
        }

        if (iconClosed) {
            iconClosed.style.display = 'inline';
        }

    } else {

        if (clientNameEl) {
            clientNameEl.innerText = realClientName;
        }

        if (iconOpen) {
            iconOpen.style.display = 'inline';
        }

        if (iconClosed) {
            iconClosed.style.display = 'none';
        }
    }
}


// ==========================================
// APLICA A VISIBILIDADE ATUAL
// SEM ALTERAR O ESTADO DOS OLHOS
// ==========================================

function aplicarMascaraVisibilidade() {

    const txtTotalEl = document.getElementById('txtTotal');
    const clientNameEl = document.getElementById('clientName');

    // Patrimônio
    if (txtTotalEl) {
        txtTotalEl.innerText =
            patrimonioOculto
                ? "••••••••"
                : realTxtTotal;
    }

    // Conta / Cliente
    if (clientNameEl) {
        clientNameEl.innerText =
            contaClienteOculta
                ? "••••••••"
                : realClientName;
    }
}
