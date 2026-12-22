@extends('layouts.app')
@section('title', 'Intento #'.$s['id'])
@section('head')
@if($pending)<meta http-equiv="refresh" content="3">@endif
@endsection
@section('content')
<h1 class="h3">Intento #{{ $s['id'] }} @include('partials.status', ['status' => $s['status']])</h1>
<p class="text-muted">{{ $s['case_title'] }} · {{ $s['username'] }} · {{ \Carbon\Carbon::parse($s['created_at'])->format('Y-m-d H:i:s') }}
  @if(($s['duration_ms'] ?? null) !== null) · {{ $s['duration_ms'] }} ms @endif</p>
@if($pending)<div class="alert alert-info">La auditoría se está procesando en segundo plano… esta página se actualiza sola.</div>@endif
@if($s['failure_reason'])<div class="alert alert-danger"><strong>Auditoría Fallida:</strong> {{ $s['failure_reason'] }}</div>@endif
@if(!empty($s['stages']['stages']))
<div class="card shadow-sm mb-3"><div class="card-header">Secuencia de evaluación</div>
<ul class="list-group list-group-flush">
@foreach($s['stages']['stages'] as $st)
  <li class="list-group-item d-flex justify-content-between"><span><strong>{{ $st['name'] }}</strong><br><span class="small text-muted">{{ $st['message'] }}</span></span>
    <span>{!! $st['ok'] ? '<span class="badge text-bg-success">OK</span>' : '<span class="badge text-bg-danger">FALLA</span>' !!}</span></li>
@endforeach
</ul></div>
@endif
@if(!empty($s['static_findings']))
<div class="card shadow-sm mb-3"><div class="card-header">Evaluación estática (1.5): hallazgos (los marcados como RECHAZO bloquean el envío)</div>
<table class="table table-sm mb-0"><thead><tr><th>Regla</th><th>Severidad</th><th>Ubicación</th><th>Hallazgo</th></tr></thead><tbody>
@foreach($s['static_findings'] as $f)
  <tr><td>{{ $f['rule'] }}{{ ($f['severity'] ?? '') === 'crítica' || !empty($f['blocking']) ? ' (RECHAZO)' : '' }}</td><td>{{ $f['severity'] }}</td><td>línea {{ $f['line'] }}</td><td>{{ $f['message'] }}</td></tr>
@endforeach</tbody></table></div>
@endif
@if(!empty($s['stages']['stdout']))
<div class="card shadow-sm mb-3"><div class="card-header">Salida del script</div><pre class="p-3 mb-0 code-box">{{ $s['stages']['stdout'] }}</pre></div>
@endif
@if(!empty($s['stages']['stderr']))
<div class="card shadow-sm mb-3"><div class="card-header">Errores (stderr)</div><pre class="p-3 mb-0 code-box">{{ $s['stages']['stderr'] }}</pre></div>
@endif
@if($source)
<div class="card shadow-sm mb-3"><div class="card-header">Código enviado: {{ $source['name'] }} <span class="small text-muted">sha256 {{ substr($source['sha256'], 0, 16) }}…</span></div>
  <pre class="p-3 mb-0 code-box">{{ $source['content'] }}</pre></div>
@endif
<a class="btn btn-primary btn-sm" href="{{ route('submissions.report', $s['id']) }}">Descargar reporte (.txt)</a>
<a class="btn btn-outline-secondary btn-sm" href="{{ route('submissions.document', $s['id']) }}">Descargar documento adjunto</a>
@endsection
