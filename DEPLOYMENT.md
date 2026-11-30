# Deployment Guide (OCI Ubuntu VM)

This guide covers deploying the Karnataka APMC Mandi Price & Voice Analytics Platform on an Oracle Cloud Infrastructure (OCI) Ubuntu VM using Docker Compose and Caddy as a reverse proxy.

## 1. Prerequisites & Environment Setup
1. Clone the repository and configure your environment variables:
   ```bash
   cp .env.example .env
   ```
2. Populate `.env` with your API keys (`DATA_GOV_API_KEY`, `GEMINI_API_KEY`, etc.).

## 2. Docker Compose Build & Database Setup
1. Build and start all containers in detached mode:
   ```bash
   docker compose up -d --build
   ```
2. Run database migrations to set up the schema:
   ```bash
   docker compose exec backend alembic upgrade head
   ```
3. Run the idempotent seeders to load APMCs, historical mandi prices, and Karnataka pincodes:
   ```bash
   docker compose exec backend python -m app.seed
   ```

## 3. OCI Ubuntu Firewall (iptables) Configuration
OCI Ubuntu instances enforce strict default iptables rules with a REJECT rule. To allow incoming HTTP (80) and HTTPS (443) traffic, insert the allow rules **above** the default REJECT rule (typically at line 5):

```bash
sudo iptables -I INPUT 5 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 5 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

## 4. Caddy Reverse Proxy Configuration
Install Caddy and configure `/etc/caddy/Caddyfile` to serve `kar-agri-prices.duckdns.org`, proxying API requests to the FastAPI backend (`localhost:8000`) and frontend traffic to Vite (`localhost:5173`).

Example `/etc/caddy/Caddyfile`:

```caddyfile
kar-agri-prices.duckdns.org {
    # Proxy API requests to FastAPI backend
    handle_path /api/* {
        reverse_proxy localhost:8000
    }

    # Proxy frontend requests to Vite dev server / static build
    handle {
        reverse_proxy localhost:5173
    }
}
```

Reload Caddy to apply changes:
```bash
sudo systemctl reload caddy
```
