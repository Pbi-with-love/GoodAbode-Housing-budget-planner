# The VM has no Rust toolchain, so the binary is compiled inside the build stage
# and only the resulting executable is copied into the runtime image.

FROM rust:1-slim-bookworm AS build

WORKDIR /app

# Dependencies first so a source-only change does not refetch every crate.
COPY Cargo.toml Cargo.lock ./
COPY src ./src
# The backend applies these SQL migrations at startup, so they must ship in the
# image as well.
COPY migrations ./migrations

RUN cargo build --release --locked


FROM debian:bookworm-slim AS runtime

RUN useradd --create-home --uid 10001 app

COPY --from=build /app/target/release/backend /usr/local/bin/backend

USER app

# Loopback by default in local development; containers must listen on all
# interfaces so the frontend container can reach the API.
ENV BIND_ADDRESS=0.0.0.0:3000
EXPOSE 3000

CMD ["backend"]
