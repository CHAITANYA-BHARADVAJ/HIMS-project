#!/bin/bash
set -e

echo "=========================================================="
echo "🏥 HIMS Backend — EC2 Docker Compose + Caddy SSL Deployment"
echo "=========================================================="

# 1. Install Docker & Docker Compose Plugin if missing
if ! command -v docker &> /dev/null; then
    echo "📦 Installing Docker and Docker Compose Plugin..."
    sudo apt-get update
    sudo apt-get install -y ca-certificates curl gnupg lsb-release
    sudo install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    sudo chmod a+r /etc/apt/keyrings/docker.gpg
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
    sudo apt-get update
    sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    sudo usermod -aG docker "$USER"
    echo "✅ Docker installed successfully."
fi

# 2. Detect EC2 Public IP
EC2_IP=$(curl -s http://checkip.amazonaws.com || curl -s ifconfig.me || echo "")
echo "🌐 Detected EC2 Public IP: ${EC2_IP:-'<unable to auto-detect>'}"

generate_jwt_secret() {
    if command -v openssl &> /dev/null; then
        openssl rand -hex 32
    else
        head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'
    fi
}

read_env_var() {
    grep -E "^${1}=" .env 2>/dev/null | tail -n 1 | cut -d '=' -f2- | tr -d '\r' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//;s/^"//;s/"$//' || true
}

upsert_env_var() {
    (grep -v "^${1}=" .env 2>/dev/null || true) > .env.tmp && mv .env.tmp .env
    printf '%s=%s\n' "$1" "$2" >> .env
}

# 3. Check & prepare .env file
if [ ! -f .env ]; then
    echo "📝 Creating .env from .env.example..."
    cp .env.example .env

    if [ -n "$EC2_IP" ]; then
        upsert_env_var "DOMAIN" "${EC2_IP}.nip.io"
    fi

    AUTO_JWT_SECRET=$(generate_jwt_secret)
    upsert_env_var "JWT_SECRET" "$AUTO_JWT_SECRET"

    echo "⚠️  PLEASE UPDATE .env WITH YOUR REAL SUPABASE CREDENTIALS:"
    echo "    nano .env"
    echo "Then re-run this script: ./deploy-ec2.sh"
    exit 1
fi

# Ensure JWT_SECRET exists and is not left as the example placeholder (handles upgrades of older .env files)
CURRENT_JWT=$(read_env_var "JWT_SECRET")
if [ -z "$CURRENT_JWT" ] || [ "${#CURRENT_JWT}" -lt 16 ] || [ "$CURRENT_JWT" = "replace-with-a-long-random-secret-key" ]; then
    AUTO_JWT_SECRET=$(generate_jwt_secret)
    upsert_env_var "JWT_SECRET" "$AUTO_JWT_SECRET"
    echo "🔐 Auto-generated strong JWT_SECRET in backend/.env."
fi

# Auto-update placeholder DOMAIN when EC2_IP is detected
CURRENT_DOMAIN=$(read_env_var "DOMAIN")
if [ -n "$EC2_IP" ] && { [ -z "$CURRENT_DOMAIN" ] || [ "$CURRENT_DOMAIN" = "13.233.50.12.nip.io" ]; }; then
    upsert_env_var "DOMAIN" "${EC2_IP}.nip.io"
    echo "🌐 Updated DOMAIN=${EC2_IP}.nip.io in backend/.env."
fi

# Fail cleanly if Supabase credentials are still example placeholders
CURRENT_SB_URL=$(read_env_var "SUPABASE_URL")
CURRENT_SB_KEY=$(read_env_var "SUPABASE_SERVICE_ROLE_KEY")
if [ -z "$CURRENT_SB_URL" ] || [ "$CURRENT_SB_URL" = "https://your-project.supabase.co" ] || [ -z "$CURRENT_SB_KEY" ] || [ "$CURRENT_SB_KEY" = "eyJ..." ]; then
    echo "❌ Please configure real SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in $(pwd)/.env before deploying."
    exit 1
fi

# 4. Remove any corrupted buildx plugin if present
rm -f ~/.docker/cli-plugins/docker-buildx 2>/dev/null || true
sudo rm -f /usr/local/lib/docker/cli-plugins/docker-buildx 2>/dev/null || true

# 5. Prepare host webroot & deploy packaged frontend bundle if present
WEBROOT_DIR="/srv/billing-client"
TAR_BUNDLE="../deploy/ec2/out/hims-billing-ec2-setup.tar.gz"
UNPACKED_DIST="../deploy/ec2/out/hims-billing-ec2-setup/dist"
run_priv() {
    if [ "$(id -u)" -eq 0 ]; then
        "$@"
    else
        sudo "$@"
    fi
}

run_priv mkdir -p "$WEBROOT_DIR"
run_priv chmod 755 "$WEBROOT_DIR"

if [ -d "$UNPACKED_DIST" ] && [ -f "$UNPACKED_DIST/index.html" ]; then
    echo "🌐 Installing static frontend bundle from $UNPACKED_DIST -> $WEBROOT_DIR..."
    run_priv find "$WEBROOT_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
    run_priv cp -R "${UNPACKED_DIST}/." "$WEBROOT_DIR/"
    run_priv chmod -R a+rX "$WEBROOT_DIR"
elif [ -f "$TAR_BUNDLE" ]; then
    echo "🌐 Extracting static frontend bundle from $TAR_BUNDLE -> $WEBROOT_DIR..."
    TMP_EXTRACT=$(mktemp -d)
    tar -xzf "$TAR_BUNDLE" -C "$TMP_EXTRACT"
    if [ -f "$TMP_EXTRACT/hims-billing-ec2-setup/dist/index.html" ]; then
        run_priv find "$WEBROOT_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
        run_priv cp -R "$TMP_EXTRACT/hims-billing-ec2-setup/dist/." "$WEBROOT_DIR/"
        run_priv chmod -R a+rX "$WEBROOT_DIR"
    fi
    rm -rf "$TMP_EXTRACT"
else
    echo "📁 Prepared static webroot directory: $WEBROOT_DIR (no packaged frontend bundle found)"
fi

# 6. Build backend image with standard Docker build (fast and reliable)
echo "🚀 Building backend image..."
docker build -t hims-backend:latest .

# 7. Start containers with Docker Compose
echo "🚀 Starting containers (hims-backend + Caddy SSL)..."
docker compose down || true
docker compose up -d

echo "=========================================================="
echo "✅ Backend successfully deployed!"
echo "----------------------------------------------------------"
echo "📊 Check Status:      docker compose ps"
echo "📜 View Logs:         docker compose logs -f"
echo ""
echo "🔗 Access Endpoints:"
if [ -n "$EC2_IP" ]; then
    echo "  • Direct HTTP:      http://${EC2_IP}:3000/health"
    echo "  • Standard HTTP:    http://${EC2_IP}/health"
    echo "  • Automatic HTTPS:  https://${EC2_IP}.nip.io/health"
    if [ -f "$WEBROOT_DIR/index.html" ]; then
        echo "  • Frontend Web App: https://${EC2_IP}.nip.io/"
    fi
else
    echo "  • Localhost:        http://localhost:3000/health"
fi
echo ""
echo "📌 Remember to run supabase/03_auth_and_upgrades.sql in Supabase SQL Editor if upgrading an existing DB."
echo "=========================================================="
