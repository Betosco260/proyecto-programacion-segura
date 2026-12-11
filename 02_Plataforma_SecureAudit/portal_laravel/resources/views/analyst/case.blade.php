@extends('layouts.app')
@section('title', $case['title'])
@section('content')
<a href="{{ route('catalog') }}" class="small">← Catálogo</a>
<div class="card shadow-sm mt-2 mb-4"><div class="card-body">
  <div class="mb-2">@include('partials.stride', ['code' => $case['stride']]) <span class="badge text-bg-light border">{{ $case['language'] }}</span>
    <span class="badge text-bg-light border">límite {{ $case['timeout_seconds'] }} s</span></div>
  <h1 class="h4">{{ $case['title'] }}</h1>
  <p class="mb-0">{{ $case['description'] }}</p>
</div></div>
<div class="card shadow-sm"><div class="card-body">
  <h2 class="h5">Enviar propuesta de remediación</h2>
  <form method="post" action="{{ route('case.submit', $case['id']) }}" enctype="multipart/form-data">
    @csrf
    <div class="mb-3"><label class="form-label" for="script">Script ({{ $case['language'] === 'python' ? '.py' : '.sh' }}, máx. 100 KB)</label>
      <input class="form-control" id="script" type="file" name="script" accept="{{ $case['language'] === 'python' ? '.py' : '.sh' }}" required></div>
    <div class="mb-3"><label class="form-label" for="document">Documento de análisis (opcional: pdf, docx, txt, md; máx. 2 MB)</label>
      <input class="form-control" id="document" type="file" name="document" accept=".pdf,.docx,.txt,.md"></div>
    <button class="btn btn-success">Enviar a auditoría</button>
  </form>
</div></div>
@endsection
