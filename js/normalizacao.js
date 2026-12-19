/**
 * normalizacao.js — Normalização de chaves de cruzamento.
 *
 * Objetivo: garantir que a mesma entidade escrita de formas diferentes
 * nos dois ficheiros é reconhecida como a MESMA chave.
 *
 * Exemplos reais que este módulo resolve:
 *   " a10084 "        -> "A10084"   (espaços + maiúsculas)
 *   "PT504289101"     -> "504289101"(prefixo de país)
 *   "0001234"         -> "1234"     (zeros à esquerda)
 *   " 504289101 "     -> "504289101"
 *   504289101 (número)-> "504289101"(tipos diferentes -> texto)
 *
 * IMPORTANTE: a normalização pode fazer colidir duas chaves distintas
 * (ex.: "A00042" e "A42"). Por isso o módulo expõe `colisoes()` para o
 * relatório de validação sinalizar esses casos em vez de os esconder.
 */
var Normalizacao = (function () {
  'use strict';

  /** Guarda pares chaveNormalizada -> [chavesOriginais distintas] */
  var mapaColisoes = Object.create(null);

  /**
   * Converte qualquer valor num identificador de texto estável.
   * @param {*} valor - célula vinda do Excel (string, número, null, Date)
   * @returns {string} chave normalizada ("" se não houver chave)
   */
  function chave(valor) {
    if (valor === null || valor === undefined) return '';

    // Números chegam como 12345 ou 12345.0000001 -> usar notação estável
    var texto;
    if (typeof valor === 'number') {
      texto = Number.isInteger(valor) ? String(valor) : String(valor);
    } else {
      texto = String(valor);
    }

    texto = texto.trim().toUpperCase();

    // Remove TODOS os espaços (inclusive internos, ex. "A 10084")
    texto = texto.replace(/\s+/g, '');

    // Remove o prefixo de país "PT" apenas quando seguido de dígitos
    // (evita destruir chaves que comecem legitimamente por PT)
    texto = texto.replace(/^PT(?=\d)/, '');

    // Separa prefixo alfabético do sufixo numérico: "A10084" -> "A" + "10084"
    var m = texto.match(/^([A-Z]*)(\d+)$/);
    if (m) {
      var prefixo = m[1];
      // Ignora zeros à esquerda na parte numérica (mantém pelo menos 1 dígito)
      var digitos = m[2].replace(/^0+(?=\d)/, '');
      texto = prefixo + digitos;
    }

    registaColisao(texto, String(valor).trim().toUpperCase());
    return texto;
  }

  /**
   * Regista a chave original (já sem espaços/maiúsculas, mas COM zeros)
   * para detetar se a normalização fundiu duas chaves que eram diferentes.
   */
  function registaColisao(normalizada, original) {
    if (!normalizada || !original) return;
    var lista = mapaColisoes[normalizada];
    if (!lista) {
      mapaColisoes[normalizada] = [original];
    } else if (lista.indexOf(original) === -1) {
      lista.push(original);
    }
  }

  /**
   * Devolve as chaves onde a normalização fundiu 2+ chaves originais distintas.
   * @returns {Array<{normalizada:string, originais:string[]}>}
   */
  function colisoes() {
    var saida = [];
    for (var k in mapaColisoes) {
      if (mapaColisoes[k].length > 1) {
        saida.push({ normalizada: k, originais: mapaColisoes[k].slice() });
      }
    }
    return saida;
  }

  /** Limpa o registo de colisões (usado entre processamentos). */
  function limpar() {
    mapaColisoes = Object.create(null);
  }

  /**
   * Converte uma célula de data em objeto Date.
   * Aceita: Date do SheetJS, serial do Excel (45303), "30/01/2024", ISO.
   * @returns {Date|null}
   */
  function paraData(valor) {
    if (valor === null || valor === undefined || valor === '') return null;
    if (valor instanceof Date) return isNaN(valor.getTime()) ? null : valor;

    if (typeof valor === 'number') {
      // Serial do Excel: dias desde 01/01/1900 (com o bug do dia 60)
      if (valor < 1 || valor > 2958466) return null;
      var ms = Math.round((valor - 25569) * 86400 * 1000);
      var d = new Date(ms);
      return isNaN(d.getTime()) ? null : d;
    }

    var t = String(valor).trim();
    var m = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m) {
      var dia = +m[1], mes = +m[2], ano = +m[3];
      if (ano < 100) ano += ano < 70 ? 2000 : 1900;
      var dd = new Date(ano, mes - 1, dia);
      return isNaN(dd.getTime()) ? null : dd;
    }
    var iso = new Date(t); // fallback ISO
    return isNaN(iso.getTime()) ? null : iso;
  }

  /** Ano de uma data (usado nos filtros e no "Resumo por cliente"). */
  function anoDe(data) {
    return data instanceof Date ? data.getFullYear() : null;
  }

  return {
    chave: chave,
    colisoes: colisoes,
    limpar: limpar,
    paraData: paraData,
    anoDe: anoDe
  };
})();
