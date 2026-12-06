#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# HIMS Module 6 Billing & Finance — EC2 Caddy Setup Script
# Auto-detects native systemd Caddy or Docker Caddy, preserves existing Express
# upstream configuration, deploys built `dist/` files, validates Caddyfile with
# automatic rollback on error, reloads Caddy, and verifies live endpoints.
# =============================================================================

SITE="3.111.31.60.nip.io"
WEBROOT="/srv/billing-client"
DIST_DIR=""
CADDYFILE=""
UPSTREAM=""
DRY_RUN=0
SKIP_VERIFY=0

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<EOF
Usage: sudo bash setup-caddy.sh [options]

Options:
  --site <domain>        Public hostname managed by Caddy (default: ${SITE})
  --upstream <host:port> Express upstream (default: auto-detected from Caddyfile)
  --webroot <dir>        Target directory on host for static files (default: ${WEBROOT})
  --dist <dir>           Source build directory containing index.html
  --caddyfile <path>     Explicit path to Caddyfile (skips auto-detection)
  --dry-run              Preview detected mode, upstream, and Caddyfile diff only
  --skip-verify          Skip post-reload HTTP/HTTPS curl verification
  -h, --help             Show this help text
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --site)
      SITE="${2:?--site requires a value}"
      shift 2
      ;;
    --upstream)
      UPSTREAM="${2:?--upstream requires a value}"
      shift 2
      ;;
    --webroot)
      WEBROOT="${2:?--webroot requires a value}"
      shift 2
      ;;
    --dist)
      DIST_DIR="${2:?--dist requires a value}"
      shift 2
      ;;
    --caddyfile)
      CADDYFILE="${2:?--caddyfile requires a value}"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --skip-verify)
      SKIP_VERIFY=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

log() {
  printf '[hims-caddy] %s\n' "$*"
}

warn() {
  printf '[hims-caddy] WARNING: %s\n' "$*" >&2
}

die() {
  printf '[hims-caddy] ERROR: %s\n' "$*" >&2
  exit 1
}

if [[ "$DRY_RUN" -eq 0 && "${EUID:-$(id -u)}" -ne 0 ]]; then
  if command -v sudo >/dev/null 2>&1; then
    die "Please run with sudo: sudo bash $0 $*"
  fi
  die "Root privileges are required (run as root or via sudo)."
fi

# 1. Resolve built frontend dist/ directory
if [[ -z "$DIST_DIR" ]]; then
  if [[ -f "${SCRIPT_DIR}/dist/index.html" ]]; then
    DIST_DIR="${SCRIPT_DIR}/dist"
  elif [[ -f "${SCRIPT_DIR}/../../client/dist/index.html" ]]; then
    DIST_DIR="$(cd "${SCRIPT_DIR}/../../client/dist" && pwd)"
  else
    die "Could not find built frontend (index.html). Pass --dist <path> or run 'npm run package:ec2' first."
  fi
fi

[[ -f "${DIST_DIR}/index.html" ]] || die "Missing ${DIST_DIR}/index.html"
log "Source static bundle: ${DIST_DIR}"

# 2. Auto-detect Caddy mode (native systemd vs Docker)
MODE=""
DOCKER_CONTAINER=""
DOCKER_WEBROOT_MOUNTED=0
DOCKER_COMPOSE_FILE=""
DOCKER_CADDYFILE_MOUNTED=0

detect_docker_caddy() {
  command -v docker >/dev/null 2>&1 || return 1
  docker info >/dev/null 2>&1 || return 1

  local line cid img cname
  while IFS='|' read -r cid img cname; do
    [[ -z "$cid" ]] && continue
    if [[ "${img,,}" == *caddy* || "${cname,,}" == *caddy* ]]; then
      DOCKER_CONTAINER="$cname"
      return 0
    fi
  done < <(docker ps --format '{{.ID}}|{{.Image}}|{{.Names}}' 2>/dev/null || true)

  return 1
}

if [[ -n "$CADDYFILE" ]]; then
  if detect_docker_caddy; then
    MODE="docker"
  else
    MODE="native"
  fi
elif command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet caddy 2>/dev/null; then
  MODE="native"
  CADDYFILE="/etc/caddy/Caddyfile"
elif detect_docker_caddy; then
  MODE="docker"
elif [[ -f "/etc/caddy/Caddyfile" ]] || command -v caddy >/dev/null 2>&1; then
  MODE="native"
  CADDYFILE="/etc/caddy/Caddyfile"
else
  die "Could not detect active Caddy (neither systemd 'caddy' nor a running Docker 'caddy' container). Pass --caddyfile <path>."
fi

if [[ "$MODE" == "docker" ]]; then
  log "Detected Docker Caddy container: ${DOCKER_CONTAINER}"
  DOCKER_COMPOSE_FILE="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.project.config_files"}}' "$DOCKER_CONTAINER" 2>/dev/null || true)"

  while IFS='|' read -r msrc mdst; do
    [[ -z "$mdst" ]] && continue
    if [[ -z "$CADDYFILE" && "$mdst" == "/etc/caddy/Caddyfile" ]]; then
      CADDYFILE="$msrc"
      DOCKER_CADDYFILE_MOUNTED=1
    elif [[ -z "$CADDYFILE" && "$mdst" == "/etc/caddy" && -f "${msrc}/Caddyfile" ]]; then
      CADDYFILE="${msrc}/Caddyfile"
      DOCKER_CADDYFILE_MOUNTED=1
    elif [[ -n "$CADDYFILE" && ( "$msrc" == "$CADDYFILE" || "$mdst" == "/etc/caddy/Caddyfile" ) ]]; then
      DOCKER_CADDYFILE_MOUNTED=1
    fi

    if [[ "$mdst" == "$WEBROOT" ]]; then
      DOCKER_WEBROOT_MOUNTED=1
    fi
  done < <(docker inspect --format '{{range .Mounts}}{{.Source}}|{{.Destination}}{{println}}{{end}}' "$DOCKER_CONTAINER" 2>/dev/null || true)

  if [[ -z "$CADDYFILE" ]]; then
    warn "Container ${DOCKER_CONTAINER} does not bind-mount /etc/caddy/Caddyfile; inspecting container copy."
  else
    log "Host Caddyfile path: ${CADDYFILE}"
  fi
else
  log "Detected native Caddy setup (${CADDYFILE})"
fi

# 3. Read current Caddyfile content & extract existing Express upstream
TMP_ORIGINAL="$(mktemp)"
cleanup_tmp() {
  rm -f "$TMP_ORIGINAL" "${TMP_NEW:-}" "${TMP_BLOCK:-}"
}
trap cleanup_tmp EXIT

if [[ "$MODE" == "docker" && -z "$CADDYFILE" ]]; then
  docker exec "$DOCKER_CONTAINER" cat /etc/caddy/Caddyfile >"$TMP_ORIGINAL" 2>/dev/null || true
elif [[ -n "$CADDYFILE" && -f "$CADDYFILE" ]]; then
  cp "$CADDYFILE" "$TMP_ORIGINAL"
else
  : >"$TMP_ORIGINAL"
fi

detect_upstream_from_caddyfile() {
  local file="$1"
  local site="$2"
  awk -v target_site="$site" '
    function trim(s) { gsub(/^[[:space:]]+|[[:space:]]+$/, "", s); return s }
    function clean_target(t) {
      gsub(/\{.*/, "", t)
      return trim(t)
    }
    BEGIN {
      in_site = 0
      depth = 0
      site_upstream = ""
      any_upstream = ""
    }
    {
      line = $0
      sub(/^[[:space:]]*#.*/, "", line)
      if (trim(line) == "") next

      if (!in_site && index(line, "{") > 0) {
        header = line
        sub(/\{.*/, "", header)
        if (index(header, target_site) > 0) {
          in_site = 1
          depth = 1
          next
        }
      }

      n = split(line, parts, /[[:space:]]+/)
      for (i = 1; i < n; i++) {
        if (parts[i] == "reverse_proxy") {
          for (j = i + 1; j <= n; j++) {
            cand = clean_target(parts[j])
            if (cand == "" || substr(cand, 1, 1) == "/" || substr(cand, 1, 1) == "@" || substr(cand, 1, 1) == "-") {
              continue
            }
            if (in_site && site_upstream == "") site_upstream = cand
            if (any_upstream == "") any_upstream = cand
            break
          }
          break
        }
      }

      if (in_site) {
        opens = gsub(/\{/, "{", line)
        closes = gsub(/\}/, "}", line)
        depth += opens - closes
        if (depth <= 0) {
          in_site = 0
          depth = 0
        }
      }
    }
    END {
      if (site_upstream != "") print site_upstream
      else if (any_upstream != "") print any_upstream
    }
  ' "$file"
}

if [[ -z "$UPSTREAM" && -s "$TMP_ORIGINAL" ]]; then
  UPSTREAM="$(detect_upstream_from_caddyfile "$TMP_ORIGINAL" "$SITE" || true)"
fi

if [[ -z "$UPSTREAM" ]]; then
  if [[ "$MODE" == "docker" ]]; then
    UPSTREAM="backend:3000"
  else
    UPSTREAM="localhost:3000"
  fi
  warn "No reverse_proxy target found in existing Caddyfile; defaulting to '${UPSTREAM}'."
else
  log "Preserving detected Express upstream: ${UPSTREAM}"
fi

# 4. Generate updated Caddyfile preserving global options & unrelated site blocks
TMP_BLOCK="$(mktemp)"
TMP_NEW="$(mktemp)"

cat >"$TMP_BLOCK" <<EOF
# BEGIN HIMS BILLING SITE (${SITE})
${SITE} {
	encode zstd gzip

	@backend path /api /api/* /health
	handle @backend {
		reverse_proxy ${UPSTREAM}
	}

	handle /assets/* {
		root * ${WEBROOT}
		header Cache-Control "public, max-age=31536000, immutable"
		header X-Content-Type-Options "nosniff"
		file_server
	}

	handle {
		root * ${WEBROOT}
		header Cache-Control "no-cache, no-store, must-revalidate"
		header X-Content-Type-Options "nosniff"
		header Referrer-Policy "strict-origin-when-cross-origin"
		try_files {path} /index.html
		file_server
	}
}
# END HIMS BILLING SITE (${SITE})
EOF

render_updated_caddyfile() {
  local orig_file="$1"
  local block_file="$2"
  local out_file="$3"
  local site="$4"

  awk -v target_site="$site" -v block_file="$block_file" '
    function print_block() {
      while ((getline bline < block_file) > 0) {
        print bline
      }
      close(block_file)
      printed_block = 1
    }
    function is_site_header(raw,   hdr, n, i, tok) {
      hdr = raw
      sub(/#.*$/, "", hdr)
      if (index(hdr, "{") == 0) return 0
      sub(/\{.*/, "", hdr)
      n = split(hdr, toks, /[[:space:],]+/)
      for (i = 1; i <= n; i++) {
        tok = toks[i]
        gsub(/^https?:\/\//, "", tok)
        sub(/:(80|443)$/, "", tok)
        if (tok == target_site) return 1
      }
      return 0
    }
    function brace_delta(raw,   s, o, c) {
      s = raw
      sub(/^[[:space:]]*#.*/, "", s)
      o = gsub(/\{/, "{", s)
      c = gsub(/\}/, "}", s)
      return o - c
    }
    BEGIN {
      in_managed = 0
      in_site = 0
      depth = 0
      printed_block = 0
      begin_marker = "# BEGIN HIMS BILLING SITE (" target_site ")"
      end_marker   = "# END HIMS BILLING SITE (" target_site ")"
    }
    {
      if ($0 == begin_marker) {
        in_managed = 1
        if (!printed_block) print_block()
        next
      }
      if (in_managed) {
        if ($0 == end_marker) in_managed = 0
        next
      }

      if (!in_site && is_site_header($0)) {
        in_site = 1
        depth = brace_delta($0)
        if (!printed_block) print_block()
        if (depth <= 0) {
          in_site = 0
          depth = 0
        }
        next
      }

      if (in_site) {
        depth += brace_delta($0)
        if (depth <= 0) {
          in_site = 0
          depth = 0
        }
        next
      }

      print $0
    }
    END {
      if (!printed_block) {
        if (NR > 0) print ""
        print_block()
      }
    }
  ' "$orig_file" >"$out_file"
}

render_updated_caddyfile "$TMP_ORIGINAL" "$TMP_BLOCK" "$TMP_NEW" "$SITE"

if [[ "$DRY_RUN" -eq 1 ]]; then
  log "DRY RUN — no files or services modified."
  log "Mode: ${MODE} | Site: ${SITE} | Upstream: ${UPSTREAM} | Webroot: ${WEBROOT}"
  printf '\n--- Proposed Caddyfile ---\n'
  cat "$TMP_NEW"
  if [[ "$MODE" == "docker" && "$DOCKER_WEBROOT_MOUNTED" -eq 0 ]]; then
    printf '\n[NOTE] Container %s has no host mount for %s.\n' "$DOCKER_CONTAINER" "$WEBROOT"
    printf 'Live run will populate %s inside the container via docker cp and remind you to mount:\n' "$WEBROOT"
    printf '  - %s:%s:ro\n' "$WEBROOT" "$WEBROOT"
  fi
  exit 0
fi

# 5. Install static files atomically onto host webroot
STAGING_DIR="${WEBROOT}.staging.$$"
OLD_DIR="${WEBROOT}.old.$$"
rm -rf "$STAGING_DIR" "$OLD_DIR"
mkdir -p "$(dirname "$WEBROOT")" "$STAGING_DIR"
cp -R "${DIST_DIR}/." "$STAGING_DIR/"
chmod -R a+rX "$STAGING_DIR"

if [[ -d "$WEBROOT" ]]; then
  mv "$WEBROOT" "$OLD_DIR"
fi
mv "$STAGING_DIR" "$WEBROOT"
rm -rf "$OLD_DIR"

if command -v restorecon >/dev/null 2>&1; then
  restorecon -Rv "$WEBROOT" >/dev/null 2>&1 || true
fi
log "Installed static bundle to ${WEBROOT}"

# If Docker Caddy lacks a host bind mount for WEBROOT, copy into container now
if [[ "$MODE" == "docker" && "$DOCKER_WEBROOT_MOUNTED" -eq 0 ]]; then
  docker exec "$DOCKER_CONTAINER" mkdir -p "$WEBROOT"
  docker cp "${WEBROOT}/." "${DOCKER_CONTAINER}:${WEBROOT}/"
  docker exec "$DOCKER_CONTAINER" chmod -R a+rX "$WEBROOT"
  log "Copied static files into running Docker container ${DOCKER_CONTAINER}:${WEBROOT}"
fi

# 6. Backup Caddyfile, apply update, validate with automatic rollback, and reload
BACKUP_SUFFIX="bak.$(date +%Y%m%d-%H%M%S)"
CADDYFILE_BACKUP=""

rollback_caddyfile() {
  if [[ -n "$CADDYFILE_BACKUP" && -f "$CADDYFILE_BACKUP" ]]; then
    cp "$CADDYFILE_BACKUP" "$CADDYFILE"
    warn "Rolled back Caddyfile to ${CADDYFILE_BACKUP}"
  fi
}

if [[ "$MODE" == "docker" && -z "$CADDYFILE" ]]; then
  CADDYFILE_BACKUP="/tmp/Caddyfile.${BACKUP_SUFFIX}"
  cp "$TMP_ORIGINAL" "$CADDYFILE_BACKUP"
  docker cp "$TMP_NEW" "${DOCKER_CONTAINER}:/etc/caddy/Caddyfile"
  if ! docker exec "$DOCKER_CONTAINER" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
    docker cp "$CADDYFILE_BACKUP" "${DOCKER_CONTAINER}:/etc/caddy/Caddyfile"
    die "Caddyfile validation failed inside Docker container; restored original config."
  fi
  docker exec "$DOCKER_CONTAINER" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
else
  mkdir -p "$(dirname "$CADDYFILE")"
  if [[ -f "$CADDYFILE" ]]; then
    CADDYFILE_BACKUP="${CADDYFILE}.${BACKUP_SUFFIX}"
    cp "$CADDYFILE" "$CADDYFILE_BACKUP"
    log "Backed up previous Caddyfile to ${CADDYFILE_BACKUP}"
  fi
  cp "$TMP_NEW" "$CADDYFILE"
  chmod 644 "$CADDYFILE"

  if [[ "$MODE" == "docker" ]]; then
    if ! docker exec "$DOCKER_CONTAINER" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
      rollback_caddyfile
      die "Caddyfile validation failed; restored backup."
    fi
    docker exec "$DOCKER_CONTAINER" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
  else
    if ! caddy validate --config "$CADDYFILE" --adapter caddyfile; then
      rollback_caddyfile
      die "Caddyfile validation failed; restored backup."
    fi
    if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet caddy 2>/dev/null; then
      systemctl reload caddy
    elif command -v systemctl >/dev/null 2>&1; then
      systemctl restart caddy
    else
      caddy reload --config "$CADDYFILE"
    fi
  fi
fi

log "Caddy validated and reloaded cleanly."

if [[ "$MODE" == "docker" && "$DOCKER_WEBROOT_MOUNTED" -eq 0 ]]; then
  printf '\n'
  warn "Docker container '${DOCKER_CONTAINER}' does not have ${WEBROOT} mounted in its compose volumes."
  warn "Static files were copied into the running container so they work immediately, but add this volume mount"
  warn "to your docker-compose file${DOCKER_COMPOSE_FILE:+ (${DOCKER_COMPOSE_FILE})} so container rebuilds keep them:"
  printf '    volumes:\n      - %s:%s:ro\n\n' "$WEBROOT" "$WEBROOT"
fi

# 7. Verify live endpoints
if [[ "$SKIP_VERIFY" -eq 0 ]] && command -v curl >/dev/null 2>&1; then
  log "Verifying live endpoints on https://${SITE} ..."

  health_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://${SITE}/health" || true)"
  root_html="$(curl -sS --max-time 10 "https://${SITE}/" || true)"
  pay_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://${SITE}/pay/00000000-0000-0000-0000-000000000000" || true)"
  api_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://${SITE}/api" || true)"

  log "GET https://${SITE}/health -> HTTP ${health_code:-err}"
  log "GET https://${SITE}/pay/... -> HTTP ${pay_code:-err}"
  log "GET https://${SITE}/api     -> HTTP ${api_code:-err}"

  if [[ "$root_html" == *'<div id="root">'* ]]; then
    log "GET https://${SITE}/        -> HTML SPA verified (<div id=\"root\"> present)"
  else
    warn "GET https://${SITE}/ did not return expected SPA HTML; check Caddy logs."
  fi

  asset_path="$(printf '%s' "$root_html" | grep -oE '/assets/[^"'\'' ]+\.js' | head -n 1 || true)"
  if [[ -n "$asset_path" ]]; then
    asset_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://${SITE}${asset_path}" || true)"
    log "GET https://${SITE}${asset_path} -> HTTP ${asset_code:-err}"
  fi
fi

log "Setup complete. Patients can now access https://${SITE}/pay/<invoiceId> over the internet."
