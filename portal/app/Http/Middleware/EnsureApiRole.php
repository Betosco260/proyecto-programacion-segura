<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

// El rol de sesión controla la navegación. Express debe autorizar cada solicitud con el rol vigente.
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
