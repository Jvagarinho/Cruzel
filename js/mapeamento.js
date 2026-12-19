/**
 * mapeamento.js — Guarda, recupera e aplica o mapeamento de colunas.
 *
 * O mapeamento diz à aplicação qual é a chave de cruzamento e quais as
 * colunas de cada ficheiro:
 *   { clientes: { cliente:'Cliente', nome:'Nome', ... },
 *     vendas:   { entidade:'Entidade', nome:'Nome', data:'Data', ... },
 *     colunasRelatorio: ['Nº. Contribuinte', 'Distrito', ...] }
 *
 * Guarda em localStorage (automático) e permite exportar/importar um .json
 * para levar a outro computador ou recuperar se o browser for limpo.
 */
var Mapeamento = (function () {
  'use strict';

  var CHAVE_STORAGE = 'cruzel.mapeamento.v1';

  /* ---------------------------------------------------------------
     Leitura e escrita no navegador
     --------------------------------------------------------------- */

  /** @returns {Object|null} mapeamento guardado ou null */
  function carregar() {
    try {
      var txt = localStorage.getItem(CHAVE_STORAGE);
      return txt ? JSON.parse(txt) : null;
    } catch (e) {
      return null;
    }
  }

  /** @param {Object} obj - grava no navegador. @returns {boolean} */
  function guardar(obj) {
    try {
      localStorage.setItem(CHAVE_STORAGE, JSON.stringify(obj));
      return true;
    } catch (e) {
      return false; // modo privado, quota cheia, etc.
    }
  }

  function apagar() {
    try { localStorage.removeItem(CHAVE_STORAGE); } catch (e) {}
  }

  /**
   * Testa se o navegador permite guardar (escrita + leitura).
   * Não garante persistência entre sessões — isso depende do browser —
   * mas deteta modo privado, quota cheia ou bloqueio total.
   * @returns {boolean}
   */
  function testar() {
    try {
      localStorage.setItem(CHAVE_STORAGE + '.teste', '1');
      var ok = localStorage.getItem(CHAVE_STORAGE + '.teste') === '1';
      localStorage.removeItem(CHAVE_STORAGE + '.teste');
      return ok;
    } catch (e) {
      return false;
    }
  }

  /* ---------------------------------------------------------------
     Exportar / importar .json
     --------------------------------------------------------------- */

  /** Descarrega o mapeamento como ficheiro .json. */
  function exportar(obj, nome) {
    var conteudo = JSON.stringify(obj, null, 2);
    var blob = new Blob([conteudo], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = nome || 'mapeamento_cruzel.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  /** Lê um .json escolhido pelo utilizador. */
  function importar(ficheiro) {
    return new Promise(function (resolve, reject) {
      if (!ficheiro) { reject(new Error('Nenhum ficheiro escolhido.')); return; }
      var leitor = new FileReader();
      leitor.onerror = function () {
        reject(new Error('Não foi possível ler "' + ficheiro.name + '".'));
      };
      leitor.onload = function (ev) {
        try {
          var obj = JSON.parse(ev.target.result);
          if (!obj || typeof obj !== 'object') throw new Error('conteúdo inválido');
          resolve(obj);
        } catch (e) {
          reject(new Error('O ficheiro "' + ficheiro.name +
            '" não é um mapeamento válido (.json).'));
        }
      };
      leitor.readAsText(ficheiro, 'utf-8');
    });
  }

  /* ---------------------------------------------------------------
     Aplicação do mapeamento guardado
     --------------------------------------------------------------- */

  /**
   * Junta a sugestão automática com o mapeamento guardado.
   * Só aproveita um campo guardado se a coluna existir mesmo no ficheiro
   * (o utilizador pode ter mudado as colunas do Excel).
   *
   * @param {Object} sugestao - detetado automaticamente
   * @param {Object|null} guardado - mapeamento anterior
   * @param {string[]} cabecalhos - colunas EXISTENTES neste ficheiro
   * @returns {Object}
   */
  function aplicar(sugestao, guardado, cabecalhos) {
    var saida = Object.assign({}, sugestao);
    if (!guardado) return saida;
    Object.keys(guardado).forEach(function (campo) {
      var coluna = guardado[campo];
      if (coluna && cabecalhos.indexOf(coluna) !== -1) saida[campo] = coluna;
    });
    return saida;
  }

  return {
    carregar: carregar,
    guardar: guardar,
    apagar: apagar,
    testar: testar,
    exportar: exportar,
    importar: importar,
    aplicar: aplicar
  };
})();
