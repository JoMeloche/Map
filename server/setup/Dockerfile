FROM ghcr.io/protomaps/go-pmtiles:latest AS pmtiles

FROM ghcr.io/valhalla/valhalla:3.9.3
USER root
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl lbzip2 osmium-tool \
  && rm -rf /var/lib/apt/lists/*
COPY --from=pmtiles /go-pmtiles /usr/local/bin/pmtiles
COPY setup.sh country.osm /setup/
ENTRYPOINT ["bash", "/setup/setup.sh"]
