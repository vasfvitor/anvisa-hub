// The GitHub API, read by the status page: the recent workflow runs and the open `alerta` issues of each health repo
// (two GETs per repo, all public). In CI the token never reaches node: scripts/github-data.sh reads the API with curl in
// a step of its own and the build reads its file (GITHUB_DATA); locally the build asks the API itself, without a token.
// Optional: a repo that cannot be read makes its rows say so.
import { readFileSync } from "node:fs";
import { fetchJson, motivoDaFalha, type Lido } from "./fetch-json";

export interface Run {
  /** the workflow's name, as GitHub shows it */
  name: string;
  /** .github/workflows/<file> */
  path: string;
  /** queued, in_progress, completed, … */
  status: string;
  /** success, failure, cancelled, skipped, timed_out, startup_failure, …; null until completed */
  conclusion: string | null;
  created_at: string;
  run_started_at?: string;
  html_url: string;
}

export interface Issue {
  number: number;
  title: string;
  created_at: string;
  html_url: string;
}

export interface RepoGithub {
  repo: string;
  /** newest first, as the API lists them */
  runs: Lido<Run[]>;
  issues: Lido<Issue[]>;
}

/** Runs per request: enough to reach a monthly workflow (keepalive) behind a month of daily ones. */
export const RUNS_POR_PAGINA = 100;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isStr = (v: unknown): v is string => typeof v === "string";

export function parseRuns(raw: unknown): Run[] {
  if (!isObj(raw) || !Array.isArray(raw.workflow_runs)) throw new Error("github runs: no workflow_runs");
  return raw.workflow_runs.filter(
    (r: unknown): r is Run =>
      isObj(r) &&
      isStr(r.name) &&
      isStr(r.path) &&
      isStr(r.status) &&
      (r.conclusion === null || isStr(r.conclusion)) &&
      isStr(r.created_at) &&
      isStr(r.html_url),
  );
}

/** The open issues, without pull requests (the issues endpoint lists both). */
export function parseIssues(raw: unknown): Issue[] {
  if (!Array.isArray(raw)) throw new Error("github issues: not a list");
  return raw.filter(
    (i: unknown): i is Issue =>
      isObj(i) &&
      i.pull_request == null &&
      typeof i.number === "number" &&
      isStr(i.title) &&
      isStr(i.created_at) &&
      isStr(i.html_url),
  );
}

async function lerApi<T>(url: string, parse: (raw: unknown) => T): Promise<Lido<T>> {
  let raw: unknown;
  try {
    raw = await fetchJson(url, {
      bust: false,
      timeout: 30_000,
      headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    });
  } catch (e) {
    return { ok: false, motivo: motivoDaFalha(e) };
  }
  return lerParte({ ok: true, json: raw }, parse);
}

/** One request as written to the file of scripts/github-data.sh: {ok, json} or {ok: false, motivo}. */
function lerParte<T>(parte: unknown, parse: (raw: unknown) => T): Lido<T> {
  if (!isObj(parte)) return { ok: false, motivo: "o arquivo com os dados do GitHub não traz este repositório" };
  if (parte.ok !== true)
    return {
      ok: false,
      motivo: isStr(parte.motivo) ? parte.motivo : "o arquivo com os dados do GitHub não diz o motivo",
    };
  try {
    return { ok: true, valor: parse(parte.json) };
  } catch (e) {
    return { ok: false, motivo: e instanceof Error ? e.message : String(e) };
  }
}

/** Local dev: the API itself, anonymously (60 requests per hour per address; a build makes 12). */
export async function fetchRepoGithub(api: string, owner: string, repo: string): Promise<RepoGithub> {
  const base = `${api.replace(/\/$/, "")}/repos/${owner}/${repo}`;
  const [runs, issues] = await Promise.all([
    lerApi(`${base}/actions/runs?per_page=${String(RUNS_POR_PAGINA)}`, parseRuns),
    lerApi(`${base}/issues?labels=alerta&state=open&per_page=100`, parseIssues),
  ]);
  return { repo, runs, issues };
}

/**
 * CI: the file scripts/github-data.sh wrote (GITHUB_DATA), read with the token in a step of its own. A file that is
 * missing or not JSON makes every repo unreadable, said on the page; it never fails the build.
 */
export function lerDadosGithub(path: string, repos: string[]): RepoGithub[] {
  let dados: unknown;
  try {
    dados = JSON.parse(readFileSync(path, "utf-8"));
  } catch {
    const motivo = "o arquivo com os dados do GitHub não pôde ser lido";
    return repos.map((repo) => ({ repo, runs: { ok: false, motivo }, issues: { ok: false, motivo } }));
  }
  const porRepo = isObj(dados) && isObj(dados.repos) ? dados.repos : {};
  return repos.map((repo) => {
    const r = porRepo[repo];
    return {
      repo,
      runs: lerParte(isObj(r) ? r.runs : undefined, parseRuns),
      issues: lerParte(isObj(r) ? r.issues : undefined, parseIssues),
    };
  });
}
