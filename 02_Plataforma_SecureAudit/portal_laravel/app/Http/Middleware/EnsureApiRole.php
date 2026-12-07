<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/** Solo ayuda a la navegación (UX): la autorización real la hace Express con el JWT. */
class EnsureApiRole
{
    public function handle(Request $request, Closure $next, string $role)
    {
        if (session('user.role') !== $role) {
            abort(403, 'No tiene permisos para esta sección');
        }

        return $next($request);
    }
}
