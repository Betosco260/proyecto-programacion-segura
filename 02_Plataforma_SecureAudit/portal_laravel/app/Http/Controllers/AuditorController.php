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
