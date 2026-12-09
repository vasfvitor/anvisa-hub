#!/usr/bin/env bash
# The GitHub API read for the status page (/situacao/), by curl in its own workflow step, so the token
# never reaches node or pnpm: pages.yml runs this with GITHUB_TOKEN in the step's env, and the build reads the
# file it writes through GITHUB_DATA (src/lib/github.ts, lerDadosGithub). Without GITHUB_DATA (local dev) the
# build reads the API itself, anonymously.
#
# Two GETs per repo: the last runs and the open `alerta` issues, reduced to the fields the page uses. Never
# fails: a request that does not work is written as {"ok": false, "motivo": ...} and the card says so.
#
# Usage: github-data.sh <output file>. Inputs (environment): GITHUB_TOKEN (optional), GITHUB_API_URL (Actions
# sets it; https://api.github.com otherwise).
set -uo pipefail

# The same repos as WORKFLOWS in src/lib/config.ts (test/situacao.test.ts checks that they match).
REPOS="anvisa-api anvisa-feeds ans-feeds portal-saude anvisa-hub anvisa-dash"
OWNER=vasfvitor
RUNS_POR_PAGINA=100

out="${1:?usage: github-data.sh <output file>}"
api="${GITHUB_API_URL:-https://api.github.com}"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

RUNS='{workflow_runs: [.workflow_runs[] | {name, path, status, conclusion, created_at, run_started_at, html_url}]}'
ISSUES='[.[] | select(.pull_request == null) | {number, title, created_at, html_url}]'

# GET $1 with the token (when set); prints the HTTP status, "000" when there was no answer
pedir() {
  local args=(-sS -o "$tmp/body" -w '%{http_code}' --max-time 30
    -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28")
  [ "$2" = token ] && args+=(-H "Authorization: Bearer $GITHUB_TOKEN")
  curl "${args[@]}" "$1" 2>/dev/null || true
}

# prints {"ok":true,"json":...} or {"ok":false,"motivo":"..."} for URL $1 reduced by jq filter $2
ler() {
  local code
  if [ -n "${GITHUB_TOKEN:-}" ]; then
    code=$(pedir "$1" token)
    # a token the API refuses: every repo here is public, so once more without it
    case "$code" in 401 | 403) code=$(pedir "$1" anon) ;; esac
  else
    code=$(pedir "$1" anon)
  fi
  case "$code" in
    2??)
      if json=$(jq -c "$2" "$tmp/body" 2>/dev/null) && [ -n "$json" ]; then
        printf '{"ok":true,"json":%s}' "$json"
      else
        printf '{"ok":false,"motivo":"a resposta não é JSON"}'
      fi
      ;;
    "" | 000) printf '{"ok":false,"motivo":"não respondeu"}' ;;
    *) printf '{"ok":false,"motivo":"respondeu HTTP %s"}' "$code" ;;
  esac
}

partes=()
for repo in $REPOS; do
  base="$api/repos/$OWNER/$repo"
  runs=$(ler "$base/actions/runs?per_page=$RUNS_POR_PAGINA" "$RUNS")
  issues=$(ler "$base/issues?labels=alerta&state=open&per_page=100" "$ISSUES")
  partes+=("\"$repo\":{\"runs\":$runs,\"issues\":$issues}")
  echo "$repo: runs $(jq -r 'if .ok then "ok" else .motivo end' <<<"$runs"), alarm issues $(jq -r 'if .ok then "ok" else .motivo end' <<<"$issues")"
done

joined=$(IFS=,; echo "${partes[*]}")
if ! jq -c . <<<"{\"repos\":{$joined}}" >"$out" 2>/dev/null; then
  # the build then says, for every repo, that the file had nothing for it
  echo '{"repos":{}}' >"$out"
  echo "::warning::could not assemble the GitHub data; the status page will say it could not read GitHub"
fi
exit 0
