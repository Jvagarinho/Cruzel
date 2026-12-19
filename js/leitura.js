/**
 * leitura.js — Leitura de ficheiros Excel (.xlsx / .xls / .csv) para memória.
 *
 * Responsabilidades:
 *  1. Abrir o ficheiro escolhido pelo utilizador (File API, sem upload).
 *  2. Ler TODAS as folhas e devolver cabeçalhos + linhas brutas.
 *  3. Detetar automaticamente o mapeamento de colunas (heurística por nome),
 *     para depois poder ser corrigido pelo utilizador na interface.
 *  4. Produzir mensagens de erro claras em português (ficheiro corrompido,
 *     folha vazia, ficheiro aberto noutro programa, etc.).
 *
 * Nenhum dado sai do computador: o ficheiro é lido localmente pelo browser.
 */
var Leitura = (function () {
  'use strict';

  /** Aliases comuns por coluna, para o mapeamento automático. */
  var ALIASES = {
    cliente: ['cliente', 'client', 'codcliente', 'código cliente', 'codigo cliente', 'cod. cliente'],
    entidade: ['entidade', 'entity', 'cliente', 'codcliente', 'nº cliente', 'no cliente'],
    nome: ['nome', 'name', 'designacao', 'descrição', 'descricao'],
    contribuinte: ['nº. contribuinte', 'nº contribuinte', 'nif', 'contribuinte', 'nib', 'n. contribuinte'],
    vendedor: ['vendedor', 'vend', 'agente', 'comercial'],
    data: ['data', 'date', 'data doc', 'data documento', 'data faturação', 'data faturacao'],
    totalliq: ['total liq.', 'total liq', 'total liquido', 'total líquido', 'liq.', 'valor liq.', 'total'],
    totaliva: ['total iva', 'iva', 'total iva.'],
    distrito: ['distrito'],
    localidade: ['localidade', 'localidade cód. postal', 'localidade cod. postal', 'concelho'],
    codpostal: ['cód. postal', 'cod. postal', 'codigo postal', 'código postal', 'cp'],
    descricao: ['descricao', 'descrição', 'nota', 'observações', 'observacoes']
  };

  /**
   * Normaliza um cabeçalho para comparação: minúsculas, sem acentos,
   * sem pontuação final, espaços simples.
   */
  function normalizarCabecalho(t) {
    return String(t == null ? '' : t)
      .normalize('NFD').replace(/[̀-ͯ]/g, '') // remove acentos
      .toLowerCase()
      .replace(/[.:]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Lê um objeto File do browser.
   * @param {File} ficheiro
   * @returns {Promise<{nome:string, folhas:Array}>}
   *   folhas: [{ nome, cabecalhos:string[], linhas:Array<Array>, totalLinhas:number }]
   */
  function lerFicheiro(ficheiro) {
    return new Promise(function (resolve, reject) {
      if (!ficheiro) {
        reject(new Error('Nenhum ficheiro selecionado.'));
        return;
      }
      var leitor = new FileReader();

      leitor.onerror = function () {
        reject(new Error(
          'Não foi possível ler "' + ficheiro.name + '". ' +
          'Se o ficheiro estiver aberto noutro programa (Excel/LibreOffice), ' +
          'feche-o e volte a tentar.'
        ));
      };

      leitor.onload = function (ev) {
        try {
          var dados = new Uint8Array(ev.target.result);
          var wb = XLSX.read(dados, { type: 'array', cellDates: true });
          var folhas = wb.SheetNames.map(function (nome) {
            var ws = wb.Sheets[nome];
            // header:1 -> array de arrays; raw:true -> valores sem formatação
            var matriz = XLSX.utils.sheet_to_json(ws, {
              header: 1, raw: true, defval: null, blankrows: false
            });
            if (!matriz.length) {
              return { nome: nome, cabecalhos: [], linhas: [], totalLinhas: 0 };
            }
            var cabecalhos = matriz[0].map(function (c) {
              return c === null || c === undefined ? '' : String(c).trim();
            });
            var linhas = matriz.slice(1);
            return {
              nome: nome,
              cabecalhos: cabecalhos,
              linhas: linhas,
              totalLinhas: linhas.length
            };
          });

          resolve({ nome: ficheiro.name, folhas: folhas });
        } catch (erro) {
          // Erros típicos do SheetJS: "Zip file corrupt", "Unsupported file"
          reject(new Error(
            'O ficheiro "' + ficheiro.name + '" não pôde ser aberto. ' +
            'Pode estar corrompido, ser de um formato não suportado (.xlsx, .xls, .csv) ' +
            'ou estar bloqueado por estar aberto noutro programa. ' +
            'Detalhe técnico: ' + (erro && erro.message ? erro.message : erro)
          ));
        }
      };

      leitor.readAsArrayBuffer(ficheiro);
    });
  }

  /**
   * Escolhe a folha a usar: a que tiver cabeçalho reconhecível e mais linhas.
   * (Evita escolher "Instruções" ou folhas vazias quando há várias.)
   */
  function escolherMelhorFolha(doc) {
    if (!doc.folhas.length) return null;
    var melhor = null, melhorPont = -1;
    doc.folhas.forEach(function (f) {
      var pont = f.totalLinhas;
      if (f.cabecalhos.filter(Boolean).length < 2) pont -= 100000;
      if (pont > melhorPont) { melhorPont = pont; melhor = f; }
    });
    return melhor;
  }

  /**
   * Tenta adivinhar o mapeamento coluna -> campo lógico.
   * @param {string[]} cabecalhos
   * @param {'clientes'|'vendas'} tipo
   * @returns {Object} ex.: { chave:'Cliente', nome:'Nome', ... } (nomes EXATOS das colunas)
   */
  function detetarMapeamento(cabecalhos, tipo) {
    var mapa = {};
    var usados = Object.create(null);

    /**
     * Compara um cabeçalho com uma lista de aliases, normalizando OS DOIS
     * (o alias "cód. postal" tem de virar "cod postal" para poder igualar
     * ao cabeçalho "Cód. Postal" também normalizado).
     */
    function igual(h, alvos) {
      return alvos.some(function (a) {
        var an = normalizarCabecalho(a);
        return an && (h === an || h.indexOf(an) !== -1 || an.indexOf(h) !== -1);
      });
    }
    function igualExato(h, alvos) {
      return alvos.some(function (a) { return h === normalizarCabecalho(a); });
    }

    // Campos obrigatórios primeiro (prioridade)
    var ordem = tipo === 'clientes'
      ? ['cliente', 'nome', 'contribuinte', 'vendedor', 'data', 'totalliq', 'totaliva']
      : ['entidade', 'nome', 'data', 'totalliq', 'totaliva'];

    // Colunas extra do ficheiro de clientes que podem ir para o relatório
    if (tipo === 'clientes') {
      ordem = ordem.concat(['codpostal', 'localidade', 'distrito', 'descricao']);
    }

    ordem.forEach(function (campo) {
      var alvos = ALIASES[campo] || [];

      // 1.ª passagem: correspondência EXATA (a mais fiável)
      for (var i = 0; i < cabecalhos.length; i++) {
        if (usados[i]) continue;
        var h = normalizarCabecalho(cabecalhos[i]);
        if (!h) continue;
        if (igualExato(h, alvos)) {
          mapa[campo] = cabecalhos[i];
          usados[i] = true;
          return;
        }
      }

      // 2.ª passagem: correspondência parcial
      // (cabeçalhos como "Localidade Cód. Postal" contêm "localidade")
      for (var j = 0; j < cabecalhos.length; j++) {
        if (usados[j]) continue;
        var hh = normalizarCabecalho(cabecalhos[j]);
        if (!hh) continue;
        if (igual(hh, alvos)) {
          mapa[campo] = cabecalhos[j];
          usados[j] = true;
          return;
        }
      }
    });

    return mapa;
  }

  /** Mensagens de erro amigáveis para problemas na escolha do ficheiro. */
  function validar(doc, tipo) {
    var erros = [];
    if (!doc.folhas.length) erros.push('O ficheiro não contém nenhuma folha.');
    var f = escolherMelhorFolha(doc);
    if (!f) erros.push('O ficheiro não contém nenhuma folha legível.');
    else if (!f.cabecalhos.filter(Boolean).length) {
      erros.push('A folha "' + f.nome + '" não tem uma linha de cabeçalho (1.ª linha vazia).');
    } else if (f.totalLinhas === 0) {
      erros.push('A folha "' + f.nome + '" está vazia (só tem cabeçalhos).');
    }
    var m = f ? detetarMapeamento(f.cabecalhos, tipo) : {};
    var campoChave = tipo === 'clientes' ? 'cliente' : 'entidade';
    if (!m[campoChave]) {
      erros.push('Não foi encontrada a coluna-chave (' +
        (tipo === 'clientes' ? '"Cliente"' : '"Entidade"') +
        '). Colunas encontradas: ' + (f ? f.cabecalhos.join(', ') : ''));
    }
    return { erros: erros, folha: f, mapeamento: m };
  }

  return {
    lerFicheiro: lerFicheiro,
    escolherMelhorFolha: escolherMelhorFolha,
    detetarMapeamento: detetarMapeamento,
    normalizarCabecalho: normalizarCabecalho,
    validar: validar
  };
})();
