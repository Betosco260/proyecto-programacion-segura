@extends('layouts.app')
@section('title', 'Consola de supervisión')
@section('content')
<h1 class="h3 mb-3">Consola de supervisión</h1>
<div class="row g-3 mb-4 text-center">
  @foreach([['Intentos', $stats['totals']['total'], 'primary'], ['Aprobados', $stats['totals']['approved'] ?? 0, 'success'], ['Fallidos', $stats['totals']['failed'] ?? 0, 'danger'], ['Pendientes', $stats['totals']['pending'] ?? 0, 'warning']] as [$label, $n, $c])
  <div class="col-6 col-md-3"><div class="card border-{{ $c }} shadow-sm"><div class="card-body"><div class="display-6">{{ $n ?? 0 }}</div>{{ $label }}</div></div></div>
  @endforeach
</div>
<div class="row g-3">
  <div class="col-lg-6"><div class="card shadow-sm"><div class="card-header">Por incidente</div>
    <table class="table table-sm mb-0"><thead><tr><th>Incidente</th><th>Intentos</th><th>Aprob.</th><th>Fallid.</th></tr></thead><tbody>
    @foreach($stats['perCase'] as $c)<tr><td>{{ $c['title'] }}</td><td>{{ $c['attempts'] }}</td><td>{{ $c['approved'] ?? 0 }}</td><td>{{ $c['failed'] ?? 0 }}</td></tr>@endforeach
    </tbody></table></div></div>
  <div class="col-lg-6"><div class="card shadow-sm"><div class="card-header">Por analista</div>
    <table class="table table-sm mb-0"><thead><tr><th>Analista</th><th>Intentos</th><th>Aprobados</th></tr></thead><tbody>
    @foreach($stats['perUser'] as $u)<tr><td>{{ $u['full_name'] }} ({{ $u['username'] }})</td><td>{{ $u['attempts'] }}</td><td>{{ $u['approved'] ?? 0 }}</td></tr>@endforeach
    </tbody></table></div></div>
</div>
<h2 class="h5 mt-4">Últimos intentos</h2>
@include('partials.submissions-table', ['submissions' => $recent])
@endsection
