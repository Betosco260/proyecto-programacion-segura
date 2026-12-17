<?php

namespace App\Http\Controllers;

use App\Services\ApiClient;
use Illuminate\Http\Request;

class AuditorController extends Controller
{
    private const RULES = [
        'title' => ['required', 'string', 'min:3', 'max:160'],
        'stride' => ['required', 'in:S,T,R,I,D,E'],
        'language' => ['required', 'in:bash,python'],
        'description' => ['required', 'string', 'min:10', 'max:5000'],
        'init_script' => ['required', 'string', 'max:50000'],
        'validation_input' => ['nullable', 'string', 'max:5000'],
        'expected_output' => ['required', 'string', 'max:5000'],
        'sanitize_script' => ['required', 'string', 'max:50000'],
        'final_script' => ['required', 'string', 'max:50000'],
        'timeout_seconds' => ['required', 'integer', 'between:1,30'],
    ];

    public function __construct(private ApiClient $api) {}

    public function console()
    {
        $stats = $this->api->get('/console/stats');
        $recent = $this->api->get('/submissions');
        abort_unless($stats->ok() && $recent->ok(), 502, 'No fue posible consultar la consola');

        return view('auditor.console', ['stats' => $stats->data, 'recent' => array_slice($recent->data, 0, 15)]);
    }

    public function cases()
    {
        $result = $this->api->get('/cases');
        abort_unless($result->ok(), 502);

        return view('auditor.cases', ['cases' => $result->data]);
    }

    public function create()
    {
        return view('auditor.form', ['case' => null]);
    }

    public function store(Request $request)
    {
        $result = $this->api->post('/cases', $this->payload($request));
        if (! $result->ok()) {
            return back()->withInput()->with('error', $result->errorMessage());
        }

        return redirect()->route('auditor.cases')->with('status', 'Incidente publicado');
    }

    public function edit(int $id)
    {
        $result = $this->api->get("/cases/{$id}");
        abort_unless($result->ok(), 404);

        return view('auditor.form', ['case' => $result->data]);
    }

    public function update(Request $request, int $id)
    {
        $result = $this->api->put("/cases/{$id}", $this->payload($request));
        if (! $result->ok()) {
            return back()->withInput()->with('error', $result->errorMessage());
        }

        return redirect()->route('auditor.cases')->with('status', 'Incidente actualizado');
    }

    public function publish(Request $request, int $id)
    {
        $result = $this->api->post("/cases/{$id}/publish", ['published' => $request->boolean('published')]);

        return back()->with($result->ok() ? 'status' : 'error', $result->ok() ? 'Estado de publicación actualizado' : $result->errorMessage());
    }

    public function auditLog(Request $request)
    {
        $query = $request->validate([
            'before' => ['nullable', 'integer', 'min:1'],
            'outcome' => ['nullable', 'in:ok,denied,error'],
        ]);
        $result = $this->api->get('/audit', array_filter(['limit' => 50] + $query, fn ($v) => $v !== null && $v !== ''));
        abort_unless($result->ok(), 502);

        return view('auditor.audit-log', [
            'rows' => $result->data['rows'],
            'nextBefore' => $result->data['next_before'],
            'outcome' => $query['outcome'] ?? null,
        ]);
    }

    public function verifyLog()
    {
        $result = $this->api->post('/audit/verify');
        if (! $result->ok()) {
            return back()->with('error', $result->errorMessage());
        }

        return redirect()->route('auditor.log')->with('verification', $result->data);
    }

    public function users()
    {
        $result = $this->api->get('/users');
        abort_unless($result->ok(), 502);

        return view('auditor.users', ['users' => $result->data]);
    }

    public function createUser(Request $request)
    {
        // Mismas reglas que valida Express (zod); Express es quien decide, esto solo da mensajes rápidos.
        $data = $request->validate([
            'username' => ['required', 'regex:/^[a-zA-Z0-9_.-]{3,40}$/'],
            'full_name' => ['required', 'string', 'min:3', 'max:120'],
            'role' => ['required', 'in:analyst,auditor'],
            'password' => ['required', 'string', 'min:10', 'max:128', 'regex:/[a-z]/', 'regex:/[A-Z]/', 'regex:/\d/'],
        ]);
        $result = $this->api->post('/users', $data);
        if (! $result->ok()) {
            return back()->withInput($request->except('password'))->with('error', $result->errorMessage());
        }

        return redirect()->route('auditor.users')->with('status', 'Cuenta creada');
    }

    public function toggleUser(Request $request, int $id)
    {
        $result = $this->api->post("/users/{$id}/active", ['active' => $request->boolean('active')]);

        return back()->with($result->ok() ? 'status' : 'error', $result->ok() ? 'Estado de la cuenta actualizado' : $result->errorMessage());
    }

    private function payload(Request $request): array
    {
        $data = $request->validate(self::RULES);
        $data['validation_input'] = $data['validation_input'] ?? '';
        $data['published'] = $request->boolean('published');
        // Normaliza saltos de línea de formularios (CRLF) para que los scripts Bash no se rompan.
        foreach (['init_script', 'sanitize_script', 'final_script', 'validation_input', 'expected_output'] as $field) {
            $data[$field] = str_replace("\r\n", "\n", $data[$field]);
        }

        return $data;
    }
}
