<?php

use App\Http\Middleware\EnsureApiRole;
use App\Http\Middleware\EnsureAuthenticated;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Detrás de Nginx: confiar en X-Forwarded-* para detectar HTTPS e IP real.
        $middleware->trustProxies(at: '*');
        $middleware->alias([
            'api.auth' => EnsureAuthenticated::class,
            'api.role' => EnsureApiRole::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();
