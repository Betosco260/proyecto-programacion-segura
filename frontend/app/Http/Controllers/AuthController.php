<?php

namespace App\Http\Controllers;

use App\Services\ExpressApiService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

// Controlador para iniciar y cerrar sesion usando Express y JWT
class AuthController extends Controller
{
    public function __construct(
        private readonly ExpressApiService $api
    ) {}

    // Muestra la pantalla de login si no hay sesion activa
    public function showLogin(Request $request): View|RedirectResponse
    {
        if ($request->session()->has('jwt_token')) {
            return redirect()->route('incidents.index');
        }

        return view('auth.login');
    }

    // Valida el formulario, pide el JWT a Express y lo guarda en la sesion del servidor
    public function login(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email', 'max:150'],
            'password' => ['required', 'string', 'min:6', 'max:128'],
        ]);

        try {
            $response = $this->api->login(
                $credentials['email'],
                $credentials['password']
            );
        } catch (ConnectionException) {
            return back()
                ->withInput($request->only('email'))
                ->withErrors(['auth' => 'No se pudo conectar con la API de Express.']);
        }

        if (! $response->successful()) {
            $message = $response->json('message', 'Credenciales invalidas o acceso denegado.');

            return back()
                ->withInput($request->only('email'))
                ->withErrors(['auth' => $message]);
        }

        $data = $response->json();
        $token = $data['token'] ?? $data['access_token'] ?? null;

        if (! is_string($token) || $token === '') {
            return back()
                ->withInput($request->only('email'))
                ->withErrors(['auth' => 'La API no devolvio un token JWT valido.']);
        }

        // Regenera el id de sesion para evitar fijacion de sesion
        $request->session()->regenerate();
        $request->session()->put('jwt_token', $token);
        $request->session()->put('user', [
            'name' => $data['user']['name'] ?? $credentials['email'],
            'email' => $data['user']['email'] ?? $credentials['email'],
            'role' => $data['user']['role'] ?? 'analista',
        ]);

        return redirect()->route('incidents.index');
    }

    // Invalida la sesion web y regenera el token CSRF
    public function logout(Request $request): RedirectResponse
    {
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()
            ->route('login')
            ->with('status', 'Sesion cerrada correctamente.');
    }
}
