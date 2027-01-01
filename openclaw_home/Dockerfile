FROM ghcr.io/openclaw/openclaw:2026.12.26@sha256:3769edc15332de597516537340d26577b47ffdc10b39983243740467125272da
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light gh \
    && rm -rf /var/lib/apt/lists/*
COPY icon.png start.mjs devices.conf oauth.conf ingress.conf /opt/home/
RUN chmod 0755 /opt/home && chmod 0644 /opt/home/icon.png
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
