# Nomad job for the production container. Template only: replace the example.com placeholders and
# the Vault path, or delete this file if you deploy another way.
job "interior-planner" {
  datacenters = ["dc1"]
  type = "service"

  group "interior-planner-group" {
    count = 1

    network {
      port "http" {
        static = 7080
        to     = 7080
      }
    }

    task "run" {
      driver = "docker"

      vault {
        policies = ["interior-planner"]
      }

      config {
        image    = "registry.example.com/interior-planner:latest"
        hostname = "interior-planner"
        ports    = ["http"]
        # The SQLite database and its backups live on /data; mount a persistent host path there.
        volumes  = ["local/.env:/server/.env", "/srv/interior-planner/data/:/data"]
      }

      restart {
        attempts = 10
        interval = "5m"
        delay    = "25s"
        mode     = "delay"
      }

      resources {
        cpu    = 64
        memory = 128
      }

      # Rendered from Vault into the .env Bun loads at boot. See server/.env.example for every key.
      template {
        data = <<EOF
{{ with secret "secret/data/interior-planner" }}
DEPLOYMENT_ENV=prod
PORT=7080
PUBLIC_URL=https://www.example.com
LOG_OUTPUT_JSON=true
LOG_OUTPUT_DEBUG=false
SQLITE_PATH=/data/app.sqlite3
OTEL_EXPORTER_OTLP_LOGS_ENDPOINT=https://otel.example.com/v1/logs
OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=https://otel.example.com/v1/traces
OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=https://otel.example.com/v1/metrics
JWT_SECRET="{{ .Data.data.JWT_SECRET }}"
ADMIN_USER="{{ .Data.data.ADMIN_USER }}"
SMTP_HOST="{{ .Data.data.SMTP_HOST }}"
SMTP_PORT=587
SMTP_USER="{{ .Data.data.SMTP_USER }}"
SMTP_PASS="{{ .Data.data.SMTP_PASS }}"
CRON_SECRET="{{ .Data.data.CRON_SECRET }}"
ENCRYPTION_KEY="{{ .Data.data.ENCRYPTION_KEY }}"
{{ end }}
EOF

        destination = "local/.env"
        env         = true
      }
    }
  }
}
