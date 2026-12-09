// Contract with `ans-feeds`: the `meta.json` at the root of https://ans.feeds.abelhaninja.de/, read only by the status
// page. The keys are in ans-feeds src/ans_feeds/dados_schema.md ("../meta.json"); only what the page shows is kept.
// Optional: a file that cannot be read or parsed makes the ANS card say so, and the build goes on.
import { lerJson, type Lido } from "./fetch-json";

/** One source the last ANS collection could not refresh. */
export interface FalhaAns {
  /** the collection that failed, YYYY-MM-DD */
  dia: string;
  /** the ANS file or page, as ans-feeds names it */
  fonte: string;
  /** snapshot.sh's text ("HTTP 503", "erro 28 do curl"), not a sentence for the reader */
  motivo: string;
  /** first day of the unbroken run of failed collections, YYYY-MM-DD; absent in older files (then `dia`) */
  desde?: string;
  /** the collection whose copy of this source the site still uses, YYYY-MM-DD; absent when none was kept */
  ultima_copia?: string;
}

export interface AnsMeta {
  /** the data's day, YYYY-MM-DD */
  date: string;
  /** absent: the file does not say, which is not "nothing failed" */
  falhas?: FalhaAns[];
  /** Last-Modified of the CADOP (the ANS register of operators) in the last collection that downloaded it, ISO 8601 */
  cadop_last_modified?: string;
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const diaOpcional = (v: unknown): boolean => v === undefined || (typeof v === "string" && DIA.test(v));

export function parseAnsMeta(raw: unknown): AnsMeta {
  if (!isObj(raw)) throw new Error("ans meta: not an object");
  // the same rule as the anvisa-feeds meta.json: absent (before 2026-11) or 1 reads; another means the fields moved
  const versao = raw.schema_version;
  if (versao !== undefined && versao !== 1) throw new Error(`ans meta: schema_version ${JSON.stringify(versao)}`);
  if (typeof raw.date !== "string" || !DIA.test(raw.date)) throw new Error("ans meta: no date");
  const meta: AnsMeta = { date: raw.date };
  if (raw.falhas !== undefined) {
    if (!Array.isArray(raw.falhas)) throw new Error("ans meta: bad falhas");
    meta.falhas = raw.falhas.map((f: unknown) => {
      if (
        !isObj(f) ||
        typeof f.dia !== "string" ||
        !DIA.test(f.dia) ||
        typeof f.fonte !== "string" ||
        typeof f.motivo !== "string" ||
        !diaOpcional(f.desde) ||
        !diaOpcional(f.ultima_copia)
      )
        throw new Error("ans meta: bad falhas");
      return {
        dia: f.dia,
        fonte: f.fonte,
        motivo: f.motivo,
        ...(typeof f.desde === "string" ? { desde: f.desde } : {}),
        ...(typeof f.ultima_copia === "string" ? { ultima_copia: f.ultima_copia } : {}),
      };
    });
  }
  if (raw.cadop_last_modified !== undefined && raw.cadop_last_modified !== null) {
    if (typeof raw.cadop_last_modified !== "string" || Number.isNaN(Date.parse(raw.cadop_last_modified)))
      throw new Error("ans meta: bad cadop_last_modified");
    meta.cadop_last_modified = raw.cadop_last_modified;
  }
  return meta;
}

export const fetchAnsMeta = (url: string): Promise<Lido<AnsMeta>> => lerJson(url, parseAnsMeta, { timeout: 30_000 });
