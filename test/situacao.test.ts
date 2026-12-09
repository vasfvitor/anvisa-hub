// The status page's model (src/lib/situacao.ts) from fixtures, and its readers with a fake fetch.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAnsMeta, parseAnsMeta, type AnsMeta } from "../src/lib/ans";
import { WORKFLOWS } from "../src/lib/config";
import { fetchContemBuild, type ContemBuild, type PortalBuild } from "../src/lib/consumidores";
import type { Lido } from "../src/lib/fetch-json";
import { parseFeedsMeta } from "../src/lib/feeds";
import { fetchRepoGithub, lerDadosGithub, type Issue, type RepoGithub, type Run } from "../src/lib/github";
import { parseManifest, type Manifest } from "../src/lib/manifest";
import {
  cartaoAns,
  cartaoFeeds,
  cartaoPortal,
  alarmesNaoLidos,
  cartaoTabelas,
  geradaEm,
  linhaDosAlarmes,
  situacao,
  situacaoPartes,
  type Fontes,
} from "../src/lib/situacao";

const ler = (nome: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${nome}`, import.meta.url), "utf-8")) as unknown;

afterEach(() => {
  vi.unstubAllGlobals();
});

// 2026-12-09 16:00 in Brasília
const AGORA = new Date("2026-12-09T19:00:00Z");
const diasAntes = (n: number): string => new Date(AGORA.getTime() - n * 86_400_000).toUTCString();

const ok = <T>(valor: T): Lido<T> => ({ ok: true, valor });
const falhou = <T>(motivo = "não respondeu"): Lido<T> => ({ ok: false, motivo });

/** A manifest with one table per state the page groups by. */
function manifest(extra: Record<string, unknown> = {}): Manifest {
  const tabela = (lastModified: string | null, maxAge?: number | null) => ({
    path: "x.parquet",
    rows: 1,
    title: "uma linha é um produto",
    source: {
      name: "X.CSV",
      url: "https://dados.anvisa.gov.br/dados/X.CSV",
      last_modified: lastModified,
      loaded_at: "2026-12-08T00:00:00",
    },
    ...(maxAge === undefined ? {} : { max_age_days: maxAge }),
  });
  return parseManifest({
    schema_version: 1,
    build_id: "20261209T051252Z",
    built_at: "2026-12-09T05:12:52Z",
    falhas: null,
    tables: {
      alimentos: tabela(diasAntes(1), 7),
      cosmeticos: tabela(diasAntes(10), 7),
      cbpf_medicamentos: tabela(diasAntes(200), null),
      saneantes: tabela(diasAntes(2)),
      cmed: {
        ...tabela(null, 45),
        source: {
          name: "TA_PRECO_MEDICAMENTO.csv, TA_PRECO_MEDICAMENTO_GOV.csv",
          url: "https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv",
          last_modified: "Fri, 09 Oct 2026 15:43:03 GMT",
          files: [
            { name: "TA_PRECO_MEDICAMENTO.csv", last_modified: "Fri, 09 Oct 2026 15:43:03 GMT" },
            { name: "TA_PRECO_MEDICAMENTO_GOV.csv", last_modified: "Fri, 09 Oct 2026 15:43:26 GMT" },
          ],
          loaded_at: "2026-10-09T12:43:03",
        },
      },
      produtos: { ...tabela(null), fontes: ["alimentos", "saneantes"] },
    },
    ...extra,
  });
}

const feeds = parseFeedsMeta({
  ...(ler("meta.json") as object),
  date: "2026-12-09",
  finished: "2026-12-09T06:12:44-03:00",
  failed: [{ subfila: 1 }, { subfila: 2 }],
});
const ans = parseAnsMeta(ler("ans-meta.json"));
const portal: PortalBuild = { dados_date: "2026-12-08", cmed_stamp: "20261009", situacao_build: null };

const run = (over: Partial<Run> = {}): Run => ({
  name: "Publish site",
  path: ".github/workflows/pages.yml",
  status: "completed",
  conclusion: "success",
  created_at: "2026-12-09T13:27:23Z",
  run_started_at: "2026-12-09T13:27:23Z",
  html_url: "https://github.com/vasfvitor/anvisa-hub/actions/runs/1",
  ...over,
});
const issue = (
  number: number,
  created_at: string,
  title = "ANVISA parada: 1 arquivo sem atualizar além do limite",
): Issue => ({
  number,
  title,
  created_at,
  html_url: `https://github.com/vasfvitor/anvisa-api/issues/${String(number)}`,
});

/** Every repo green with no alarm, then `over` per repo. */
function github(over: Partial<Record<string, Partial<RepoGithub>>> = {}): RepoGithub[] {
  return Object.keys(WORKFLOWS).map((repo) => ({
    repo,
    runs: ok([run()]),
    issues: ok<Issue[]>([]),
    ...over[repo],
  }));
}

const fontes = (over: Partial<Fontes> = {}): Fontes => ({
  agora: AGORA,
  manifest: manifest(),
  feeds,
  ans: ok(ans),
  portal: ok(portal),
  contem: ok<ContemBuild>({ build_id: "20261209T051252Z" }),
  github: github(),
  ...over,
});

describe("situacao", () => {
  it("says when the page was generated, in Brasília, never as 'hoje' or 'agora'", () => {
    expect(geradaEm(AGORA)).toBe(
      "Situação em 09/12/2026 às 16:00 (horário de Brasília), quando esta página foi gerada.",
    );
  });

  it("lists the open alarms of every repo, the oldest first, with repo, number and opening day", () => {
    const s = situacao(
      fontes({
        github: github({
          "anvisa-api": { issues: ok([issue(4, "2026-12-02T07:00:52Z"), issue(3, "2026-11-26T03:20:11Z")]) },
          "anvisa-feeds": { issues: ok([issue(2, "2026-11-24T20:01:29Z", "Lista da CMED com 60 dias")]) },
        }),
      }),
    );
    expect(s.alarmes.abertos.map((a) => `${a.repo}#${String(a.numero)} ${a.abertoEm}`)).toEqual([
      "anvisa-feeds#2 24/11/2026",
      "anvisa-api#3 26/11/2026",
      "anvisa-api#4 02/12/2026",
    ]);
    expect(s.alarmes.abertos[0]?.titulo).toBe("Lista da CMED com 60 dias");
    expect(linhaDosAlarmes(s.alarmes, 6)).toBe("3 alarmes abertos quando esta página foi gerada");
    expect(linhaDosAlarmes(situacao(fontes()).alarmes, 6)).toBe("nenhum alarme aberto quando esta página foi gerada");
  });

  it("groups the tables by their limit: over, within, no limit, and a limit the manifest does not publish yet", () => {
    const t = cartaoTabelas(manifest(), AGORA);
    const grupos = Object.fromEntries(t.grupos.map((g) => [g.estado, g.tabelas.map((x) => x.nome)]));
    expect(grupos).toEqual({
      acima: ["cosmeticos", "cmed"],
      dentro: ["alimentos"],
      "sem-limite": ["cbpf_medicamentos"],
      "nao-publicado": ["saneantes"],
    });
    const cosmeticos = t.grupos[0]!.tabelas[0]!;
    expect(cosmeticos).toMatchObject({ dias: 10, limite: 7, arquivo: "29/11/2026", carga: "08/12/2026" });
    // the newest of the CMED files, as anvisa-api counts it: 9 Oct to 9 Dec
    expect(t.grupos[0]!.tabelas[1]).toMatchObject({ dias: 61, limite: 45, arquivo: "09/10/2026" });
    expect(t.grupos.find((g) => g.estado === "nao-publicado")?.nota).toMatch(/não traz o limite \(max_age_days\)/);
    expect(t.derivadas).toEqual([
      { nome: "produtos", titulo: "uma linha é um produto", fontes: ["alimentos", "saneantes"] },
    ]);
    expect(t.build).toBe("09/12/2026, 02:12");
  });

  it("names a table this build could not download, from the manifest's falhas", () => {
    const t = cartaoTabelas(manifest({ falhas: { alimentos: "HTTP 500" } }), AGORA);
    expect(t.grupos.flatMap((g) => g.tabelas).find((x) => x.nome === "alimentos")?.falha).toBe("HTTP 500");
  });

  it("says a missing max_age_days in words for the CMED list, without inventing a limit", () => {
    const semLimite = manifest();
    delete semLimite.tables.cmed!.max_age_days;
    const texto = cartaoFeeds(feeds, semLimite, AGORA).linhas.map((l) => l.texto);
    expect(texto).toContain(
      "O arquivo está há 61 dias sem mudar; o manifest do anvisa-api deste build ainda não publica o limite da tabela cmed (max_age_days).",
    );
    const comLimite = cartaoFeeds(feeds, manifest(), AGORA).linhas.at(-1)!;
    expect(comLimite).toEqual({
      texto: "O arquivo está há 61 dias sem mudar, acima do limite de 45 dias.",
      nivel: "alerta",
    });
  });

  it("gives the crawl, its failed subfilas and the CMED file's date and last check", () => {
    const c = cartaoFeeds(
      { ...feeds, cmed: { ...feeds.cmed!, verificado: "2026-12-09T06:20:00-03:00" } },
      manifest(),
      AGORA,
    );
    expect(c.linhas.map((l) => l.texto)).toEqual([
      "Coleta das filas de 09/12/2026, terminada em 09/12/2026, 06:12: menos de 36 horas antes desta página.",
      "2 subfilas falharam nessa coleta, de 319.",
      "Lista da CMED: arquivo da ANVISA com data de 09/10/2026, 12:43, baixado em 22/10/2026, 15:48.",
      "Arquivo conferido pela última vez em 09/12/2026, 06:20.",
      "O arquivo está há 61 dias sem mudar, acima do limite de 45 dias.",
    ]);
    const parada = cartaoFeeds({ ...feeds, finished: "2026-12-07T06:00:00-03:00" }, manifest(), AGORA).linhas[0]!;
    expect(parada.nivel).toBe("alerta");
    expect(parada.texto).toMatch(/^A coleta das filas está parada: a última terminou em 07\/12\/2026, 06:00\./);
  });

  it("names each failing ANS source with the first day it failed and the copy the site uses", () => {
    const c = cartaoAns(ok(ans), AGORA);
    const falhas = c.linhas.filter((l) => l.dado);
    expect(falhas).toEqual([
      {
        dado: "IGR (reclamações por operadora)",
        texto:
          "falha desde a coleta de 05/12/2026, a mais recente em 08/12/2026; o site usa a cópia de 01/12/2026. Erro registrado:",
        codigo: "HTTP 503",
        nivel: "alerta",
      },
      {
        dado: "penalidades",
        texto:
          "falha desde a coleta de 08/12/2026, a mais recente em 08/12/2026; nenhuma cópia desta fonte foi guardada. Erro registrado:",
        codigo: "erro 28 do curl",
        nivel: "alerta",
      },
    ]);
    expect(c.linhas[1]).toEqual({
      texto:
        "Cadastro de operadoras (CADOP): arquivo da ANS com data de 08/12/2026, 07:00 (Last-Modified), 1 dia sem mudar, dentro do limite de 7 dias.",
      nivel: "ok",
    });
    // `desde` absent in older files: the failed day
    const antigo: AnsMeta = { ...ans, falhas: [{ dia: "2026-12-08", fonte: "x", motivo: "HTTP 404" }] };
    expect(cartaoAns(ok(antigo), AGORA).linhas.at(-1)?.texto).toMatch(/^falha desde a coleta de 08\/12\/2026/);
    expect(cartaoAns(ok({ ...ans, falhas: [] }), AGORA).linhas.at(-1)?.texto).toBe(
      "Nenhuma fonte falhou na coleta de 08/12/2026.",
    );
  });

  it("compares what the portal carries with what ans-feeds published, against the 2-day limit", () => {
    const atrasado = cartaoPortal(ok({ ...portal, dados_date: "2026-12-04" }), ok(ans), feeds);
    expect(atrasado.linhas[0]).toEqual({
      texto:
        "O portal está com os dados da ANS de 04/12/2026; o ans-feeds publicou os de 08/12/2026: 4 dias de atraso, acima do limite de 2 dias.",
      nivel: "alerta",
    });
    expect(cartaoPortal(ok({ ...portal, dados_date: "2026-12-06" }), ok(ans), feeds).linhas[0]?.nivel).toBe("ok");
    const emDia = cartaoPortal(ok(portal), ok(ans), feeds);
    expect(emDia.linhas.map((l) => l.texto)).toEqual([
      "O portal está com os dados da ANS de 08/12/2026, os mesmos que o ans-feeds publicou.",
      "O portal está com a lista da CMED do arquivo de 09/10/2026, a mesma do anvisa-feeds.",
    ]);
  });

  it("keeps every card when GitHub and the other sites cannot be read, and says so in each", () => {
    const naoLido = { runs: falhou<Run[]>(), issues: falhou<Issue[]>() };
    const s = situacao(
      fontes({
        feeds: null,
        ans: falhou(),
        portal: falhou("respondeu HTTP 404"),
        contem: falhou(),
        github: github(Object.fromEntries(Object.keys(WORKFLOWS).map((r) => [r, naoLido]))),
      }),
    );
    expect(linhaDosAlarmes(s.alarmes, 6)).toBe("não foi possível ler os alarmes nesta publicação");
    expect(alarmesNaoLidos(s.alarmes)).toEqual([
      "Não foi possível ler os alarmes do anvisa-api, anvisa-feeds, ans-feeds, portal-saude, anvisa-hub e anvisa-dash nesta publicação: não respondeu.",
    ]);
    expect(s.workflows).toHaveLength(6);
    expect(s.workflows[0]?.falha).toBe(
      "Não foi possível ler os workflows do anvisa-api nesta publicação: não respondeu.",
    );
    expect(s.cartoes.map((c) => c.linhas[0]?.texto)).toEqual([
      "Não foi possível ler o meta.json do anvisa-feeds nesta publicação.",
      "Não foi possível ler o meta.json do ans-feeds nesta publicação: não respondeu.",
      "Não foi possível ler o build.json do portal nesta publicação: respondeu HTTP 404.",
      "Não foi possível ler o build.json do contém nesta publicação: não respondeu.",
    ]);
    // the tables come from the manifest, which the build requires
    expect(s.tabelas.grupos.length).toBeGreaterThan(0);
  });

  it("gives each workflow its last finished run, and a newer run still going apart from it", () => {
    const s = situacao(
      fontes({
        github: github({
          "anvisa-dash": {
            runs: ok([
              run({
                name: "Testes ao vivo",
                path: ".github/workflows/live.yml",
                status: "in_progress",
                conclusion: null,
              }),
              run({ name: "Testes ao vivo", path: ".github/workflows/live.yml", conclusion: "startup_failure" }),
              run({ name: "Publicar site", conclusion: "cancelled" }),
              run({ name: "dependabot", path: "dynamic/dependabot/dependabot-updates" }),
            ]),
          },
        }),
      }),
    );
    const dash = s.workflows.find((w) => w.repo === "anvisa-dash")!;
    expect(dash.linhas.map((l) => [l.arquivo, l.resultado, l.nivel])).toEqual([
      ["pages.yml", "cancelado", "neutro"],
      ["live.yml", "falha ao iniciar", "alerta"],
      ["keepalive.yml", "nenhum run terminado entre os 100 mais recentes do repositório", "neutro"],
      ["dynamic/dependabot/dependabot-updates", "sucesso", "ok"],
    ]);
    expect(dash.linhas[1]?.andamento).toBe("um run em andamento desde 09/12/2026, 10:27");
    expect(dash.linhas[3]?.rotulo).toBe("dependabot");
  });

  it("fingerprints each part apart: a new alarm, a conclusion or a date changes its part, a new green run none", () => {
    const base = situacaoPartes(situacao(fontes()));
    const repos = ["ans-feeds", "anvisa-api", "anvisa-dash", "anvisa-feeds", "anvisa-hub", "portal-saude"];
    expect(Object.keys(base)).toEqual(
      [
        ...repos.flatMap((r) => [`alarmes.${r}`, `workflows.${r}`]),
        "tabelas",
        "feeds",
        "ans",
        "portal",
        "contem",
      ].sort(),
    );
    expect(Object.values(base).every((v) => v !== null && /^[0-9a-f]{10}$/.test(v))).toBe(true);
    const partes = (over: Partial<Fontes>) => situacaoPartes(situacao(fontes(over)));
    const mudaram = (over: Partial<Fontes>) => {
      const p = partes(over);
      return Object.keys(p).filter((k) => p[k] !== base[k]);
    };
    const outroVerde = github({
      "anvisa-api": { runs: ok([run({ html_url: "https://x/2", created_at: "2026-12-09T15:00:00Z" })]) },
    });
    expect(mudaram({ github: outroVerde })).toEqual([]);
    expect(
      mudaram({
        github: github({
          "anvisa-api": { runs: ok([run({ path: ".github/workflows/dados.yml", conclusion: "failure" })]) },
        }),
      }),
    ).toEqual(["workflows.anvisa-api"]);
    // a configured workflow with no run left in the window, or one not configured, changes nothing while green
    expect(mudaram({ github: github({ "anvisa-api": { runs: ok([]) } }) })).toEqual([]);
    const naoConfigurado = github({
      "anvisa-api": { runs: ok([run({}), run({ path: ".github/workflows/codeql.yml", conclusion: "failure" })]) },
    });
    expect(mudaram({ github: naoConfigurado })).toEqual([]);
    // the hub's own publishing and keepalive are on the page, not in the fingerprint
    const hubVermelho = github({
      "anvisa-hub": {
        runs: ok([
          run({ conclusion: "failure" }),
          run({ path: ".github/workflows/keepalive.yml", conclusion: "failure" }),
        ]),
      },
    });
    expect(mudaram({ github: hubVermelho })).toEqual([]);
    expect(mudaram({ github: github({ "ans-feeds": { issues: ok([issue(9, "2026-12-09T10:00:00Z")]) } }) })).toEqual([
      "alarmes.ans-feeds",
    ]);
    expect(mudaram({ ans: ok({ ...ans, date: "2026-12-09" }) })).toEqual(["ans"]);
    expect(mudaram({ agora: new Date(AGORA.getTime() + 3_600_000) })).toEqual([]);
  });

  it("gives null for the parts of a source this build could not read", () => {
    const semGithub = github({ "anvisa-dash": { runs: falhou<Run[]>(), issues: falhou<Issue[]>() } });
    const p = situacaoPartes(situacao(fontes({ github: semGithub, feeds: null, contem: falhou() })));
    expect(p).toMatchObject({ "alarmes.anvisa-dash": null, "workflows.anvisa-dash": null, feeds: null, contem: null });
    // the other repos keep their parts: one failed read does not hide a change elsewhere
    expect(p["workflows.anvisa-api"]).not.toBeNull();
    expect(p["alarmes.anvisa-api"]).not.toBeNull();
    expect(p.tabelas).not.toBeNull();
    expect(p.ans).not.toBeNull();
  });
});

describe("status page readers", () => {
  it("reads the ans-feeds contract version like the anvisa-feeds one: absent or 1", () => {
    expect(parseAnsMeta({ ...(ler("ans-meta.json") as object), schema_version: undefined }).date).toBe("2026-12-08");
    expect(() => parseAnsMeta({ ...(ler("ans-meta.json") as object), schema_version: 2 })).toThrow(/schema_version 2/);
    expect(() => parseAnsMeta({ date: "08/12/2026" })).toThrow(/no date/);
    expect(parseAnsMeta({ date: "2026-12-08" }).falhas).toBeUndefined();
  });

  it("turns an unreachable or broken source into a reason, never an exception", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
    expect(await fetchAnsMeta("https://x.test/meta.json")).toEqual({ ok: false, motivo: "respondeu HTTP 404" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 200 })));
    expect(await fetchContemBuild("https://x.test/build.json")).toEqual({ ok: false, motivo: "a resposta não é JSON" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ schema_version: 2, date: "2026-12-08" })));
    expect(await fetchAnsMeta("https://x.test/meta.json")).toEqual({ ok: false, motivo: "ans meta: schema_version 2" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const g = await fetchRepoGithub("https://api.x.test", "o", "r");
    expect(g).toEqual({ repo: "r", runs: falhou(), issues: falhou() });
  });

  it("leaves pull requests out of the alarm issues", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          Response.json([issue(1, "2026-12-01T00:00:00Z"), { ...issue(2, "2026-12-01T00:00:00Z"), pull_request: {} }]),
        ),
      ),
    );
    const g = await fetchRepoGithub("https://api.x.test", "o", "r");
    expect(g.issues.ok && g.issues.valor.map((i) => i.number)).toEqual([1]);
  });
});

// scripts/github-data.sh reads the API with curl in its own step, with the token, and writes the file the build
// reads (GITHUB_DATA). Run here with a fake curl: FAKE_MODE "down" answers nothing, "refuse" refuses the token.
const SCRIPT = join(import.meta.dirname, "..", "scripts", "github-data.sh");
const FAKE_CURL = `#!/usr/bin/env bash
out=""; auth=""; prev=""
for a in "$@"; do
  [ "$prev" = "-o" ] && out="$a"
  case "$a" in "Authorization: Bearer "*) auth=token ;; esac
  prev="$a"
done
url="\${*: -1}"
echo "$url \${auth:-anon}" >> "$FAKE_DIR/calls"
if [ "$FAKE_MODE" = down ]; then printf 000; exit 7; fi
if [ -n "$auth" ] && [ "$FAKE_MODE" = refuse ]; then : > "$out"; printf 403; exit 22; fi
case "$url" in
  */actions/runs*) printf '%s' "$FAKE_RUNS" > "$out" ;;
  */issues*) printf '%s' "$FAKE_ISSUES" > "$out" ;;
esac
printf 200
`;

function coletar(mode: string, token?: string): { status: number | null; arquivo: string; chamadas: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "github-data-"));
  writeFileSync(join(dir, "curl"), FAKE_CURL);
  chmodSync(join(dir, "curl"), 0o755);
  writeFileSync(join(dir, "calls"), "");
  const arquivo = join(dir, "github.json");
  const env: Record<string, string> = {
    PATH: `${dir}:${process.env.PATH ?? ""}`,
    FAKE_DIR: dir,
    FAKE_MODE: mode,
    FAKE_RUNS: JSON.stringify({ total_count: 1, workflow_runs: [{ ...run(), id: 1, head_sha: "x" }] }),
    FAKE_ISSUES: JSON.stringify([
      { ...issue(3, "2026-11-26T03:20:11Z"), body: "x" },
      { ...issue(5, "2026-11-26T03:20:11Z"), pull_request: { url: "x" } },
    ]),
    GITHUB_API_URL: "https://api.x.test",
    TMPDIR: process.env.TMPDIR ?? tmpdir(),
  };
  if (token) env.GITHUB_TOKEN = token;
  const r = spawnSync("bash", [SCRIPT, arquivo], { encoding: "utf8", env });
  return { status: r.status, arquivo, chamadas: readFileSync(join(dir, "calls"), "utf8").trim().split("\n") };
}

describe("GitHub data file", () => {
  const repos = Object.keys(WORKFLOWS);

  it("lists the same repos as WORKFLOWS in config.ts", () => {
    expect(readFileSync(SCRIPT, "utf8")).toMatch(new RegExp(`^REPOS="${repos.join(" ")}"$`, "m"));
  });

  it("writes the runs and the alarm issues of every repo, which the build reads as the API's", () => {
    const c = coletar("ok", "segredo");
    expect(c.status).toBe(0);
    expect(c.chamadas).toHaveLength(12);
    expect(c.chamadas[0]).toBe("https://api.x.test/repos/vasfvitor/anvisa-api/actions/runs?per_page=100 token");
    const lido = lerDadosGithub(c.arquivo, repos);
    expect(lido.map((r) => r.repo)).toEqual(repos);
    expect(lido[0]?.runs).toEqual(ok([run()]));
    // pull requests left out, only the fields the page uses kept
    expect(lido[0]?.issues).toEqual(ok([issue(3, "2026-11-26T03:20:11Z")]));
  });

  it("asks again without the token when the API refuses it", () => {
    const c = coletar("refuse", "segredo");
    expect(c.chamadas.slice(0, 2)).toEqual([
      "https://api.x.test/repos/vasfvitor/anvisa-api/actions/runs?per_page=100 token",
      "https://api.x.test/repos/vasfvitor/anvisa-api/actions/runs?per_page=100 anon",
    ]);
    expect(lerDadosGithub(c.arquivo, repos)[0]?.runs.ok).toBe(true);
  });

  it("never fails the step: an API that does not answer is written as unreadable", () => {
    const c = coletar("down");
    expect(c.status).toBe(0);
    expect(c.chamadas[0]?.endsWith(" anon")).toBe(true);
    const lido = lerDadosGithub(c.arquivo, repos);
    expect(lido.every((r) => !r.runs.ok && !r.issues.ok)).toBe(true);
    expect(lido[0]?.runs).toEqual(falhou());
  });

  it("makes every repo unreadable when the file is missing, broken or lacks a repo", () => {
    const dir = mkdtempSync(join(tmpdir(), "github-data-"));
    const motivo = "o arquivo com os dados do GitHub não pôde ser lido";
    expect(lerDadosGithub(join(dir, "nada.json"), ["r"])).toEqual([
      { repo: "r", runs: falhou(motivo), issues: falhou(motivo) },
    ]);
    writeFileSync(join(dir, "quebrado.json"), "{");
    expect(lerDadosGithub(join(dir, "quebrado.json"), ["r"])[0]?.runs).toEqual(falhou(motivo));
    writeFileSync(
      join(dir, "parcial.json"),
      JSON.stringify({ repos: { r: { runs: { ok: false, motivo: "respondeu HTTP 500" } } } }),
    );
    expect(lerDadosGithub(join(dir, "parcial.json"), ["r", "s"])).toEqual([
      {
        repo: "r",
        runs: falhou("respondeu HTTP 500"),
        issues: falhou("o arquivo com os dados do GitHub não traz este repositório"),
      },
      {
        repo: "s",
        runs: falhou("o arquivo com os dados do GitHub não traz este repositório"),
        issues: falhou("o arquivo com os dados do GitHub não traz este repositório"),
      },
    ]);
  });
});
