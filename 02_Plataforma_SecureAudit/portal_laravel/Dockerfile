# syntax=docker/dockerfile:1
# Contexto de construcción: raíz del proyecto (docker compose build laravel / web)
FROM composer:2 AS vendor
WORKDIR /app
COPY portal_laravel/composer.json portal_laravel/composer.lock ./
RUN composer install --no-dev --no-interaction --no-scripts --prefer-dist --optimize-autoloader

FROM node:22-slim AS assets
WORKDIR /a
RUN npm init -y >/dev/null && npm install bootstrap@5.3.3 --no-audit --no-fund

# ---------- PHP-FPM (Laravel) ----------
FROM php:8.4-fpm-alpine AS laravel
RUN apk add --no-cache icu-libs && docker-php-ext-install opcache >/dev/null
COPY portal_laravel/docker/php.ini /usr/local/etc/php/conf.d/zz-secureaudit.ini
COPY portal_laravel/docker/www.conf /usr/local/etc/php-fpm.d/zz-secureaudit.conf
WORKDIR /var/www/html
COPY portal_laravel/ .
COPY --from=vendor /app/vendor ./vendor
COPY --from=assets /a/node_modules/bootstrap/dist/css/bootstrap.min.css ./public/vendor/bootstrap.min.css
RUN mkdir -p storage/framework/{sessions,views,cache/data} storage/logs bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache && chmod -R u+rwX storage bootstrap/cache
COPY portal_laravel/docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh
USER www-data
EXPOSE 9000
ENTRYPOINT ["entrypoint.sh"]
CMD ["php-fpm", "-F"]

# ---------- Nginx (solo archivos estáticos públicos + TLS + proxy FastCGI) ----------
FROM nginxinc/nginx-unprivileged:1.27-alpine AS web
COPY proxy_nginx/nginx.conf /etc/nginx/nginx.conf
RUN rm -f /etc/nginx/conf.d/default.conf
COPY proxy_nginx/conf.d/ /etc/nginx/conf.d/
COPY proxy_nginx/snippets/ /etc/nginx/snippets/
COPY --from=laravel /var/www/html/public /var/www/html/public
