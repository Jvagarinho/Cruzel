/**
 * exportacao.js — Monta o relatório .xlsx e o descarrega.
 *
 * Folhas geradas:
 *   1. "Detalhe"            - todas as linhas de venda dos clientes do vendedor
 *   2. "Resumo por cliente" - UMA COLUNA POR ANO + total geral
 *   3. "Sem vendas"         - clientes da lista sem qualquer venda
 *   4. "Validação"          - o relatório de validação completo
 *
 * Formatação (via xlsx_escrita.js): cabeçalhos a negrito sobre azul,
 * filtros automáticos, larguras ajustadas, moeda €, datas dd/mm/aaaa
 * e painel congelado na 1.ª linha.
 */
var Exportacao = (function () {
  'use strict';

  /* ---------------------------------------------------------------
     1. FOLHA "DETALHE"
     --------------------------------------------------------------- */
  function folhaDetalhe(dados) {
    var linhas = dados.linhas.slice();
    var extras = dados.colunasRelatorio || [];

    // Ordena por cliente (ordem do ficheiro A) e depois por data:
    // fica muito mais fácil de conferir contra o Excel original.
    var posicao = Object.create(null);
    dados.ordemClientes.forEach(function (k, i) { posicao[k] = i; });
    linhas.sort(function (a, b) {
      var pa = posicao[a.chave] != null ? posicao[a.chave] : 999999;
      var pb = posicao[b.chave] != null ? posicao[b.chave] : 999999;
      if (pa !== pb) return pa - pb;
      var da = a.data ? a.data.getTime() : Infinity;
      var db = b.data ? b.data.getTime() : Infinity;
      return da - db;
    });

    return {
      nome: 'Detalhe',
      congelar: true,
      filtro: true,
      colunas: [
        { titulo: 'Cliente',     tipo: 'texto'  },
        { titulo: 'Nome',        tipo: 'texto'  },
        { titulo: 'Data',        tipo: 'data'   },
        { titulo: 'Total Liq.',  tipo: 'moeda'  },
        { titulo: 'Total IVA',   tipo: 'moeda'  },
        { titulo: 'Total Bruto', tipo: 'moeda'  },
        { titulo: 'Ano',         tipo: 'inteiro'}
      ].concat(extras.map(function (c) { return { titulo: c, tipo: 'texto' }; })),
      linhas: linhas.map(function (l) {
        return [l.chaveBruta, l.nome, l.data, l.totalLiq, l.totalIva, l.totalBruto, l.ano]
          .concat(extras.map(function (c) {
            return l['cli_' + c] != null ? l['cli_' + c] : '';
          }));
      })
    };
  }

  /* ---------------------------------------------------------------
     2. FOLHA "RESUMO POR CLIENTE" (uma coluna por ano)
     --------------------------------------------------------------- */
  function folhaResumo(resumo) {
    return {
      nome: 'Resumo por cliente',
      congelar: true,
      filtro: true,
      colunas: resumo.cabecalhos.map(function (t, i) {
        return { titulo: t, tipo: i < 2 ? 'texto' : 'moeda' };
      }),
      linhas: resumo.linhas.concat([
        { vals: resumo.totais, negrito: true }   // linha TOTAL GERAL
      ])
    };
  }

  /* ---------------------------------------------------------------
     3. FOLHA "SEM VENDAS"
     --------------------------------------------------------------- */
  function folhaSemVendas(dados) {
    var mp = dados.mapeamentoClientes || {};
    var extras = ['contribuinte', 'localidade', 'distrito', 'vendedor', 'codpostal']
      .filter(function (c) { return mp[c]; });

    var colunas = [{ titulo: 'Cliente', tipo: 'texto' }]
      .concat(mp.nome ? [{ titulo: mp.nome, tipo: 'texto' }] : [])
      .concat(extras.map(function (c) {
        return { titulo: mp[c], tipo: 'texto' };
      }));

    var linhas = dados.validacoes.semVendas.map(function (c) {
      return [c.chaveBruta]
        .concat(mp.nome ? [c.dados[mp.nome] || ''] : [])
        .concat(extras.map(function (c2) { return c.dados[mp[c2]] || ''; }));
    });

    return {
      nome: 'Sem vendas',
      congelar: true,
      filtro: true,
      colunas: colunas,
      linhas: linhas
    };
  }

  /* ---------------------------------------------------------------
     4. FOLHA "VALIDAÇÃO"
     --------------------------------------------------------------- */
  function folhaValidacao(dados) {
    var v = dados.validacoes;
    var linhas = [];

    function bloco(titulo, cabecalhos, corpo) {
      linhas.push({ vals: [titulo, '', '', '', '', ''], negrito: true });
      if (cabecalhos) linhas.push({ vals: cabecalhos, negrito: true });
      corpo.forEach(function (l) { linhas.push(l); });
      linhas.push(['', '', '', '', '', '']);
    }

    // --- resumo numérico ---
    bloco('RESUMO DO CRUZAMENTO', ['Secção', 'Indicador', 'Detalhe', 'Valor', '', ''],
      v.resumo.map(function (r) {
        return ['Resumo', r.rotulo, '', r.valor, '', ''];
      }));

    // --- 1. clientes sem vendas ---
    bloco('1. CLIENTES DA LISTA SEM VENDAS EM NENHUM ANO (' + v.semVendas.length + ')',
      ['Secção', 'Cliente', 'Nome', 'Localidade', 'Distrito', ''],
      v.semVendas.map(function (c) {
        var mp = dados.mapeamentoClientes || {};
        return ['Sem vendas', c.chaveBruta, mp.nome ? (c.dados[mp.nome] || '') : '',
          mp.localidade ? (c.dados[mp.localidade] || '') : '',
          mp.distrito ? (c.dados[mp.distrito] || '') : '', ''];
      }));

    // --- 2. duplicados ---
    bloco('2. CHAVES DUPLICADAS NO FICHEIRO DE CLIENTES (' + v.duplicadas.length + ')',
      ['Secção', 'Cliente', 'Nome', 'Ocorrências', '', ''],
      v.duplicadas.map(function (d) {
        return ['Duplicada', d.chaveBruta, d.nome, d.ocorrencias, '', ''];
      }));

    // --- 3. sem chave válida ---
    bloco('3. LINHAS DE VENDAS SEM CHAVE VÁLIDA (' + v.semChave.total + ')',
      ['Secção', 'Conteúdo', 'Ficheiro', 'Linha', '', ''],
      v.semChave.exemplos.map(function (e) {
        return ['Sem chave', e.conteudo, e.ficheiro, e.linha, '', ''];
      }));

    // --- 4. fora da lista ---
    bloco('4. VENDAS DE CLIENTES FORA DA LISTA (' + v.foraLista.total + ')',
      ['Secção', 'Cliente', 'Nome', 'Ficheiro', 'Linha', ''],
      v.foraLista.exemplos.map(function (e) {
        return ['Fora da lista', e.chave, e.nome, e.ficheiro, e.linha, ''];
      }));

    // --- 5. qualidade ---
    var qualidade = [];
    v.semData.exemplos.forEach(function (e) {
      qualidade.push(['Data inválida', e.chave, e.valor, e.ficheiro, e.linha, '']);
    });
    v.valorInvalido.exemplos.forEach(function (e) {
      qualidade.push(['Valor não numérico', e.chave, e.valor, e.ficheiro, e.linha, '']);
    });
    bloco('5. PROBLEMAS DE QUALIDADE (' + (v.semData.total + v.valorInvalido.total) + ')',
      ['Secção', 'Cliente', 'Valor', 'Ficheiro', 'Linha', ''], qualidade);

    // --- 6. colisões ---
    bloco('6. CHAVES UNIFICADAS PELA NORMALIZAÇÃO (' + v.colisoes.length + ')',
      ['Secção', 'Chaves originais', 'Chave usada', '', '', ''],
      v.colisoes.map(function (c) {
        return ['Normalizada', c.originais.join('  |  '), c.normalizada, '', '', ''];
      }));

    return {
      nome: 'Validação',
      congelar: true,
      filtro: false,   // folha com vários blocos: filtro só confundiria
      colunas: [
        { titulo: 'Secção',            tipo: 'texto', largura: 30 },
        { titulo: 'Chave / Conteúdo',  tipo: 'texto', largura: 34 },
        { titulo: 'Nome / Detalhe',    tipo: 'texto', largura: 44 },
        { titulo: 'Valor / Localidade',tipo: 'inteiro', largura: 26 },
        { titulo: 'Ficheiro',          tipo: 'texto', largura: 30 },
        { titulo: 'Linha',             tipo: 'inteiro', largura: 10 }
      ],
      linhas: linhas
    };
  }

  /* ---------------------------------------------------------------
     Montagem e descarregamento
     --------------------------------------------------------------- */

  /**
   * Gera o .xlsx completo.
   * @param {Object} dados - { linhas, ordemClientes, validacoes, resumo, mapeamentoClientes }
   * @returns {Promise<Uint8Array>}
   */
  function gerar(dados) {
    if (!dados || !dados.resumo) {
      return Promise.reject(new Error('Não há resultado para exportar. Cruze os ficheiros primeiro.'));
    }
    var folhas = [
      folhaDetalhe(dados),
      folhaResumo(dados.resumo),
      folhaSemVendas(dados),
      folhaValidacao(dados)
    ];
    return XlsxEscrita.criar(folhas);
  }

  /**
   * Descarrega um .xlsx para a pasta de downloads.
   * @param {Uint8Array} bytes
   * @param {string} nome - ex.: "Relatorio_Cruzel_20261219.xlsx"
   */
  function descarregar(bytes, nome) {
    var blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  /** Nome de ficheiro com data/hora: Relatorio_Cruzel_AAAAMMDD_HHMM.xlsx */
  function nomeFicheiro() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return 'Relatorio_Cruzel_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      '_' + p(d.getHours()) + p(d.getMinutes()) + '.xlsx';
  }

  return { gerar: gerar, descarregar: descarregar, nomeFicheiro: nomeFicheiro };
})();
