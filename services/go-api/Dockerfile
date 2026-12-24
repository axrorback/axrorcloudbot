FROM golang:1.27-trixie AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/... \
 && mkdir -p /out/media

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/api /out/worker /out/migrate /app/
# A new named volume takes over the owner of this directory.
COPY --from=build --chown=nonroot:nonroot /out/media /var/lib/platform/media
WORKDIR /app
USER nonroot
CMD ["/app/api"]
