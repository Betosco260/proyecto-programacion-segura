<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

// Revisa que exista un token JWT guardado en la sesion antes de entrar
class EnsureJwtSession
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->session()->has('jwt_token')) {
            return redirect()
                ->route('login')
                ->withErrors(['auth' => 'Debes iniciar sesion para continuar.']);
        }

        return $next($request);
    }
}
