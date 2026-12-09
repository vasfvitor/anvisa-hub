// The status page (/situacao/) as data: pure functions from what the build read (the anvisa-api manifest, the
// anvisa-feeds and ans-feeds meta.json, the portal's and contém's build.json, the GitHub runs and alarm issues) and
// the build's clock to cards, rows and sentences. Every limit applied here is in LIMITES (config.ts) or read from the
// data, and the page explains each one. `situacaoForBuild` does the reading, once per build.
import { createHash } from "node:crypto";
import { fetchAnsMeta, type AnsMeta } from "./ans";
import {
  ANS_META_URL,
  CONTEM_BUILD_URL,
  FEEDS_META_URL,
  GITHUB_API_URL,
  GITHUB_OWNER,
  LIMITES,
  MANIFEST_URL,
  PORTAL_BUILD_URL,
  WORKFLOWS,
  type RepoSaude,
} from "./config";
import { fetchContemBuild, fetchPortalBuild, type ContemBuild, type PortalBuild } from "./consumidores";
import type { Lido } from "./fetch-json";
import { PARADA_HORAS, agoraDoBuild, coletaParada, feedsMetaForBuild, stampToDate, type FeedsMeta } from "./feeds";
import { fmtDate, fmtDateTime, fmtInt, fmtTime } from "./format";
import { RUNS_POR_PAGINA, fetchRepoGithub, lerDadosGithub, type RepoGithub, type Run } from "./github";
import { manifestForBuild, type Manifest, type Table } from "./manifest";

export interface Fontes {
  agora: Date;
  manifest: Manifest;
  /** null: not read in this build (fetchFeedsMeta) */
  feeds: FeedsMeta | null;
  ans: Lido<AnsMeta>;
  portal: Lido<PortalBuild>;
  contem: Lido<ContemBuild>;
  /** one per repo of WORKFLOWS, in its order */
  github: RepoGithub[];
}

/** How a row reads: within its limit or green; past its limit, failed or red; a fact with no verdict. */
export type Nivel = "ok" | "alerta" | "neutro";

/** One sentence of a card. `dado` is the publisher's own name, shown first and marked data-dado on the page. */
export interface Linha {
  texto: string;
  nivel: Nivel;
  dado?: string;
  /** a code as the producer recorded it (an HTTP status, a curl error), shown as is and marked data-dado */
  codigo?: string;
}

export interface Cartao {
  id: "feeds" | "ans" | "portal" | "contem";
  titulo: string;
  /** the files the card reads, linked on the page */
  fontes: { texto: string; href: string }[];
  linhas: Linha[];
}

export interface Alarme {
  repo: string;
  numero: number;
  titulo: string;
  /** DD/MM/AAAA */
  abertoEm: string;
  url: string;
}

export type EstadoTabela = "acima" | "sem-data" | "dentro" | "sem-limite" | "nao-publicado";

export interface TabelaSituacao {
  nome: string;
  titulo: string | null;
  /** DD/MM/AAAA of the newest Last-Modified of the table's files; null when the manifest records none */
  arquivo: string | null;
  /** DD/MM/AAAA of `loaded_at` (ANVISA's load date in its file), as written; null when absent */
  carga: string | null;
  /** whole days since `arquivo`, as anvisa-api counts them */
  dias: number | null;
  /** the manifest's max_age_days: a number, null for no limit, undefined when not published yet */
  limite: number | null | undefined;
  estado: EstadoTabela;
  /** the manifest's `falhas` entry: this build could not download the file and kept the previous table */
  falha: string | null;
}

export interface GrupoTabelas {
  estado: EstadoTabela;
  titulo: string;
  nota: string;
  tabelas: TabelaSituacao[];
}

export interface CartaoTabelas {
  /** built_at, DD/MM/AAAA, HH:MM */
  build: string;
  buildId: string;
  grupos: GrupoTabelas[];
  derivadas: { nome: string; titulo: string | null; fontes: string[] }[];
}

export interface LinhaWorkflow {
  arquivo: string;
  rotulo: string;
  /** the workflow's name as GitHub shows it (the RUNBOOK's name); null when no run was found */
  nome: string | null;
  /** the last completed run's conclusion as GitHub gives it, null when there is none */
  conclusao: string | null;
  resultado: string;
  nivel: Nivel;
  /** start of that run, DD/MM/AAAA, HH:MM */
  data: string | null;
  url: string | null;
  /** a newer run not finished yet, said in words; it is not the result */
  andamento: string | null;
}

export interface RepoWorkflows {
  repo: string;
  actions: string;
  /** null when read; the sentence of the failure otherwise */
  falha: string | null;
  linhas: LinhaWorkflow[];
}

export interface Situacao {
  /** ISO, the build's clock */
  agora: string;
  geradaEm: string;
  alarmes: { abertos: Alarme[]; naoLidos: { repo: string; motivo: string }[] };
  tabelas: CartaoTabelas;
  cartoes: Cartao[];
  workflows: RepoWorkflows[];
  /** what a new deploy must follow, per source (situacaoPartes): no run ids, no dates of green runs, no day counts */
  chave: Record<ParteSituacao, unknown>;
}

const DIA_MS = 86_400_000;
const plural = (n: number, um: string, varios: string): string => `${fmtInt(n)} ${n === 1 ? um : varios}`;
const dias = (n: number): string => plural(n, "dia", "dias");
const diasEntre = (antes: number, depois: number): number => Math.floor((depois - antes) / DIA_MS);
/** anvisa-api build ids are UTC timestamps, 20261209T051252Z */
export function fmtBuildId(id: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(id);
  return m ? fmtDateTime(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) : id;
}
const limiteFrase = (n: number, limite: number): string =>
  `${n > limite ? "acima" : "dentro"} do limite de ${dias(limite)}`;

export function geradaEm(agora: Date): string {
  const iso = agora.toISOString();
  return `Situação em ${fmtDate(iso)} às ${fmtTime(iso)} (horário de Brasília), quando esta página foi gerada.`;
}

// ---- alarms

export function alarmes(github: RepoGithub[]): Situacao["alarmes"] {
  const abertos: (Alarme & { criado: string })[] = [];
  const naoLidos: { repo: string; motivo: string }[] = [];
  for (const r of github) {
    if (!r.issues.ok) {
      naoLidos.push({ repo: r.repo, motivo: r.issues.motivo });
      continue;
    }
    for (const i of r.issues.valor)
      abertos.push({
        repo: r.repo,
        numero: i.number,
        titulo: i.title,
        abertoEm: fmtDate(i.created_at),
        url: i.html_url,
        criado: i.created_at,
      });
  }
  // the oldest first: it has waited longest
  abertos.sort((a, b) => (a.criado < b.criado ? -1 : a.criado > b.criado ? 1 : 0));
  return {
    abertos: abertos.map((a) => ({
      repo: a.repo,
      numero: a.numero,
      titulo: a.titulo,
      abertoEm: a.abertoEm,
      url: a.url,
    })),
    naoLidos,
  };
}

const juntar = (xs: string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)!}` : (xs[0] ?? "");

/** The repos whose alarms could not be read, one sentence per reason. */
export function alarmesNaoLidos(a: Situacao["alarmes"]): string[] {
  const porMotivo = new Map<string, string[]>();
  for (const x of a.naoLidos) porMotivo.set(x.motivo, [...(porMotivo.get(x.motivo) ?? []), x.repo]);
  return [...porMotivo].map(
    ([motivo, repos]) => `Não foi possível ler os alarmes do ${juntar(repos)} nesta publicação: ${motivo}.`,
  );
}

/** The home's line about the alarms, without the link text. */
export function linhaDosAlarmes(a: Situacao["alarmes"], repos: number): string {
  if (a.naoLidos.length === repos) return "não foi possível ler os alarmes nesta publicação";
  const n = a.abertos.length;
  const quantos = n === 0 ? "nenhum alarme aberto" : plural(n, "alarme aberto", "alarmes abertos");
  const faltou = a.naoLidos.length ? ` (não foi possível ler os do ${juntar(a.naoLidos.map((x) => x.repo))})` : "";
  return `${quantos} quando esta página foi gerada${faltou}`;
}

// ---- anvisa-api tables

/** The newest Last-Modified of a table's files, as anvisa-api's own age check takes it (both CMED files count). */
function ultimaModificacao(t: Table): number | null {
  const datas = [t.source.last_modified, ...(t.source.files ?? []).map((f) => f.last_modified)]
    .filter((d): d is string => typeof d === "string" && d.length > 0)
    .map((d) => Date.parse(d))
    .filter((d) => !Number.isNaN(d));
  return datas.length ? Math.max(...datas) : null;
}

const GRUPOS: { estado: EstadoTabela; titulo: string; nota: string }[] = [
  {
    estado: "acima",
    titulo: "Acima do limite",
    nota: "O arquivo da ANVISA está há mais dias sem mudar do que o limite da tabela.",
  },
  {
    estado: "sem-data",
    titulo: "Sem data do arquivo",
    nota: "O manifest não registra o Last-Modified do arquivo, então a idade não foi medida.",
  },
  { estado: "dentro", titulo: "Dentro do limite", nota: "O arquivo da ANVISA mudou dentro do limite da tabela." },
  {
    estado: "sem-limite",
    titulo: "Sem limite",
    nota: "O manifest dá limite nulo: o anvisa-api não cobra a idade deste arquivo.",
  },
  {
    estado: "nao-publicado",
    titulo: "Limite ainda não publicado",
    nota: "O manifest deste build não traz o limite (max_age_days) destas tabelas; sem ele, esta página não diz se o arquivo passou do limite.",
  },
];

export function cartaoTabelas(m: Manifest, agora: Date): CartaoTabelas {
  const tabelas: TabelaSituacao[] = [];
  const derivadas: CartaoTabelas["derivadas"] = [];
  for (const [nome, t] of Object.entries(m.tables)) {
    if (Array.isArray(t.fontes)) {
      derivadas.push({ nome, titulo: t.title ?? null, fontes: t.fontes.filter((f) => typeof f === "string") });
      continue;
    }
    const ultima = ultimaModificacao(t);
    const n = ultima === null ? null : diasEntre(ultima, agora.getTime());
    const limite =
      "max_age_days" in t && (t.max_age_days === null || typeof t.max_age_days === "number")
        ? t.max_age_days
        : undefined;
    const estado: EstadoTabela =
      limite === undefined
        ? "nao-publicado"
        : limite === null
          ? "sem-limite"
          : n === null
            ? "sem-data"
            : n > limite
              ? "acima"
              : "dentro";
    tabelas.push({
      nome,
      titulo: t.title ?? null,
      arquivo: ultima === null ? null : fmtDate(new Date(ultima).toISOString()),
      carga: t.source.loaded_at ? fmtDate(t.source.loaded_at) : null,
      dias: n,
      limite,
      estado,
      falha: m.falhas?.[nome] ?? null,
    });
  }
  return {
    build: fmtDateTime(m.built_at),
    buildId: m.build_id,
    grupos: GRUPOS.map((g) => ({ ...g, tabelas: tabelas.filter((t) => t.estado === g.estado) })).filter(
      (g) => g.tabelas.length > 0,
    ),
    derivadas,
  };
}

// ---- anvisa-feeds

/** The CMED list's limit: the cmed table's max_age_days in the manifest (the same 45 days as anvisa-feeds' alarm). */
function limiteCmed(m: Manifest): number | null | undefined {
  const t = m.tables.cmed;
  if (!t || !("max_age_days" in t)) return undefined;
  return typeof t.max_age_days === "number" ? t.max_age_days : t.max_age_days === null ? null : undefined;
}

export function cartaoFeeds(feeds: FeedsMeta | null, m: Manifest, agora: Date): Cartao {
  const cartao: Cartao = {
    id: "feeds",
    titulo: "anvisa.feeds: filas de análise e lista da CMED",
    fontes: [{ texto: "meta.json do anvisa-feeds", href: FEEDS_META_URL }],
    linhas: [],
  };
  if (!feeds) {
    cartao.linhas.push({
      texto: "Não foi possível ler o meta.json do anvisa-feeds nesta publicação.",
      nivel: "alerta",
    });
    return cartao;
  }
  const parada = coletaParada(feeds, agora);
  cartao.linhas.push(
    parada
      ? { texto: `${parada} São mais de ${String(PARADA_HORAS)} horas antes desta página.`, nivel: "alerta" }
      : {
          texto: `Coleta das filas de ${fmtDate(feeds.date)}, terminada em ${fmtDateTime(feeds.finished)}: menos de ${String(PARADA_HORAS)} horas antes desta página.`,
          nivel: "ok",
        },
  );
  const falharam = Array.isArray(feeds.failed) ? feeds.failed.length : feeds.subfilas_total - feeds.subfilas_crawled;
  cartao.linhas.push(
    falharam > 0
      ? {
          texto: `${plural(falharam, "subfila falhou", "subfilas falharam")} nessa coleta, de ${fmtInt(feeds.subfilas_total)}.`,
          nivel: "neutro",
        }
      : { texto: `Nenhuma das ${fmtInt(feeds.subfilas_total)} subfilas falhou nessa coleta.`, nivel: "ok" },
  );
  const c = feeds.cmed;
  if (!c) {
    cartao.linhas.push({ texto: "O meta.json não traz a lista da CMED.", nivel: "neutro" });
    return cartao;
  }
  // publicado_em is the files' Last-Modified in Brasília, "dd/mm/yyyy HH:MM:SS"; the stamp is its day
  const arquivo = /^(\d{2}\/\d{2}\/\d{4}) (\d{2}:\d{2})/.exec(c.publicado_em);
  const data = arquivo ? `${arquivo[1]!}, ${arquivo[2]!}` : fmtDate(stampToDate(c.stamp));
  cartao.linhas.push({
    texto: `Lista da CMED: arquivo da ANVISA com data de ${data}, baixado em ${fmtDateTime(c.fetched)}.`,
    nivel: "neutro",
  });
  cartao.linhas.push(
    typeof c.verificado === "string" && !Number.isNaN(Date.parse(c.verificado))
      ? { texto: `Arquivo conferido pela última vez em ${fmtDateTime(c.verificado)}.`, nivel: "neutro" }
      : {
          texto: "O meta.json ainda não traz a hora da última conferência do arquivo (verificado).",
          nivel: "neutro",
        },
  );
  const n = diasEntre(Date.parse(`${stampToDate(c.stamp)}T00:00:00Z`), agora.getTime());
  const limite = limiteCmed(m);
  cartao.linhas.push(
    typeof limite === "number"
      ? {
          texto: `O arquivo está há ${dias(n)} sem mudar, ${limiteFrase(n, limite)}.`,
          nivel: n > limite ? "alerta" : "ok",
        }
      : {
          texto:
            limite === null
              ? `O arquivo está há ${dias(n)} sem mudar; o manifest do anvisa-api não dá limite para a tabela cmed.`
              : `O arquivo está há ${dias(n)} sem mudar; o manifest do anvisa-api deste build ainda não publica o limite da tabela cmed (max_age_days).`,
          nivel: "neutro",
        },
  );
  return cartao;
}

// ---- ans-feeds

export function cartaoAns(ans: Lido<AnsMeta>, agora: Date): Cartao {
  const cartao: Cartao = {
    id: "ans",
    titulo: "Dados da ANS (ans-feeds)",
    fontes: [{ texto: "meta.json do ans-feeds", href: ANS_META_URL }],
    linhas: [],
  };
  if (!ans.ok) {
    cartao.linhas.push({
      texto: `Não foi possível ler o meta.json do ans-feeds nesta publicação: ${ans.motivo}.`,
      nivel: "alerta",
    });
    return cartao;
  }
  const a = ans.valor;
  cartao.linhas.push({ texto: `Dados da ANS da coleta de ${fmtDate(a.date)}.`, nivel: "neutro" });
  if (a.cadop_last_modified) {
    const n = diasEntre(Date.parse(a.cadop_last_modified), agora.getTime());
    const limite = LIMITES.cadop.dias;
    cartao.linhas.push({
      texto: `Cadastro de operadoras (CADOP): arquivo da ANS com data de ${fmtDateTime(a.cadop_last_modified)} (Last-Modified), ${dias(n)} sem mudar, ${limiteFrase(n, limite)}.`,
      nivel: n > limite ? "alerta" : "ok",
    });
  } else {
    cartao.linhas.push({
      texto: "O meta.json não traz a data do cadastro de operadoras (CADOP), então a idade dele não foi medida.",
      nivel: "alerta",
    });
  }
  if (a.falhas === undefined) {
    cartao.linhas.push({ texto: "O meta.json não traz a lista de fontes que falharam.", nivel: "neutro" });
  } else if (a.falhas.length === 0) {
    cartao.linhas.push({ texto: `Nenhuma fonte falhou na coleta de ${fmtDate(a.date)}.`, nivel: "ok" });
  } else {
    for (const f of a.falhas) {
      const copia = f.ultima_copia
        ? `o site usa a cópia de ${fmtDate(f.ultima_copia)}`
        : "nenhuma cópia desta fonte foi guardada";
      cartao.linhas.push({
        dado: f.fonte,
        texto: `falha desde a coleta de ${fmtDate(f.desde ?? f.dia)}, a mais recente em ${fmtDate(f.dia)}; ${copia}. Erro registrado:`,
        codigo: f.motivo,
        nivel: "alerta",
      });
    }
  }
  return cartao;
}

// ---- the consumers

export function cartaoPortal(portal: Lido<PortalBuild>, ans: Lido<AnsMeta>, feeds: FeedsMeta | null): Cartao {
  const cartao: Cartao = {
    id: "portal",
    titulo: "Portal (saude.abelhaninja.de)",
    fontes: [
      { texto: "build.json do portal", href: PORTAL_BUILD_URL },
      { texto: "meta.json do ans-feeds", href: ANS_META_URL },
      { texto: "meta.json do anvisa-feeds", href: FEEDS_META_URL },
    ],
    linhas: [],
  };
  if (!portal.ok) {
    cartao.linhas.push({
      texto: `Não foi possível ler o build.json do portal nesta publicação: ${portal.motivo}.`,
      nivel: "alerta",
    });
    return cartao;
  }
  const p = portal.valor;
  // the ANS data, against the 2-day limit of ans-feeds' own alarm
  if (!p.dados_date) {
    cartao.linhas.push({ texto: "O build.json do portal não traz a data dos dados da ANS.", nivel: "alerta" });
  } else if (!ans.ok) {
    cartao.linhas.push({
      texto: `O portal está com os dados da ANS de ${fmtDate(p.dados_date)}; o meta.json do ans-feeds não foi lido nesta publicação, então não há comparação.`,
      nivel: "neutro",
    });
  } else {
    const atraso = Math.round((Date.parse(ans.valor.date) - Date.parse(p.dados_date)) / DIA_MS);
    const limite = LIMITES.portal.dias;
    cartao.linhas.push(
      atraso <= 0
        ? {
            texto: `O portal está com os dados da ANS de ${fmtDate(p.dados_date)}, os mesmos que o ans-feeds publicou.`,
            nivel: "ok",
          }
        : {
            texto: `O portal está com os dados da ANS de ${fmtDate(p.dados_date)}; o ans-feeds publicou os de ${fmtDate(ans.valor.date)}: ${dias(atraso)} de atraso, ${limiteFrase(atraso, limite)}.`,
            nivel: atraso > limite ? "alerta" : "ok",
          },
    );
  }
  const cmed = feeds?.cmed;
  if (!p.cmed_stamp) {
    cartao.linhas.push({ texto: "O build.json do portal não traz a lista da CMED.", nivel: "neutro" });
  } else {
    const doPortal = fmtDate(stampToDate(p.cmed_stamp));
    cartao.linhas.push(
      !cmed
        ? {
            texto: `O portal está com a lista da CMED do arquivo de ${doPortal}; a lista do anvisa-feeds não foi lida nesta publicação.`,
            nivel: "neutro",
          }
        : cmed.stamp === p.cmed_stamp
          ? {
              texto: `O portal está com a lista da CMED do arquivo de ${doPortal}, a mesma do anvisa-feeds.`,
              nivel: "ok",
            }
          : {
              texto: `O portal está com a lista da CMED do arquivo de ${doPortal}; o anvisa-feeds publicou a do arquivo de ${fmtDate(stampToDate(cmed.stamp))}.`,
              nivel: "alerta",
            },
    );
  }
  if (p.situacao_build && typeof cmed?.situacao_build === "string") {
    cartao.linhas.push(
      p.situacao_build === cmed.situacao_build
        ? {
            texto: `A situação dos registros dos medicamentos vem do build do anvisa-api de ${fmtBuildId(p.situacao_build)}, o mesmo que o anvisa-feeds publicou.`,
            nivel: "ok",
          }
        : {
            texto: `A situação dos registros dos medicamentos no portal vem do build do anvisa-api de ${fmtBuildId(p.situacao_build)}; o anvisa-feeds publicou a do build de ${fmtBuildId(cmed.situacao_build)}.`,
            nivel: "neutro",
          },
    );
  }
  return cartao;
}

export function cartaoContem(contem: Lido<ContemBuild>, m: Manifest): Cartao {
  const cartao: Cartao = {
    id: "contem",
    titulo: "contém (contem.abelhaninja.de)",
    fontes: [
      { texto: "build.json do contém", href: CONTEM_BUILD_URL },
      { texto: "manifest.json do anvisa-api", href: MANIFEST_URL },
    ],
    linhas: [],
  };
  if (!contem.ok) {
    cartao.linhas.push({
      texto: `Não foi possível ler o build.json do contém nesta publicação: ${contem.motivo}.`,
      nivel: "alerta",
    });
    return cartao;
  }
  const id = contem.valor.build_id;
  cartao.linhas.push(
    id === m.build_id
      ? {
          texto: `O contém foi gerado com o build do anvisa-api de ${fmtBuildId(id)}, o mesmo do manifest publicado.`,
          nivel: "ok",
        }
      : {
          texto: `O contém foi gerado com o build do anvisa-api de ${fmtBuildId(id)}; o manifest publicou o de ${fmtBuildId(m.build_id)}.`,
          nivel: "neutro",
        },
  );
  return cartao;
}

// ---- workflows

const RESULTADOS: Record<string, { texto: string; nivel: Nivel }> = {
  success: { texto: "sucesso", nivel: "ok" },
  failure: { texto: "falha", nivel: "alerta" },
  timed_out: { texto: "tempo esgotado", nivel: "alerta" },
  startup_failure: { texto: "falha ao iniciar", nivel: "alerta" },
  cancelled: { texto: "cancelado", nivel: "neutro" },
  skipped: { texto: "ignorado", nivel: "neutro" },
  neutral: { texto: "neutro", nivel: "neutro" },
  action_required: { texto: "aguarda aprovação", nivel: "neutro" },
  stale: { texto: "vencido", nivel: "neutro" },
};

const arquivoDoRun = (r: Run): string => r.path.replace(/^\.github\/workflows\//, "");

function linhaWorkflow(arquivo: string, rotulo: string | null, runs: Run[]): LinhaWorkflow {
  const doArquivo = runs.filter((r) => arquivoDoRun(r) === arquivo);
  const ultimo = doArquivo.find((r) => r.status === "completed");
  const recente = doArquivo[0];
  const andamento =
    recente && recente.status !== "completed"
      ? `${recente.status === "queued" || recente.status === "waiting" ? "um run na fila" : "um run em andamento"} desde ${fmtDateTime(recente.run_started_at ?? recente.created_at)}`
      : null;
  const nome = recente?.name ?? null;
  if (!ultimo)
    return {
      arquivo,
      rotulo: rotulo ?? nome ?? arquivo,
      nome,
      conclusao: null,
      resultado: `nenhum run terminado entre os ${String(RUNS_POR_PAGINA)} mais recentes do repositório`,
      nivel: "neutro",
      data: null,
      url: null,
      andamento,
    };
  const r = RESULTADOS[ultimo.conclusion ?? ""] ?? { texto: ultimo.conclusion ?? "sem conclusão", nivel: "neutro" };
  return {
    arquivo,
    rotulo: rotulo ?? nome ?? arquivo,
    nome,
    conclusao: ultimo.conclusion,
    resultado: r.texto,
    nivel: r.nivel,
    data: fmtDateTime(ultimo.run_started_at ?? ultimo.created_at),
    url: ultimo.html_url,
    andamento,
  };
}

export function workflows(github: RepoGithub[]): RepoWorkflows[] {
  return github.map((g) => {
    const config: Record<string, string> = (WORKFLOWS as Record<string, Record<string, string>>)[g.repo] ?? {};
    const actions = `https://github.com/${GITHUB_OWNER}/${g.repo}/actions`;
    if (!g.runs.ok)
      return {
        repo: g.repo,
        actions,
        falha: `Não foi possível ler os workflows do ${g.repo} nesta publicação: ${g.runs.motivo}.`,
        linhas: [],
      };
    const runs = g.runs.valor;
    const outros = [...new Set(runs.map(arquivoDoRun))].filter((a) => !(a in config));
    return {
      repo: g.repo,
      actions,
      falha: null,
      linhas: [
        ...Object.entries(config).map(([arquivo, rotulo]) => linhaWorkflow(arquivo, rotulo, runs)),
        // a workflow not in WORKFLOWS (new, or GitHub's own) still has its row, under GitHub's name
        ...outros.map((arquivo) => linhaWorkflow(arquivo, null, runs)),
      ],
    };
  });
}

// ---- the whole page

/** one part per source, and the GitHub ones per repo (`alarmes.<repo>`, `workflows.<repo>`), so a repo whose
 * read failed does not hide a change in another */
export type ParteSituacao = string;
/** a conclusion that is news: anything but a green or skipped run */
const RUIM = (c: string | null): c is string => c !== null && c !== "success" && c !== "skipped";
/** anvisa-hub's own workflows, shown on the page but not part of `situacao` */
const PROPRIOS = new Set(["pages.yml", "keepalive.yml"]);

export function situacao(f: Fontes): Situacao {
  const tabelas = cartaoTabelas(f.manifest, f.agora);
  const feeds = cartaoFeeds(f.feeds, f.manifest, f.agora);
  const ans = cartaoAns(f.ans, f.agora);
  const portal = cartaoPortal(f.portal, f.ans, f.feeds);
  const contem = cartaoContem(f.contem, f.manifest);
  const a = alarmes(f.github);
  const w = workflows(f.github);
  const niveis = (c: Cartao) => c.linhas.map((l) => l.nivel).join("");
  // what a scheduled run republishes for (scripts/verify.sh): per repo, the open alarms and the configured workflows
  // whose last run was not green (a new green run, the order of runs, or a run leaving the window of the last 100
  // does not change it; a red one does); the producers' and consumers' dates and every verdict of the page; never a
  // run id, a run's date or a day count. A source not read in this build gives null, which verify.sh ignores. The
  // hub's own workflows are left out: its publishing run would otherwise publish again to show itself.
  const naoLidos = new Set(a.naoLidos.map((x) => x.repo));
  const chave: Record<ParteSituacao, unknown> = {};
  for (const repo of Object.keys(WORKFLOWS)) {
    chave[`alarmes.${repo}`] = naoLidos.has(repo)
      ? null
      : a.abertos
          .filter((x) => x.repo === repo)
          .map((x) => x.numero)
          .sort((x, y) => x - y);
    const r = w.find((x) => x.repo === repo);
    const config: Record<string, string> = (WORKFLOWS as Record<string, Record<string, string>>)[repo] ?? {};
    chave[`workflows.${repo}`] =
      !r || r.falha
        ? null
        : r.linhas
            .filter((l) => l.arquivo in config && !(repo === "anvisa-hub" && PROPRIOS.has(l.arquivo)))
            .filter((l) => RUIM(l.conclusao))
            .map((l) => `${l.arquivo}=${l.conclusao ?? ""}`)
            .sort();
  }
  Object.assign(chave, {
    tabelas: tabelas.grupos.flatMap((g) => g.tabelas.map((t) => `${t.nome}=${t.estado}${t.falha ? "!" : ""}`)),
    feeds: f.feeds && {
      date: f.feeds.date,
      cmed: f.feeds.cmed?.stamp ?? null,
      situacaoBuild: f.feeds.cmed?.situacao_build ?? null,
      niveis: niveis(feeds),
    },
    ans: f.ans.ok
      ? {
          date: f.ans.valor.date,
          cadop: f.ans.valor.cadop_last_modified ?? null,
          falhas: f.ans.valor.falhas?.map((x) => `${x.fonte}@${x.desde ?? x.dia}`) ?? null,
          niveis: niveis(ans),
        }
      : null,
    portal: f.portal.ok ? { ...f.portal.valor, niveis: niveis(portal) } : null,
    contem: f.contem.ok ? f.contem.valor.build_id : null,
  });
  return {
    agora: f.agora.toISOString(),
    geradaEm: geradaEm(f.agora),
    alarmes: a,
    tabelas,
    cartoes: [feeds, ans, portal, contem],
    workflows: w,
    chave,
  };
}

/**
 * `situacao` in /build.json: a short, stable fingerprint of each part of `chave`, null for a part whose source was not
 * read. scripts/verify.sh publishes when a part readable in both the live and the fresh build.json differs.
 */
export function situacaoPartes(s: Pick<Situacao, "chave">): Record<ParteSituacao, string | null> {
  const partes: Record<ParteSituacao, string | null> = {};
  for (const parte of Object.keys(s.chave).sort()) {
    const v = s.chave[parte];
    partes[parte] =
      v === null || v === undefined ? null : createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 10);
  }
  return partes;
}

// ---- reading, once per build

let forBuild: Promise<Situacao> | undefined;
/**
 * Reads every source of the page once per build, shared by /situacao/, the home and /build.json. Only the manifest
 * can fail the build (it already does elsewhere); every other source becomes a card that says it was not read.
 */
export function situacaoForBuild(): Promise<Situacao> {
  return (forBuild ??= (async () => {
    // CI: the file of scripts/github-data.sh; locally: the API, anonymously
    const dadosGithub = process.env.GITHUB_DATA;
    const repos = Object.keys(WORKFLOWS) as RepoSaude[];
    const [manifest, feeds, ans, portal, contem, github] = await Promise.all([
      manifestForBuild(MANIFEST_URL),
      feedsMetaForBuild(FEEDS_META_URL),
      fetchAnsMeta(ANS_META_URL),
      fetchPortalBuild(PORTAL_BUILD_URL),
      fetchContemBuild(CONTEM_BUILD_URL),
      dadosGithub
        ? lerDadosGithub(dadosGithub, repos)
        : Promise.all(repos.map((repo) => fetchRepoGithub(GITHUB_API_URL, GITHUB_OWNER, repo))),
    ]);
    return situacao({ agora: agoraDoBuild(), manifest, feeds, ans, portal, contem, github });
  })());
}
