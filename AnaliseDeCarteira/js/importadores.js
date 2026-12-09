// Leitura dos arquivos: Excel XP, XML, planilha offshore e PDF da Avenue.
//
// Cada ativo guarda de onde veio (a.origem):
//   'xp' e 'avenue'           → extratos de conta: reimportar SUBSTITUI os ativos daquela fonte
//   'xml', 'offshore', 'manual' → entradas avulsas: sempre SOMAM à carteira
// Ativos em dólar guardam a.valorUSD; o valor em R$ é calculado com a cotação atual (ver dolar.js).

function lerArquivo(file, modo) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => resolve(e.target.result);
        reader.onerror = () => reject(reader.error);
        if (modo === 'texto') reader.readAsText(file); else reader.readAsArrayBuffer(file);
    });
}

function lerPlanilha(buffer) {
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
    return XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
}

function avisarSeCotacaoPadrao(qtdDolar) {
    if (qtdDolar > 0 && origemCotacao === 'padrao') {
        mostrarAviso(`A cotação online do dólar não respondeu: os ativos em US$ estão convertidos a R$ ${formatarCotacao(cotacaoDolarGlobal)}. Ajuste no quadro "Dólar" da barra lateral.`, 'alerta');
    }
}

// ==========================================
// EXCEL DA XP (Posição Consolidada)
// ==========================================

// Botão "Analisar e Rebalancear": lê o Excel escolhido; sem Excel, só recalcula o que já está aberto.
async function processarPlanilha() {
    const file = document.getElementById('excelFile').files[0];
    if (!file) {
        if (temAtivosNaCarteira()) { recalcularTudoERenderizar(); return; }
        return mostrarAviso("Selecione o Relatório Excel da XP (item 1 da barra lateral).", 'alerta');
    }

    mostrarCarregando("Lendo a planilha da XP e o glossário online...");
    try {
        const [glossary, buffer] = await Promise.all([loadGlossaryFromDrive(), lerArquivo(file)]);
        const matrix = lerPlanilha(buffer);
        const conta = extrairContaCliente(file.name, matrix);
        esconderCarregando();

        // Planilha de outra conta em cima de uma carteira aberta: pergunta antes de misturar
        let contaNova = conta !== contaAtual;
        if (conta && contaAtual && conta !== contaAtual && temAtivosNaCarteira()) {
            const escolha = await perguntar("Conta diferente",
                `Esta planilha é da conta ${conta}, mas a carteira aberta é da conta ${contaAtual}.\nO que você quer fazer?`, [
                    { texto: "Começar nova carteira", valor: 'nova', estilo: 'primario' },
                    { texto: "Juntar nesta carteira", valor: 'juntar', estilo: 'neutro' },
                    { texto: "Cancelar", valor: null, estilo: 'perigo' }
                ]);
            if (!escolha) return;
            if (escolha === 'nova') limparCarteira({ manterArquivoXP: true });
            else contaNova = false; // juntando: mantém a conta e os alvos atuais
        }

        if (contaNova) {
            const temAlvo = aplicarAlvosDoGlossario(conta);
            definirConta(conta, temAlvo);
        }

        const { ativos, classesInvalidas } = extrairAtivosXP(matrix, glossary);
        if (ativos.length === 0) {
            return mostrarAviso("Não encontrei ativos nesta planilha. Confira se é a Posição Consolidada da XP.", 'erro');
        }
        const removidos = substituirAtivosDaOrigem('xp', ativos);
        recalcularTudoERenderizar();

        const outras = contarAtivosDeOutrasOrigens('xp');
        let msg = `${ativos.length} ativos da XP carregados.`;
        if (removidos > 0) msg += ` A versão anterior da XP (${removidos}) foi substituída.`;
        if (outras > 0) msg += ` ${outras} ativos de outras fontes (Avenue, manuais, XML) foram mantidos.`;
        mostrarAviso(msg, 'sucesso');
        if (classesInvalidas.length) {
            mostrarAviso(`O glossário tem classes que não reconheci: ${classesInvalidas.join(', ')}.\nUsei a seção da planilha da XP para classificar esses ativos. Corrija a coluna "Classe" no glossário.`, 'alerta', 0);
        }
    } catch (err) {
        console.error("Erro ao ler o Excel da XP:", err);
        mostrarAviso("Não consegui ler o Excel. Confira se é o arquivo da XP (.xlsx) e se não está aberto/corrompido.", 'erro');
    } finally {
        esconderCarregando();
    }
}

// Busca a conta no nome do arquivo ("Posição Consolidada - 2541929.xlsx") ou nas 10 primeiras linhas ("Conta: 241316")
function extrairContaCliente(nomeArquivo, matrix) {
    const matchArquivo = nomeArquivo.match(/-\s*(\d+)/);
    if (matchArquivo && matchArquivo[1]) return matchArquivo[1];

    for (let i = 0; i < Math.min(10, matrix.length); i++) {
        const linhaTexto = (matrix[i] || []).join(" ");
        const matchLinha = linhaTexto.match(/Conta\s*:\s*(\d+)/i);
        if (matchLinha && matchLinha[1]) return matchLinha[1];
    }
    return null;
}

// Preenche os alvos da barra lateral com a aba Clientes do glossário. Devolve true se achou a conta.
function aplicarAlvosDoGlossario(conta) {
    const alvo = conta && globalGlossarioClientes[conta];
    document.querySelectorAll('.target-input').forEach(input => {
        input.value = alvo ? (alvo[input.dataset.cat] || 0) : 0;
    });
    atualizarSomaAlvos();
    return !!alvo;
}

function definirConta(conta, temAlvo = true) {
    contaAtual = conta || null;
    if (!conta) realClientName = "Conta Não Identificada";
    else realClientName = "Conta: " + conta + (temAlvo ? "" : " (S/ Alvo)");
    aplicarMascaraVisibilidade();
}

function extrairAtivosXP(matrix, glossary) {
    const ativos = [];
    const classesInvalidas = new Set();
    let secaoXp = "Caixa";
    let colPosicaoIdx = -1, colVencIdx = -1, colTaxaIdx = -1;
    const cabecalhosValor = ["Posição", "Posição a mercado", "Valor líquido", "Financeiro", "Valor aplicado", "Provisionado"];

    matrix.forEach(row => {
        if (!row || row.length === 0) return;
        const rowStr = row.map(c => norm(c));

        // Títulos de seção vêm como "Renda Fixa | Pós-Fixado"
        const tituloSecao = row.find(c => c && c.toString().includes("|"));
        if (tituloSecao) secaoXp = tituloSecao.toString().split("|")[1].trim();

        // Linha de cabeçalho: guarda onde estão as colunas
        const idxValor = cabecalhosValor.map(v => rowStr.indexOf(v)).find(i => i !== -1);
        if (idxValor !== undefined) {
            colPosicaoIdx = idxValor;
            colVencIdx = rowStr.findIndex(c => c && c.toUpperCase().includes("VENCIMENTO"));
            colTaxaIdx = rowStr.findIndex(c => c && /TAXA|RENTABILIDADE|INDEXADOR/.test(c.toUpperCase()));
            return;
        }

        if (secaoXp.toLowerCase().includes("proventos") || colPosicaoIdx === -1) return;

        const nomeAtivo = norm(row[0]);
        const valor = cleanV(row[colPosicaoIdx]);
        if (!nomeAtivo || valor <= 0.01 || nomeAtivo.includes("|") || ["Ativo", "Total"].includes(nomeAtivo)) return;

        const gData = glossary[nomeAtivo];
        let cat = null;
        if (gData && gData.cat) {
            cat = normalizarClasse(gData.cat);
            if (!cat) classesInvalidas.add(gData.cat);
        }
        if (!cat) cat = mapToSeven(secaoXp, nomeAtivo);

        const subRaw = (gData && gData.subclasse) ? gData.subclasse : secaoXp;
        const extras = (gData && gData.extras) ? JSON.parse(JSON.stringify(gData.extras)) : {};

        if (cat === "Renda Fixa Brasil" || cat === "Renda Fixa Global") {
            extras.emissor = extrairBanco(nomeAtivo);
            extras.vencimento = (colVencIdx !== -1 && row[colVencIdx]) ? formatarDataExcel(row[colVencIdx]) : "-";
            extras.taxa = (colTaxaIdx !== -1 && row[colTaxaIdx]) ? norm(row[colTaxaIdx]) : "-";
        }

        // Valores da XP vêm em R$ (inclusive BDRs/ETFs globais negociados na B3)
        ativos.push({ cat, ativo: { nome: nomeAtivo, valor, sub: padronizarSubclasse(subRaw, cat), extras, origem: 'xp' } });
    });

    return { ativos, classesInvalidas: [...classesInvalidas] };
}

// ==========================================
// XML DE ATIVOS MANUAIS
// ==========================================
async function importarPlanilhaXML(event) {
    const file = event.target.files[0];
    if (!file) return;
    document.getElementById('modalImportacao').style.display = 'none';

    try {
        const xmlDoc = new DOMParser().parseFromString(await lerArquivo(file, 'texto'), "text/xml");
        if (xmlDoc.querySelector("parsererror")) throw new Error("XML mal formatado");

        const nodes = xmlDoc.getElementsByTagName("ativo");
        let contagem = 0, emDolar = 0;

        for (const node of nodes) {
            const classeRaw = node.getAttribute("classe") || "Caixa";
            const nome = node.querySelector("nome")?.textContent?.trim() || "Ativo Indefinido";
            const valorInformado = parseFloat((node.querySelector("valor")?.textContent || "0").replace(',', '.')) || 0;
            const sub = node.querySelector("subclasse")?.textContent || "Outros";
            const cat = normalizarClasse(classeRaw) || "Caixa";
            const detalhes = node.querySelector("detalhes");
            const campo = (tag, padrao) => detalhes?.querySelector(tag)?.textContent || padrao;

            let extras = {};
            if (detalhes) {
                if (cat === "Fundos Imobiliários") {
                    extras = { classeFii: campo("classe_fi", "-"), gestora: campo("gestora", "-") };
                } else if (cat === "Renda Fixa Brasil") {
                    // Data no padrão do XML (2030-06-24) vira 24/06/2030
                    const dataXML = campo("vencimento", "-");
                    const m = dataXML.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                    const vencimento = m ? `${m[3]}/${m[2]}/${m[1]}` : formatarDataMascara(dataXML);

                    // Junta indexador e taxa se vierem separados (115 + CDI → 115% CDI; SELIC + e 10 → SELIC + 10%)
                    let taxa = campo("taxa", "-");
                    const indexador = campo("indexador", "");
                    if (taxa !== "-" && !taxa.includes("%") && indexador) {
                        taxa = indexador.includes("+") ? `${indexador} ${taxa}%` : `${taxa}% ${indexador}`;
                    }
                    extras = { emissor: limparNomeEmissor(campo("emissor", "Indefinido")), vencimento, taxa };
                } else if (CATEGORIAS_DOLAR.includes(cat)) {
                    extras = { setor: campo("setor", "Não Classificado"), localizacao: campo("localizacao", "Não Classificado") };
                } else if (cat === "Renda Variavel Brasil") {
                    extras = { classeRV: campo("classe_rv", "Não Classificado"), caps: campo("caps", "Não Classificado") };
                }
            }

            const ativo = { nome, sub, extras, origem: 'xml' };
            if (CATEGORIAS_DOLAR.includes(cat)) { ativo.valorUSD = valorInformado; emDolar++; }
            else ativo.valor = valorInformado;
            adicionarAtivoNaCarteira(cat, ativo);
            contagem++;
        }

        if (contagem > 0) {
            recalcularTudoERenderizar();
            mostrarAviso(`${contagem} ativos importados do XML.`, 'sucesso');
            avisarSeCotacaoPadrao(emDolar);
        } else {
            mostrarAviso("O XML foi lido, mas não tem nenhuma tag <ativo>.", 'alerta');
        }
    } catch (err) {
        console.error("Erro na leitura do XML:", err);
        mostrarAviso("Não consegui ler o XML. Confira se o arquivo está bem formatado.", 'erro');
    } finally {
        event.target.value = '';
    }
}

// ==========================================
// PLANILHA OFFSHORE PADRÃO (valores em US$)
// Colunas: A Nome | B Código | C Setor | D País | E Classe | F Valor (US$)
// ==========================================
async function importarPlanilhaOffshore(event) {
    const file = event.target.files[0];
    if (!file) return;
    document.getElementById('modalImportacao').style.display = 'none';

    try {
        const matrix = lerPlanilha(await lerArquivo(file));
        let contagem = 0;

        for (let i = 1; i < matrix.length; i++) {
            const row = matrix[i];
            if (!row || row.length === 0) continue;
            const [nomeAtivo, codigo, setor, pais, classe, rawValor] = row;
            if (!nomeAtivo && !codigo) continue;

            let valorUSD = typeof rawValor === 'string' ? parseFloat(rawValor.replace(',', '.')) : parseFloat(rawValor);
            if (isNaN(valorUSD)) valorUSD = 0;

            const cat = normalizarClasse(classe) || "Renda Variavel Global";
            adicionarAtivoNaCarteira(cat, {
                nome: codigo ? codigo.toString().toUpperCase() : nomeAtivo.toString(),
                valorUSD,
                sub: "Dólar",
                extras: { setor: setor || "Não Classificado", localizacao: traduzirPaisParaRegiao(pais) },
                origem: 'offshore'
            });
            contagem++;
        }

        if (contagem > 0) {
            recalcularTudoERenderizar();
            mostrarAviso(`${contagem} ativos importados. Cotação usada: R$ ${formatarCotacao(cotacaoDolarGlobal)}.`, 'sucesso');
            avisarSeCotacaoPadrao(contagem);
        } else {
            mostrarAviso("A planilha não tem ativos da linha 2 em diante. Preencha ao menos o Nome ou o Código.", 'alerta');
        }
    } catch (err) {
        console.error(err);
        mostrarAviso("Não consegui ler a planilha. Verifique se ela não está corrompida.", 'erro');
    } finally {
        event.target.value = '';
    }
}

// ==========================================
// EXTRATO AVENUE (PDF, valores em US$)
// ==========================================
const pdfjsLib = window['pdfjs-dist/build/pdf'];
if (pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
}

async function importarPlanilhaAvenue(event) {
    const file = event.target.files[0];
    if (!file) return;
    document.getElementById('modalImportacao').style.display = 'none';

    if (file.type !== "application/pdf") {
        event.target.value = '';
        return mostrarAviso("Selecione o PDF do extrato da Avenue (Posição Consolidada).", 'alerta');
    }

    mostrarCarregando("Lendo o extrato da Avenue e o glossário online...");
    try {
        const [glossary, buffer] = await Promise.all([loadGlossaryFromDrive(), lerArquivo(file)]);
        const pdf = await pdfjsLib.getDocument(new Uint8Array(buffer)).promise;
        const novos = [];
        let categoriaAtual = "Renda Variavel Global";

        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const items = (await page.getTextContent()).items.map(item => item.str.trim()).filter(s => s.length > 0);

            for (let j = 0; j < items.length; j++) {
                const strLower = items[j].toLowerCase();
                if (strLower.includes("renda fixa")) categoriaAtual = "Renda Fixa Global";
                if (strLower.includes("ações - global") || strLower.includes("ações global")) categoriaAtual = "Renda Variavel Global";

                if (!["ETF's", "Bonds", "Stocks", "Caixa"].includes(items[j]) || !items[j + 1]) continue;

                // O valor em US$ é o número logo antes do 2º percentual depois do nome
                const ativoKey = items[j + 1].toUpperCase();
                let valorUSD = 0, percCount = 0;
                for (let k = j + 2; k < items.length && percCount < 2; k++) {
                    if (items[k].includes('%') && ++percCount === 2) {
                        valorUSD = parseFloat(items[k - 1].replace(/\./g, '').replace(',', '.'));
                    }
                }
                if (!(valorUSD > 0)) continue;

                const gData = glossary[ativoKey];
                const setor = (gData?.extras?.setor && gData.extras.setor !== "-") ? gData.extras.setor : "Não Classificado";
                const local = (gData?.extras?.localizacao && gData.extras.localizacao !== "-") ? gData.extras.localizacao : "Não Classificado";

                novos.push({
                    cat: items[j] === "Caixa" ? "Caixa" : categoriaAtual,
                    ativo: { nome: ativoKey, valorUSD, sub: "Dólar", extras: { setor, localizacao: local }, origem: 'avenue' }
                });
            }
        }

        if (novos.length > 0) {
            const removidos = substituirAtivosDaOrigem('avenue', novos);
            recalcularTudoERenderizar();
            let msg = `${novos.length} ativos da Avenue importados. Cotação usada: R$ ${formatarCotacao(cotacaoDolarGlobal)}.`;
            if (removidos > 0) msg += ` A versão anterior da Avenue (${removidos}) foi substituída.`;
            mostrarAviso(msg, 'sucesso');
            avisarSeCotacaoPadrao(novos.length);
        } else {
            mostrarAviso("Nenhum ativo foi encontrado no PDF da Avenue.", 'alerta');
        }
    } catch (err) {
        console.error("Erro na extração do PDF:", err);
        mostrarAviso("Não consegui ler o PDF. O arquivo pode estar corrompido ou não ser da Avenue.", 'erro');
    } finally {
        esconderCarregando();
        event.target.value = '';
    }
}
