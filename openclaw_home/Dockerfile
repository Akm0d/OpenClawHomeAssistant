FROM ghcr.io/openclaw/openclaw:2026.12.25@sha256:2bff523f847331eff41c8ab54d73fe4d98e6acd63047e9ece31dc2eab06e7eba
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light gh \
    && rm -rf /var/lib/apt/lists/*
COPY icon.png start.mjs devices.conf oauth.conf ingress.conf /opt/home/
RUN chmod 0755 /opt/home && chmod 0644 /opt/home/icon.png
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
