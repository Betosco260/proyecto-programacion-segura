<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class EnsureAuthenticated
{
    public function handle(Request $request, Closure $next)
    {
        if (! session()->has('api_token') || ! session()->has('user')) {
            return redirect()->route('login')->with('error', 'Inicie sesión para continuar');
        }

        return $next($request);
    }
}
