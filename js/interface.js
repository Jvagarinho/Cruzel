/**
 * interface.js — Camada de interface (DOM).
 *
 * Reúne tudo o que MEXE no ecrã: botões de ficheiro, barra de progresso,
 * cartões de contagem, alertas e pré-visualização em tabela.
 * A lógica de negócio NÃO está aqui — está em leitura/cruzamento/validacoes.
 */
var Interface = (function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };

  /* ---------------------------------------------------- formatação */

  /** Formata um número como moeda portuguesa: 1 234,56 € */
  function moeda(v) {
    if (v === null || v === undefined || isNaN(v)) return '';
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency', currency: 'EUR'
    }).format(v);
  }

  /** Formata uma data como dd/mm/aaaa */
  function data(d) {
    if (!(d instanceof Date) || isNaN(d.getTime())) return '';
    var dd = String(d.getDate()).padStart(2, '0');
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    return dd + '/' + mm + '/' + d.getFullYear();
  }

  /** Número com separadores portugueses (sem moeda). */
  function numero(v) {
    if (v === null || v === undefined || isNaN(v)) return '';
    return new Intl.NumberFormat('pt-PT').format(v);
  }

  /* ---------------------------------------------------- ficheiros */

  /**
   * Associa um botão "Escolher ficheiro" ao input correspondente
   * e mostra os nomes dos ficheiros escolhidos.
   */
  function configurarEscolhaFicheiros() {
    document.querySelectorAll('[data-alvo]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var input = el(btn.getAttribute('data-alvo'));
        if (input) input.click();
      });
    });
  }

  function mostrarFicheiros(idEstado, ficheiros, rotuloVazio) {
    var alvo = el(idEstado);
    if (!ficheiros.length) {
      alvo.textContent = rotuloVazio;
      alvo.className = 'caixa-ficheiro__estado';
      return;
    }
    alvo.textContent = ficheiros.length === 1
      ? '✓ ' + ficheiros[0].name + ' (' + tamanho(ficheiros[0].size) + ')'
      : '✓ ' + ficheiros.length + ' ficheiros: ' +
        ficheiros.map(function (f) { return f.name; }).join(', ');
    alvo.className = 'caixa-ficheiro__estado ok';
  }

  function tamanho(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  /* ---------------------------------------------------- progresso */

  function progresso(visivel, percentual, texto) {
    var barra = el('barra-progresso');
    barra.hidden = !visivel;
    if (visivel) {
      if (percentual != null) {
        el('preenchido').style.width = Math.round(percentual * 100) + '%';
      }
      if (texto) el('texto-progresso').textContent = texto;
    }
  }

  /* ---------------------------------------------------- alertas */

  /**
   * @param {string} idAlvo - elemento onde desenhar
   * @param {Array<{tipo:'erro'|'aviso'|'ok', texto:string}>} lista
   */
  function alertas(idAlvo, lista) {
    var alvo = el(idAlvo);
    if (!alvo) return;
    alvo.innerHTML = '';
    (lista || []).forEach(function (a) {
      var div = document.createElement('div');
      div.className = 'alerta alerta--' + (a.tipo || 'aviso');
      div.textContent = a.texto;
      alvo.appendChild(div);
    });
  }

  /* ---------------------------------------------------- contagens */

  /**
   * @param {string} idAlvo - elemento onde desenhar
   * @param {Array<{valor:string, rotulo:string, tom?:string}>} itens
   *   tom: '' | 'verde' | 'ambar' | 'vermelho'
   */
  function contagens(idAlvo, itens) {
    var alvo = el(idAlvo);
    if (!alvo) return;
    alvo.innerHTML = '';
    itens.forEach(function (c) {
      var div = document.createElement('div');
      div.className = 'contagem' + (c.tom ? ' contagem--' + c.tom : '');
      div.innerHTML =
        '<div class="contagem__valor"></div><div class="contagem__rotulo"></div>';
      div.querySelector('.contagem__valor').textContent = c.valor;
      div.querySelector('.contagem__rotulo').textContent = c.rotulo;
      alvo.appendChild(div);
    });
  }

  /* ---------------------------------------------------- tabela */

  /**
   * Pré-visualização em tabela.
   * @param {string}  idAlvo        - id do elemento onde desenhar
   * @param {string[]} colunas      - títulos
   * @param {Array<Array>} linhas   - valores já formatados (texto)
   * @param {string[]} [alinhamentos] - 'esq' | 'dir'
   */
  function tabela(idAlvo, colunas, linhas, alinhamentos) {
    var alvo = el(idAlvo);
    if (!alvo) return;
    if (!linhas.length) {
      alvo.innerHTML = '<p class="vazio">Sem registos para apresentar.</p>';
      return;
    }
    var html = ['<table><thead><tr>'];
    colunas.forEach(function (c, i) {
      var cls = alinhamentos && alinhamentos[i] === 'dir' ? ' class="num"' : '';
      html.push('<th' + cls + '>' + escapar(c) + '</th>');
    });
    html.push('</tr></thead><tbody>');

    linhas.forEach(function (l) {
      html.push('<tr>');
      l.forEach(function (v, i) {
        var cls = alinhamentos && alinhamentos[i] === 'dir' ? ' class="num"' : '';
        html.push('<td' + cls + '>' + escapar(v) + '</td>');
      });
      html.push('</tr>');
    });
    html.push('</tbody></table>');
    alvo.innerHTML = html.join('');
  }

  /**
   * Secção de validação: título com contagem + tabela.
   * @param {string} idAlvo - contêiner (div) onde desenhar
   * @param {Object} s - { titulo, total, colunas, linhas, alinhamentos, nota }
   */
  function secaoTabela(idAlvo, s) {
    var alvo = el(idAlvo);
    if (!alvo) return;
    alvo.innerHTML = '';

    var cab = document.createElement('h4');
    cab.className = 'sub-titulo';
    var badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = s.total;
    cab.appendChild(document.createTextNode(s.titulo + ' '));
    cab.appendChild(badge);
    alvo.appendChild(cab);

    if (!s.linhas.length) {
      var vazio = document.createElement('p');
      vazio.className = 'vazio';
      vazio.textContent = s.vazio || 'Nada a assinalar. ✓';
      alvo.appendChild(vazio);
      return;
    }

    var wrap = document.createElement('div');
    wrap.className = 'tabela-wrapper';
    alvo.appendChild(wrap);

    // desenha dentro do wrapper criado
    var idInterno = 'tbl-' + idAlvo;
    wrap.id = idInterno;
    tabela(idInterno, s.colunas, s.linhas, s.alinhamentos);

    if (s.nota) {
      var nota = document.createElement('p');
      nota.className = 'dica';
      nota.textContent = s.nota;
      alvo.appendChild(nota);
    }
  }

  /* ---------------------------------------------------- mapeamento */

  /**
   * Desenha a interface de mapeamento de colunas.
   * @param {string} idAlvo
   * @param {Object} dados
   *   dados.blocos = [{ id, titulo, dica, campos:[{id, rotulo, obrigatorio, opcoes:[{valor,rotulo}], valor}] }]
   *   dados.colunasRelatorio = { titulo, opcoes:[{valor, rotulo, marcado}] }
   */
  function desenharMapeamento(idAlvo, dados) {
    var alvo = el(idAlvo);
    if (!alvo) return;
    var html = ['<div class="mapeamento">'];

    dados.blocos.forEach(function (bloco) {
      html.push('<div class="mapeamento__bloco">');
      html.push('<h3>' + escapar(bloco.titulo) + '</h3>');
      if (bloco.dica) html.push('<p class="dica">' + escapar(bloco.dica) + '</p>');
      html.push('<div class="grelha-campos">');

      bloco.campos.forEach(function (campo) {
        html.push('<label class="campo">');
        html.push('<span class="campo__rotulo">' + escapar(campo.rotulo) +
          (campo.obrigatorio ? ' <abbr title="obrigatório">*</abbr>' : '') + '</span>');
        html.push('<select data-bloco="' + escapar(bloco.id) +
          '" data-campo="' + escapar(campo.id) + '">');
        if (!campo.obrigatorio) {
          html.push('<option value="">— não incluir —</option>');
        }
        campo.opcoes.forEach(function (op) {
          var sel = (op.valor === campo.valor) ? ' selected' : '';
          html.push('<option value="' + escapar(op.valor) + '"' + sel + '>' +
            escapar(op.rotulo) + '</option>');
        });
        html.push('</select></label>');
      });

      html.push('</div></div>');
    });

    // colunas extra do relatório (checkboxes)
    if (dados.colunasRelatorio && dados.colunasRelatorio.opcoes.length) {
      html.push('<div class="mapeamento__bloco">');
      html.push('<h3>' + escapar(dados.colunasRelatorio.titulo) + '</h3>');
      html.push('<p class="dica">São acrescentadas ao fim de cada linha da folha "Detalhe".</p>');
      html.push('<div class="checks">');
      dados.colunasRelatorio.opcoes.forEach(function (op) {
        html.push('<label class="check"><input type="checkbox" data-coluna="' +
          escapar(op.valor) + '"' + (op.marcado ? ' checked' : '') + '> ' +
          escapar(op.rotulo) + '</label>');
      });
      html.push('</div></div>');
    }

    html.push('</div>');
    alvo.innerHTML = html.join('');
  }

  /**
   * Lê de volta o que o utilizador escolheu na interface de mapeamento.
   * @returns {{blocos:Object, colunas:string[]}}
   */
  function lerMapeamento(idAlvo) {
    var alvo = el(idAlvo);
    var blocos = {};
    var colunas = [];
    if (!alvo) return { blocos: blocos, colunas: colunas };

    alvo.querySelectorAll('select[data-campo]').forEach(function (sel) {
      var b = sel.getAttribute('data-bloco');
      var c = sel.getAttribute('data-campo');
      if (!blocos[b]) blocos[b] = {};
      blocos[b][c] = sel.value || null;
    });
    alvo.querySelectorAll('input[data-coluna]:checked').forEach(function (cb) {
      colunas.push(cb.getAttribute('data-coluna'));
    });
    return { blocos: blocos, colunas: colunas };
  }

  /** Marca um botão de ação como "em curso" e devolve o texto antigo. */
  function textoBotao(id, texto) {
    var b = el(id);
    if (!b) return '';
    var antigo = b.textContent;
    if (texto != null) b.textContent = texto;
    return antigo;
  }

  function escapar(t) {
    if (t === null || t === undefined) return '';
    return String(t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------------------------------------------------- diversos */

  function mostrar(id, visivel) {
    var alvo = el(id);
    if (alvo) alvo.hidden = !visivel;
  }

  return {
    configurarEscolhaFicheiros: configurarEscolhaFicheiros,
    mostrarFicheiros: mostrarFicheiros,
    progresso: progresso,
    alertas: alertas,
    contagens: contagens,
    tabela: tabela,
    secaoTabela: secaoTabela,
    desenharMapeamento: desenharMapeamento,
    lerMapeamento: lerMapeamento,
    textoBotao: textoBotao,
    mostrar: mostrar,
    moeda: moeda,
    data: data,
    numero: numero
  };
})();
