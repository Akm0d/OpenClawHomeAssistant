FROM ghcr.io/openclaw/openclaw:2026.12.17
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light \
    && rm -rf /var/lib/apt/lists/*
COPY start.mjs ingress.conf /opt/home/
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
