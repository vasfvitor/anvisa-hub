# anvisa-hub

One page at **<https://anvisa.abelhaninja.de>** that connects the open-source projects built on ANVISA's
public data:

- **contém** (<https://contem.abelhaninja.de>, repo [`anvisa-dash`](https://github.com/vasfvitor/anvisa-dash)):
  search of products regularized by ANVISA, in the browser, over the Parquet files below.
- **anvisa.feeds** (<https://anvisa.feeds.abelhaninja.de>, repo
  [`anvisa-feeds`](https://github.com/vasfvitor/anvisa-feeds)): the analysis queues as one Atom feed per subfila.
- **preços CMED** (<https://anvisa.feeds.abelhaninja.de/cmed/>, same repo): CMED's monthly list of maximum
  medicine prices, diffed month over month, as feeds per substância and per laboratório.
  The consumer view of the same list (the maximum price of each presentation at each state's ICMS rate) is the
  public health portal <https://saude.abelhaninja.de/remedios/>.
- **open data** (<https://vasfvitor.github.io/anvisa-api/>, repo
  [`anvisa-api`](https://github.com/vasfvitor/anvisa-api), PyPI [`anvisa`](https://pypi.org/project/anvisa/)):
  ANVISA's CSVs converted to Parquet daily, with a manifest and a data dictionary.

The page is pt-BR; code, comments and this README are English. Product names stay as each product spells them.

## When something breaks

[RUNBOOK.md](RUNBOOK.md) (in Portuguese) is the entry point for all six repos: who reads whom, the
schedules, the routine checks and what each red run means. Each repo keeps its own `RUNBOOK.md` with its
messages.

## Where the numbers come from

Nothing on the page is typed by hand. At build time the site reads these files and renders what they say:

| Source                                                      | Used for                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| `https://vasfvitor.github.io/anvisa-api/manifest.json`      | table count, rows, build date, `loaded_at`, each file's age and limit     |
| `https://anvisa.feeds.abelhaninja.de/meta.json`             | subfilas, processes queued, time of the last crawl, the CMED list's dates |
| `https://ans.feeds.abelhaninja.de/meta.json`                | `/situacao/`: the ANS data's date, failing sources, the CADOP's age       |
| `https://saude.abelhaninja.de/build.json`                   | `/situacao/`: what the portal carries                                     |
| `https://contem.abelhaninja.de/build.json`                  | `/situacao/`: the anvisa-api build contém was made from                   |
| GitHub API, `repos/vasfvitor/<repo>/actions/runs`, `issues` | `/situacao/`: each workflow's last result, the open `alerta` issues       |

The manifest is required: a bad or missing one fails the build, so the previous deploy stays live. The feeds
summary is optional: when it is missing the feeds card shows the link and a note, and the build goes on. The
sources of `/situacao/`, the status page of the six health repos, are optional too: one that cannot be read
keeps its card, which says so. The GitHub API is read without a token locally (60 requests per hour; a build
makes 12). In CI `scripts/github-data.sh` reads it with curl and the workflow's token in a step of its own, and
the build reads the file it writes (`GITHUB_DATA`), so the token never reaches node.

`/build.json` records which manifest `build_id` and which feeds `date` the deploy was built from,
`coleta_parada`, whether the crawl had stopped (no crawl for over 36 h) at build time, and `situacao`, a short
hash per source of what the status page says (null for a source not read); `/llms.txt` repeats the page for assistants and agents.

## Rebuild schedule

`.github/workflows/pages.yml` runs on push, on manual dispatch and on three crons (09:30, 22:30 and 01:30
UTC). On a cron it builds once, then compares the two live files and that build's `situacao` with `/build.json`
(`scripts/verify.sh`) and only publishes when one of the files moved, once when the crawl has stopped and
`coleta_parada` is not true yet, so the home says so, or when a part of the status page readable in both builds
would say something else (a new alarm, a workflow's result, a producer's date, a limit passed). A new green run,
the hub's own runs, or a source down in one of the two builds do not publish. After the build, `pnpm check:dist` fails on client JavaScript or on a phrase of
`frases-proibidas.txt` in the built text. The custom domain comes from `public/CNAME` plus the repository's Pages settings.

## Development

```sh
pnpm install
pnpm dev            # http://localhost:4321, reads the live sources
pnpm format:check && pnpm lint && pnpm test && pnpm check
pnpm build          # static output in dist/
```

For an offline build, serve `test/fixtures/` and point the two variables at it:

```sh
python3 -m http.server -d test/fixtures 8000 &
PUBLIC_MANIFEST_URL=http://localhost:8000/manifest.json \
PUBLIC_FEEDS_META_URL=http://localhost:8000/meta.json \
PUBLIC_ANS_META_URL=http://localhost:8000/ans-meta.json pnpm build
```

`PUBLIC_PORTAL_BUILD_URL`, `PUBLIC_CONTEM_BUILD_URL` and `PUBLIC_GITHUB_API_URL` point the status page's other
sources elsewhere; left alone they are read live, and a build with no network says on `/situacao/` that they
could not be read.

## Licence

MIT for the code. The data is ANVISA's: the numbers on these pages are read at build time from the
anvisa-api manifest (ANVISA's CSVs converted to Parquet there) and the anvisa-feeds `meta.json`; the status
page also reads the ans-feeds `meta.json` (ANS data), the two consumers' `build.json` and the GitHub API. The site
has no link with ANVISA and does not replace the official consulta.
