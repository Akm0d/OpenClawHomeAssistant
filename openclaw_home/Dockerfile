FROM ghcr.io/openclaw/openclaw:2026.12.17@sha256:8501b748d5711823652a2cd10daec7db758043f1f1ba095cbbcb103fc5953790
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light \
    && rm -rf /var/lib/apt/lists/*
COPY start.mjs ingress.conf /opt/home/
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
