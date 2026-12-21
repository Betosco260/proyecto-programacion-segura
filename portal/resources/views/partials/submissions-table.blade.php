<div class="card shadow-sm"><div class="table-responsive">
<table class="table table-hover align-middle mb-0">
  <thead><tr><th>#</th><th>Incidente</th>@if(session('user.role') === 'auditor')<th>Analista</th>@endif<th>Estado</th><th>Fecha</th><th></th></tr></thead>
  <tbody>
  @forelse($submissions as $s)
    <tr><td>{{ $s['id'] }}</td><td>@include('partials.stride', ['code' => $s['stride']]) {{ $s['case_title'] }}</td>
      @if(session('user.role') === 'auditor')<td>{{ $s['username'] }}</td>@endif
      <td>@include('partials.status', ['status' => $s['status']])</td>
      <td class="small">{{ \Carbon\Carbon::parse($s['created_at'])->format('Y-m-d H:i') }}</td>
      <td><a class="btn btn-outline-primary btn-sm" href="{{ route('submissions.show', $s['id']) }}">Detalle</a></td></tr>
  @empty
    <tr><td colspan="{{ session('user.role') === 'auditor' ? 6 : 5 }}" class="text-center text-muted py-4">Sin intentos</td></tr>
  @endforelse
  </tbody>
</table></div></div>
