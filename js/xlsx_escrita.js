/**
 * xlsx_escrita.js — Gerador de ficheiros .xlsx (escrita).
 *
 * PORQUE É QUE NÃO USAMOS O SheetJS PARA ESCREVER?
 * A versão Community do SheetJS NÃO escreve estilos (negrito, cor de fundo)
 * nem painel congelado — apenas filtros automáticos. Como o enunciado pede
 * "cabeçalhos a negrito com cor, formato de moeda (€), datas dd/mm/aaaa e
 * painel congelado na 1.ª linha", geramos nós o ficheiro Excel à mão.
 *
 * Um .xlsx é um ZIP com ficheiros XML dentro. Aqui construímos:
 *   [Content_Types].xml   - que partes tem o ficheiro
 *   _rels/.rels           - raiz das relações
 *   xl/workbook.xml       - lista das folhas
 *   xl/_rels/...          - relações das folhas
 *   xl/styles.xml         - estilos (negrito, cores, moeda, data)
 *   xl/worksheets/sheetN  - dados de cada folha
 *
 * Compressão: usa CompressionStream('deflate-raw') do browser quando existe;
 * caso contrário grava sem compressão (o ficheiro fica maior mas abre na mesma).
 */
var XlsxEscrita = (function () {
  'use strict';

  /* ================================================================
     ÍNDICES DE ESTILO (têm de corresponder à ordem em styles.xml)
     ================================================================ */
  var EST = {
    GERAL: 0,
    CABECALHO: 1,   // negrito branco sobre azul
    MOEDA: 2,       // 1 234,56 €
    DATA: 3,        // dd/mm/aaaa
    INTEIRO: 4,     // 1 234
    TEXTO: 5,
    TOTAL_TEXTO: 6, // negrito
    TOTAL_MOEDA: 7  // negrito + moeda
  };

  var NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  /* ================================================================
     utilitários
     ================================================================ */

  /** Escapa texto para conteúdo XML. */
  function esc(t) {
    return String(t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  /** Índice de coluna -> letra ("A", "B", ..., "AA"). */
  function letra(i) {
    var s = '';
    i = i + 1;
    while (i > 0) {
      var r = (i - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      i = Math.floor((i - 1) / 26);
    }
    return s;
  }

  /** Data -> serial do Excel (dias desde 01/01/1900, com o bug do dia 60). */
  function serialData(d) {
    return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) -
      Date.UTC(1899, 11, 30)) / 86400000);
  }

  /* ================================================================
     CRC32 + ZIP
     ================================================================ */
  var tabelaCrc = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      c = tabelaCrc[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /** Data/hora atual em formato DOS (para o ZIP). */
  function dosAgora() {
    var d = new Date();
    var hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { hora: hora, data: data };
  }

  /** Comprime com deflate "cru" (formato usado pelo ZIP). */
  function comprimir(bytes) {
    if (typeof CompressionStream === 'undefined') return Promise.resolve(null);
    try {
      var cs = new CompressionStream('deflate-raw');
      var stream = new Blob([bytes]).stream().pipeThrough(cs);
      return new Response(stream).arrayBuffer().then(function (buf) {
        return new Uint8Array(buf);
      }).catch(function () { return null; });
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  /**
   * Constrói o ZIP a partir de pares {nome, bytes}.
   * @param {Array<{nome:string, bytes:Uint8Array}>} entradas
   * @returns {Promise<Uint8Array>}
   */
  function criarZip(entradas) {
    var agora = dosAgora();

    // comprime todas em paralelo
    return Promise.all(entradas.map(function (e) {
      return comprimir(e.bytes).then(function (c) {
        return {
          nome: e.nome,
          nomeBytes: new TextEncoder().encode(e.nome),
          orig: e.bytes,
          comp: c,                       // null = usar sem compressão
          crc: crc32(e.bytes)
        };
      });
    })).then(function (lista) {
      var partes = [];
      var centrais = [];
      var offset = 0;

      lista.forEach(function (f) {
        var dados = f.comp || f.orig;
        var metodo = f.comp ? 8 : 0;

        // --- cabeçalho local (30 bytes + nome) ---
        var local = new Uint8Array(30 + f.nomeBytes.length);
        var dv = new DataView(local.buffer);
        dv.setUint32(0, 0x04034b50, true);
        dv.setUint16(4, 20, true);            // versão necessária
        dv.setUint16(6, 0, true);             // flags
        dv.setUint16(8, metodo, true);        // método (8 = deflate)
        dv.setUint16(10, agora.hora, true);
        dv.setUint16(12, agora.data, true);
        dv.setUint32(14, f.crc, true);
        dv.setUint32(18, dados.length, true);
        dv.setUint32(22, f.orig.length, true);
        dv.setUint16(26, f.nomeBytes.length, true);
        dv.setUint16(28, 0, true);            // comprimento do extra
        local.set(f.nomeBytes, 30);

        partes.push(local, dados);

        // --- entrada do diretório central (46 bytes + nome) ---
        var central = new Uint8Array(46 + f.nomeBytes.length);
        var cv = new DataView(central.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);            // versão criada por
        cv.setUint16(6, 20, true);            // versão necessária
        cv.setUint16(8, 0, true);
        cv.setUint16(10, metodo, true);
        cv.setUint16(12, agora.hora, true);
        cv.setUint16(14, agora.data, true);
        cv.setUint32(16, f.crc, true);
        cv.setUint32(20, dados.length, true);
        cv.setUint32(24, f.orig.length, true);
        cv.setUint16(28, f.nomeBytes.length, true);
        // 30..41 = extra, comentário, disco, atributos internos = 0
        cv.setUint32(42, offset, true);       // deslocamento do cabeçalho local
        central.set(f.nomeBytes, 46);
        centrais.push(central);

        offset += local.length + dados.length;
      });

      var centralBytes = centrais.reduce(function (s, c) { return s + c.length; }, 0);
      var eocd = new Uint8Array(22);
      var ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, lista.length, true);
      ev.setUint16(10, lista.length, true);
      ev.setUint32(12, centralBytes, true);
      ev.setUint32(16, offset, true);

      var total = offset + centralBytes + eocd.length;
      var saida = new Uint8Array(total);
      var pos = 0;
      partes.concat(centrais).concat([eocd]).forEach(function (p) {
        saida.set(p, pos);
        pos += p.length;
      });
      return saida;
    });
  }

  /* ================================================================
     styles.xml — estilos (negrito, cores, moeda, data)
     ================================================================ */
  function xmlStyles() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="' + NS + '">' +
      // ---- formatos numéricos personalizados ----
      '<numFmts count="2">' +
      '<numFmt numFmtId="164" formatCode="#,##0.00&quot; €&quot;"/>' +
      '<numFmt numFmtId="165" formatCode="DD/MM/YYYY"/>' +
      '</numFmts>' +
      // ---- fontes ----
      '<fonts count="3">' +
      '<font><sz val="11"/><name val="Calibri"/></font>' +
      '<font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font>' +
      '<font><b/><color rgb="FF1F4E79"/><sz val="11"/><name val="Calibri"/></font>' +
      '</fonts>' +
      // ---- fundos ----
      '<fills count="4">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F1"/><bgColor indexed="64"/></patternFill></fill>' +
      '</fills>' +
      // ---- molduras ----
      '<borders count="2">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border><left/><right/><top/><bottom style="thin"><color rgb="FFB7C4D4"/></bottom><diagonal/></border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      // ---- estilos de célula (a ordem é a dos índices EST.*) ----
      '<cellXfs count="8">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +                                        // 0 geral
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' + // 1 cabeçalho
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +                // 2 moeda
      '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +                // 3 data
      '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +                  // 4 inteiro
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf>' + // 5 texto
      '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +       // 6 total texto
      '<xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' + // 7 total moeda
      '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>';
  }

  /* ================================================================
     Folha de trabalho
     ================================================================ */

  /**
   * Converte um valor no XML da célula.
   * @param {*} v - string | number | Date | null
   * @param {string} tipo - 'texto' | 'moeda' | 'data' | 'inteiro'
   */
  function celula(ref, v, tipo, estilo) {
    if (v === null || v === undefined || v === '') return '';
    var s = ' s="' + estilo + '"';

    if (v instanceof Date) {
      return '<c r="' + ref + '"' + s + '><v>' + serialData(v) + '</v></c>';
    }
    if (typeof v === 'number') {
      if (!isFinite(v)) return '';
      return '<c r="' + ref + '"' + s + '><v>' + v + '</v></c>';
    }
    var t = String(v);
    // preserve espaços à esquerda/direita se existirem
    var pres = (t !== t.trim()) ? ' xml:space="preserve"' : '';
    return '<c r="' + ref + '" t="inlineStr"' + s + '><is><t' + pres + '>' +
      esc(t) + '</t></is></c>';
  }

  /**
   * Gera o XML de uma folha.
   *
   * @param {Object} f
   * @param {string}   f.nome
   * @param {Array<{titulo:string, tipo:string, largura?:number}>} f.colunas
   * @param {Array}    f.linhas - arrays de valores OU {vals:[], negrito:true}
   * @param {boolean}  [f.congelar=true] - painel congelado na 1.ª linha
   * @param {boolean}  [f.filtro=true]   - filtros automáticos
   * @param {number}   f.indice          - nº da folha (1-based)
   */
  function xmlFolha(f, numeroFolha) {
    var colunas = f.colunas;
    var linhas = f.linhas || [];
    var estiloPadrao = { texto: EST.TEXTO, moeda: EST.MOEDA, data: EST.DATA, inteiro: EST.INTEIRO };

    var xml = [];
    xml.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
    xml.push('<worksheet xmlns="' + NS + '">');

    // ---- painel congelado (1.ª linha) ----
    if (f.congelar !== false) {
      xml.push('<sheetViews><sheetView workbookViewId="0">' +
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
        '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' +
        '</sheetView></sheetViews>');
    }

    xml.push('<sheetFormatPr defaultRowHeight="15"/>');

    // ---- larguras das colunas ----
    var larguras = calcularLarguras(colunas, linhas);
    xml.push('<cols>');
    larguras.forEach(function (w, i) {
      xml.push('<col min="' + (i + 1) + '" max="' + (i + 1) +
        '" width="' + w + '" customWidth="1"/>');
    });
    xml.push('</cols>');

    // ---- dados ----
    xml.push('<sheetData>');

    // linha 1: cabeçalhos (estilo CABECALHO)
    xml.push('<row r="1" ht="28" customHeight="1">');
    colunas.forEach(function (c, i) {
      xml.push(celula(letra(i) + '1', c.titulo, 'texto', EST.CABECALHO));
    });
    xml.push('</row>');

    // linhas de dados
    linhas.forEach(function (linha, n) {
      var negrito = false;
      var vals = linha;
      if (linha && !Array.isArray(linha)) {
        vals = linha.vals;
        negrito = !!linha.negrito;
      }
      var r = n + 2;
      xml.push('<row r="' + r + '">');
      colunas.forEach(function (c, i) {
        var tipo = c.tipo || 'texto';
        var estilo = negrito
          ? (tipo === 'moeda' ? EST.TOTAL_MOEDA : EST.TOTAL_TEXTO)
          : (estiloPadrao[tipo] != null ? estiloPadrao[tipo] : EST.TEXTO);
        xml.push(celula(letra(i) + r, vals[i], tipo, estilo));
      });
      xml.push('</row>');
    });

    xml.push('</sheetData>');

    // ---- filtros automáticos (sobre a linha de cabeçalho) ----
    if (f.filtro !== false && colunas.length) {
      xml.push('<autoFilter ref="A1:' + letra(colunas.length - 1) + '1"/>');
    }

    xml.push('</worksheet>');
    return xml.join('');
  }

  /** Larguras: o que o utilizador definir ou, se não definir, o tamanho do conteúdo. */
  function calcularLarguras(colunas, linhas) {
    return colunas.map(function (c, i) {
      if (c.largura) return c.largura;
      var max = String(c.titulo || '').length;
      var limite = Math.min(linhas.length, 500); // amostra para não ser lento
      for (var n = 0; n < limite; n++) {
        var linha = linhas[n];
        var vals = linha && !Array.isArray(linha) ? linha.vals : linha;
        if (!vals) continue;
        var v = vals[i];
        if (v === null || v === undefined) continue;
        var t = (v instanceof Date) ? '00/00/0000' : String(v);
        if (t.length > max) max = t.length;
      }
      // moeda/datas não precisam de muito espaço
      if (c.tipo === 'moeda') max = Math.max(max, 14);
      if (c.tipo === 'data') max = Math.max(max, 12);
      return Math.min(Math.max(max + 2, 9), 60);
    });
  }

  /* ================================================================
     Montagem do ficheiro completo
     ================================================================ */

  /**
   * Gera o conteúdo .xlsx.
   * @param {Array<Object>} folhas - ver xmlFolha
   * @returns {Promise<Uint8Array>}
   */
  function criar(folhas) {
    var encoder = new TextEncoder();
    var entradas = [];

    // [Content_Types].xml
    var tipos = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];
    folhas.forEach(function (f, i) {
      tipos.push('<Override PartName="/xl/worksheets/sheet' + (i + 1) +
        '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
    });
    tipos.push('</Types>');
    entradas.push({ nome: '[Content_Types].xml', bytes: encoder.encode(tipos.join('')) });

    // _rels/.rels
    entradas.push({
      nome: '_rels/.rels',
      bytes: encoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>')
    });

    // xl/workbook.xml
    var wb = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<workbook xmlns="' + NS + '" xmlns:r="' + NS_R + '"><sheets>'];
    folhas.forEach(function (f, i) {
      wb.push('<sheet name="' + esc(f.nome) + '" sheetId="' + (i + 1) +
        '" r:id="rId' + (i + 1) + '"/>');
    });
    wb.push('</sheets></workbook>');
    entradas.push({ nome: 'xl/workbook.xml', bytes: encoder.encode(wb.join('')) });

    // xl/_rels/workbook.xml.rels
    var rels = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'];
    folhas.forEach(function (f, i) {
      rels.push('<Relationship Id="rId' + (i + 1) +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' +
        (i + 1) + '.xml"/>');
    });
    rels.push('<Relationship Id="rId' + (folhas.length + 1) +
      '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>');
    rels.push('</Relationships>');
    entradas.push({ nome: 'xl/_rels/workbook.xml.rels', bytes: encoder.encode(rels.join('')) });

    // xl/styles.xml
    entradas.push({ nome: 'xl/styles.xml', bytes: encoder.encode(xmlStyles()) });

    // folhas
    folhas.forEach(function (f, i) {
      entradas.push({
        nome: 'xl/worksheets/sheet' + (i + 1) + '.xml',
        bytes: encoder.encode(xmlFolha(f, i + 1))
      });
    });

    return criarZip(entradas);
  }

  return { criar: criar, EST: EST, serialData: serialData };
})();
