@switch($status)
  @case('approved') <span class="badge text-bg-success">Aprobada</span> @break
  @case('failed') <span class="badge text-bg-danger">Auditoría Fallida</span> @break
  @case('running') <span class="badge text-bg-warning">En ejecución</span> @break
  @default <span class="badge text-bg-secondary">En cola</span>
@endswitch
