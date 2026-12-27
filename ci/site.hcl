# Nomad job for the production container.
job "interior-planner" {
  datacenters = ["test"]
  type = "service"

  group "interior-planner-group" {
    count = 1

    network {
      port "http" {
        static = 7081
        to     = 7080
      }
    }

    task "run" {
      driver = "docker"

      vault {
        policies = ["concourse"]
      }

      config {
        image    = "registry.traderapp.nl/interiorplanner:latest"
        hostname = "interiorplanner"
        ports    = ["http"]
        # The SQLite database and its backups live on /data; mount a persistent host path there.
        volumes  = ["local/.env:/server/.env", "/home/alex/dockerfiles/interiorplanner/data/:/data"]
        network_mode = "tradernet"
      }

      restart {
        attempts = 10
        interval = "5m"
        delay    = "25s"
        mode     = "delay"
      }

      resources {
        cpu    = 256
        # 3D pictures for the MCP connector take the most: some 325 MB after a series, up to about 630 MB for
        # a room full of very heavy 3D models.
        memory = 1024
      }

      # Rendered from Vault into the .env Bun loads at boot. See server/.env.example for every key.
      template {
        data = <<EOF
{{ with secret "ci-cd/interiorplanner" }}
DEPLOYMENT_ENV=prod
PORT=7080
PUBLIC_URL=https://interieurplanner.com
LOG_OUTPUT_JSON=true
LOG_OUTPUT_DEBUG=false
SQLITE_PATH=/data/app.sqlite3
OTEL_EXPORTER_OTLP_LOGS_ENDPOINT=https://interieurplanner.com/otel/v1/logs
OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=https://interieurplanner.com/otel/v1/traces
OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=https://interieurplanner.com/otel/v1/metrics
JWT_SECRET="{{ .Data.data.JWT_SECRET }}"
ADMIN_USER="{{ .Data.data.ADMIN_USER }}"
SMTP_HOST="{{ .Data.data.SMTP_HOST }}"
SMTP_PORT=587
SMTP_USER="{{ .Data.data.SMTP_USER }}"
SMTP_PASS="{{ .Data.data.SMTP_PASS }}"
SMTP_FROM="InterieurPlanner <noreply@interieurplanner.com>"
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
