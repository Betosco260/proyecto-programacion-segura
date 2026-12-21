<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>@yield('title', 'SecureAudit') · SecureAudit</title>
  @yield('head')
  <link rel="stylesheet" href="{{ asset('vendor/bootstrap.min.css') }}">
  <link rel="stylesheet" href="{{ asset('css/app.css') }}">
</head>
<body class="bg-body-tertiary">
<nav class="navbar navbar-expand-lg navbar-dark bg-dark mb-4">
  <div class="container">
    <a class="navbar-brand fw-bold" href="/">SecureAudit</a>
    @if(session('user'))
      <div class="navbar-nav me-auto">
        @if(session('user.role') === 'auditor')
          <a class="nav-link" href="{{ route('console') }}">Consola</a>
          <a class="nav-link" href="{{ route('auditor.cases') }}">Incidentes</a>
          <a class="nav-link" href="{{ route('submissions.index') }}">Intentos</a>
          <a class="nav-link" href="{{ route('auditor.users') }}">Usuarios</a>
          <a class="nav-link" href="{{ route('auditor.log') }}">Bitácora</a>
        @else
          <a class="nav-link" href="{{ route('catalog') }}">Catálogo</a>
          <a class="nav-link" href="{{ route('submissions.index') }}">Mis intentos</a>
        @endif
      </div>
      <form method="post" action="{{ route('logout') }}" class="d-flex align-items-center gap-2">
        @csrf
        <a class="btn btn-outline-secondary btn-sm" href="{{ route('account') }}">Mi cuenta</a>
        <span class="text-light small">{{ session('user.full_name') }} <span class="badge text-bg-secondary">{{ session('user.role') === 'auditor' ? 'Auditor' : 'Analista' }}</span></span>
        <button class="btn btn-outline-light btn-sm">Salir</button>
      </form>
    @endif
  </div>
</nav>
<main class="container pb-5">
  @if(session('status'))<div class="alert alert-success">{{ session('status') }}</div>@endif
  @if(session('error'))<div class="alert alert-danger">{{ session('error') }}</div>@endif
  @if($errors->any())<div class="alert alert-danger"><ul class="mb-0">@foreach($errors->all() as $e)<li>{{ $e }}</li>@endforeach</ul></div>@endif
  @yield('content')
</main>
</body>
</html>
