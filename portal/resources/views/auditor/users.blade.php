@extends('layouts.app')
@section('title', 'Usuarios')
@section('content')
<h1 class="h3 mb-3">Usuarios</h1>

<div class="card shadow-sm mb-4"><div class="table-responsive"><table class="table align-middle mb-0">
<thead><tr><th>#</th><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Estado</th><th>Alta</th><th></th></tr></thead><tbody>
@foreach($users as $u)
<tr>
  <td>{{ $u['id'] }}</td>
  <td>{{ $u['username'] }}</td>
  <td>{{ $u['full_name'] }}</td>
  <td>{{ $u['role'] === 'auditor' ? 'Auditor' : 'Analista' }}</td>
  <td>
    @if($u['active']) <span class="badge text-bg-success">Activo</span>
    @else <span class="badge text-bg-secondary">Desactivado</span>
    @endif
  </td>
  <td class="text-nowrap">{{ \Carbon\Carbon::parse($u['created_at'])->timezone(config('app.timezone'))->format('Y-m-d') }}</td>
  <td class="text-end">
    @if((int) session('user.id') !== (int) $u['id'])
      <form class="d-inline" method="post" action="{{ route('auditor.users.toggle', $u['id']) }}">@csrf
        <input type="hidden" name="active" value="{{ $u['active'] ? 0 : 1 }}">
        <button class="btn btn-sm {{ $u['active'] ? 'btn-outline-danger' : 'btn-outline-success' }}">{{ $u['active'] ? 'Desactivar' : 'Activar' }}</button>
      </form>
    @else
      <span class="text-muted small">Tu cuenta</span>
    @endif
  </td>
</tr>
@endforeach
</tbody></table></div></div>

<div class="card shadow-sm"><div class="card-body">
  <h2 class="h5">Crear cuenta</h2>
  <p class="text-muted small">Solo un Auditor puede crear cuentas de Auditor. El registro público solo crea Analistas.</p>
  <form method="post" action="{{ route('auditor.users.create') }}" class="row g-3" autocomplete="off">@csrf
    <div class="col-md-3">
      <label class="form-label" for="username">Usuario</label>
      <input class="form-control" id="username" name="username" value="{{ old('username') }}" required minlength="3" maxlength="40" pattern="[a-zA-Z0-9_.\-]{3,40}">
    </div>
    <div class="col-md-4">
      <label class="form-label" for="full_name">Nombre completo</label>
      <input class="form-control" id="full_name" name="full_name" value="{{ old('full_name') }}" required minlength="3" maxlength="120">
    </div>
    <div class="col-md-2">
      <label class="form-label" for="role">Rol</label>
      <select class="form-select" id="role" name="role" required>
        <option value="analyst" @selected(old('role', 'analyst') === 'analyst')>Analista</option>
        <option value="auditor" @selected(old('role') === 'auditor')>Auditor</option>
      </select>
    </div>
    <div class="col-md-3">
      <label class="form-label" for="password">Contraseña</label>
      <input class="form-control" type="password" id="password" name="password" required minlength="10" maxlength="128" autocomplete="new-password">
      <div class="form-text">10 o más caracteres, con mayúscula, minúscula y número.</div>
    </div>
    <div class="col-12"><button class="btn btn-primary">Crear cuenta</button></div>
  </form>
</div></div>
@endsection
