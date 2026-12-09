// The two sites that consume the producers, read by the status page from their own `/build.json`: what each was
// built from, to compare with what its producer published. Optional: one that cannot be read makes its card say so.
import { lerJson, type Lido } from "./fetch-json";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** What the portal (saude.abelhaninja.de) says it was built from, its `/build.json`. Every key may be absent. */
export interface PortalBuild {
  /** the day of the ANS data it carries, YYYY-MM-DD */
  dados_date: string | null;
  /** the CMED list it carries, YYYYMMDD */
  cmed_stamp: string | null;
  /** the anvisa-api build its medicines' registration status came from (via anvisa-feeds cmed/dados) */
  situacao_build: string | null;
}

const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function parsePortalBuild(raw: unknown): PortalBuild {
  if (!isObj(raw)) throw new Error("portal build.json: not an object");
  return {
    dados_date: strOrNull(raw.dados_date),
    cmed_stamp: strOrNull(raw.cmed_stamp),
    situacao_build: strOrNull(raw.situacao_build),
  };
}

/** What contém (contem.abelhaninja.de) was built from, its `/build.json`: the anvisa-api build id. */
export interface ContemBuild {
  build_id: string;
}

export function parseContemBuild(raw: unknown): ContemBuild {
  if (!isObj(raw) || typeof raw.build_id !== "string") throw new Error("contém build.json: no build_id");
  return { build_id: raw.build_id };
}

export const fetchPortalBuild = (url: string): Promise<Lido<PortalBuild>> =>
  lerJson(url, parsePortalBuild, { timeout: 30_000 });
export const fetchContemBuild = (url: string): Promise<Lido<ContemBuild>> =>
  lerJson(url, parseContemBuild, { timeout: 30_000 });
