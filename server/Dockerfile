FROM rust:1.85-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY migrations ./migrations
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends awscli ca-certificates && rm -rf /var/lib/apt/lists/*
RUN useradd --system --uid 10001 shopline
COPY --from=builder /app/target/release/shopline-api /usr/local/bin/shopline-api
USER shopline
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/shopline-api"]
