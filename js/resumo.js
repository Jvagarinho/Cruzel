/**
 * resumo.js — "Resumo por cliente": uma COLUNA POR ANO.
 *
 *   Cliente | Nome | 2024 | 2025 | 2026 | Total geral | Total Liq. | Total IVA
 *
 * Permite ver a EVOLUÇÃO de cada cliente ao longo dos anos de relance.
 *
 * - Ordena por ordem do ficheiro de clientes (fácil de conferir contra o Excel).
 * - Inclui TODOS os clientes da lista (os sem vendas ficam com 0),
 *   para que ninguém desapareça do relatório.
 * - Acaba com uma linha "TOTAL GERAL" para bater certo com a soma manual.
 *
 * É usado pela pré-visualização (interface) e pela exportação (Fase C),
 * para que as duas apresentações sejam idênticas.
 */
var Resumo = (function () {
  'use strict';

  /**
   * @param {Array}  linhas           - linhas cruzadas (saída de Cruzamento.cruzar)
   * @param {Array}  ordem            - ordem original dos clientes no Ficheiro A
   * @param {Map}    indiceClientes   - índice de clientes
   * @param {Object} mapeamento       - mapeamento do ficheiro de clientes
   * @param {Array}  [anosForcados]   - anos a mostrar (opcional; senão deteta)
   * @returns {{
   *   cabecalhos: string[],
   *   linhas: Array<Array>,   // [chave, nome, v2024, v2025, ..., total, liq, iva]
   *   anos: number[],
   *   totais: Array           // linha "TOTAL GERAL"
   * }}
   */
  function construir(linhas, ordem, indiceClientes, mapeamento, anosForcados) {
    var nomeCol = mapeamento ? mapeamento.nome : null;

    // 1. Soma de "Total Bruto" por cliente e por ano
    var anos = new Set();
    var porChave = Object.create(null);

    linhas.forEach(function (l) {
      if (l.ano) anos.add(l.ano);
      if (!porChave[l.chave]) {
        porChave[l.chave] = { total: 0, liq: 0, iva: 0, anos: {} };
      }
      var acc = porChave[l.chave];
      acc.total = Cruzamento.arredondar(acc.total + l.totalBruto);
      acc.liq = Cruzamento.arredondar(acc.liq + l.totalLiq);
      acc.iva = Cruzamento.arredondar(acc.iva + l.totalIva);
      if (l.ano) {
        acc.anos[l.ano] = Cruzamento.arredondar((acc.anos[l.ano] || 0) + l.totalBruto);
      }
    });

    var listaAnos = (anosForcados && anosForcados.length)
      ? anosForcados.slice().sort()
      : Array.from(anos).sort();

    // 2. Cabeçalhos
    var cabecalhos = ['Cliente', 'Nome']
      .concat(listaAnos.map(String))
      .concat(['Total geral', 'Total Liq.', 'Total IVA']);

    // 3. Uma linha por cliente, seguindo a ordem do ficheiro original
    var corpo = [];
    var gerais = listaAnos.map(function () { return 0; });
    var gTotal = 0, gLiq = 0, gIva = 0;

    ordem.forEach(function (chave) {
      var cliente = indiceClientes.get(chave);
      var acc = porChave[chave] || { total: 0, liq: 0, iva: 0, anos: {} };

      var linha = [
        cliente ? cliente.chaveBruta : chave,
        cliente && nomeCol ? (cliente.dados[nomeCol] || '') : ''
      ];
      listaAnos.forEach(function (a, i) {
        var v = acc.anos[a] || 0;
        gerais[i] = Cruzamento.arredondar(gerais[i] + v);
        linha.push(v);
      });
      linha.push(acc.total, acc.liq, acc.iva);

      gTotal = Cruzamento.arredondar(gTotal + acc.total);
      gLiq = Cruzamento.arredondar(gLiq + acc.liq);
      gIva = Cruzamento.arredondar(gIva + acc.iva);

      corpo.push(linha);
    });

    var totais = ['TOTAL GERAL', '']
      .concat(gerais)
      .concat([gTotal, gLiq, gIva]);

    return {
      cabecalhos: cabecalhos,
      linhas: corpo,
      anos: listaAnos,
      totais: totais
    };
  }

  return { construir: construir };
})();
