FROM debian:trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 coreutils util-linux procps \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd -g 20001 sandbox && useradd -u 20001 -g 20001 -M -d /nonexistent -s /usr/sbin/nologin sandbox
# Los puntos de montaje deben existir en la imagen porque la raíz se ejecuta en modo de solo lectura.
RUN find / -xdev -type f \( -perm -4000 -o -perm -2000 \) -exec chmod a-s {} + \
 && mkdir -p /work /srv/target && chmod 0755 /work /srv/target
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONHASHSEED=random
COPY harness.py run-solution /harness/
RUN chmod 0555 /harness/harness.py /harness/run-solution && chown -R root:root /harness
HEALTHCHECK NONE
ENTRYPOINT ["python3", "-I", "-B", "/harness/harness.py"]
