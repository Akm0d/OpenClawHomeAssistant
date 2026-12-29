FROM ghcr.io/openclaw/openclaw:2026.12.23@sha256:909fb2622dd9aa6bf7f64357ecab1a697e03cf2b708fa61ee47658e7ab4c15ae
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light gh \
    && rm -rf /var/lib/apt/lists/*
COPY icon.png start.mjs devices.conf oauth.conf ingress.conf /opt/home/
RUN chmod 0755 /opt/home && chmod 0644 /opt/home/icon.png
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
