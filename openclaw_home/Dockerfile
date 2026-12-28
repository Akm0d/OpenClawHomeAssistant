FROM ghcr.io/openclaw/openclaw:2026.12.21@sha256:38464f4e1e145342bb937df81968ef6883ecd02e8db7acb71a1cbf0c00a4d791
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light gh \
    && rm -rf /var/lib/apt/lists/*
COPY icon.png start.mjs devices.conf oauth.conf ingress.conf /opt/home/
RUN chmod 0755 /opt/home && chmod 0644 /opt/home/icon.png
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
