FROM eclipse-temurin:21-jre
ARG PHOTON_VERSION=1.3.0
ADD --chmod=644 https://github.com/komoot/photon/releases/download/${PHOTON_VERSION}/photon-${PHOTON_VERSION}.jar /photon.jar
RUN apt-get update && apt-get install -y --no-install-recommends zstd curl && rm -rf /var/lib/apt/lists/*
WORKDIR /data
CMD ["java", "-Xmx2g", "-jar", "/photon.jar", "serve", "-data-dir", "/data", "-listen-ip", "0.0.0.0"]
