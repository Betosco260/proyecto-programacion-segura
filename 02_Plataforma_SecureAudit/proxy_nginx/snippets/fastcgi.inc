# Reenvío de peticiones PHP al contenedor laravel (PHP-FPM).
include fastcgi_params;
fastcgi_pass laravel:9000;
fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
fastcgi_hide_header X-Powered-By;
