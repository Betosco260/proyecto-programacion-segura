@extends('layouts.app')
@section('title', 'Mi cuenta')
@section('content')
<div class="row justify-content-center"><div class="col-md-5"><div class="card shadow-sm"><div class="card-body p-4">
  <h1 class="h4 mb-3">Cambiar contraseña</h1>
  <form method="post" action="{{ route('account.password') }}">
    @csrf
    <div class="mb-3"><label class="form-label" for="current_password">Contraseña actual</label><input class="form-control" id="current_password" type="password" name="current_password" required autocomplete="current-password"></div>
    <div class="mb-3"><label class="form-label" for="new_password">Nueva contraseña (mín. 10, mayúscula, minúscula y número)</label><input class="form-control" id="new_password" type="password" name="new_password" required minlength="10" autocomplete="new-password"></div>
    <div class="mb-3"><label class="form-label" for="new_password_confirmation">Confirmar</label><input class="form-control" id="new_password_confirmation" type="password" name="new_password_confirmation" required autocomplete="new-password"></div>
    <button class="btn btn-primary">Actualizar</button>
  </form>
</div></div></div></div>
@endsection
