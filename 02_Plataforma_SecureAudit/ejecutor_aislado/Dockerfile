# Imagen del contenedor de ejecución aislada (1.7). Un contenedor NUEVO por auditoría.
FROM debian:trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 coreutils util-linux procps \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd -g 20001 sandbox && useradd -u 20001 -g 20001 -M -d /nonexistent -s /usr/sbin/nologin sandbox
COPY harness.py run-solution /harness/
RUN chmod 0555 /harness/harness.py /harness/run-solution && chown -R root:root /harness
ENTRYPOINT ["python3", "-I", "-B", "/harness/harness.py"]
