/**
 * cruzamento.js — Cruzamento (join) entre a lista de clientes e as vendas.
 *
 * É um INNER JOIN a partir da lista de clientes:
 *   - mantém apenas linhas de vendas cujo cliente consta no Ficheiro A;
 *   - nenhum cliente da lista se perde: quem não tem vendas é recolhido
 *     na lista `clientesSemVendas` (folha "Sem vendas" do relatório).
 *
 * O processamento é feito em LOTES (chunk) e devolve o controlo ao browser
 * de tempos a tempos, para a barra de progresso respirar e a interface
 * não congelar mesmo com ~500.000 linhas.
 */
var Cruzamento = (function () {
  'use strict';

  /** Tamanho do lote: linhas processadas antes de "ceder" ao browser. */
  var LOTE = 5000;

  /** Devolve uma "pausa" que deixa o browser desenhar a barra de progresso. */
  function ceder() {
    return new Promise(function (r) { setTimeout(r, 0); });
  }

  /**
   * Constrói o índice de clientes (chave normalizada -> cliente).
   *
   * @param {Object} folha     - { cabecalhos, linhas }
   * @param {Object} mapeamento- { cliente:'Cliente', nome:'Nome', ... }
   * @returns {Promise<{
   *   indice: Map<string, Object>,
   *   ordem: string[],
   *   duplicados: Array<{chave:string, ocorrencias:number}>,
   *   invalidas: number
   * }>}
   */
  function construirIndiceClientes(folha, mapeamento, onProgresso) {
    return new Promise(function (resolve) {
      var idxCol = {};
      folha.cabecalhos.forEach(function (h, i) { idxCol[h] = i; });

      var colChave = idxCol[mapeamento.cliente];
      var indice = new Map();
      var ordem = [];
      var contagem = Object.create(null);
      var invalidas = 0;
      var total = folha.linhas.length;
      var i = 0;

      function lote() {
        var fim = Math.min(i + LOTE, total);
        for (; i < fim; i++) {
          var linha = folha.linhas[i];
          var chaveBruta = linha[colChave];
          var chave = Normalizacao.chave(chaveBruta);

          if (!chave) { invalidas++; continue; }

          contagem[chave] = (contagem[chave] || 0) + 1;

          if (!indice.has(chave)) {
            var cliente = { chave: chave, chaveBruta: chaveBruta, dados: {}, linha: i + 2 };
            // Copia todos os campos do cliente para uso no relatório
            folha.cabecalhos.forEach(function (h, ci) {
              if (h) cliente.dados[h] = linha[ci];
            });
            indice.set(chave, cliente);
            ordem.push(chave);
          }
        }
        if (onProgresso && total) onProgresso(i / total);
        if (i < total) { ceder().then(lote); return; }

        var duplicados = [];
        for (var k in contagem) {
          if (contagem[k] > 1) duplicados.push({ chave: k, ocorrencias: contagem[k] });
        }
        resolve({ indice: indice, ordem: ordem, duplicados: duplicados, invalidas: invalidas });
      }
      lote();
    });
  }

  /**
   * Cruza as vendas (1 ou mais ficheiros/anos) com o índice de clientes.
   *
   * @param {Map}    indiceClientes
   * @param {Array}  fontesVendas - [{ nomeFicheiro, folha, mapeamento }]
   * @param {Object} opcoes       - { colunasClientes: string[] }
   * @param {Function} onProgresso(percentual 0..1)
   * @returns {Promise<{
   *   linhas: Array<Object>,        // só clientes do vendedor
   *   estatisticas: Object
   * }>}
   */
  function cruzar(indiceClientes, fontesVendas, opcoes, onProgresso) {
    return new Promise(function (resolve) {
      var linhas = [];
      var encontrados = new Set();
      var totalVendas = 0;
      var anos = new Set();

      // ---- Detalhes para o relatório de validação (Fase B) -------------
      // São guardados apenas os PRIMEIROS N exemplos de cada problema:
      // com 500.000 linhas, guardar tudo consumiria muita memória.
      var LIMITE_EXEMPLOS = 200;
      var detalhes = {
        semChave: { total: 0, exemplos: [] },   // linhas sem chave válida
        foraLista: { total: 0, exemplos: [] },  // clientes fora da lista
        semData: { total: 0, exemplos: [] },    // linhas cruzadas sem data
        valorInvalido: { total: 0, exemplos: [] } // valores não numéricos
      };

      function registar(tipo, exemplo) {
        var d = detalhes[tipo];
        d.total++;
        if (d.exemplos.length < LIMITE_EXEMPLOS) d.exemplos.push(exemplo);
      }

      // Pré-calcula o total de linhas para o percentual ser global
      fontesVendas.forEach(function (f) { totalVendas += f.folha.linhas.length; });

      var fi = 0; // índice da fonte de vendas atual

      function processarFonte() {
        if (fi >= fontesVendas.length) {
          resolve({
            linhas: linhas,
            detalhes: detalhes,
            estatisticas: {
              totalVendas: totalVendas,
              cruzadas: linhas.length,
              clientesComVendas: encontrados.size,
              clientesSemVendas: indiceClientes.size - encontrados.size,
              semChave: detalhes.semChave.total,
              naoEncontradas: detalhes.foraLista.total,
              semData: detalhes.semData.total,
              valorInvalido: detalhes.valorInvalido.total,
              anos: Array.from(anos).sort()
            }
          });
          return;
        }

        var fonte = fontesVendas[fi++];
        var folha = fonte.folha;
        var mp = fonte.mapeamento;
        var idxCol = {};
        folha.cabecalhos.forEach(function (h, i) { idxCol[h] = i; });

        var cChave = idxCol[mp.entidade];
        var cNome = mp.nome != null ? idxCol[mp.nome] : undefined;
        var cData = mp.data != null ? idxCol[mp.data] : undefined;
        var cLiq = mp.totalliq != null ? idxCol[mp.totalliq] : undefined;
        var cIva = mp.totaliva != null ? idxCol[mp.totaliva] : undefined;

        // Colunas adicionais do ficheiro de clientes que irão para o relatório
        var colunasExtra = (opcoes && opcoes.colunasClientes) || [];

        var i = 0;
        var total = folha.linhas.length;

        function lote() {
          var fim = Math.min(i + LOTE, total);
          for (; i < fim; i++) {
            var bruta = folha.linhas[i];
            var chave = Normalizacao.chave(cChave != null ? bruta[cChave] : null);

            // Linha sem chave OU com chave inválida (separadores tipo
            // "Resp. Cobrança: DN (213)", títulos, notas). Só conta se a
            // linha tiver valores, para não inflar com linhas em branco.
            if (!chave || !chaveValida(chave)) {
              if (temValores(bruta)) {
                registar('semChave', {
                  ficheiro: fonte.nomeFicheiro,
                  linha: i + 2,
                  conteudo: textoLinha(bruta)
                });
              }
              continue;
            }

            var cliente = indiceClientes.get(chave);
            if (!cliente) {
              registar('foraLista', {
                ficheiro: fonte.nomeFicheiro,
                linha: i + 2,
                chave: bruta[cChave],
                nome: cNome != null ? (bruta[cNome] || '') : ''
              });
              continue;
            }

            encontrados.add(chave);

            var data = cData != null ? Normalizacao.paraData(bruta[cData]) : null;
            var liq = numero(cLiq != null ? bruta[cLiq] : null);
            var iva = numero(cIva != null ? bruta[cIva] : null);
            // "Total Bruto" = Total Liq. + Total IVA (arredondado a 2 casas)
            var bruto = arredondar(liq + iva);

            // ---- Qualidade dos dados (Fase B: relatório de validação) ----
            if (cData != null && !data) {
              registar('semData', {
                ficheiro: fonte.nomeFicheiro,
                linha: i + 2,
                chave: bruta[cChave],
                valor: bruta[cData] == null || bruta[cData] === '' ? '(vazio)' : String(bruta[cData])
              });
            }
            if (!eNumerico(cLiq != null ? bruta[cLiq] : null) ||
                !eNumerico(cIva != null ? bruta[cIva] : null)) {
              registar('valorInvalido', {
                ficheiro: fonte.nomeFicheiro,
                linha: i + 2,
                chave: bruta[cChave],
                valor: String(cLiq != null ? (bruta[cLiq] == null ? '' : bruta[cLiq]) : '') +
                       ' / ' +
                       String(cIva != null ? (bruta[cIva] == null ? '' : bruta[cIva]) : '')
              });
            }

            if (data) anos.add(data.getFullYear());

            var registo = {
              chave: chave,
              chaveBruta: bruta[cChave],
              // Nome da venda; se não existir, usa o do ficheiro de clientes
              nome: (cNome != null && bruta[cNome]) ? bruta[cNome]
                : (mp.nome && cliente.dados[mp.nome] ? cliente.dados[mp.nome] : ''),
              data: data,
              totalLiq: liq,
              totalIva: iva,
              totalBruto: bruto,
              ano: data ? data.getFullYear() : null,
              nomeFicheiro: fonte.nomeFicheiro,
              linhaOrigem: i + 2
            };

            // Copia as colunas escolhidas do ficheiro de clientes
            colunasExtra.forEach(function (col) {
              registo['cli_' + col] = cliente.dados[col];
            });

            linhas.push(registo);
          }

          // percentual global:
          var feitas = fontesVendas.slice(0, fi - 1).reduce(function (s, f) {
            return s + f.folha.linhas.length;
          }, 0) + i;
          if (onProgresso && totalVendas) onProgresso(Math.min(1, feitas / totalVendas));

          if (i < total) { ceder().then(lote); return; }
          processarFonte();
        }
        lote();
      }

      processarFonte();
    });
  }

  /**
   * Converte uma célula em número, tolerando formatos portugueses e ingleses.
   *   1234.56   -> 1234.56      (inglês)
   *   1.234,56  -> 1234.56      (português)
   *   "-4929.3299999999999" -> -4929.33 (arriedondado depois)
   * Regra: o ÚLTIMO separador encontrado é o decimal.
   */
  function numero(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;

    var t = String(v).trim().replace(/\s/g, '').replace(/[€%]/g, '');
    if (!t) return 0;

    var ultimaVirgula = t.lastIndexOf(',');
    var ultimPonto = t.lastIndexOf('.');

    if (ultimaVirgula > -1 && ultimPonto > -1) {
      // Ambos presentes: quem vem depois é o separador decimal
      if (ultimaVirgula > ultimPonto) {
        t = t.replace(/\./g, '').replace(',', '.');
      } else {
        t = t.replace(/,/g, '');
      }
    } else if (ultimaVirgula > -1) {
      // Só vírgulas: se houver mais do que uma, são milhares ("1,234,567")
      t = (t.split(',').length > 2) ? t.replace(/,/g, '') : t.replace(',', '.');
    }

    var n = parseFloat(t);
    return isFinite(n) ? n : 0;
  }

  /** Arredonda a 2 casas para eliminar o ruído de ponto flutuante do Excel. */
  function arredondar(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  /**
   * Uma chave de entidade válida tem a forma de um código:
   * letras opcionais + dígitos (ex.: "A10084", "ER10061", "504289101").
   * Textos como "Resp. Cobrança: DN (463)" NÃO são chaves — são separadores
   * de secção existentes nos ficheiros de vendas reais.
   */
  function chaveValida(chave) {
    return /^[A-Z]{0,4}\d{1,12}$/.test(chave);
  }

  /** true se a linha tem algum conteúdo (para não contar linhas em branco). */
  function temValores(linha) {
    return linha.some(function (v) {
      return v !== null && v !== undefined && String(v).trim() !== '';
    });
  }

  /**
   * Texto resumido de uma linha, para a lista de "vendas sem chave válida".
   * Mostra as 3 primeiras células com conteúdo.
   */
  function textoLinha(linha) {
    return linha
      .filter(function (v) { return v !== null && v !== undefined && String(v).trim() !== ''; })
      .slice(0, 3)
      .map(function (v) { return String(v).trim(); })
      .join(' | ');
  }

  /**
   * true se a célula é um valor numérico aceitável.
   * Vazio conta como válido (pode não haver coluna de valor naquela linha).
   * Um texto como "n/a" ou "—" é considerado INVÁLIDO e é reportado.
   */
  function eNumerico(v) {
    if (v === null || v === undefined || String(v).trim() === '') return true;
    if (typeof v === 'number') return isFinite(v);
    return /^-?[\d.,\s]+€?$/.test(String(v).trim());
  }

  return {
    construirIndiceClientes: construirIndiceClientes,
    cruzar: cruzar,
    chaveValida: chaveValida,
    numero: numero,
    arredondar: arredondar
  };
})();
