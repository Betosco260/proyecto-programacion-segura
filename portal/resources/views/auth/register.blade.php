@extends('layouts.app')
@section('title', 'Registro de Analista')
@section('content')
<div class="row justify-content-center"><div class="col-md-5">
  <div class="card shadow-sm"><div class="card-body p-4">
    <h1 class="h4 mb-3">Registro de Analista</h1>
    <form method="post" action="{{ route('register') }}">
      @csrf
      <div class="mb-3"><label class="form-label" for="username">Usuario</label>
        <input class="form-control" id="username" name="username" value="{{ old('username') }}" required pattern="[a-zA-Z0-9_.\-]{3,40}"></div>
      <div class="mb-3"><label class="form-label" for="full_name">Nombre completo</label>
        <input class="form-control" id="full_name" name="full_name" value="{{ old('full_name') }}" required></div>
      <div class="mb-3"><label class="form-label" for="password">Contraseña (mín. 10, mayúscula, minúscula y número)</label>
        <input class="form-control" id="password" type="password" name="password" required minlength="10" autocomplete="new-password"></div>
      <div class="mb-3"><label class="form-label" for="password_confirmation">Confirmar contraseña</label>
        <input class="form-control" id="password_confirmation" type="password" name="password_confirmation" required autocomplete="new-password"></div>
      <button class="btn btn-primary w-100">Crear cuenta</button>
    </form>
  </div></div>
</div></div>
@endsection
