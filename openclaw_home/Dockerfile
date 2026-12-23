FROM ghcr.io/openclaw/openclaw:2026.12.18@sha256:8a6713e6a364ef4d624b4847e53839b2f637b93f07410e8aaae81feff6d8b8fb
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light \
    && rm -rf /var/lib/apt/lists/*
COPY start.mjs ingress.conf /opt/home/
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
