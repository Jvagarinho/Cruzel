/**
 * main.js — Orquestrador da aplicação.
 *
 * FLUXO:
 *   1. Escolher ficheiros
 *   2. "Cruzar" lê os ficheiros e mostra o MAPEAMENTO de colunas editável
 *   3. "Confirmar e cruzar" executa o cruzamento com o mapeamento escolhido
 *      (e grava-o automaticamente para reutilizar na próxima vez)
 *   4. Pré-visualização com FILTROS por ano/cliente e totais
 *   5. Relatório de validação
 *   6. Exportar .xlsx
 */
(function () {
  'use strict';

  /** Estado atual da aplicação. */
  var estado = {
    ficheiroClientes: null,
    ficheirosVendas: [],
    lido: false,                  // ficheiros já carregados para memória
    folhaClientes: null,          // { cabecalhos, linhas }
    fontesVendas: [],             // [{ nomeFicheiro, folha }]
    gruposVendas: [],             // grupos de ficheiros com as mesmas colunas
    mapeamentoSalvo: null,        // mapeamento guardado no navegador
    colunasRelatorio: [],         // colunas extra escolhidas pelo utilizador
    filtro: { ano: '', cliente: '', texto: '' },
    resultado: null,
    resumo: null
  };

  /** Campos do ficheiro de clientes (id -> rótulo). */
  var CAMPOS_CLIENTES = [
    { id: 'cliente',      rotulo: 'Chave de cruzamento', obrigatorio: true },
    { id: 'nome',         rotulo: 'Nome' },
    { id: 'contribuinte', rotulo: 'Nº. Contribuinte' },
    { id: 'vendedor',     rotulo: 'Vendedor' },
    { id: 'codpostal',    rotulo: 'Cód. Postal' },
    { id: 'localidade',   rotulo: 'Localidade' },
    { id: 'distrito',     rotulo: 'Distrito' },
    { id: 'descricao',    rotulo: 'Descrição' }
  ];

  /** Campos do ficheiro de vendas (id -> rótulo). */
  var CAMPOS_VENDAS = [
    { id: 'entidade',  rotulo: 'Chave de cruzamento', obrigatorio: true },
    { id: 'nome',      rotulo: 'Nome' },
    { id: 'data',      rotulo: 'Data' },
    { id: 'totalliq',  rotulo: 'Total Liq.' },
    { id: 'totaliva',  rotulo: 'Total IVA' }
  ];

  /**
   * Ajuda a concordar o plural nas mensagens.
   * pl(1, 'cliente', 'clientes') -> "cliente"
   * pl(5, 'cliente', 'clientes') -> "clientes"
   */
  function pl(n, um, muitos) { return n === 1 ? um : muitos; }

  /* ================================================================
     ARRANQUE
     ================================================================ */
  document.addEventListener('DOMContentLoaded', function () {
    Interface.configurarEscolhaFicheiros();
    estado.mapeamentoSalvo = Mapeamento.carregar();
    ligarInputs();
    ligarBotoes();
    ligarFiltros();
    avisarStorage();
    atualizarAnoRodape();
  });

  /**
   * Avisa o utilizador se o navegador NÃO permite guardar o mapeamento
   * (modo privado, cookie bloqueado, etc.). Nesses casos a alternativa é
   * "Exportar mapeamento (.json)" + "Importar mapeamento".
   */
  function avisarStorage() {
    estado.storageOk = Mapeamento.testar();
    if (estado.storageOk) return;
    var alvo = document.getElementById('estado-mapeamento');
    if (!alvo) return;
    alvo.textContent = '⚠ Este navegador não permite guardar o mapeamento ' +
      '(modo privado?). Use "Exportar mapeamento (.json)" para o reutilizar.';
    alvo.className = 'dica erro';
  }

  function atualizarAnoRodape() {
    var el = document.getElementById('ano-atual');
    if (el) el.textContent = new Date().getFullYear();
  }

  function ligarInputs() {
    document.getElementById('input-clientes').addEventListener('change', function (ev) {
      estado.ficheiroClientes = ev.target.files[0] || null;
      reiniciarAnalise();
      Interface.mostrarFicheiros('estado-clientes',
        estado.ficheiroClientes ? [estado.ficheiroClientes] : [],
        'Nenhum ficheiro selecionado.');
      actualizarBotao();
    });

    document.getElementById('input-vendas').addEventListener('change', function (ev) {
      estado.ficheirosVendas = Array.prototype.slice.call(ev.target.files);
      reiniciarAnalise();
      Interface.mostrarFicheiros('estado-vendas', estado.ficheirosVendas,
        'Nenhum ficheiro selecionado.');
      actualizarBotao();
    });

    // importar mapeamento .json
    document.getElementById('input-mapeamento').addEventListener('change', function (ev) {
      var f = ev.target.files[0];
      if (!f) return;
      Mapeamento.importar(f).then(function (obj) {
        estado.mapeamentoSalvo = obj;
        Mapeamento.guardar(obj);
        if (estado.lido) desenharMapeamento();  // reaplica de imediato
        estadoMsg('✓ Mapeamento "' + f.name + '" importado e aplicado.', 'ok');
      }).catch(function (e) {
        estadoMsg(e.message, 'erro');
      });
      ev.target.value = '';
    });
  }

  function ligarBotoes() {
    document.getElementById('botao-cruzar').addEventListener('click', processar);
    document.getElementById('botao-repor').addEventListener('click', function () {
      window.location.reload();
    });
    document.getElementById('botao-exportar').addEventListener('click', exportar);

    document.getElementById('botao-guardar-mapeamento')
      .addEventListener('click', function () {
        var m = montarMapeamento();
        estado.mapeamentoSalvo = m;
        Mapeamento.guardar(m);
        estadoMsg('✓ Mapeamento guardado neste navegador. Será reaproveitado na próxima vez.', 'ok');
      });

    document.getElementById('botao-exportar-mapeamento')
      .addEventListener('click', function () {
        Mapeamento.exportar(montarMapeamento(), 'mapeamento_cruzel.json');
        estadoMsg('✓ Ficheiro mapeamento_cruzel.json descarregado.', 'ok');
      });
  }

  function ligarFiltros() {
    ['filtro-ano', 'filtro-cliente'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', actualizarFiltro);
    });
    document.getElementById('filtro-texto').addEventListener('input', function () {
      estado.filtro.texto = this.value;
      renderizarPrevia();
    });
    document.getElementById('filtro-limpar').addEventListener('click', function () {
      estado.filtro = { ano: '', cliente: '', texto: '' };
      document.getElementById('filtro-ano').value = '';
      document.getElementById('filtro-cliente').value = '';
      document.getElementById('filtro-texto').value = '';
      renderizarPrevia();
    });
  }

  function actualizarFiltro() {
    estado.filtro.ano = document.getElementById('filtro-ano').value;
    estado.filtro.cliente = document.getElementById('filtro-cliente').value;
    renderizarPrevia();
  }

  /** Escolher novos ficheiros apaga a análise anterior. */
  function reiniciarAnalise() {
    estado.lido = false;
    estado.resultado = null;
    estado.resumo = null;
    document.getElementById('area-mapeamento').innerHTML = '';
    Interface.mostrar('area-mapeamento', false);
    Interface.mostrar('acoes-mapeamento', false);
    Interface.mostrar('cartao-resultados', false);
    Interface.mostrar('cartao-validacao', false);
    Interface.mostrar('cartao-exportar', false);
    Interface.mostrar('filtros', false);
    document.getElementById('botao-cruzar').textContent = 'Cruzar clientes com vendas';
  }

  function actualizarBotao() {
    document.getElementById('botao-cruzar').disabled =
      !(estado.ficheiroClientes && estado.ficheirosVendas.length);
  }

  function estadoMsg(texto, tipo) {
    var alvo = document.getElementById('estado-mapeamento');
    alvo.textContent = texto;
    alvo.className = 'dica' + (tipo ? ' ' + tipo : '');
  }

  /* ================================================================
     PASSO 2 — LER E MOSTRAR O MAPEAMENTO
     ================================================================ */
  function processar() {
    if (!estado.lido) { analisar(); return; }
    cruzarComMapeamento();
  }

  function analisar() {
    var botao = document.getElementById('botao-cruzar');
    botao.disabled = true;
    Interface.alertas('lista-erros', []);

    lerTudo()
      .then(function () {
        estado.lido = true;
        desenharMapeamento();
        botao.textContent = '✓ Confirmar e cruzar';
        botao.disabled = false;
        Interface.progresso(false);
        Interface.mostrar('botao-repor', true);
        document.getElementById('cartao-processar')
          .scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .catch(function (erro) {
        Interface.progresso(false);
        Interface.alertas('lista-erros', [{ tipo: 'erro', texto: erro.message || String(erro) }]);
        botao.disabled = false;
      });
  }

  /** Lê o ficheiro de clientes e todos os de vendas. */
  function lerTudo() {
    Interface.progresso(true, 0.05, 'A ler o ficheiro de clientes…');

    return Leitura.lerFicheiro(estado.ficheiroClientes)
      .then(function (doc) {
        var v = Leitura.validar(doc, 'clientes');
        if (v.erros.length) throw new Error(v.erros.join(' '));
        estado.folhaClientes = v.folha;
        estado.sugestaoClientes = v.mapeamento;

        var cadeia = Promise.resolve([]);
        estado.ficheirosVendas.forEach(function (f, i) {
          cadeia = cadeia.then(function (acum) {
            Interface.progresso(true, 0.15 + i / Math.max(1, estado.ficheirosVendas.length) * 0.8,
              'A ler vendas: ' + f.name + '…');
            return Leitura.lerFicheiro(f).then(function (doc2) {
              var v2 = Leitura.validar(doc2, 'vendas');
              if (v2.erros.length) throw new Error(f.name + ': ' + v2.erros.join(' '));
              acum.push({
                nomeFicheiro: f.name,
                folha: v2.folha,
                sugestao: v2.mapeamento
              });
              return acum;
            });
          });
        });
        return cadeia;
      })
      .then(function (fontes) {
        estado.fontesVendas = fontes;

        // agrupa ficheiros de vendas com as MESMAS colunas (menos ruído na UI)
        estado.gruposVendas = [];
        fontes.forEach(function (f, i) {
          var chave = JSON.stringify(f.folha.cabecalhos);
          var g = estado.gruposVendas.find(function (x) { return x.chave === chave; });
          if (!g) {
            g = { chave: chave, indices: [], cabecalhos: f.folha.cabecalhos,
                  sugestao: f.sugestao, nomes: [] };
            estado.gruposVendas.push(g);
          }
          g.indices.push(i);
          g.nomes.push(f.nomeFicheiro);
        });
      });
  }

  /** Desenha os seletores de mapeamento com a sugestão + o que está guardado. */
  function desenharMapeamento() {
    var salvo = estado.mapeamentoSalvo || {};
    var cabCli = estado.folhaClientes.cabecalhos;
    var sugClientes = Leitura.detetarMapeamento(cabCli, 'clientes');

    var blocos = [{
      id: 'clientes',
      titulo: 'Ficheiro A — Clientes: ' + estado.ficheiroClientes.name,
      dica: 'Colunas encontradas: ' + cabCli.filter(Boolean).join(', '),
      campos: CAMPOS_CLIENTES.map(function (c) {
        var valor = Mapeamento.aplicar(
          Object.assign({}, { [c.id]: sugClientes[c.id] || null }),
          salvo.clientes, cabCli)[c.id];
        return {
          id: c.id, rotulo: c.rotulo, obrigatorio: !!c.obrigatorio,
          valor: valor,
          opcoes: cabCli.filter(Boolean).map(function (h) {
            return { valor: h, rotulo: h };
          })
        };
      })
    }];

    estado.gruposVendas.forEach(function (g, gi) {
      blocos.push({
        id: 'vendas' + gi,
        titulo: 'Ficheiro B — Vendas (' + g.nomes.length +
          (g.nomes.length > 1 ? ' ficheiros' : ' ficheiro') + '): ' + g.nomes.join(', '),
        dica: 'Colunas encontradas: ' + g.cabecalhos.filter(Boolean).join(', '),
        campos: CAMPOS_VENDAS.map(function (c) {
          var sug = g.sugestao[c.id] || null;
          var guardado = (salvo.vendas && salvo.vendas[gi]) || {};
          var valor = Mapeamento.aplicar(
            Object.assign({}, { [c.id]: sug }), guardado, g.cabecalhos)[c.id];
          return {
            id: c.id, rotulo: c.rotulo, obrigatorio: !!c.obrigatorio,
            valor: valor,
            opcoes: g.cabecalhos.filter(Boolean).map(function (h) {
              return { valor: h, rotulo: h };
            })
          };
        })
      });
    });

    // colunas extra do ficheiro de clientes para o relatório
    var colunasGuardadas = (salvo.colunasRelatorio) || [];
    var opcoesColunas = CAMPOS_CLIENTES
      .filter(function (c) { return c.id !== 'cliente'; })
      .map(function (c) {
        var col = sugClientes[c.id];
        return col ? { valor: col, rotulo: c.rotulo + ' (' + col + ')',
                       marcado: colunasGuardadas.indexOf(col) !== -1 } : null;
      })
      .filter(Boolean);

    Interface.desenharMapeamento('area-mapeamento', {
      blocos: blocos,
      colunasRelatorio: {
        titulo: 'Colunas do ficheiro de clientes a incluir no relatório',
        opcoes: opcoesColunas
      }
    });

    Interface.mostrar('area-mapeamento', true);
    Interface.mostrar('acoes-mapeamento', true);

    // Indica se veio do que estava guardado ou se é uma configuração nova
    var temGuardado = salvo.clientes && Object.keys(salvo.clientes).length;
    if (temGuardado) {
      var quando = salvo.guardadoEm ? new Date(salvo.guardadoEm) : null;
      estadoMsg('✓ Mapeamento anterior carregado' +
        (quando && !isNaN(quando) ? ' (' + quando.toLocaleString('pt-PT') + ')' : '') +
        '. Confirme e clique em "Confirmar e cruzar".', 'ok');
    } else if (estado.storageOk === false) {
      estadoMsg('Confirme as colunas abaixo e clique em "Confirmar e cruzar". ' +
        '⚠ Como o navegador não permite guardar, use "Exportar mapeamento (.json)" ' +
        'para o reutilizar.', 'erro');
    } else {
      estadoMsg('Confirme as colunas abaixo e clique em "Confirmar e cruzar". ' +
        'O mapeamento fica guardado para a próxima utilização.');
    }
  }

  /** Lê a interface e devolve { blocos:{...}, colunas:[] }. */
  function mapeamentoDaInterface() {
    return Interface.lerMapeamento('area-mapeamento');
  }

  function montarMapeamento() {
    var lido = mapeamentoDaInterface();
    var vendas = estado.gruposVendas.map(function (g, gi) {
      return lido.blocos['vendas' + gi] || {};
    });
    return {
      clientes: lido.blocos.clientes || {},
      vendas: vendas,
      colunasRelatorio: lido.colunas,
      guardadoEm: new Date().toISOString()
    };
  }

  /* ================================================================
     PASSO 3 — CRUZAR
     ================================================================ */
  function cruzarComMapeamento() {
    var lido = mapeamentoDaInterface();
    var mpClientes = lido.blocos.clientes || {};

    // validações do mapeamento
    if (!mpClientes.cliente) {
      Interface.alertas('lista-erros', [{
        tipo: 'erro', texto: 'Escolha a coluna da CHAVE DE CRUZAMENTO no ficheiro de clientes.'
      }]);
      return;
    }
    for (var gi = 0; gi < estado.gruposVendas.length; gi++) {
      if (!lido.blocos['vendas' + gi] || !lido.blocos['vendas' + gi].entidade) {
        Interface.alertas('lista-erros', [{
          tipo: 'erro', texto: 'Escolha a coluna da CHAVE DE CRUZAMENTO nos ficheiros de vendas.'
        }]);
        return;
      }
    }
    if (!lido.colunas) lido.colunas = [];
    estado.colunasRelatorio = lido.colunas;

    var botao = document.getElementById('botao-cruzar');
    botao.disabled = true;
    Interface.mostrar('cartao-resultados', false);
    Interface.mostrar('cartao-validacao', false);
    Interface.mostrar('cartao-exportar', false);

    // grava automaticamente para a próxima utilização
    estado.mapeamentoSalvo = montarMapeamento();
    if (Mapeamento.guardar(estado.mapeamentoSalvo)) {
      estadoMsg('✓ Mapeamento guardado neste navegador.', 'ok');
    } else {
      estadoMsg('⚠ Não foi possível guardar neste navegador (modo privado?). ' +
        'Use "Exportar mapeamento (.json)" para reutilizar.', 'erro');
    }

    Normalizacao.limpar();

    Interface.progresso(true, 0.05, 'A indexar clientes…');

    Cruzamento.construirIndiceClientes(
      estado.folhaClientes, mpClientes,
      function (p) { Interface.progresso(true, 0.05 + p * 0.2, 'A indexar clientes…'); }
    ).then(function (indiceInfo) {
      // aplica o mapeamento escolhido a cada ficheiro de vendas
      var fontes = estado.fontesVendas.map(function (f, i) {
        var mp = lido.blocos['vendas' + indiceGrupo(i)] || f.sugestao;
        return { nomeFicheiro: f.nomeFicheiro, folha: f.folha, mapeamento: mp };
      });

      Interface.progresso(true, 0.3, 'A cruzar vendas com a lista de clientes…');

      return Cruzamento.cruzar(
        indiceInfo.indice, fontes,
        { colunasClientes: estado.colunasRelatorio },
        function (p) { Interface.progresso(true, 0.3 + p * 0.6, 'A cruzar vendas…'); }
      ).then(function (res) {
        res.indiceInfo = indiceInfo;
        return res;
      });
    }).then(function (res) {
      Interface.progresso(true, 0.97, 'A preparar o resultado…');

      res.validacoes = Validacoes.construir({
        linhas: res.linhas,
        ordem: res.indiceInfo.ordem,
        indiceClientes: res.indiceInfo.indice,
        estatisticas: res.estatisticas,
        chavesDuplicadas: res.indiceInfo.duplicados,
        detalhes: res.detalhes,
        mapeamento: mpClientes
      });

      res.mapeamentoClientes = mpClientes;
      estado.resultado = res;

      mostrarResultado(res);
      mostrarValidacao(res);
      Interface.progresso(false);
      botao.disabled = false;
    }).catch(function (erro) {
      Interface.progresso(false);
      Interface.alertas('lista-erros', [{ tipo: 'erro', texto: erro.message || String(erro) }]);
      botao.disabled = false;
    });
  }

  function indiceGrupo(i) {
    for (var g = 0; g < estado.gruposVendas.length; g++) {
      if (estado.gruposVendas[g].indices.indexOf(i) !== -1) return g;
    }
    return 0;
  }

  /* ================================================================
     PASSO 4 — APRESENTAÇÃO + FILTROS
     ================================================================ */
  function mostrarResultado(res) {
    var est = res.estatisticas;
    var val = res.validacoes;

    Interface.contagens('resumo-contagens', [
      { valor: Interface.numero(res.indiceInfo.indice.size),
        rotulo: 'Clientes na lista do vendedor' },
      { valor: Interface.numero(est.clientesComVendas),
        rotulo: 'Clientes COM vendas', tom: 'verde' },
      { valor: Interface.numero(est.clientesSemVendas),
        rotulo: 'Clientes SEM vendas', tom: 'ambar' },
      { valor: Interface.numero(est.cruzadas),
        rotulo: 'Linhas de venda cruzadas', tom: 'verde' },
      { valor: Interface.numero(est.naoEncontradas),
        rotulo: 'Vendas fora da lista', tom: 'vermelho' },
      { valor: Interface.numero(est.semChave),
        rotulo: 'Vendas sem chave válida', tom: 'ambar' },
      { valor: est.anos.length ? est.anos.join(', ') : '—',
        rotulo: 'Anos encontrados' }
    ]);

    var plural = pl;
    var alertas = [];
    if (val.duplicadas.length) {
      alertas.push({ tipo: 'aviso', texto: 'Chaves duplicadas no ficheiro de clientes: ' +
        val.duplicadas.map(function (d) { return d.chave; }).join(', ') +
        ' (usada apenas a 1.ª ocorrência).' });
    }
    if (val.colisoes.length) {
      alertas.push({ tipo: 'aviso', texto: 'Chaves escritas de forma diferente foram unificadas: ' +
        val.colisoes.map(function (c) { return c.originais.join(' = '); }).join('; ') +
        '. Confirme que são o mesmo cliente.' });
    }
    if (est.semChave) {
      alertas.push({ tipo: 'aviso', texto: est.semChave + ' ' +
        plural(est.semChave,
          'linha de vendas sem chave válida foi ignorada',
          'linhas de vendas sem chave válida foram ignoradas') +
        ' (ex.: "Resp. Cobrança…").' });
    }
    if (est.naoEncontradas) {
      alertas.push({ tipo: 'aviso', texto: est.naoEncontradas + ' ' +
        plural(est.naoEncontradas,
          'linha de vendas é de um cliente FORA da lista e foi excluída',
          'linhas de vendas são de clientes FORA da lista e foram excluídas') + '.' });
    }
    if (!alertas.length) alertas.push({ tipo: 'ok', texto: 'Tudo OK: nenhum problema detetado.' });
    Interface.alertas('lista-erros', alertas);

    prepararFiltros(res);
    renderizarPrevia();
    mostrarResumo(res);

    Interface.mostrar('cartao-resultados', true);
    document.getElementById('cartao-resultados')
      .scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function prepararFiltros(res) {
    // anos
    var selAno = document.getElementById('filtro-ano');
    selAno.innerHTML = '<option value="">Todos</option>' +
      res.estatisticas.anos.map(function (a) {
        return '<option value="' + a + '">' + a + '</option>';
      }).join('');

    // clientes com vendas (para o filtro da pré-visualização)
    var vistos = Object.create(null);
    var clientes = [];
    res.linhas.forEach(function (l) {
      if (vistos[l.chave]) return;
      vistos[l.chave] = true;
      clientes.push({ chave: l.chave, rotulo: (l.chaveBruta || l.chave) +
        (l.nome ? ' — ' + l.nome : '') });
    });
    clientes.sort(function (a, b) { return a.rotulo.localeCompare(b.rotulo, 'pt'); });

    var selCli = document.getElementById('filtro-cliente');
    selCli.innerHTML = '<option value="">Todos</option>' + clientes.map(function (c) {
      return '<option value="' + c.chave + '">' + c.rotulo.replace(/"/g, '&quot;') + '</option>';
    }).join('');

    estado.filtro = { ano: '', cliente: '', texto: '' };
    document.getElementById('filtro-texto').value = '';
    Interface.mostrar('filtros', true);
  }

  /** Aplica os filtros e redesenha a tabela + totais. */
  function renderizarPrevia() {
    if (!estado.resultado) return;
    var f = estado.filtro;
    var texto = f.texto.trim().toLowerCase();

    var filtradas = estado.resultado.linhas.filter(function (l) {
      if (f.ano && String(l.ano) !== String(f.ano)) return false;
      if (f.cliente && l.chave !== f.cliente) return false;
      if (texto) {
        var alvo = ((l.chaveBruta || '') + ' ' + (l.nome || '')).toLowerCase();
        if (alvo.indexOf(texto) === -1) return false;
      }
      return true;
    });

    // totais do conjunto filtrado
    var tLiq = 0, tIva = 0, tBruto = 0, chaves = Object.create(null);
    filtradas.forEach(function (l) {
      tLiq += l.totalLiq; tIva += l.totalIva; tBruto += l.totalBruto;
      chaves[l.chave] = true;
    });
    var arred = function (n) { return Math.round((n + Number.EPSILON) * 100) / 100; };

    var plural = function (n, s, p) { return Interface.numero(n) + ' ' + (n === 1 ? s : p); };
    var nCli = Object.keys(chaves).length;

    document.getElementById('filtros-totais').innerHTML =
      '<strong>' + plural(filtradas.length, 'linha', 'linhas') + '</strong> · <strong>' +
      plural(nCli, 'cliente', 'clientes') + '</strong> · Liq. <strong>' +
      Interface.moeda(arred(tLiq)) + '</strong> · IVA <strong>' +
      Interface.moeda(arred(tIva)) + '</strong> · <strong>Bruto ' +
      Interface.moeda(arred(tBruto)) + '</strong>';

    // tabela
    var extras = estado.colunasRelatorio || [];
    var colunas = ['Cliente', 'Nome', 'Data', 'Total Liq.', 'Total IVA', 'Total Bruto', 'Ano']
      .concat(extras);
    var alinhamentos = ['esq', 'esq', 'esq', 'dir', 'dir', 'dir', 'dir']
      .concat(extras.map(function () { return 'esq'; }));

    var limite = 100;
    var corpo = filtradas.slice(0, limite).map(function (l) {
      return [l.chaveBruta, l.nome, Interface.data(l.data), Interface.moeda(l.totalLiq),
        Interface.moeda(l.totalIva), Interface.moeda(l.totalBruto), l.ano || '']
        .concat(extras.map(function (c) {
          return l['cli_' + c] != null ? l['cli_' + c] : '';
        }));
    });

    Interface.tabela('area-previa', colunas, corpo, alinhamentos);

    if (filtradas.length > limite) {
      var aviso = document.createElement('p');
      aviso.className = 'dica';
      aviso.textContent = 'A mostrar ' + limite + ' de ' +
        Interface.numero(filtradas.length) + ' ' +
        pl(filtradas.length, 'linha', 'linhas') +
        ' (use os filtros para reduzir). Os totais acima são do conjunto COMPLETO filtrado.';
      document.getElementById('area-previa').appendChild(aviso);
    } else if (!filtradas.length) {
      Interface.tabela('area-previa', colunas, [], alinhamentos);
    }
  }

  /* ================================================================
     RESUMO POR CLIENTE (uma coluna por ano)
     ================================================================ */
  function mostrarResumo(res) {
    var resumo = Resumo.construir(
      res.linhas, res.indiceInfo.ordem, res.indiceInfo.indice, res.mapeamentoClientes);

    var moedaOuTraco = function (v) {
      return (v === 0 || v === null || v === undefined) ? '–' : Interface.moeda(v);
    };

    var corpo = resumo.linhas.map(function (l) {
      return l.map(function (cel, i) { return i < 2 ? cel : moedaOuTraco(cel); });
    });
    corpo.push(resumo.totais.map(function (cel, i) {
      return i < 2 ? cel : Interface.moeda(cel);
    }));

    Interface.tabela('area-resumo', resumo.cabecalhos, corpo,
      resumo.cabecalhos.map(function (_, i) { return i < 2 ? 'esq' : 'dir'; }));

    estado.resumo = resumo;
  }

  /* ================================================================
     RELATÓRIO DE VALIDAÇÃO
     ================================================================ */
  function mostrarValidacao(res) {
    var v = res.validacoes;
    var mp = res.mapeamentoClientes || {};
    var est = v.estatisticas;

    Interface.contagens('valid-resumo', v.resumo.map(function (r) {
      return { valor: Interface.numero(r.valor), rotulo: r.rotulo, tom: r.tom };
    }));

    var avisos = [];
    if (v.semVendas.length) {
      avisos.push({ tipo: 'aviso', texto: v.semVendas.length + ' ' +
        pl(v.semVendas.length, 'cliente da lista não tem vendas', 'clientes da lista não têm vendas') +
        ' em NENHUM ano. Estão todos incluídos no relatório ' +
        '(folha "Sem vendas" e linha a zeros no resumo).' });
    } else {
      avisos.push({ tipo: 'ok', texto: 'Todos os clientes da lista têm vendas. ✓' });
    }
    if (v.duplicadas.length) {
      avisos.push({ tipo: 'erro', texto: v.duplicadas.length + ' ' +
        pl(v.duplicadas.length, 'chave duplicada', 'chaves duplicadas') +
        ' no ficheiro de clientes: ' +
        v.duplicadas.map(function (d) { return d.chaveBruta; }).join(', ') +
        ' — usada apenas a 1.ª ocorrência.' });
    }
    if (v.colisoes.length) {
      avisos.push({ tipo: 'aviso', texto: 'Confirme estas chaves unificadas: ' +
        v.colisoes.map(function (c) { return c.originais.join(' = '); }).join('; ') });
    }
    if (!est.semData && !est.valorInvalido && !est.semChave) {
      avisos.push({ tipo: 'ok', texto: 'Nenhum problema de qualidade nos dados das vendas. ✓' });
    }
    Interface.alertas('valid-avisos', avisos);

    var mpNome = mp.nome;
    var colsLocal = [];
    if (mp.localidade) colsLocal.push(mp.localidade);
    if (mp.distrito) colsLocal.push(mp.distrito);

    Interface.secaoTabela('valid-semvendas', {
      titulo: '1. Clientes da lista SEM vendas em nenhum ano',
      total: v.semVendas.length,
      colunas: ['Cliente'].concat(mpNome ? [mpNome] : []).concat(colsLocal),
      alinhamentos: ['esq', 'esq', 'esq', 'esq'],
      linhas: v.semVendas.map(function (c) {
        return [c.chaveBruta]
          .concat(mpNome ? [c.dados[mpNome] || ''] : [])
          .concat(colsLocal.map(function (col) { return c.dados[col] || ''; }));
      }),
      vazio: 'Todos os clientes da lista têm vendas. ✓',
      nota: 'Estes clientes NÃO desaparecem: aparecem no resumo a zeros e na folha "Sem vendas".'
    });

    Interface.secaoTabela('valid-duplicados', {
      titulo: '2. Chaves duplicadas no ficheiro de clientes',
      total: v.duplicadas.length,
      colunas: ['Cliente', 'Ocorrências'].concat(mpNome ? [mpNome] : []),
      alinhamentos: ['esq', 'dir', 'esq'],
      linhas: v.duplicadas.map(function (d) {
        return [d.chaveBruta, d.ocorrencias].concat(mpNome ? [d.nome] : []);
      }),
      vazio: 'Nenhuma chave duplicada. ✓'
    });

    Interface.secaoTabela('valid-semchave', {
      titulo: '3. Linhas de vendas sem chave válida',
      total: v.semChave.total,
      colunas: ['Ficheiro', 'Linha', 'Conteúdo'],
      alinhamentos: ['esq', 'dir', 'esq'],
      linhas: v.semChave.exemplos.map(function (e) {
        return [e.ficheiro, e.linha, e.conteudo];
      }),
      vazio: 'Nenhuma linha sem chave válida. ✓',
      nota: v.semChave.exemplos.length < v.semChave.total
        ? 'A mostrar os primeiros ' + v.semChave.exemplos.length + ' de ' +
          v.semChave.total + ' linhas.' : ''
    });

    Interface.secaoTabela('valid-foralista', {
      titulo: '4. Vendas de clientes FORA da lista (excluídas do relatório)',
      total: v.foraLista.total,
      colunas: ['Ficheiro', 'Linha', 'Cliente', 'Nome'],
      alinhamentos: ['esq', 'dir', 'esq', 'esq'],
      linhas: v.foraLista.exemplos.map(function (e) {
        return [e.ficheiro, e.linha, e.chave, e.nome];
      }),
      vazio: 'Todas as vendas pertencem a clientes da lista. ✓',
      nota: v.foraLista.exemplos.length < v.foraLista.total
        ? 'A mostrar os primeiros ' + v.foraLista.exemplos.length + ' de ' +
          v.foraLista.total + ' linhas.' : ''
    });

    var qualidade = [];
    v.semData.exemplos.forEach(function (e) {
      qualidade.push(['Data em falta ou inválida', e.ficheiro, e.linha, e.chave, e.valor]);
    });
    v.valorInvalido.exemplos.forEach(function (e) {
      qualidade.push(['Valor não numérico', e.ficheiro, e.linha, e.chave, e.valor]);
    });
    var totalQualidade = v.semData.total + v.valorInvalido.total;

    Interface.secaoTabela('valid-qualidade', {
      titulo: '5. Problemas de qualidade (datas e valores)',
      total: totalQualidade,
      colunas: ['Problema', 'Ficheiro', 'Linha', 'Cliente', 'Valor'],
      alinhamentos: ['esq', 'esq', 'dir', 'esq', 'esq'],
      linhas: qualidade,
      vazio: 'Todas as datas e valores estão válidos. ✓',
      nota: qualidade.length < totalQualidade
        ? 'A mostrar os primeiros ' + qualidade.length + ' de ' + totalQualidade + ' casos.' : ''
    });

    Interface.secaoTabela('valid-colisoes', {
      titulo: '6. Chaves escritas de forma diferente que foram unificadas',
      total: v.colisoes.length,
      colunas: ['Chaves originais', 'Chave usada no cruzamento'],
      alinhamentos: ['esq', 'esq'],
      linhas: v.colisoes.map(function (c) {
        return [c.originais.join('  |  '), c.normalizada];
      }),
      vazio: 'Nenhuma colisão. ✓'
    });

    Interface.mostrar('cartao-validacao', true);
    Interface.mostrar('cartao-exportar', true);
  }

  /* ================================================================
     EXPORTAÇÃO
     ================================================================ */
  function exportar() {
    var botao = document.getElementById('botao-exportar');
    var estadoTxt = document.getElementById('estado-exportacao');
    botao.disabled = true;
    estadoTxt.textContent = 'A gerar o ficheiro Excel…';
    estadoTxt.className = 'dica';

    Exportacao.gerar({
      linhas: estado.resultado.linhas,
      ordemClientes: estado.resultado.indiceInfo.ordem,
      validacoes: estado.resultado.validacoes,
      resumo: estado.resumo,
      mapeamentoClientes: estado.resultado.mapeamentoClientes,
      colunasRelatorio: estado.colunasRelatorio
    }).then(function (bytes) {
      var nome = Exportacao.nomeFicheiro();
      Exportacao.descarregar(bytes, nome);
      estadoTxt.textContent = '✓ ' + nome + ' (' + (bytes.length / 1024).toFixed(0) +
        ' KB) — verifique a pasta de downloads.';
      estadoTxt.className = 'dica ok';
    }).catch(function (erro) {
      estadoTxt.textContent = 'Erro ao gerar: ' + (erro.message || erro);
      estadoTxt.className = 'dica erro';
    }).then(function () {
      botao.disabled = false;
    });
  }

})();
