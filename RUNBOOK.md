# RUNBOOK dos projetos de saúde: comece por aqui

Este arquivo é a porta de entrada. Ele tem o mapa dos seis repos, a rotina, o que vale para todos e, no
fim, o que é só do anvisa-hub. Cada repo tem o seu `RUNBOOK.md` com as mensagens de erro dele.

As mensagens aparecem como o log mostra. Procure com Ctrl+F um trecho da mensagem que você viu.

Quem cria ou muda um alarme ou uma mensagem de erro atualiza o RUNBOOK do repo no mesmo commit.

## Os seis repos

Horários em UTC, com Brasília entre parênteses (UTC−3).

| Repo                                                      | Site                           | O que faz                                                                                                     | Workflows agendados                                                                                          |
| --------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [anvisa-api](https://github.com/vasfvitor/anvisa-api)     | vasfvitor.github.io/anvisa-api | Baixa os dados abertos da ANVISA e publica Parquet + `manifest.json`. É também a biblioteca `anvisa` no PyPI. | `dados` 21:00 (18:00); `drift` dias 1 e 15, 09:17 (06:17); `keepalive` dia 1                                 |
| [anvisa-feeds](https://github.com/vasfvitor/anvisa-feeds) | anvisa.feeds.abelhaninja.de    | Fila de análise da ANVISA em feeds, e a lista de preços da CMED com `cmed/dados/` para o portal               | `crawl` 09:00 (06:00)                                                                                        |
| [ans-feeds](https://github.com/vasfvitor/ans-feeds)       | ans.feeds.abelhaninja.de       | Dados das operadoras da ANS em feeds e em `dados/` para o portal                                              | `feeds` 10:30 (07:30)                                                                                        |
| [anvisa-dash](https://github.com/vasfvitor/anvisa-dash)   | contem.abelhaninja.de (contém) | Busca de produtos e empresas sobre os Parquet do anvisa-api                                                   | `Publicar site` 22:30, 01:30, 04:30 (19:30, 22:30, 01:30); `Testes ao vivo` 06:15 (03:15); `keepalive` dia 1 |
| [portal-saude](https://github.com/vasfvitor/portal-saude) | saude.abelhaninja.de           | Portal para o público: planos de saúde e preços de remédios                                                   | `Publish site` 13:15, 17:45, 21:15 (10:15, 14:45, 18:15); `keepalive` dia 1                                  |
| [anvisa-hub](https://github.com/vasfvitor/anvisa-hub)     | anvisa.abelhaninja.de          | Página com os links e os números dos projetos da ANVISA                                                       | `Publish site` 09:30, 22:30, 01:30 (06:30, 19:30, 22:30); `keepalive` dia 1                                  |

O GitHub costuma atrasar os crons, às vezes em horas.

## Quem depende de quem

```text
ANVISA, dados abertos ──> anvisa-api ──> contém (build e busca ao vivo)
                                     ├─> anvisa-feeds (situação, medidas, nomes oficiais)
                                     └─> hub
ANVISA, API da fila + CMED ──> anvisa-feeds ──> portal (remédios)
                                            └─> hub
ANS ──> ans-feeds ──> portal (planos)
                  └─> hub (página de situação)
```

A página de situação do hub (`/situacao/`) também lê o `build.json` do portal e o do contém, e a API do GitHub
(os runs e as issues de alerta abertas dos seis repos). Nenhuma dessas leituras derruba o build do hub.

Cada produtor publica no seu horário, e cada consumidor reconstrói no seu, por cron. Um repo não dispara o
outro. Por isso, um problema num produtor costuma aparecer vermelho também nos consumidores.

## Qual RUNBOOK abrir

| Ficou vermelho                                                | Abra                                                                                      |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| anvisa-api: `dados`, `drift`, `ci`, `release`, `keepalive`    | [RUNBOOK do anvisa-api](https://github.com/vasfvitor/anvisa-api/blob/main/RUNBOOK.md)     |
| anvisa-feeds: `crawl` (jobs crawl, cmed, build, deploy), `ci` | [RUNBOOK do anvisa-feeds](https://github.com/vasfvitor/anvisa-feeds/blob/main/RUNBOOK.md) |
| ans-feeds: `feeds` (jobs snapshot, build, deploy), `ci`       | [RUNBOOK do ans-feeds](https://github.com/vasfvitor/ans-feeds/blob/main/RUNBOOK.md)       |
| anvisa-dash: `Publicar site`, `Testes ao vivo`, `keepalive`   | [RUNBOOK do contém](https://github.com/vasfvitor/anvisa-dash/blob/main/RUNBOOK.md)        |
| portal-saude: `Publish site`, `keepalive`                     | [RUNBOOK do portal](https://github.com/vasfvitor/portal-saude/blob/main/RUNBOOK.md)       |
| anvisa-hub: `Publish site`, `keepalive`                       | [Este arquivo, seção anvisa-hub](#anvisa-hub)                                             |

Alarmes que aparecem num repo por causa de outro:

| Onde aparece | Alarme                                                                             | O problema está em                    |
| ------------ | ---------------------------------------------------------------------------------- | ------------------------------------- |
| anvisa-feeds | issue "O cmed/dados saiu sem os dados do anvisa-api"                               | anvisa-api                            |
| ans-feeds    | issue "Portal N dias atrás dos dados da ANS" ou "O build.json do portal não abriu" | portal-saude                          |
| contém       | `Testes ao vivo` (qualquer)                                                        | anvisa-api mudou algo que o contém lê |
| contém, hub  | `manifest: HTTP`                                                                   | anvisa-api fora do ar                 |
| portal       | `HTTP ... at https://ans.feeds...` ou `https://anvisa.feeds...`                    | ans-feeds ou anvisa-feeds             |

## Rotina

- **Toda semana, uns 5 minutos.**
  - Abrir a [página de situação](https://anvisa.abelhaninja.de/situacao/): alarmes abertos, a idade de cada
    fonte contra o limite dela, o que o portal e o contém carregam e o último resultado de cada workflow. Ela é
    da hora em que foi gerada, escrita no topo; ver [Página de situação](#página-de-situação).
  - Ver as [issues de alerta abertas](https://github.com/search?q=user%3Avasfvitor+label%3Aalerta+is%3Aopen&type=issues) nos seis repos. Cada uma linka para a entrada do
    RUNBOOK. A primeira esperada, em novembro de 2026, é "ANVISA parada", com os oito arquivos sem
    atualizar desde 13/10/2026.
  - Abrir a aba Actions de cada repo e ver o que ficou vermelho. Vermelho agora quer dizer que algo pede
    ação. Para cada vermelho, achar a entrada no RUNBOOK pela mensagem.
- **Todo mês, no dia 1 ou 2.**
  - Conferir os quatro `keepalive` (anvisa-api, anvisa-dash, portal-saude, anvisa-hub): verdes. Ver
    [keepalive](#keepalive).
  - Conferir o `drift` do anvisa-api, que roda nos dias 1 e 15.
- **A cada 6 meses.** Revisar a tabela de ICMS do portal (`src/lib/icms.ts`). A próxima revisão vence em
  abril de 2027.
- **De vez em quando.** Ver se a ANVISA publicou versão nova da lista DCB (RUNBOOK do anvisa-api, "Nova
  versão da DCB"). Nenhum alarme avisa disso.

O e-mail de falha de um run agendado vai para quem editou por último a linha do cron daquele workflow.

## O que vale para todos

### Issues de alerta

Um problema de causa conhecida, que está fora do código, não deixa o run vermelho. Por exemplo: a ANVISA
parou de atualizar um arquivo, um download falhou, a ANS não publicou o CADOP. O workflow abre uma issue
com o label `alerta`, e o run fica verde, com um aviso amarelo.

- **Uma issue por tipo de alerta,** com a lista do que está acontecendo (as tabelas, as fontes) e o link
  para a entrada do RUNBOOK que diz o que fazer.
- **O GitHub manda e-mail duas vezes:** quando a issue abre e quando ela fecha. Enquanto continua aberta,
  ela é atualizada em silêncio a cada run.
- **Ela fecha sozinha,** com um comentário "Normalizou em <data>", no primeiro run em que o problema não
  aparece mais. Se voltar, abre uma issue nova. O histórico fica nas issues fechadas.
- **Não feche à mão uma issue aberta, nem tire o label `alerta` dela:** a action só reconhece as issues
  abertas com esse label. Se o problema continuar, o próximo run abre outra.
- **Todas as abertas, nos seis repos:** [busca no GitHub](https://github.com/search?q=user%3Avasfvitor+label%3Aalerta+is%3Aopen&type=issues).

Quem abre e fecha as issues é a action `.github/actions/alerta` deste repo. O anvisa-api, o anvisa-feeds e
o ans-feeds a usam direto do `main` daqui. Se ela falhar, o passo "Alarm issue for ..." fica vermelho no
repo que a chamou: rodar de novo; se repetir, pedir ajuda.

### Rodar de novo

Actions → escolher o workflow → "Run workflow" no `main`. Prefira isso a "Re-run jobs": o re-run parte do
mesmo commit do run original, e nos repos que fazem commit de snapshot (anvisa-feeds, ans-feeds) isso dá
conflito no `git pull --rebase`.

### Run cinza

Um run cinza, "cancelled", quase sempre foi cancelado pelo próprio GitHub: o workflow só deixa um run na
fila de cada vez, e um run novo cancela o que estava esperando. Não precisa fazer nada.

### Lockfile desatualizado

- **pnpm** (contém, portal, hub): `ERR_PNPM_OUTDATED_LOCKFILE`. Alguém mudou o `package.json` sem
  atualizar o lockfile. Na máquina, `pnpm install` e commit do `pnpm-lock.yaml`.
- **uv** (anvisa-api, anvisa-feeds, ans-feeds): o `uv sync --locked` falha dizendo que o `uv.lock` precisa
  ser atualizado. Na máquina, `uv lock` (no anvisa-api, dentro de `packages/python`) e commit do `uv.lock`.
- Se o erro for de rede (o registro do npm ou o PyPI fora do ar), basta rodar de novo.

### Aviso de action antiga

As actions estão fixadas por versão. Quando o GitHub anuncia que a versão de uma delas vai parar de
funcionar, o run fica verde, mas com um aviso amarelo. Não é urgente, mas a action precisa ser atualizada
antes da data que o aviso diz.

### Tempo esgotado

O job passou do limite de minutos ("exceeded the maximum execution time"). Rodar de novo. Se repetir, a
fonte está lenta ou o site cresceu. Ver o RUNBOOK do repo.

### Deploy do Pages falhou

O passo `deploy-pages` deu erro. O site anterior continua no ar.

O hub, o contém, o portal e o `dados` do anvisa-api já tentam o deploy uma segunda vez, dois minutos depois,
e só uma vez; cada tentativa espera no máximo 4 minutos. Um job vermelho aqui quer dizer que as duas tentativas
falharam. Um run verde com o primeiro deploy marcado em vermelho não pede nada: a segunda tentativa publicou. A falha que motivou isso
(24 e 25/11/2026) aparece no log assim, com o artefato enviado no passo anterior:
`Error: No artifacts named "github-pages" were found for this workflow run.` e depois
`Fetching artifact metadata failed. Is githubstatus.com reporting issues with API requests, Pages, or Actions? Please re-run the deployment at a later time.`

1. Rodar de novo só o job que falhou (`gh run rerun <id> --failed -R vasfvitor/<repo>`).
2. Se repetir, conferir em Settings → Pages que a fonte é "GitHub Actions".
3. Ver se o GitHub está com problema em https://www.githubstatus.com.

### Certificado do Pages

Sintoma: o site abre com aviso de certificado, ou só por `http://`. O portal tem um plano B que lê o
`build.json` por `http`, e o hub não tem.

Para refazer o certificado (comandos do `gh`, rodados por você):

1. `gh api -X PUT repos/vasfvitor/<repo>/pages -F cname=null`
2. Pôr o domínio de novo: `gh api -X PUT repos/vasfvitor/<repo>/pages -F cname=<domínio>`
3. Esperar o estado do certificado ficar `approved`:
   `gh api repos/vasfvitor/<repo>/pages --jq .https_certificate.state`
4. `gh api -X PUT repos/vasfvitor/<repo>/pages -F https_enforced=true`

Foi feito no portal e no hub em 26/10/2026.

### Cron desligado

O GitHub desliga os workflows agendados de um repo público depois de 60 dias sem atividade, e manda um
e-mail. O anvisa-feeds e o ans-feeds fazem commit de snapshot quase todo dia e não correm esse risco. Os outros quatro têm o
`keepalive`. Se um workflow aparecer como desligado: na página dele, "Enable workflow", depois "Run
workflow".

### keepalive

Roda no dia 1 de cada mês, às 07:41 UTC, nos quatro repos que não fazem commit pelo CI. Reativa os
workflows do repo.

- **Vermelho:** uma chamada à API do GitHub falhou (a mensagem do `gh` diz qual). Rodar de novo.
- **Verde:** reativou os workflows. O log tem uma linha `enabled .github/workflows/...` para cada um.

## anvisa-hub

O `Publish site` roda em push no `main`, à mão, e três vezes por dia (09:30, 22:30 e 01:30 UTC). Nos
horários fixos, o job `verify` primeiro lê a API do GitHub com curl (passo
`Read the GitHub API for the status page`, `scripts/github-data.sh`: o token fica só nesse passo, e o build lê o
arquivo que ele escreve), depois gera o site uma vez (passo `Build, for the status page's situacao`) e
depois o `scripts/verify.sh` compara o `build_id` do manifest do anvisa-api e a data do `meta.json` do
anvisa-feeds com `/build.json` do site. Publica quando um deles mudou. Publica também uma vez quando a última
coleta do anvisa-feeds terminou há mais de 36 horas e o `/build.json` ainda não tem `"coleta_parada": true`:
é esse build que faz o início dizer que a coleta está parada. O log diz
`the anvisa-feeds crawl stopped (last one finished <data>); publishing so the site says so`. Publica ainda
quando a página de situação mudaria. O `situacao` do `/build.json` tem uma parte por fonte (`tabelas`, `feeds`,
`ans`, `portal`, `contem`) e, para cada um dos seis repos, `alarmes.<repo>` e `workflows.<repo>`; uma parte é
nula quando aquele build não conseguiu ler a fonte. Publica quando uma parte lida nos dois, no publicado e no
build que o `verify` acabou de gerar, é diferente (um alarme abriu ou fechou, um workflow ficou vermelho ou
voltou ao verde, uma fonte mudou de data, um limite foi passado), e quando o publicado ainda não tem a parte.
O log diz `the status page changed (<partes>); publishing`. Uma parte nula de um dos lados não conta: o GitHub
(num repo ou em todos), o ans-feeds, o portal ou o contém fora do ar não publicam, e um repo que não abriu não
esconde a mudança de outro. A parte `workflows.<repo>` guarda só os workflows configurados cuja última execução
não foi verde: um run verde novo, a ordem dos runs ou um run que saiu dos 100 mais recentes não publicam. Os
workflows do próprio hub (`Publish site`, `keepalive`) ficam fora da conta, embora apareçam na página. Um
`/build.json` publicado ainda sem `situacao` publica uma vez:
`the published /build.json has no situacao yet; publishing once`. Fora isso, não publica, e o log diz
`unchanged: build <id>, feeds <data> and the status page are current`, seguido de
`(not compared, unreadable on one side: <partes>)` quando alguma parte ficou de fora. Se não conseguir ler o manifest ou o
`meta.json` do feeds, não publica e deixa um aviso amarelo (ver
[Fonte não abriu no verify](#fonte-não-abriu-no-verify)). Se quem não abre é o `/build.json` do próprio
site, publica. Se o build do `verify` falhou, publica (ver [Build do verify falhou](#build-do-verify-falhou)).

O manifest é obrigatório. O `meta.json` do feeds é opcional. Em qualquer falha do build, **o site anterior
continua no ar**.

### Página de situação

`https://anvisa.abelhaninja.de/situacao/` é a página de status dos seis repos. O início do hub tem uma linha
com o número de alarmes abertos e o link para ela.

- **O que mostra:** os alarmes abertos (issues com o label `alerta` dos seis repos); as tabelas do anvisa-api
  agrupadas pelo limite (acima, dentro, sem limite, limite ainda não publicado), com a data do arquivo da
  ANVISA, a carga, os dias sem mudar e o limite; a coleta das filas e a lista da CMED do anvisa-feeds; os dados
  da ANS (data, o CADOP contra 7 dias, cada fonte que falhou com o dia em que começou e a cópia usada); o que o
  portal e o contém carregam contra o que o produtor publicou (o portal contra 2 dias de atraso); o último
  resultado de cada workflow, com link para o run.
- **De quando é:** da hora escrita no topo ("Situação em … quando esta página foi gerada"). Ela é gerada a
  cada publicação do hub, e os horários fixos publicam quando o que ela diz mudou. Para o momento exato, a
  [busca de issues de alerta](https://github.com/search?q=user%3Avasfvitor+label%3Aalerta+is%3Aopen&type=issues)
  e a aba Actions de cada repo.
- **Os limites** e de onde vem cada um estão no fim da própria página. Os das tabelas e da CMED são o
  `max_age_days` do manifest do anvisa-api; enquanto o manifest não traz a chave, as tabelas ficam em "Limite
  ainda não publicado". Os da ANS (7 e 2 dias) são cópia do `feeds.yml` do ans-feeds, em `LIMITES` do
  `src/lib/config.ts`: se mudarem lá, mudar aqui.
- **"Não foi possível ler … nesta publicação":** aquela fonte não abriu, ou não veio no formato esperado,
  durante o build; o motivo vem depois dos dois-pontos (`não respondeu`, `respondeu HTTP 404`,
  `a resposta não é JSON`, ou a mensagem do contrato, como `ans meta: schema_version 2`). O build não falha por
  isso; a próxima publicação tenta de novo. No CI, os dados do GitHub vêm do passo
  `Read the GitHub API for the status page`, cujo log tem uma linha por repo
  (`<repo>: runs ok, alarm issues respondeu HTTP 403`); um token recusado é tentado de novo sem ele. Se o motivo
  for `respondeu HTTP 403` em todos os repos, o limite da API acabou; esperar uma hora. Se for
  `o arquivo com os dados do GitHub não pôde ser lido`, o passo não escreveu o arquivo: ver o log dele. Se for uma mensagem de contrato, pedir
  ajuda: a correção vai em `src/lib/ans.ts`, `consumidores.ts` ou `github.ts`.
- **"Nenhum run terminado entre os 100 mais recentes do repositório":** o workflow não rodou nos últimos 100
  runs daquele repo (a sonda manual da CMED, por exemplo). Não é erro.

### Build do verify falhou

- **Onde aparece:** job `verify`, passo `Build, for the status page's situacao` (ou o `pnpm install` antes
  dele) marcado em vermelho, com o job verde (os dois passos têm `continue-on-error`), e um aviso amarelo.
- **Mensagem do verify:**
  `::warning::could not read situacao from this run's build (<arquivo>); the status page was not compared, see the Build step's log`.
- **O que quer dizer:** o build de um horário fixo falhou, ou a instalação dos pacotes. O `verify` não compara a
  página de situação e não publica por causa dela, para não publicar e falhar a cada horário. Uma fonte que
  mudou (manifest, feeds, coleta parada) ainda publica, e aí o erro, se continuar, aparece em vermelho no job
  `publish`. O site anterior continua no ar.
- **Agir ou esperar:** ler o log do passo Build do `verify`. Se for o registro do npm fora do ar, esperar o
  próximo horário; se for erro do build, procurar a entrada aqui e corrigir.

### anvisa-api fora do ar

- **Onde aparece:** passo Build (ou `check`).
- **Mensagens:** `manifest: HTTP 503 at https://vasfvitor.github.io/anvisa-api/manifest.json`, ou
  `TypeError: fetch failed`.
- **O que quer dizer:** o manifest não abriu durante o build. Isso só aparece num push ou num "Run
  workflow": nos horários fixos, o `verify` para antes, com o aviso amarelo.
- **Agir ou esperar:** esperar. Ver o
  [RUNBOOK do anvisa-api](https://github.com/vasfvitor/anvisa-api/blob/main/RUNBOOK.md).

### Fonte não abriu no verify

- **Onde aparece:** job `verify`, como aviso amarelo. O run fica verde e o build não roda.
- **Mensagem:** `::warning::could not read the build_id of the anvisa-api manifest; not publishing, the site keeps its current build`.
  Ou `the date of the anvisa-feeds meta.json`, ou os dois.
- **O que quer dizer:** num horário fixo, o manifest do anvisa-api ou o `meta.json` do anvisa-feeds não
  abriu, ou veio sem a data. O hub não publica: o build falharia, ou sairia com os cards do feeds vazios.
- **O site foi afetado?** Não. Segue com o build anterior, que fica velho enquanto isso durar.
- **Agir ou esperar:** esperar. O próximo horário tenta de novo, e o alarme do produtor diz o motivo: ver
  o RUNBOOK do [anvisa-api](https://github.com/vasfvitor/anvisa-api/blob/main/RUNBOOK.md) ou do
  [anvisa-feeds](https://github.com/vasfvitor/anvisa-feeds/blob/main/RUNBOOK.md).
- **Pedir ajuda quando:** o aviso se repetir por mais de um dia com o produtor verde.

### Contrato de uma fonte mudou

- **Onde aparece:** passo Build.
- **Mensagens:**
  - do manifest: `manifest: schema_version N (expected 1)`, `manifest: not an object`,
    `manifest: no build_id`, `manifest: no tables`;
  - do `meta.json` do feeds: `feeds meta: schema_version N`, `feeds meta: not an object`,
    `feeds meta: no date`, `feeds meta: no <campo>`, `feeds meta: bad cmed`,
    `feeds meta: cmed without <campo>`, `feeds meta: bad cmed destaques <lista>`,
    `feeds meta: bad novidades`, `feeds meta: bad novidades filas`.
- **O que quer dizer:** o anvisa-api ou o anvisa-feeds mudou o formato de um arquivo que o hub lê. O
  `meta.json` do ans-feeds, os `build.json` do portal e do contém e a API do GitHub não entram aqui: um formato
  novo neles não derruba o build, e a [página de situação](#página-de-situação) diz o que não leu.
- **O site foi afetado?** Não. O site anterior continua, mas não atualiza.
- **Agir ou esperar:** pedir ajuda. A correção vai em `src/lib/manifest.ts` ou `src/lib/feeds.ts` e nas
  fixtures de `test/fixtures/`.

### Dado mal formado

- **Onde aparece:** passo Build.
- **Mensagens:** `SyntaxError: Unexpected token ...` ou `RangeError: Invalid time value`.
- **O que quer dizer:** uma fonte respondeu algo que não é JSON (uma página de erro, por exemplo), ou uma
  data num formato inesperado.
- **O que fazer:** rodar de novo mais tarde.
- **Pedir ajuda quando:** repetir.

### Frase proibida ou script no site gerado

- **Onde aparece:** passo `pnpm check:dist`, logo depois do Build.
- **Mensagens:** `<arquivo>: banned phrase "<frase>": …<trecho>…` ou
  `<arquivo>: <script ...> that is not JSON-LD`, e no fim `N problem(s) in M files`.
- **O que quer dizer:** o texto do site gerado tem uma frase da lista `frases-proibidas.txt`, ou uma página
  ganhou JavaScript. A frase veio do código do hub: os nomes que a ANVISA publica (filas, assuntos,
  produtos da CMED, títulos das tabelas) ficam em elementos marcados com `data-dado` e não são conferidos,
  então um dado não trava o site. Se o trecho for um nome desses, falta a marca `data-dado` no lugar que o
  mostra.
- **O site foi afetado?** Não. O site anterior continua, mas não atualiza.
- **Agir ou esperar:** pedir ajuda. Na máquina, `pnpm build` e depois `pnpm check:dist` mostram o mesmo.

### Lint, formato, testes ou tipos

- **Onde aparece:** passos `pnpm format:check`, `pnpm lint`, `pnpm test` ou `pnpm check`.
- **O que fazer**, na máquina:

  ```bash
  pnpm install
  pnpm format        # corrige a formatação
  pnpm lint
  pnpm test
  pnpm check
  ```

- O `format:check` também confere o `pnpm-lock.yaml`. Se ele acusar esse arquivo depois de uma
  atualização de dependências, `pnpm format` e commit.

### Problemas conhecidos

Achados em 2026-11-03, ainda sem correção. A maior parte vai mudar quando o hub virar a página de status
dos dados (fase 5 do plano de manutenção).

- **"dados de" esconde as tabelas paradas.** O número no topo é a data da tabela mais nova. Com oito
  tabelas paradas desde 13/10/2026, ele mostra uma data recente. A página `/dados/` tem a data de cada
  tabela.
- **`falhas` ignorado no início e em `/dados/`.** Uma tabela que o anvisa-api manteve do build anterior
  aparece ali como se estivesse em dia. A página de situação diz qual é, com o erro do download.
- **Feeds fora do ar publica cards vazios num push.** Num push ou num "Run workflow", se o `meta.json`
  do anvisa-feeds não abrir, o hub publica assim mesmo, com "Resumo ainda não publicado.", "Sem resumo
  neste build." e afins. Nos horários fixos isso não acontece mais, porque o `verify` não publica.
- **Nenhum alarme vigia se o hub e o contém estão em dia.** Se o cron deles parar, nenhum outro workflow
  fica vermelho. O portal tem esse alarme (no ans-feeds); estes dois, não. A página de situação mostra o
  último run de cada um e se o contém está com o build do manifest, mas ela mesma é do hub: se o cron do hub
  parar, ela para junto, com a data no topo.
