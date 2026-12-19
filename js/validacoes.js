/**
 * validacoes.js — Relatório de validação do cruzamento.
 *
 * Responde às 4 perguntas do enunciado:
 *   1. Clientes da lista que NÃO têm vendas em nenhum ano
 *   2. Chaves duplicadas no Ficheiro A
 *   3. Linhas de vendas sem chave válida
 *   4. Total de clientes encontrados vs. não encontrados
 *
 * Acrescenta (por segurança, dado que os totais têm de bater certo):
 *   5. Colisões causadas pela normalização de chaves
 *   6. Problemas de qualidade: datas em falta/inválidas e valores não numéricos
 *
 * Este relatório é apresentado na interface (Fase B) e exportado como
 * folha "Validação" no Excel (Fase C).
 */
var Validacoes = (function () {
  'use strict';

  /**
   * @param {Object} p
   * @param {Array}  p.linhas            - linhas cruzadas
   * @param {Array}  p.ordem             - ordem dos clientes no Ficheiro A
   * @param {Map}    p.indiceClientes    - índice de clientes
   * @param {Object} p.estatisticas      - saída de Cruzamento.cruzar
   * @param {Array}  p.chavesDuplicadas  - [{chave, ocorrencias}]
   * @param {Object} p.detalhes          - exemplos recolhidos no cruzamento
   * @returns {Object} relatório pronto a apresentar/exportar
   */
  function construir(p) {
    var est = p.estatisticas;
    var det = p.detalhes || {};

    /* --- 1. Clientes da lista SEM vendas em nenhum ano --------------- */
    var vendasPorChave = Object.create(null);
    p.linhas.forEach(function (l) {
      vendasPorChave[l.chave] = (vendasPorChave[l.chave] || 0) + 1;
    });

    var semVendas = [];
    p.ordem.forEach(function (chave) {
      if (!vendasPorChave[chave]) {
        var c = p.indiceClientes.get(chave);
        semVendas.push({
          chave: chave,
          chaveBruta: c ? c.chaveBruta : chave,
          dados: c ? c.dados : {}
        });
      }
    });

    /* --- 2. Duplicados, com os dados do cliente para os identificar --- */
    var duplicadas = (p.chavesDuplicadas || []).map(function (d) {
      var c = p.indiceClientes.get(d.chave);
      return {
        chave: d.chave,
        chaveBruta: c ? c.chaveBruta : d.chave,
        ocorrencias: d.ocorrencias,
        nome: c && p.mapeamento && p.mapeamento.nome
          ? (c.dados[p.mapeamento.nome] || '') : ''
      };
    });

    /* --- Resumo numérico (cartões) ---------------------------------- */
    var totalClientes = p.indiceClientes.size;
    var resumo = [
      { valor: totalClientes, rotulo: 'Clientes na lista', tom: '' },
      { valor: est.clientesComVendas, rotulo: 'Clientes ENCONTRADOS (com vendas)', tom: 'verde' },
      { valor: est.clientesSemVendas, rotulo: 'Clientes NÃO encontrados (sem vendas)', tom: 'ambar' },
      { valor: est.cruzadas, rotulo: 'Linhas de venda cruzadas', tom: 'verde' },
      { valor: est.naoEncontradas, rotulo: 'Vendas de clientes fora da lista', tom: 'vermelho' },
      { valor: est.semChave, rotulo: 'Vendas sem chave válida', tom: 'ambar' },
      { valor: est.semData, rotulo: 'Vendas sem data válida', tom: 'ambar' },
      { valor: est.valorInvalido, rotulo: 'Valores não numéricos', tom: 'ambar' }
    ];

    /* --- Percentagem de cobertura ------------------------------------ */
    var percCobertura = totalClientes
      ? Math.round((est.clientesComVendas / totalClientes) * 1000) / 10
      : 0;

    return {
      resumo: resumo,
      percCobertura: percCobertura,
      semVendas: semVendas,
      duplicadas: duplicadas,
      colisoes: Normalizacao.colisoes(),
      semChave: det.semChave || { total: 0, exemplos: [] },
      foraLista: det.foraLista || { total: 0, exemplos: [] },
      semData: det.semData || { total: 0, exemplos: [] },
      valorInvalido: det.valorInvalido || { total: 0, exemplos: [] },
      estatisticas: est
    };
  }

  return { construir: construir };
})();
