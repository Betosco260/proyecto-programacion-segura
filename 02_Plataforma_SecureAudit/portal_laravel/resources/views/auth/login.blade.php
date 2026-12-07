@extends('layouts.app')
@section('title', 'Iniciar sesión')
@section('content')
<div class="row justify-content-center"><div class="col-md-5">
  <div class="card shadow-sm"><div class="card-body p-4">
    <h1 class="h4 mb-3">Plataforma de Auditoría STRIDE</h1>
    <form method="post" action="{{ route('login') }}">
      @csrf
      <div class="mb-3"><label class="form-label" for="username">Usuario</label>
        <input class="form-control" id="username" name="username" value="{{ old('username') }}" required autocomplete="username"></div>
      <div class="mb-3"><label class="form-label" for="password">Contraseña</label>
        <input class="form-control" id="password" type="password" name="password" required autocomplete="current-password"></div>
      <button class="btn btn-primary w-100">Entrar</button>
    </form>
    <p class="small text-muted mt-3 mb-0">¿Eres Analista y no tienes cuenta? <a href="{{ route('register') }}">Regístrate</a></p>
  </div></div>
</div></div>
@endsection
