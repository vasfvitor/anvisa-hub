#!/usr/bin/env bash
# The `verify` job of .github/workflows/pages.yml: decides whether a scheduled run publishes, and writes
# `changed=true|false` to $GITHUB_OUTPUT. test/verify.test.ts runs it with a fake curl.
#
# Push and manual dispatch always publish. On a schedule the run publishes when the anvisa-api manifest's
# build_id or the anvisa-feeds meta.json `date` moved against what the site was built from (/build.json), or
# when the last crawl has become older than PARADA_HORAS and the published build does not say so yet
# (`coleta_parada` in /build.json): the home names a stopped crawl only when it is rebuilt. Otherwise it
# publishes when the status page (/situacao/) would say something else: `situacao` in the build.json of a build
# made on this run (FRESH, built by pages.yml before this script) is one fingerprint per source (tabelas, feeds,
# ans, portal, contem, and alarmes.<repo> and workflows.<repo> for each of the six repos), null for a source that
# build could not read. A part that differs and is readable in both the live and the fresh build.json publishes,
# and so does a part the live build.json does not have yet; a part null on either side is ignored, so GitHub or a
# consumer being down does not publish. The parts leave out run ids, the dates of runs, green runs and the hub's
# own workflows, so a new green run does not publish. When this run's build failed (no FRESH), the status page is
# not compared: a ::warning::, no publish, so a broken build or an npm outage does not publish (and fail) on every
# cron; a moved source above still publishes, and that build shows the error.
#
# Inputs (environment): EVENT, MANIFEST, FEEDS_META, PUBLISHED, FRESH; NOW (epoch seconds) only in tests.
set -uo pipefail

# The same as PARADA_HORAS in src/lib/feeds.ts (test/verify.test.ts checks that they match).
PARADA_HORAS=36

out="${GITHUB_OUTPUT:-/dev/stdout}"
if [ "${EVENT:-}" != schedule ]; then
  echo "changed=true" >>"$out"
  exit 0
fi
now="${NOW:-$(date +%s)}"

# ?t= gets past the 600 s Pages cache. A source that cannot be read is no reason to publish: the build would
# fail on the manifest, or go out with empty feeds cards. The run skips with a warning and the site keeps its
# build; the producer's own alarm says why. A /build.json that cannot be read still publishes: the site itself
# may be broken.
build=$(curl -fsS "$MANIFEST?t=$now" | jq -er .build_id) || build=""
meta=$(curl -fsS "$FEEDS_META?t=$now") || meta=""
feeds=$(jq -er .date <<<"$meta" 2>/dev/null) || feeds=""
finished=$(jq -er .finished <<<"$meta" 2>/dev/null) || finished=""
site=$(curl -fsS "$PUBLISHED?t=$now") || site=""
site_build=$(jq -r .anvisa_build_id <<<"$site" 2>/dev/null) || site_build=""
site_feeds=$(jq -r .feeds_date <<<"$site" 2>/dev/null) || site_feeds=""
site_parada=$(jq -r .coleta_parada <<<"$site" 2>/dev/null) || site_parada=""
site_situacao=$(jq -ec '.situacao | objects' <<<"$site" 2>/dev/null) || site_situacao=""
echo "manifest: ${build:-?} / ${site_build:-?} · feeds: ${feeds:-?} / ${site_feeds:-?}"

faltou=""
[ -n "$build" ] || faltou="the build_id of the anvisa-api manifest"
[ -n "$feeds" ] && [ -n "$finished" ] || faltou="${faltou:+$faltou and }the date of the anvisa-feeds meta.json"
if [ -n "$faltou" ]; then
  echo "::warning::could not read $faltou; not publishing, the site keeps its current build"
  echo "changed=false" >>"$out"
  exit 0
fi

if [ "$build" != "$site_build" ] || [ "$feeds" != "$site_feeds" ]; then
  echo "changed=true" >>"$out"
  exit 0
fi

# same sources: publish once to say that the crawl stopped
fim=$(date -d "$finished" +%s 2>/dev/null) || fim=""
if [ -n "$fim" ] && [ $((now - fim)) -gt $((PARADA_HORAS * 3600)) ] && [ "$site_parada" != true ]; then
  echo "the anvisa-feeds crawl stopped (last one finished $finished); publishing so the site says so"
  echo "changed=true" >>"$out"
  exit 0
fi

# same sources: publish when the status page changed. No fresh build.json means this run's build (or its install)
# failed: warn and do not publish, or every cron would publish and fail the same way.
fresh=$(jq -ec '.situacao | objects' "${FRESH:-/nonexistent}" 2>/dev/null) || fresh=""
if [ -z "$fresh" ]; then
  echo "::warning::could not read situacao from this run's build (${FRESH:-no FRESH}); the status page was not compared, see the Build step's log"
  echo "changed=false" >>"$out"
  exit 0
fi
if [ -z "$site_situacao" ]; then
  echo "the published /build.json has no situacao yet; publishing once"
  echo "changed=true" >>"$out"
  exit 0
fi
# the parts readable on both sides that differ, and the parts the published build.json does not have yet
mudou=$(jq -nr --argjson antes "$site_situacao" --argjson agora "$fresh" \
  '[$agora | to_entries[] | .key as $k | select(.value != null and (($antes | has($k) | not) or ($antes[$k] != null and $antes[$k] != .value))) | $k] | join(", ")')
if [ -n "$mudou" ]; then
  echo "the status page changed ($mudou); publishing"
  echo "changed=true" >>"$out"
  exit 0
fi
ignoradas=$(jq -nr --argjson antes "$site_situacao" --argjson agora "$fresh" \
  '[$agora | to_entries[] | .key as $k | select(.value == null or (($antes | has($k)) and $antes[$k] == null)) | $k] | join(", ")')
echo "unchanged: build $build, feeds $feeds and the status page are current${ignoradas:+ (not compared, unreadable on one side: $ignoradas)}"
echo "changed=false" >>"$out"
