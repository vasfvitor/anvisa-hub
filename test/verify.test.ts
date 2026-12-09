// scripts/verify.sh decides whether a scheduled run of pages.yml publishes. Run here with a fake curl that
// answers each of the three URLs from an environment variable (empty: the URL fails, as curl -f does), and a
// build.json of this run's build (FRESH) written to a file.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARADA_HORAS } from "../src/lib/feeds";

const SCRIPT = join(import.meta.dirname, "..", "scripts", "verify.sh");

const FAKE_CURL = `#!/usr/bin/env bash
url="\${*: -1}"
case "$url" in
  https://m.test/*) body="$FAKE_MANIFEST" ;;
  https://f.test/*) body="$FAKE_FEEDS" ;;
  https://s.test/*) body="$FAKE_SITE" ;;
esac
[ -n "$body" ] || exit 22
printf '%s' "$body"
`;

// 2026-11-25T12:00:00Z
const NOW = Date.UTC(2026, 10, 25, 12) / 1000;
const horasAntes = (h: number): string => new Date((NOW - h * 3600) * 1000).toISOString().replace("Z", "+00:00");

interface Fontes {
  event?: string;
  manifest?: unknown;
  feeds?: unknown;
  site?: unknown;
  /** dist/build.json of this run's build; null: the build failed and left none */
  fresh?: unknown;
}

function rodar({ event = "schedule", manifest, feeds, site, fresh = { situacao: PARTES } }: Fontes): {
  changed: string;
  saida: string;
} {
  const dir = mkdtempSync(join(tmpdir(), "verify-"));
  writeFileSync(join(dir, "curl"), FAKE_CURL);
  chmodSync(join(dir, "curl"), 0o755);
  const output = join(dir, "output");
  writeFileSync(output, "");
  const freshPath = join(dir, "build.json");
  if (fresh !== null) writeFileSync(freshPath, JSON.stringify(fresh));
  const json = (v: unknown) => (v === undefined ? "" : JSON.stringify(v));
  const r = spawnSync("bash", [SCRIPT], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH ?? ""}`,
      GITHUB_OUTPUT: output,
      EVENT: event,
      NOW: String(NOW),
      MANIFEST: "https://m.test/manifest.json",
      FEEDS_META: "https://f.test/meta.json",
      PUBLISHED: "https://s.test/build.json",
      FRESH: freshPath,
      FAKE_MANIFEST: json(manifest),
      FAKE_FEEDS: json(feeds),
      FAKE_SITE: json(site),
    },
  });
  expect(r.status, r.stderr).toBe(0);
  const changed = /changed=(\w+)/.exec(readFileSync(output, "utf8"))?.[1] ?? "";
  return { changed, saida: r.stdout + r.stderr };
}

const manifest = { build_id: "B1" };
const emDia = { date: "2026-11-25", finished: horasAntes(3) };
const parada = { date: "2026-11-23", finished: horasAntes(PARADA_HORAS + 1) };
/** `situacao` as build.json carries it: one fingerprint per source (GitHub's per repo), null for one not read */
const PARTES = {
  "alarmes.anvisa-api": "a1",
  "alarmes.portal-saude": "a1",
  "workflows.anvisa-api": "w1",
  "workflows.portal-saude": "w1",
  tabelas: "t1",
  feeds: "f1",
  ans: "n1",
  portal: "p1",
  contem: "c1",
};
const site = (
  feeds: { date: string },
  coleta_parada?: boolean | null,
  situacao: Record<string, string | null> | null = PARTES,
) => ({
  anvisa_build_id: "B1",
  feeds_date: feeds.date,
  ...(coleta_parada === undefined ? {} : { coleta_parada }),
  ...(situacao === null ? {} : { situacao }),
});

describe("verify.sh", () => {
  it("holds the same stopped-crawl threshold as src/lib/feeds.ts", () => {
    expect(readFileSync(SCRIPT, "utf8")).toMatch(new RegExp(`^PARADA_HORAS=${String(PARADA_HORAS)}$`, "m"));
  });

  it("always publishes on push and manual dispatch", () => {
    expect(rodar({ event: "push" }).changed).toBe("true");
    expect(rodar({ event: "workflow_dispatch" }).changed).toBe("true");
  });

  it("does not publish when nothing moved and the crawl runs", () => {
    const r = rodar({ manifest, feeds: emDia, site: site(emDia, false) });
    expect(r.changed).toBe("false");
    expect(r.saida).toContain("unchanged");
  });

  it("publishes when the build_id or the feeds date moved", () => {
    expect(rodar({ manifest: { build_id: "B2" }, feeds: emDia, site: site(emDia, false) }).changed).toBe("true");
    expect(rodar({ manifest, feeds: emDia, site: site({ date: "2026-11-24" }, false) }).changed).toBe("true");
  });

  it("publishes once when the crawl has stopped since the last build, so the home says so", () => {
    const r = rodar({ manifest, feeds: parada, site: site(parada, false) });
    expect(r.changed).toBe("true");
    expect(r.saida).toContain("crawl stopped");
    // a /build.json from before the field
    expect(rodar({ manifest, feeds: parada, site: site(parada) }).changed).toBe("true");
    // the published build already says it
    expect(rodar({ manifest, feeds: parada, site: site(parada, true) }).changed).toBe("false");
  });

  it("does not count a crawl as stopped before the threshold", () => {
    const quase = { date: "2026-11-24", finished: horasAntes(PARADA_HORAS - 1) };
    expect(rodar({ manifest, feeds: quase, site: site(quase, false) }).changed).toBe("false");
  });

  it("skips with a warning when a source cannot be read", () => {
    const r = rodar({ feeds: emDia, site: site(emDia, false) });
    expect(r.changed).toBe("false");
    expect(r.saida).toContain(
      "::warning::could not read the build_id of the anvisa-api manifest; not publishing, the site keeps its current build",
    );
    const semFeeds = rodar({ manifest, site: site(emDia, false) });
    expect(semFeeds.changed).toBe("false");
    expect(semFeeds.saida).toContain("could not read the date of the anvisa-feeds meta.json");
  });

  it("publishes when the site's own /build.json cannot be read", () => {
    expect(rodar({ manifest, feeds: emDia }).changed).toBe("true");
  });

  it("does not publish when every part of the status page is the same", () => {
    const r = rodar({ manifest, feeds: emDia, site: site(emDia, false) });
    expect(r.changed).toBe("false");
    expect(r.saida).toContain("unchanged: build B1, feeds 2026-11-25 and the status page are current");
  });

  it("publishes when a part readable on both sides differs", () => {
    const r = rodar({
      manifest,
      feeds: emDia,
      site: site(emDia, false),
      fresh: { situacao: { ...PARTES, "alarmes.anvisa-api": "a2" } },
    });
    expect(r.changed).toBe("true");
    expect(r.saida).toContain("the status page changed (alarmes.anvisa-api); publishing");
  });

  it("ignores a part that one of the two builds could not read", () => {
    // one repo unreadable on GitHub in this run's build: its parts are null and the others are the same
    const semPortal = { situacao: { ...PARTES, "alarmes.portal-saude": null, "workflows.portal-saude": null } };
    const r = rodar({ manifest, feeds: emDia, site: site(emDia, false), fresh: semPortal });
    expect(r.changed).toBe("false");
    expect(r.saida).toContain("not compared, unreadable on one side: alarmes.portal-saude, workflows.portal-saude");
    // ... while another repo's part still publishes when it changed
    const outroMudou = { situacao: { ...semPortal.situacao, "workflows.anvisa-api": "w2" } };
    expect(rodar({ manifest, feeds: emDia, site: site(emDia, false), fresh: outroMudou }).changed).toBe("true");
    // the live one could not read the portal: a new portal part is no reason either
    const vivo = site(emDia, false, { ...PARTES, portal: null });
    const fresco = { situacao: { ...PARTES, portal: "p2" } };
    expect(rodar({ manifest, feeds: emDia, site: vivo, fresh: fresco }).changed).toBe("false");
  });

  it("publishes once when the published build.json has no situacao yet", () => {
    const r = rodar({ manifest, feeds: emDia, site: site(emDia, false, null) });
    expect(r.changed).toBe("true");
    expect(r.saida).toContain("the published /build.json has no situacao yet; publishing once");
  });

  it("publishes when the published build.json lacks a part this run's build has", () => {
    const semTabelas: Record<string, string> = { ...PARTES };
    delete semTabelas.tabelas;
    const r = rodar({ manifest, feeds: emDia, site: site(emDia, false, semTabelas) });
    expect(r.changed).toBe("true");
    expect(r.saida).toContain("the status page changed (tabelas); publishing");
  });

  it("warns and does not publish when this run's build failed, so a broken build does not publish on every cron", () => {
    const r = rodar({ manifest, feeds: emDia, site: site(emDia, false), fresh: null });
    expect(r.changed).toBe("false");
    expect(r.saida).toContain("::warning::could not read situacao from this run's build");
  });

  it("keeps the unreadable-source rule before the status page: no publish, whatever the build says", () => {
    expect(
      rodar({ feeds: emDia, site: site(emDia, false), fresh: { situacao: { ...PARTES, "alarmes.anvisa-api": "a2" } } })
        .changed,
    ).toBe("false");
  });
});
