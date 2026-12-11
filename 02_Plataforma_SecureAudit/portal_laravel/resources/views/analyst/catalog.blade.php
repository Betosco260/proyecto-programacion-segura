@extends('layouts.app')
@section('title', 'Catálogo de incidentes')
@section('content')
<h1 class="h3 mb-3">Catálogo de incidentes STRIDE</h1>
<div class="row g-3">
@forelse($cases as $c)
  <div class="col-md-6"><div class="card h-100 shadow-sm"><div class="card-body">
    <div class="mb-2">@include('partials.stride', ['code' => $c['stride']]) <span class="badge text-bg-light border">{{ $c['language'] }}</span></div>
    <h2 class="h5">{{ $c['title'] }}</h2>
    <p class="text-muted small">{{ \Illuminate\Support\Str::limit($c['description'], 160) }}</p>
    <a class="btn btn-primary btn-sm" href="{{ route('case.show', $c['id']) }}">Ver y enviar solución</a>
  </div></div></div>
@empty
  <p class="text-muted">No hay incidentes publicados.</p>
@endforelse
</div>
@endsection
