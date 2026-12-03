#!/usr/bin/env bash
# Sets up a fresh Ubuntu 24.04 machine (any cloud VM, or `docker run ubuntu:24.04`)
# to build and test bettermemory, then runs test layers 1-5. Safe to run again. Needs no secrets.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/golden-setup.sh [options]

  --skip-tests     set up and build, but run no tests
  --latest         install @latest claude, codex and pi instead of the pins (test layer 6)
  --with-docker    install Docker if it is missing, for the Postgres suites (RUN_DOCKER=1)
  --repo <url>     where to clone from when not run inside a checkout
                   (default https://github.com/better-memory/bettermemory)
  --ref <ref>      branch, tag or commit to check out after cloning
  --dir <path>     where to clone to (default ~/bettermemory)

Pinned versions live in e2e/harness-versions.json, which CI reads too.
EOF
}

skip_tests=0
latest=0
with_docker=0
repo_url="https://github.com/better-memory/bettermemory"
ref=""
clone_dir="$HOME/bettermemory"
while [ $# -gt 0 ]; do
  case "$1" in
    --skip-tests) skip_tests=1 ;;
    --latest) latest=1 ;;
    --with-docker) with_docker=1 ;;
    --repo) repo_url="$2"; shift ;;
    --ref) ref="$2"; shift ;;
    --dir) clone_dir="$2"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

step() { printf '\n==> %s\n' "$*"; }
note() { printf '    %s\n' "$*"; }
as_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }
sudo_cmd=()
[ "$(id -u)" = 0 ] || sudo_cmd=(sudo)
# Every step that can wait on the network or a test gets a deadline, so the script never hangs silently.
within() {
  local secs="$1"
  shift
  timeout --kill-after=30 "$secs" "$@" && return 0
  local code=$?
  [ "$code" = 124 ] && echo "timed out after ${secs}s: $*" >&2
  return "$code"
}
export DEBIAN_FRONTEND=noninteractive TURBO_TELEMETRY_DISABLED=1

apt_install() {
  local missing=()
  for pkg in "$@"; do dpkg -s "$pkg" >/dev/null 2>&1 || missing+=("$pkg"); done
  [ ${#missing[@]} -eq 0 ] && return 0
  note "apt: ${missing[*]}"
  within 300 "${sudo_cmd[@]}" apt-get update -qq
  within 900 "${sudo_cmd[@]}" apt-get install -y -qq --no-install-recommends "${missing[@]}" >/dev/null
}

step "System packages"
apt_install ca-certificates curl git gnupg tmux build-essential python3 fonts-dejavu-core

step "Node 22"
if command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]; then
  note "node $(node --version) already installed"
else
  as_root install -d -m 0755 /etc/apt/keyrings
  curl -fsSL --max-time 60 https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | as_root gpg --batch --yes --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" \
    | as_root tee /etc/apt/sources.list.d/nodesource.list >/dev/null
  within 300 "${sudo_cmd[@]}" apt-get update -qq
  within 600 "${sudo_cmd[@]}" apt-get install -y -qq nodejs >/dev/null
  note "node $(node --version)"
fi

# Global npm installs go to ~/.local, so no sudo is needed and they shadow any preinstalled copy.
bin_dir="$HOME/.local/bin"
mkdir -p "$bin_dir"
npm config set prefix "$HOME/.local"
export PATH="$bin_dir:$PATH"
path_line='export PATH="$HOME/.local/bin:$PATH"'
grep -qxF "$path_line" "$HOME/.bashrc" 2>/dev/null || echo "$path_line" >>"$HOME/.bashrc"

step "Checkout"
script_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$script_root/e2e/harness-versions.json" ]; then
  repo_dir="$script_root"
  note "using the checkout this script is in: $repo_dir"
elif [ -d "$clone_dir/.git" ]; then
  repo_dir="$clone_dir"
  note "using the existing clone: $repo_dir"
else
  within 600 git clone --quiet "$repo_url" "$clone_dir"
  repo_dir="$clone_dir"
  [ -n "$ref" ] && git -C "$repo_dir" checkout --quiet "$ref"
  note "cloned $repo_url${ref:+ at $ref} to $repo_dir"
fi
cd "$repo_dir"
versions="$repo_dir/e2e/harness-versions.json"

step "pnpm (corepack, version from package.json)"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack enable --install-directory "$bin_dir" pnpm
note "pnpm $(within 300 pnpm --version)"

step "Harness CLIs: claude, codex, pi"
for pkg in $(node -p "Object.keys(require('$versions').npm).join(' ')"); do
  if [ "$latest" = 1 ]; then
    wanted="latest"
  else
    wanted="$(node -p "require('$versions').npm['$pkg']")"
  fi
  installed="$(node -p "try { require('$HOME/.local/lib/node_modules/$pkg/package.json').version } catch { '' }")"
  if [ "$wanted" = "$installed" ]; then
    note "$pkg@$installed already installed"
  else
    within 600 npm install --global --silent --no-fund --no-audit "$pkg@$wanted"
    note "$pkg@$(node -p "require('$HOME/.local/lib/node_modules/$pkg/package.json').version")"
  fi
done

step "Docker (for the Postgres suites)"
if ! command -v docker >/dev/null && [ "$with_docker" = 1 ]; then
  apt_install docker.io
  [ "$(id -u)" = 0 ] || as_root usermod -aG docker "$USER"
  within 120 "${sudo_cmd[@]}" systemctl enable --now docker >/dev/null 2>&1 || within 120 "${sudo_cmd[@]}" service docker start >/dev/null 2>&1 || true
fi
if within 30 docker info >/dev/null 2>&1 || within 30 sudo -n docker info >/dev/null 2>&1; then
  docker_ok=1
  note "docker $(docker --version | cut -d' ' -f3 | tr -d ,) is running"
else
  docker_ok=0
  note "skipped: no running Docker here (pass --with-docker on a VM; inside a container there is"
  note "no Docker-in-Docker), so the Postgres suites (RUN_DOCKER=1) will not run"
fi

step "Install and build"
within 900 pnpm install --frozen-lockfile --reporter=silent
within 900 pnpm build >/dev/null
note "built"

step "Plugins: bettermemory into claude, codex and pi"
# Each install is idempotent: claude and pi load the plugin in place, codex refreshes its cached copy.
marketplace="$HOME/.bettermemory-golden/marketplace"
rm -rf "$marketplace"
mkdir -p "$marketplace/.claude-plugin" "$marketplace/plugins/bettermemory"
for file in $(node -p "require('./packages/plugin-claude-codex/package.json').files.join(' ')"); do
  cp -R "packages/plugin-claude-codex/$file" "$marketplace/plugins/bettermemory/"
done
cat >"$marketplace/.claude-plugin/marketplace.json" <<'EOF'
{"name":"bettermemory-local","owner":{"name":"bettermemory"},"plugins":[{"name":"bettermemory","source":"./plugins/bettermemory"}]}
EOF
within 120 claude plugin marketplace add "$marketplace" >/dev/null
within 300 claude plugin install bettermemory@bettermemory-local >/dev/null
note "claude: $(claude plugin list | grep -A4 'bettermemory@bettermemory-local' | grep -oE 'bettermemory@bettermemory-local|Status: .*' | xargs)"
within 120 codex plugin marketplace add "$marketplace" >/dev/null
within 300 codex plugin add bettermemory@bettermemory-local >/dev/null
note "codex: $(codex plugin list | grep '^bettermemory@' | awk '{ print $1, $2, $3, $4 }')"
within 300 pi install "$repo_dir/packages/plugin-pi" >/dev/null
note "pi: $(pi list | grep -F "$repo_dir/packages/plugin-pi" | xargs)"

if [ "$skip_tests" = 1 ]; then
  step "Tests skipped (--skip-tests)"
else
  step "Layers 1-5: pnpm check, then every test with RUN_E2E=1"
  within 900 pnpm check
  if [ "$docker_ok" = 1 ]; then
    within 1800 env RUN_E2E=1 RUN_DOCKER=1 pnpm test
  else
    within 1800 env RUN_E2E=1 pnpm test
  fi
fi

step "Done"
note "claude $(claude --version | cut -d' ' -f1), codex $(codex --version | cut -d' ' -f2), pi $(pi --version)"
note "checkout: $repo_dir"
note "for real-model runs, log in: claude, codex login, pi (then /login)"
note "codex runs the bettermemory hooks once you trust them in /hooks"
