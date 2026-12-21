# syntax=docker/dockerfile:1
FROM composer:2 AS vendor
WORKDIR /app
COPY portal/composer.json portal/composer.lock ./
RUN composer install --no-dev --no-interaction --no-scripts --prefer-dist --optimize-autoloader

FROM node:22-slim AS assets
WORKDIR /a
RUN npm init -y >/dev/null && npm install bootstrap@5.3.3 --no-audit --no-fund

FROM php:8.4-fpm-alpine AS laravel
RUN apk add --no-cache icu-libs && docker-php-ext-install opcache >/dev/null
COPY portal/docker/php.ini /usr/local/etc/php/conf.d/zz-secureaudit.ini
COPY portal/docker/www.conf /usr/local/etc/php-fpm.d/zz-secureaudit.conf
WORKDIR /var/www/html
COPY portal/ .
COPY --from=vendor /app/vendor ./vendor
COPY --from=assets /a/node_modules/bootstrap/dist/css/bootstrap.min.css ./public/vendor/bootstrap.min.css
RUN mkdir -p storage/framework/{sessions,views,cache/data} storage/logs bootstrap/cache \
 && chown -R www-data:www-data storage bootstrap/cache && chmod -R u+rwX storage bootstrap/cache
COPY portal/docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh
USER www-data
EXPOSE 9000
ENTRYPOINT ["entrypoint.sh"]
CMD ["php-fpm", "-F"]

FROM nginxinc/nginx-unprivileged:1.27-alpine AS web
COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
RUN rm -f /etc/nginx/conf.d/default.conf
COPY infra/nginx/conf.d/ /etc/nginx/conf.d/
COPY infra/nginx/snippets/ /etc/nginx/snippets/
COPY --from=laravel /var/www/html/public /var/www/html/public
