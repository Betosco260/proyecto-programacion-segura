@extends('layouts.app')
@section('title', 'Incidentes')
@section('content')
<div class="d-flex justify-content-between mb-3"><h1 class="h3">Incidentes y requerimientos STRIDE</h1>
  <a class="btn btn-primary" href="{{ route('auditor.create') }}">+ Nuevo incidente</a></div>
<div class="card shadow-sm"><table class="table align-middle mb-0">
<thead><tr><th>#</th><th>Título</th><th>STRIDE</th><th>Lenguaje</th><th>Estado</th><th></th></tr></thead><tbody>
@foreach($cases as $c)
<tr><td>{{ $c['id'] }}</td><td>{{ $c['title'] }}</td><td>@include('partials.stride', ['code' => $c['stride']])</td><td>{{ $c['language'] }}</td>
  <td>{!! $c['published'] ? '<span class="badge text-bg-success">Publicado</span>' : '<span class="badge text-bg-secondary">Borrador</span>' !!}</td>
  <td class="text-end">
    <a class="btn btn-outline-primary btn-sm" href="{{ route('auditor.edit', $c['id']) }}">Editar</a>
    <a class="btn btn-outline-secondary btn-sm" href="{{ route('submissions.index', ['case_id' => $c['id']]) }}">Intentos</a>
    <form class="d-inline" method="post" action="{{ route('auditor.publish', $c['id']) }}">@csrf
      <input type="hidden" name="published" value="{{ $c['published'] ? 0 : 1 }}">
      <button class="btn btn-outline-warning btn-sm">{{ $c['published'] ? 'Despublicar' : 'Publicar' }}</button></form>
  </td></tr>
@endforeach
</tbody></table></div>
@endsection
