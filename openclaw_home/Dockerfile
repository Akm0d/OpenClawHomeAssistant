FROM ghcr.io/openclaw/openclaw:2026.12.19@sha256:be0414d511de4d7dfdf2c2be7439caccd84c96f856201d69cb1fb0aa0171e588
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light \
    && rm -rf /var/lib/apt/lists/*
COPY start.mjs ingress.conf /opt/home/
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
