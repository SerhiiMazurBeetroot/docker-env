# Local certificates for the nginx-mkcert container: docker-gen watches the running
# containers, mkcert makes one certificate per VIRTUAL_HOST. Native on amd64 and arm64.
ARG DOCKER_GEN_IMAGE=nginxproxy/docker-gen:0.18
# LTS until 2031. mkcert, certutil (Firefox and Chrome on Linux) and update-ca-certificates.
ARG UBUNTU_IMAGE=ubuntu:26.04

FROM ${DOCKER_GEN_IMAGE} AS dockergen

FROM ${UBUNTU_IMAGE}
COPY --from=dockergen /usr/local/bin/docker-gen /usr/local/bin/docker-gen

RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates libnss3-tools mkcert \
	&& rm -rf /var/lib/apt/lists/*

COPY app/ /app/

ENV DOCKER_HOST=unix:///var/run/docker.sock \
	CAROOT=/app/ca

WORKDIR /app/certs
CMD ["bash", "/app/start.sh"]
