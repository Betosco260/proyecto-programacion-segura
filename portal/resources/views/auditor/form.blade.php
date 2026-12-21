@extends('layouts.app')
@section('title', $case ? 'Editar incidente' : 'Nuevo incidente')
@php $v = fn ($k, $d = '') => old($k, $case[$k] ?? $d); @endphp
@section('content')
<h1 class="h3 mb-3">{{ $case ? 'Editar incidente #'.$case['id'] : 'Nuevo incidente STRIDE' }}</h1>
<form method="post" action="{{ $case ? route('auditor.update', $case['id']) : route('auditor.store') }}">
  @csrf @if($case) @method('PUT') @endif
  <div class="row g-3">
    <div class="col-md-8"><label class="form-label" for="title">Título</label><input class="form-control" id="title" name="title" value="{{ $v('title') }}" required></div>
    <div class="col-md-2"><label class="form-label" for="stride">STRIDE</label>
      <select class="form-select" id="stride" name="stride">@foreach(['S','T','R','I','D','E'] as $k)<option @selected($v('stride','E')===$k)>{{ $k }}</option>@endforeach</select></div>
    <div class="col-md-2"><label class="form-label" for="language">Lenguaje</label>
      <select class="form-select" id="language" name="language">@foreach(['bash','python'] as $k)<option @selected($v('language','bash')===$k)>{{ $k }}</option>@endforeach</select></div>
    <div class="col-12"><label class="form-label" for="description">Descripción de la amenaza</label><textarea class="form-control" id="description" name="description" rows="3" required>{{ $v('description') }}</textarea></div>
    <div class="col-md-6"><label class="form-label" for="init_script">Script de inicialización del escenario (Bash)</label><textarea class="form-control code-input" id="init_script" name="init_script" rows="8" required>{{ $v('init_script', "#!/bin/bash\nmkdir -p /srv/target\n") }}</textarea></div>
    <div class="col-md-6"><label class="form-label" for="final_script">Verificación del estado final (exit 0 = remediado)</label><textarea class="form-control code-input" id="final_script" name="final_script" rows="8" required>{{ $v('final_script', "#!/bin/bash\n") }}</textarea></div>
    <div class="col-md-6"><label class="form-label" for="sanitize_script">Verificación de sanitización (usa $RUN_SOLUTION)</label><textarea class="form-control code-input" id="sanitize_script" name="sanitize_script" rows="8" required>{{ $v('sanitize_script', "#!/bin/bash\n") }}</textarea></div>
    <div class="col-md-6">
      <label class="form-label" for="validation_input">Entradas de validación (stdin)</label><textarea class="form-control code-input mb-2" id="validation_input" name="validation_input" rows="3">{{ $v('validation_input') }}</textarea>
      <label class="form-label" for="expected_output">Salida esperada</label><textarea class="form-control code-input" id="expected_output" name="expected_output" rows="3" required>{{ $v('expected_output') }}</textarea>
    </div>
    <div class="col-md-3"><label class="form-label" for="timeout_seconds">Tiempo límite (1–30 s)</label><input class="form-control" id="timeout_seconds" type="number" min="1" max="30" name="timeout_seconds" value="{{ $v('timeout_seconds', 10) }}" required></div>
    <div class="col-md-3 d-flex align-items-end"><div class="form-check"><input class="form-check-input" type="checkbox" id="published" name="published" value="1" @checked($v('published', 1))><label class="form-check-label" for="published">Publicado</label></div></div>
  </div>
  <button class="btn btn-primary mt-3">Guardar incidente</button>
</form>
@endsection
