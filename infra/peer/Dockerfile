FROM nervos/fiber:0.10.1@sha256:a808a66e9b3d0f8b31fc848e6a96b7e225add71213b266f01e1a5780abdfbbab AS fiber
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libstdc++6 tini && rm -rf /var/lib/apt/lists/*
COPY --from=fiber /usr/local/bin/fnn /usr/local/bin/fnn
COPY --from=fiber /usr/local/share/fiber /usr/local/share/fiber
COPY start.mjs acceptor.mjs confirmations.mjs /app/
EXPOSE 8228
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/app/start.mjs"]
