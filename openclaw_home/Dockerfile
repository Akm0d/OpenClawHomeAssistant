FROM ghcr.io/openclaw/openclaw:2026.12.20@sha256:d6eae95692e01023b55f08c3e2ef50f3cb57162428fa0bb013a310a98e026284
USER root
RUN apt-get update && apt-get install -y --no-install-recommends nginx-light \
    && rm -rf /var/lib/apt/lists/*
COPY icon.png start.mjs devices.conf oauth.conf ingress.conf /opt/home/
RUN chmod 0755 /opt/home && chmod 0644 /opt/home/icon.png
ENV HOME=/data/home
ENTRYPOINT ["tini", "-g", "--", "node", "/opt/home/start.mjs"]
CMD []
