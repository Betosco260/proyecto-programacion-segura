<?php

namespace App\Http\Controllers;

use App\Services\ApiClient;
use Illuminate\Http\Request;

class AuthController extends Controller
{
    public function __construct(private ApiClient $api) {}

    public function showLogin()
    {
        return view('auth.login');
    }

    public function login(Request $request)
    {
        $data = $request->validate([
            'username' => ['required', 'string', 'min:3', 'max:40'],
            'password' => ['required', 'string', 'max:128'],
        ]);

        $result = $this->api->post('/auth/login', $data);
        if (! $result->ok()) {
            return back()->withInput($request->only('username'))->with('error', $result->errorMessage());
        }

        // Renovar el identificador al autenticar evita la fijación de sesión.
        $request->session()->regenerate();
        $request->session()->put('api_token', $result->data['token']);
        $request->session()->put('user', $result->data['user']);

        return redirect()->route($result->data['user']['role'] === 'auditor' ? 'console' : 'catalog');
    }

    public function showRegister()
    {
        return view('auth.register');
    }

    public function register(Request $request)
    {
        $data = $request->validate([
            'username' => ['required', 'regex:/^[a-zA-Z0-9_.-]{3,40}$/'],
            'full_name' => ['required', 'string', 'min:3', 'max:120'],
            'password' => ['required', 'string', 'min:10', 'max:128', 'confirmed'],
        ]);

        $result = $this->api->post('/auth/register', $data);
        if (! $result->ok()) {
            return back()->withInput($request->only('username', 'full_name'))->with('error', $result->errorMessage());
        }

        return redirect()->route('login')->with('status', 'Cuenta de Analista creada. Inicie sesión.');
    }

    public function showAccount()
    {
        return view('auth.account');
    }

    public function changePassword(Request $request)
    {
        $data = $request->validate([
            'current_password' => ['required', 'string', 'max:128'],
            'new_password' => ['required', 'string', 'min:10', 'max:128', 'confirmed'],
        ]);
        $result = $this->api->post('/auth/password', $data);

        if (! $result->ok()) {
            return back()->with('error', $result->errorMessage());
        }

        return $this->logout($request)->with('status', 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.');
    }

    public function logout(Request $request)
    {
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('login');
    }
}
