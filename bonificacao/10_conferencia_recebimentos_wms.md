# Conferência dos Recebimentos no WMS (antes de rodar a performance)

Versão 1.0 de 01/12/2026, pedida pelo Gestor. Vale antes de todo relatório de performance (arquivo 6) e de todo fechamento da equipe (arquivo 9).

## Por que existe
Em 01/12/2026 o fechamento de novembro/2026 foi refeito porque faltavam no banco 4.810 tarefas de Recebimento de 7 funcionários (PL10, PL11, PL19, PL29, PL32, PL39 e PL54). O relatório "Tarefas Realizadas" do WMS não trazia todos os paletes conferidos no Recebimento. As tarefas que faltavam foram geradas a partir das etiquetas de entrada (consulta 2 abaixo) e importadas pelo app.

## O que o Claude faz
- Antes de calcular qualquer performance (de um funcionário ou da equipe), perguntar à gerência: "Os Recebimentos de <mês> já foram conferidos no WMS (consulta 1 do arquivo 10)?".
- Na pergunta, mostrar a consulta 1 já com as datas do mês pedido, pronta para copiar.
- Se a resposta for que já foram conferidos (ou importados), seguir o procedimento normal (arquivo 6 ou 9).
- Se não foram conferidos: não calcular. Entregar a consulta 1 com as datas e esperar. Quando a gerência informar os códigos com diferença, entregar a consulta 2 com esses códigos e as datas, e esperar a importação pelo app.
- O Claude NÃO tem acesso ao WMS: as consultas 1 e 2 são rodadas pela gerência ou pelo dev no banco do WMS (Oracle). O Claude também não importa nada no banco Turso: a importação é feita pelo app (perfil ADM, aba Exp/Imp).
- Execução agendada ou sem ninguém na conversa: não se aplica (a performance só é rodada a pedido).

## Datas e códigos
- Datas do mês, no horário do WMS: início `DATE 'AAAA-MM-01'` e fim exclusivo `DATE` do primeiro dia do mês seguinte. Ex.: novembro/2026 = `DATE '2026-11-01'` a `DATE '2026-12-01'`.
- `CD_FUNCIONARIO` do WMS é o `funcionarios.codigo_wms` do nosso cadastro (regra: PL33 = 33).

## Consulta 1 (WMS): quem pode ter Recebimentos faltando
Compara, por funcionário, as tarefas de Recebimento (`CRC010WIS`) com os paletes conferidos e armazenados nas etiquetas de entrada. Trocar as 6 datas pelas do mês.

```sql
WITH tarefas AS (
  SELECT CD_FUNCIONARIO, COUNT(*) AS TAREFAS_RECEB
    FROM T_TAREFAS_REALIZADAS
   WHERE CD_APLICACAO = 'CRC010WIS'
     AND DT_CONCLUSAO >= DATE '2026-11-01' AND DT_CONCLUSAO < DATE '2026-12-01'
   GROUP BY CD_FUNCIONARIO
),
conf AS (
  SELECT CD_FUNC_CONFERENCIA AS CD_FUNCIONARIO,
         COUNT(DISTINCT CD_EMPRESA || '#' || NU_ETIQUETA) AS PALETES_CONFERIDOS
    FROM T_ETIQUETA_ENTRADA
   WHERE DT_CONFERENCIA >= DATE '2026-11-01' AND DT_CONFERENCIA < DATE '2026-12-01'
   GROUP BY CD_FUNC_CONFERENCIA
),
armz AS (
  SELECT CD_FUNC_ARMAZENAGEM AS CD_FUNCIONARIO,
         COUNT(DISTINCT CD_EMPRESA || '#' || NU_ETIQUETA) AS PALETES_ARMAZENADOS
    FROM T_ETIQUETA_ENTRADA
   WHERE DT_ARMAZENAGEM >= DATE '2026-11-01' AND DT_ARMAZENAGEM < DATE '2026-12-01'
   GROUP BY CD_FUNC_ARMAZENAGEM
),
func AS (
  SELECT CD_FUNCIONARIO FROM tarefas
  UNION SELECT CD_FUNCIONARIO FROM conf
  UNION SELECT CD_FUNCIONARIO FROM armz
)
SELECT u.CD_FUNCIONARIO,
       f.NM_FUNCIONARIO,
       NVL(t.TAREFAS_RECEB, 0)       AS TAREFAS_RECEBIMENTO,
       NVL(c.PALETES_CONFERIDOS, 0)  AS PALETES_CONFERIDOS,
       NVL(a.PALETES_ARMAZENADOS, 0) AS PALETES_ARMAZENADOS
  FROM func u
  LEFT JOIN tarefas t ON t.CD_FUNCIONARIO = u.CD_FUNCIONARIO
  LEFT JOIN conf    c ON c.CD_FUNCIONARIO = u.CD_FUNCIONARIO
  LEFT JOIN armz    a ON a.CD_FUNCIONARIO = u.CD_FUNCIONARIO
  LEFT JOIN T_FUNCIONARIO f ON f.CD_FUNCIONARIO = u.CD_FUNCIONARIO
 ORDER BY PALETES_CONFERIDOS DESC NULLS LAST;
```

Como ler: funcionário com `PALETES_CONFERIDOS` maior que `TAREFAS_RECEBIMENTO` pode ter Recebimentos faltando no relatório "Tarefas Realizadas". Quem decide quais códigos entram na consulta 2 é a gerência.

## Consulta 2 (WMS): gerar as tarefas de Recebimento faltantes
Gera uma linha por etiqueta conferida, já com os nomes de coluna exigidos pela importação do app (relatório "Tarefas Realizadas"). Trocar os códigos do `IN (...)` pelos funcionários com diferença na consulta 1 e as 2 datas pelas do mês.

```sql
SELECT 'ET-' || e.NU_ETIQUETA          AS "Número",
       MIN(e.CD_ENDERECO)              AS "Endereço Inicial",
       MIN(e.DT_CONFERENCIA)           AS "Dt. Aceite",
       MAX(e.DT_CONFERENCIA)           AS "Dt. Conclusão",
       CAST(NULL AS NUMBER)            AS "Execução",
       'CRC010WIS'                     AS "Cód. Aplicação",
       'Recebimento'                   AS "Aplicação",
       e.CD_FUNC_CONFERENCIA           AS "Cód. Funcionário",
       f.NM_FUNCIONARIO                AS "Funcionário",
       SUM(e.QT_CONFERIDO)             AS "Qtde. Itens"
  FROM T_ETIQUETA_ENTRADA e
  LEFT JOIN T_FUNCIONARIO f ON f.CD_FUNCIONARIO = e.CD_FUNC_CONFERENCIA
 WHERE e.CD_FUNC_CONFERENCIA IN (10, 19, 29, 32, 39, 54)
   AND e.DT_CONFERENCIA >= DATE '2026-11-01'
   AND e.DT_CONFERENCIA <  DATE '2026-12-01'
 GROUP BY e.CD_EMPRESA, e.NU_ETIQUETA, e.CD_FUNC_CONFERENCIA, f.NM_FUNCIONARIO
 ORDER BY e.CD_FUNC_CONFERENCIA, 3;
```

## Importação e depois
1. Salvar o resultado da consulta 2 em Excel (.xlsx), com os títulos das colunas na primeira aba.
2. Importar pelo app: perfil ADM, aba Exp/Imp. Conferir a prévia (tarefas novas, atualizadas e funcionários sem vínculo).
3. O "Número" começa com `ET-`, por isso não se mistura com os números do WMS. Importar a mesma etiqueta de novo atualiza a tarefa, não duplica.
4. Avisar o Claude que os Recebimentos foram conferidos e importados, e pedir a performance.

## Fatos para lembrar ao conferir o resultado
- "Execução" vem vazia, e o app calcula a duração pela conclusão menos o aceite. Etiqueta com uma só data de conferência fica com 0 segundos e conta 2 minutos pela regra 2 das Regras de cálculo. Em 01/12/2026 as 4.810 tarefas importadas tinham todas 0 segundos, e a gerência confirmou usar assim.
- A rotina diária de conflitos (arquivo 8) só olha os últimos 5 dias. Tarefas com 0 segundos não se sobrepõem a tarefas do app e não geram conflito.

## Histórico
| Versão | Data | Mudança |
|---|---|---|
| 1.0 | 01/12/2026 | Arquivo criado a pedido do Gestor: pergunta sobre a conferência dos Recebimentos antes de toda performance; consultas 1 e 2 do WMS. |
