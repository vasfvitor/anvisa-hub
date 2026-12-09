// The one way the build reads a JSON file over HTTP. Each reader decides what a failure means: the manifest
// fails the build, the feeds summary leaves its cards empty, and the sources of the status page (/situacao/)
// only make their card say that they could not be read.

/** The site answered, with a status other than 2xx. The message names the URL as the caller gave it. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`HTTP ${String(status)} at ${url}`);
    this.name = "HttpError";
  }
}

export interface FetchJsonOptions {
  headers?: Record<string, string>;
  /** `?t=` gets past the 600 s cache of GitHub Pages; off for an API that has no such cache */
  bust?: boolean;
  /** milliseconds before the request is given up (TimeoutError); none by default */
  timeout?: number;
}

/**
 * GET `url` as JSON. Throws what went wrong, unchanged: fetch's own TypeError when the site could not be reached,
 * HttpError on an error status, SyntaxError when the body is not JSON.
 */
export async function fetchJson(
  url: string,
  { headers, bust = true, timeout }: FetchJsonOptions = {},
): Promise<unknown> {
  const u = new URL(url);
  if (bust) u.searchParams.set("t", String(Date.now()));
  const res = await fetch(u, {
    cache: "no-store",
    ...(headers ? { headers } : {}),
    ...(timeout ? { signal: AbortSignal.timeout(timeout) } : {}),
  });
  if (!res.ok) throw new HttpError(res.status, url);
  return (await res.json()) as unknown;
}

/** What one optional source gave this build: its parsed value, or why it could not be read (shown on the page). */
export type Lido<T> = { ok: true; valor: T } | { ok: false; motivo: string };

/** Why a request failed, as the status page says it: short, in the reader's words, never a stack. */
export function motivoDaFalha(e: unknown): string {
  if (e instanceof HttpError) return `respondeu HTTP ${String(e.status)}`;
  if (e instanceof SyntaxError) return "a resposta não é JSON";
  if (e instanceof Error && e.name === "TimeoutError") return "não respondeu a tempo";
  return "não respondeu";
}

/**
 * Reads and parses one optional source, never throwing: the status page says what could not be read instead of
 * failing the build. A contract check of `parse` that fails ("ans meta: schema_version 2") gives its own message.
 */
export async function lerJson<T>(url: string, parse: (raw: unknown) => T, opts?: FetchJsonOptions): Promise<Lido<T>> {
  let raw: unknown;
  try {
    raw = await fetchJson(url, opts);
  } catch (e) {
    return { ok: false, motivo: motivoDaFalha(e) };
  }
  try {
    return { ok: true, valor: parse(raw) };
  } catch (e) {
    return { ok: false, motivo: e instanceof Error ? e.message : String(e) };
  }
}
