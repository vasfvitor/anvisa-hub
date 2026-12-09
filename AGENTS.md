# anvisa-hub

A static Astro site at `https://anvisa.abelhaninja.de`: a home (search box to contém, what moved today, four
cards), `/dados/` (every table of the manifest), `/situacao/` (the status page of the six health repos) and
`/sobre/`, with numbers read at build time. `README.md` explains the sources and the rebuild schedule; a
git-ignored `NOTES.local.md` holds pending items when present.

## Facts to keep straight

- The domain is `public/CNAME` plus the repository's Pages settings; the settings and the DNS record are the
  user's. The github.io address is not handled here.
- The library's GitHub repo is `vasfvitor/anvisa-api` (PyPI name `anvisa`), not a repo named `anvisa`. Its
  Pages site has no custom domain: `https://vasfvitor.github.io/anvisa-api/`.
- The feeds summary `meta.json` is written by `anvisa-feeds` (`feeds.py`, build step). Its keys are the
  snapshot meta plus `feeds`, `first_snapshot`, `catalog`, `base_url`, `generator`, `novidades` (the day's
  busiest subfilas) and `cmed` (the price list's month, counts, `destaques`). A change there needs a
  follow-up in `src/lib/feeds.ts` and `test/fixtures/meta.json`. `schema_version` (absent before 2026-11,
  then 1) is checked there: another value fails the build until the contract change is read.
- `/situacao/` is the status page of the six health repos (`src/lib/situacao.ts`, pure functions; readers in
  `ans.ts`, `consumidores.ts`, `github.ts`, all through `fetch-json.ts`). Besides the manifest and the feeds
  `meta.json` it reads the ans-feeds `meta.json` (contract in ans-feeds `src/ans_feeds/dados_schema.md`,
  `schema_version` absent or 1), the portal's and contém's `/build.json` and the GitHub API (runs and open
  `alerta` issues of each repo, two GETs per repo). The token never reaches node or pnpm: in CI
  `scripts/github-data.sh` reads the API with curl in its own step (the only step with `GITHUB_TOKEN`; the jobs
  have `actions: read` and `issues: read`) and the build reads its file through `GITHUB_DATA`; locally the build
  asks the API itself, anonymously. Each of these is optional: one that
  cannot be read or parsed makes its card say so and never fails the build. The workflows shown and the limits
  applied are in `config.ts` (`WORKFLOWS`, `LIMITES`); the tables' and the CMED list's limits are the manifest's
  `max_age_days`, the ANS ones are copied from ans-feeds `feeds.yml` with the day they were checked: a change
  there means a change in `LIMITES`.
- `/build.json` carries `situacao`, one short hash per source of what the status page says: `tabelas`, `feeds`,
  `ans`, `portal`, `contem`, and per repo `alarmes.<repo>` (open alarm numbers) and `workflows.<repo>` (only the
  configured workflows whose last run was not green, the hub's own excluded); no run ids, run dates or day
  counts; null for a source that build could not read. On a schedule the `verify` job builds first and publishes
  when a part readable on both sides differs, or the live one lacks it (`scripts/verify.sh`); no fresh build (a
  failed install or build) is a warning and no publish.
- Dates: `src/lib/format.ts` shows a timestamp without an offset (ANVISA's `loaded_at`) as written and one with an
  offset in Brasília, so a UTC runner does not print the day before.
- The three questions (está liberado? em que posição? quanto pode custar?) are the only recurring
  phrasing. The writing rules are in "Public text and data on a page" below.
- `public/og.png` is rendered by `pnpm og` (`scripts/og.mjs`, sharp from astro's pnpm folder) and committed;
  rerun it when the wording changes.
- Public text is pt-BR; code, comments, README, workflow and commit subjects are English. Product names are
  spelled as the products spell them: contém, anvisa.feeds, anvisa-api.
- A stat that cannot be read from a source still has its card, which says so (never an empty list).
- No client JavaScript: `pnpm build` must leave no `<script>` other than JSON-LD in `dist/`. `pnpm check:dist`
  (`scripts/check-dist.mjs`, run in CI after the build) checks it, and the built text against `frases-proibidas.txt`.
- `.github/actions/alerta` (composite action, `alerta.sh`) opens, updates and closes the alarm issues of
  anvisa-api, anvisa-feeds and ans-feeds, which call it at `@main`: a change here reaches their next run with
  no commit there. `test/alerta.test.ts` (a fake `gh`) is its gate; keep its inputs backward compatible.

## Public text and data on a page

This section is the same in the five health site repos (anvisa-hub, anvisa-dash, portal-saude,
anvisa-feeds, ans): a change to it goes to all five in the same round. Rules only one site needs stay
outside it. Each rule below comes from a defect found on these sites in the 2026-11-24 audit.

Data:

- Every number, date, count and name of a source comes from the data at build time. A fact that cannot
  (a phone line's hours, a legal deadline) lives in one config entry with its source link and the date it
  was checked, and the page shows both. A sentence like "nenhum número é digitado à mão" stays only
  while it holds.
- Name the source where the value is shown: the publisher and the specific file, table or page, linked.
  "Dados da ANVISA" alone is not a source. A table we derive names the publisher's files it comes from,
  never only our own script. Every page that shows, compares or ranks data has its sources, not only the
  main pages.
- A value carries the date of its copy next to it, not only in a folded section: the source's own date
  (Last-Modified, publication or list date, said as such) and our collection date where they differ.
  "Atualizado em" or "dados de" alone is ambiguous: say whose date it is. A list's file date is not the
  publisher's list date unless the data says so.
- Freshness is read from the data, never promised. No fixed sentence about cadence ("o site é refeito
  todo dia", "mostra a nova em até um dia", "nos dias úteis por volta das 12h30", "republicados
  diariamente"): say the date of the copy shown. Static output never says "hoje", "agora", "atual" or
  "vigente"; it says the date.
- A source that failed or lags is named, with the date of the copy shown and the first day it failed,
  on the pages that use it and not on the others. A producer that records failures keeps the first
  failure day across runs (it is part of the contract). When the publisher is known to be ahead of the
  copy we read (a newer list on its own page), the page says so.
- A comparison says what it compares: "coleta de 23/11 contra a de 20/11", "lista de 09/10 contra a de
  09/09". A diff that spans a missed day says so.
- Missing is said in words ("a ANS não informou o valor de março de 2026"). Null is never shown as 0,
  "nada", an empty cell, a zero-height bar or a dropped row; null, 0 and "does not apply" are separate
  branches. An unknown or new category value never falls into the reassuring branch (a value other than
  "Sim" or "Não" is "não informado", not "sem glúten"), and a company's declaration is labelled as one.
- A value the site computes (a count, rate, ranking, threshold, classification, "típica") says how, once,
  next to it or behind one link. The rule is on the page, not only in a code comment. Our own
  transformations are said: the data is "como a ANVISA publica, convertida para Parquet; entradas e
  saídas calculadas aqui", never just "sem alteração".
- A known caveat of a field is stated where the field appears (a footnote marker is explained on the
  same screen) and in the dictionary when there is one.
- The raw data (our JSON or Parquet and the publisher's file) and the data's licence are one link away
  from every page that shows it. The code licence (MIT) is never given as the data's licence, in JSON-LD
  either.
- A failure to load data in the browser is said ("não foi possível carregar as medidas"), never left
  looking like "nenhuma medida".
- Every page that shows data has a way to report a problem: the issue form
  `.github/ISSUE_TEMPLATE/problema.yml` (identical in the five repos; its field ids `pagina` and `item`
  are prefilled by the page's link) and the address ajuda@abelhaninja.de, with the page and the item
  filled in. On a page about one item it comes after the data and its sources; every page has it in the
  footer. The reader is told that the GitHub report is public and must carry no personal data.

Writing (public text is pt-BR, for people who do not know the jargon):

- Say what the data shows and stop. No filler intro ("Aqui você encontra", "Nesta página"), no heading
  repeated by the sentence under it, no closing summary, no definition given twice on a page.
- No stock phrases or slogans: "saiba mais", "clique aqui", "tudo o que você precisa", "simples assim",
  "só fatos", "na dúvida, confira", "de forma rápida e fácil", "respostas diretas", any "sem X, sem Y"
  pair, any run of three adjectives. A link says where it goes; never "fonte" or "aqui" alone.
- No praise of the site: "transparente", "completo", "confiável", "com a fonte de cada número". A
  property of the site is said once, on its about page, and only while every page meets it. A disclaimer
  ("não substitui a consulta oficial", "sem vínculo com a ANVISA") appears once per page, in the footer,
  with the official link.
- A general claim needs the data behind it: "todos", "sempre", "nunca", "costumam", "muitas", "com
  frequência" only when the build counts it. Absence from our copy is "não está na lista da ANVISA de
  {data}", never "não está liberado no Brasil".
- Explain a term once, plainly, as to an adult: abbreviations spelled out the first time (preço fábrica
  (PF)), no English where Portuguese exists ("coletas", not "snapshots"), no analogies or wordplay, no
  reassurance or advice not asked for, no vague hedge in place of a known fact ("às vezes demora" when
  the collection has failed since a date). No emojis.
- The phrases above that a test can match are in `frases-proibidas.txt` at the repo root (identical in
  the five repos), checked over the source strings by the phrase test; a new one goes in all five lists.

## Workflow

Commit when a unit of work is complete, one subject per commit, no attribution trailers. Commits are
SSH-signed, so `git commit` runs outside the sandbox: keep it as the only command on its line. Run
`git status --short` first and `git add` any new file the change needs. Pushing, Pages settings and
repository secrets are the user's.

`RUNBOOK.md` (Portuguese, for the user, not for an agent) is the entry point of the six repos' runbooks: the
map, the schedules, the routine and what applies to all, then this repo's own entries. Adding or changing an
alarm or an error message here, or a schedule or dependency between the repos, means updating it in the same
commit, quoting messages exactly as the log prints them.
