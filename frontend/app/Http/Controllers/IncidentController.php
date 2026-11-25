<?php

namespace App\Http\Controllers;

use App\Services\ExpressApiService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

// Controlador para listar incidentes STRIDE y enviar soluciones a Express
class IncidentController extends Controller
{
    public function __construct(
        private readonly ExpressApiService $api
    ) {}

    // Consulta el catalogo de incidentes en la API de Express
    public function index(Request $request): View|RedirectResponse
    {
        $token = (string) $request->session()->get('jwt_token');
        $incidents = [];
        $apiError = null;

        try {
            $response = $this->api->getIncidents($token);

            if ($response->status() === 401) {
                return $this->expireSession($request);
            }

            if ($response->successful()) {
                $payload = $response->json();
                $incidents = $payload['data'] ?? $payload['incidents'] ?? (is_array($payload) ? $payload : []);
            } else {
                $apiError = $response->json('message', 'No se pudo cargar el catalogo de incidentes.');
            }
        } catch (ConnectionException) {
            $apiError = 'No hay conexion con la API de Express en este momento.';
        }

        return view('incidents.index', [
            'incidents' => $incidents,
            'apiError' => $apiError,
        ]);
    }

    // Muestra el detalle del incidente y el formulario para subir solucion
    public function show(Request $request, string $id): View|RedirectResponse
    {
        $token = (string) $request->session()->get('jwt_token');
        $incident = null;
        $apiError = null;

        try {
            $response = $this->api->getIncident($token, $id);

            if ($response->status() === 401) {
                return $this->expireSession($request);
            }

            if ($response->successful()) {
                $payload = $response->json();
                $incident = $payload['data'] ?? $payload['incident'] ?? $payload;
            } else {
                $apiError = $response->json('message', 'No se encontro el incidente solicitado.');
            }
        } catch (ConnectionException) {
            $apiError = 'No hay conexion con la API de Express en este momento.';
        }

        return view('incidents.show', [
            'incidentId' => $id,
            'incident' => $incident,
            'apiError' => $apiError,
        ]);
    }

    // Valida archivos y reenvia la solucion a Express sin ejecutar nada en Laravel
    public function submitSolution(Request $request, string $id): RedirectResponse
    {
        $validated = $request->validate([
            'notes' => ['nullable', 'string', 'max:2000'],
            'script' => ['required', 'file', 'max:2048', 'extensions:sh,py,js,txt'],
            'document' => ['nullable', 'file', 'max:5120', 'mimes:pdf,txt,md'],
        ], [
            'script.required' => 'Debes adjuntar el script de remediacion.',
            'script.extensions' => 'El script debe tener extension .sh, .py, .js o .txt.',
            'document.mimes' => 'El documento de analisis debe ser PDF, TXT o Markdown.',
        ]);

        $token = (string) $request->session()->get('jwt_token');

        try {
            $response = $this->api->submitSolution(
                token: $token,
                incidentId: $id,
                fields: ['notes' => $validated['notes'] ?? ''],
                scriptFile: $request->file('script'),
                documentFile: $request->file('document')
            );

            if ($response->status() === 401) {
                return $this->expireSession($request);
            }

            if (! $response->successful()) {
                return back()
                    ->withInput()
                    ->withErrors(['submission' => $response->json('message', 'Express rechazo el envio de la solucion.')]);
            }
        } catch (ConnectionException) {
            return back()
                ->withInput()
                ->withErrors(['submission' => 'No se pudo conectar con la API de Express para enviar la solucion.']);
        }

        return redirect()
            ->route('incidents.show', $id)
            ->with('status', 'Solucion enviada correctamente. Quedo registrada para evaluacion.');
    }

    // Limpia la sesion local cuando Express indica que el JWT ya no es valido
    private function expireSession(Request $request): RedirectResponse
    {
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()
            ->route('login')
            ->withErrors(['auth' => 'Tu sesion expiro o el token JWT ya no es valido. Inicia sesion otra vez.']);
    }
}
