@extends('layouts.app')

@section('title', 'Catalogo de Incidentes STRIDE')

@section('content')
{{-- Listado de incidentes STRIDE traidos desde Express --}}
<div class="d-flex justify-content-between align-items-center mb-4">
    <div>
        <h1 class="h3 fw-bold mb-1">Catalogo de Incidentes STRIDE</h1>
        <p class="text-muted mb-0">
            Selecciona un incidente para ver los detalles y enviar tu solucion de remediacion.
        </p>
    </div>
</div>

@if($apiError)
    <div class="alert alert-warning">
        {{ $apiError }}
    </div>
@endif

@if(empty($incidents))
    <div class="card border-0 shadow-sm">
        <div class="card-body text-center py-5 text-muted">
            No hay incidentes STRIDE disponibles en este momento.
        </div>
    </div>
@else
    <div class="row g-3">
        @foreach($incidents as $incident)
            <div class="col-md-6 col-lg-4">
                <div class="card h-100 border-0 shadow-sm">
                    <div class="card-body d-flex flex-column">
                        <div class="d-flex justify-content-between align-items-start mb-2">
                            <span class="badge bg-primary">
                                {{ $incident['stride_category'] ?? $incident['category'] ?? 'STRIDE' }}
                            </span>
                            <span class="badge bg-light text-dark border">
                                #{{ $incident['id'] ?? 'N/A' }}
                            </span>
                        </div>

                        <h2 class="h5 card-title fw-semibold">
                            {{ $incident['title'] ?? 'Incidente sin titulo' }}
                        </h2>

                        <p class="card-text text-muted small flex-grow-1">
                            {{ \Illuminate\Support\Str::limit($incident['description'] ?? 'Sin descripcion.', 140) }}
                        </p>

                        <a
                            href="{{ route('incidents.show', $incident['id'] ?? 0) }}"
                            class="btn btn-outline-dark btn-sm mt-3"
                        >
                            Ver incidente y enviar solucion
                        </a>
                    </div>
                </div>
            </div>
        @endforeach
    </div>
@endif
@endsection
