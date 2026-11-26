@extends('layouts.app')

@section('title', 'Enviar solucion - Incidente #' . $incidentId)

@section('content')
{{-- Detalle del incidente y formulario de carga de solucion --}}
<div class="mb-3">
    <a href="{{ route('incidents.index') }}" class="text-decoration-none small">
        &larr; Volver al catalogo de incidentes
    </a>
</div>

@if($apiError)
    <div class="alert alert-warning">
        {{ $apiError }}
    </div>
@endif

<div class="row g-4">
    <div class="col-lg-5">
        <div class="card border-0 shadow-sm">
            <div class="card-body p-4">
                <span class="badge bg-primary mb-2">
                    {{ $incident['stride_category'] ?? $incident['category'] ?? 'STRIDE' }}
                </span>

                <h1 class="h4 fw-bold mb-3">
                    {{ $incident['title'] ?? 'Incidente #' . $incidentId }}
                </h1>

                <p class="text-muted">
                    {{ $incident['description'] ?? 'Los detalles del incidente apareceran cuando la API de Express responda.' }}
                </p>

                @if(!empty($incident['expected_output']))
                    <hr>
                    <h2 class="h6 fw-semibold">Salida esperada</h2>
                    <pre class="bg-light p-2 rounded border small mb-0">{{ $incident['expected_output'] }}</pre>
                @endif
            </div>
        </div>
    </div>

    <div class="col-lg-7">
        <div class="card border-0 shadow-sm">
            <div class="card-body p-4">
                <h2 class="h5 fw-bold mb-1">Enviar solucion de remediacion</h2>
                <p class="text-muted small mb-4">
                    El archivo se enviara a la API de Express para evaluarlo en un entorno aislado.
                </p>

                @if($errors->any())
                    <div class="alert alert-danger py-2">
                        <ul class="mb-0 ps-3 small">
                            @foreach($errors->all() as $error)
                                <li>{{ $error }}</li>
                            @endforeach
                        </ul>
                    </div>
                @endif

                <form
                    action="{{ route('incidents.submit', $incidentId) }}"
                    method="POST"
                    enctype="multipart/form-data"
                >
                    @csrf

                    <div class="mb-3">
                        <label for="script" class="form-label fw-semibold">
                            Script de remediacion <span class="text-danger">*</span>
                        </label>
                        <input
                            type="file"
                            class="form-control @error('script') is-invalid @enderror"
                            id="script"
                            name="script"
                            accept=".sh,.py,.js,.txt"
                            required
                        >
                        <div class="form-text">
                            Formatos permitidos: .sh, .py, .js, .txt (maximo 2 MB).
                        </div>
                    </div>

                    <div class="mb-3">
                        <label for="document" class="form-label fw-semibold">
                            Documento de analisis (opcional)
                        </label>
                        <input
                            type="file"
                            class="form-control @error('document') is-invalid @enderror"
                            id="document"
                            name="document"
                            accept=".pdf,.txt,.md"
                        >
                        <div class="form-text">
                            Formatos permitidos: PDF, TXT o Markdown (maximo 5 MB).
                        </div>
                    </div>

                    <div class="mb-4">
                        <label for="notes" class="form-label fw-semibold">
                            Notas de la mitigacion (opcional)
                        </label>
                        <textarea
                            class="form-control @error('notes') is-invalid @enderror"
                            id="notes"
                            name="notes"
                            rows="4"
                            maxlength="2000"
                            placeholder="Describe brevemente que vulnerabilidad corrige tu script..."
                        >{{ old('notes') }}</textarea>
                    </div>

                    <button type="submit" class="btn btn-dark">
                        Enviar solucion para auditoria
                    </button>
                </form>
            </div>
        </div>
    </div>
</div>
@endsection
