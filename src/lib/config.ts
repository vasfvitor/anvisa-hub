// Where the numbers come from. Production reads the two live files; for an offline build point both at
// local copies: PUBLIC_MANIFEST_URL=http://localhost:8000/manifest.json pnpm build
export const MANIFEST_URL: string =
  import.meta.env.PUBLIC_MANIFEST_URL || "https://vasfvitor.github.io/anvisa-api/manifest.json";
export const FEEDS_META_URL: string =
  import.meta.env.PUBLIC_FEEDS_META_URL || "https://anvisa.feeds.abelhaninja.de/meta.json";
// Read only by the status page (/situacao/), each optional: one that cannot be read makes its card say so.
export const ANS_META_URL: string = import.meta.env.PUBLIC_ANS_META_URL || "https://ans.feeds.abelhaninja.de/meta.json";
export const PORTAL_BUILD_URL: string =
  import.meta.env.PUBLIC_PORTAL_BUILD_URL || "https://saude.abelhaninja.de/build.json";
export const CONTEM_BUILD_URL: string =
  import.meta.env.PUBLIC_CONTEM_BUILD_URL || "https://contem.abelhaninja.de/build.json";
// Public repos. Locally the build reads the API without a token; in CI it reads the file scripts/github-data.sh wrote.
export const GITHUB_API_URL: string = import.meta.env.PUBLIC_GITHUB_API_URL || "https://api.github.com";
export const GITHUB_OWNER = "vasfvitor";

// The three products and their repositories. The library's GitHub repo is `anvisa-api`; its PyPI name is `anvisa`.
export const CONTEM_URL = "https://contem.abelhaninja.de/";
export const FEEDS_URL = "https://anvisa.feeds.abelhaninja.de/";
export const DADOS_URL = "https://vasfvitor.github.io/anvisa-api/";
export const PYPI_URL = "https://pypi.org/project/anvisa/";
export const HOME_URL = "https://abelhaninja.de/";
// the public health portal: the CMED price of each medicine by state, for consumers
export const PORTAL_URL = "https://saude.abelhaninja.de/";
export const REPOS = {
  hub: "https://github.com/vasfvitor/anvisa-hub",
  api: "https://github.com/vasfvitor/anvisa-api",
  dash: "https://github.com/vasfvitor/anvisa-dash",
  feeds: "https://github.com/vasfvitor/anvisa-feeds",
} as const;
export const ANS_FEEDS_URL = "https://ans.feeds.abelhaninja.de/";

// The six health repos the status page follows, in the RUNBOOK's order, and each one's workflows by file, with the
// name a reader is given. The page also lists a workflow that is not here, under the name GitHub gives it.
export const WORKFLOWS = {
  "anvisa-api": {
    "dados.yml": "conversão dos dados da ANVISA para Parquet",
    "drift.yml": "conferência da documentação da API da ANVISA",
    "ci.yml": "testes do código",
    "release.yml": "publicação da biblioteca no PyPI",
    "keepalive.yml": "reativação dos agendamentos",
  },
  "anvisa-feeds": {
    "crawl.yml": "coleta das filas e da lista da CMED, e o site",
    "ci.yml": "testes do código",
    "sonda-cmed.yml": "sonda manual da página da CMED",
  },
  "ans-feeds": {
    "feeds.yml": "coleta dos dados da ANS, e o site",
    "ci.yml": "testes do código",
  },
  "portal-saude": {
    "pages.yml": "publicação do portal",
    "keepalive.yml": "reativação dos agendamentos",
  },
  "anvisa-hub": {
    "pages.yml": "publicação deste site",
    "keepalive.yml": "reativação dos agendamentos",
  },
  "anvisa-dash": {
    "pages.yml": "publicação do contém",
    "live.yml": "testes do contém contra os dados publicados",
    "keepalive.yml": "reativação dos agendamentos",
  },
} as const satisfies Record<string, Record<string, string>>;
export type RepoSaude = keyof typeof WORKFLOWS;

// The limits the status page applies, each with where it comes from; the page explains each one once. The tables'
// and the CMED list's limits are read from the anvisa-api manifest (`max_age_days`), and the stopped crawl's is
// PARADA_HORAS in src/lib/feeds.ts, so only the ANS ones are numbers here: they live in a workflow of ans-feeds
// that the hub cannot read at build time, so the entry says when they were checked there.
export const LIMITES = {
  coleta: {
    onde: "PARADA_HORAS em src/lib/feeds.ts deste site",
    url: "https://github.com/vasfvitor/anvisa-hub/blob/main/src/lib/feeds.ts",
  },
  tabelas: {
    onde: "max_age_days de cada tabela no manifest.json do anvisa-api",
    url: "https://github.com/vasfvitor/anvisa-api/blob/main/CHANGELOG.dados.md",
  },
  cadop: {
    dias: 7,
    onde: "ans-feeds, .github/workflows/feeds.yml, passo “Check the CADOP's age and the portal's lag”",
    url: "https://github.com/vasfvitor/ans-feeds/blob/main/.github/workflows/feeds.yml",
    conferido: "2026-12-09",
  },
  portal: {
    dias: 2,
    onde: "ans-feeds, .github/workflows/feeds.yml, passo “Check the CADOP's age and the portal's lag”",
    url: "https://github.com/vasfvitor/ans-feeds/blob/main/.github/workflows/feeds.yml",
    conferido: "2026-12-09",
  },
} as const;
// A fact that cannot come from the data: one entry with its source and the day it was checked, both shown.
// Art. 4, § 7 says "Os ajustes de preços ocorrerão anualmente"; the law names no month (§ 8 sets only the
// first adjustment, March 2004). The same citation is in anvisa-feeds cmed_site.py AJUSTE_ANUAL.
export const AJUSTE_ANUAL_CMED = {
  lei: "Lei 10.742/2003, art. 4º, § 7º",
  url: "https://www.planalto.gov.br/ccivil_03/leis/2003/l10.742.htm",
  conferido: "2026-11-25",
} as const;
// Where a reader reports a wrong value by e-mail; the GitHub issue form is REPOS.hub's problema.yml (src/lib/relato.ts).
export const RELATO_EMAIL = "ajuda@abelhaninja.de";
export const ANVISA_CONSULTAS_URL = "https://consultas.anvisa.gov.br/";
export const ANVISA_DADOS_URL = "https://dados.anvisa.gov.br/dados/";
