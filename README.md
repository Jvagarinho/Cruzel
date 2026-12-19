# Cruzel — Cruzamento de Clientes e Vendas

Aplicação 100% local (no navegador) para cruzar a lista de clientes de um vendedor com os ficheiros de vendas de vários anos, gerando um relatório detalhado em Excel com validação de dados.

## O que faz

Carrega um ficheiro de clientes (Ficheiro A) e um ou mais ficheiros de vendas (Ficheiro B — um por ano), cruza-os pelo código de cliente e produz:

1. **Pré-visualização** das vendas cruzadas com filtros por ano, cliente e pesquisa textual
2. **Resumo por cliente** — uma coluna por ano, mostrando a evolução de faturação (€)
3. **Relatório de validação** — clientes sem vendas, chaves duplicadas, vendas fora da lista, linhas sem chave válida, problemas de qualidade (datas e valores) e colisões de normalização
4. **Exportação para Excel (.xlsx)** com 4 folhas: Detalhe, Resumo por cliente, Sem vendas e Validação

## Principais características

| Funcionalidade | Descrição |
|---|---|
| 🔒 Processamento 100% local | Os ficheiros nunca saem do seu computador. Nada é enviado para qualquer servidor. |
| 📊 Vários anos de vendas | Pode selecionar vários ficheiros de vendas de uma só vez (ex.: 2024 + 2025 + 2026). |
| 🔗 Normalização inteligente de chaves | Reconhece o mesmo cliente escrito de formas diferentes (`A10084`, ` a10084 `, `PT504289101`, `0001234`, etc.). |
| ⚠️ Deteção de colisões | Sinaliza quando duas chaves distintas foram unificadas pela normalização (ex.: `A00042` e `A42`). |
| 🗂️ Mapeamento de colunas | Deteta automaticamente as colunas e permite corrigir/guardar para reutilizar. |
| 📈 Filtros na pré-visualização | Por ano, cliente e pesquisa de texto, com totais atualizados em tempo real. |
| 💾 Exportação Excel formatada | Cabeçalhos a negrito com cor, moeda em €, datas dd/mm/aaaa, largura ajustada, filtros automáticos e painel congelado na 1.ª linha. |
| ⚡ Processamento por lotes | Suporta ficheiros grandes (centenas de milhares de linhas) sem congelar o navegador. |

## Estrutura do projeto

```
Cruzel/
├── index.html                # Interface da aplicação (5 passos)
├── css/
│   └── estilo.css            # Estilos (paleta azul/verde/âmbar)
├── js/
│   ├── normalizacao.js       # Normalização e deteção de colisões de chaves
│   ├── leitura.js            # Leitura de ficheiros Excel/CSV e mapeamento automático
│   ├── cruzamento.js         # Join clientes × vendas (processamento por lotes)
│   ├── resumo.js             # Resumo por cliente (uma coluna por ano)
│   ├── xlsx_escrita.js       # Gerador de .xlsx com estilos (sem dependência do SheetJS para escrita)
│   ├── validacoes.js         # Relatório de validação (sem vendas, duplicados, qualidade, colisões)
│   ├── exportacao.js         # Montagem e descarregamento do .xlsx final
│   ├── mapeamento.js         # Guardar/recuperar/exportar/importar mapeamento de colunas
│   ├── interface.js          # Camada DOM (tabelas, alertas, contagens, progresso)
│   └── main.js               # Orquestrador do fluxo da aplicação
├── vendor/
│   └── xlsx.full.min.js      # SheetJS (leitura de ficheiros Excel, offline)
├── dados-exemplo/            # Ficheiros de exemplo para teste
│   ├── Clientes Exemplo.xlsx
│   ├── Vendas Exemplo 2024.xlsx
│   ├── Vendas Exemplo 2025.xlsx
│   └── Vendas Exemplo 2026.xlsx
├── logo.png
├── dados-exemplo/
│   ├── Clientes Exemplo.xlsx
│   ├── Vendas Exemplo 2024.xlsx
│   ├── Vendas Exemplo 2025.xlsx
│   └── Vendas Exemplo 2026.xlsx
```

## Como usar

1. Abra o ficheiro `index.html` num navegador (Chrome, Firefox, Edge, etc.).
2. **Passo 1 — Carregar ficheiros:** selecione o ficheiro de clientes e um ou mais ficheiros de vendas.
3. **Passo 2 — Cruzar informação:** confirme o mapeamento de colunas detetado automaticamente e clique em "Confirmar e cruzar".
4. **Passo 3 — Resultado:** consulte a pré-visualização, aplique filtros se necessário e verifique o resumo por cliente.
5. **Passo 4 — Relatório de validação:** confirme que não há clientes esquecidos e que os números batem certo.
6. **Passo 5 — Exportar relatório:** descarregue o ficheiro Excel (.xlsx) com as 4 folhas formatadas.

## Requisitos

- Navegador moderno com suporte a `FileReader`, `Uint8Array`, `TextEncoder` e `CompressionStream` (opcional — para compressão do ZIP).
- Não requer instalação, servidor nem ligação à internet.

## Privacidade

A aplicação executa inteiramente no lado do cliente. Os ficheiros são lidos localmente via File API e nenhum dado é enviado para qualquer servidor externo.

## Licença

© 2026 IterioTech by Jorge Vagarinho. All rights reserved.
