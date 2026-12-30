FROM ghcr.io/openclaw/openclaw:2026.12.24@sha256:64a7b4e0aea60590a18c7c9d4361985adada95776f295b78c30b3cb457f55017
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light gh \
    && rm -rf /var/lib/apt/lists/*
COPY icon.png start.mjs devices.conf oauth.conf ingress.conf /opt/home/
RUN chmod 0755 /opt/home && chmod 0644 /opt/home/icon.png
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
