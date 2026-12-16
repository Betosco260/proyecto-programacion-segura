@extends('layouts.app')
@section('title', 'Bitácora')
@section('content')
<div class="d-flex justify-content-between align-items-center mb-3">
  <h1 class="h3 mb-0">Bitácora de auditoría</h1>
  <form method="post" action="{{ route('auditor.log.verify') }}">@csrf
    <button class="btn btn-primary">Verificar integridad de la cadena</button>
  </form>
</div>

@if(session('verification'))
  @php($v = session('verification'))
  @if($v['ok'])
    <div class="alert alert-success">Cadena íntegra: se verificaron {{ $v['total'] }} registros y ninguno fue alterado.</div>
  @else
    <div class="alert alert-danger">Cadena rota en el registro #{{ $v['brokenAt'] }}. Se revisaron {{ $v['total'] }} registros. Ese registro, o uno anterior, fue alterado o borrado.</div>
  @endif
@endif

<form method="get" action="{{ route('auditor.log') }}" class="row g-2 mb-3">
  <div class="col-auto">
    <select name="outcome" class="form-select form-select-sm" aria-label="Filtrar por resultado">
      <option value="">Todos los resultados</option>
      @foreach(['ok' => 'Correcto', 'denied' => 'Denegado', 'error' => 'Error'] as $value => $label)
        <option value="{{ $value }}" @selected($outcome === $value)>{{ $label }}</option>
      @endforeach
    </select>
  </div>
  <div class="col-auto"><button class="btn btn-outline-secondary btn-sm">Filtrar</button></div>
</form>

<div class="card shadow-sm"><div class="table-responsive"><table class="table table-sm align-middle mb-0">
<thead><tr><th>#</th><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>Resultado</th><th>IP</th><th>Detalle</th><th>Hash</th></tr></thead><tbody>
@forelse($rows as $r)
<tr>
  <td>{{ $r['id'] }}</td>
  <td class="text-nowrap">{{ \Carbon\Carbon::parse($r['created_at'])->timezone(config('app.timezone'))->format('Y-m-d H:i:s') }}</td>
  <td>{{ $r['username'] ?? '—' }}</td>
  <td><code>{{ $r['action'] }}</code></td>
  <td>{{ $r['entity'] ? $r['entity'].($r['entity_id'] ? ' #'.$r['entity_id'] : '') : '—' }}</td>
  <td>
    @if($r['outcome'] === 'ok') <span class="badge text-bg-success">Correcto</span>
    @elseif($r['outcome'] === 'denied') <span class="badge text-bg-danger">Denegado</span>
    @else <span class="badge text-bg-warning">{{ $r['outcome'] }}</span>
    @endif
  </td>
  <td>{{ $r['ip'] ?? '—' }}</td>
  <td class="text-break">{{ $r['detail'] ?? '' }}</td>
  <td><code>{{ $r['hash_corto'] }}</code></td>
</tr>
@empty
<tr><td colspan="9" class="text-center text-muted py-4">No hay registros.</td></tr>
@endforelse
</tbody></table></div></div>

@if($nextBefore)
  <div class="mt-3">
    <a class="btn btn-outline-secondary btn-sm" href="{{ route('auditor.log', array_filter(['before' => $nextBefore, 'outcome' => $outcome])) }}">Ver registros más antiguos</a>
  </div>
@endif
@endsection
