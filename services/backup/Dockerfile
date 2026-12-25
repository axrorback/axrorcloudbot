# Static helper binaries, built from pinned and checksum-verified Go modules.
FROM golang:1.27-trixie AS tools
ENV CGO_ENABLED=0 GOBIN=/out
RUN go install filippo.io/age/cmd/age@v1.2.1 filippo.io/age/cmd/age-keygen@v1.2.1 \
 && go install github.com/itchyny/gojq/cmd/gojq@v0.12.17

FROM rclone/rclone:1 AS rclone
FROM redis:8-trixie AS redis

# The major version must match the server in compose.yml.
FROM postgres:17-trixie
COPY --from=tools /out/age /out/age-keygen /usr/local/bin/
COPY --from=tools /out/gojq /usr/local/bin/jq
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
COPY --from=redis /usr/local/bin/redis-cli /usr/local/bin/redis-cli
COPY --chmod=0755 bin/ /usr/local/bin/
RUN mkdir -p /backups /status && chown postgres:postgres /backups /status
ENTRYPOINT ["backup-entrypoint"]
CMD ["backup-scheduler"]
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s CMD ["backup-healthcheck"]
