# The binary embeds the Bun runtime, so the runtime stage needs no Bun of its own — plain Debian is enough.
# It is still dynamically linked, but only against glibc (libc/ld-linux/libpthread/libdl/libm, max symbol
# version GLIBC_2.17); bookworm ships 2.36. No libstdc++, and nothing in the app spawns a subprocess or
# reads a file at runtime. The --platform pin is required, not cosmetic: build:linux always emits an x64
# binary, so an arm64 builder would otherwise pair it with an arm64 base and the binary could not exec.
FROM --platform=linux/amd64 debian:bookworm-slim

# ca-certificates is the one thing bun:1.4-slim gave us that bare Debian does not. Bun bundles its own root
# store and only falls back to /etc/ssl/certs on opt-in, so this is probably redundant — but it costs a few
# hundred KB, and the failure it guards against is every outbound TLS call (Postgres, OTLP, SMTP, APIs)
# dying at runtime. Drop it only after verifying a real connection in the built image.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /server

RUN mkdir -p /data

COPY server/dist/interior-planner-linux-x64 /usr/local/bin/interior-planner
COPY client/dist ./public

# The server takes no arguments, so this is a plain CMD rather than an ENTRYPOINT: ci/site.hcl passes no
# `args`, and a CMD stays overridable from the docker driver for one-off debugging.
# The working directory matters — app.ts resolves the client build as the relative path `public`, and the
# rendered .env is mounted at /server/.env, which Bun loads from the working directory.
CMD ["/usr/local/bin/interior-planner"]
