<?php

namespace App\Http\Controllers;

use App\Services\ApiClient;
use Illuminate\Http\Request;

class AnalystController extends Controller
{
    public function __construct(private ApiClient $api) {}

    public function catalog()
    {
        $result = $this->api->get('/cases');
        if (! $result->ok()) {
            return $this->failure($result);
        }

        return view('analyst.catalog', ['cases' => $result->data]);
    }

    public function showCase(int $id)
    {
        $result = $this->api->get("/cases/{$id}");
        abort_if($result->status === 404, 404);

        return view('analyst.case', ['case' => $result->data]);
    }

    public function submit(Request $request, int $id)
    {
        $request->validate([
            'script' => ['required', 'file', 'max:100'],
            'document' => ['nullable', 'file', 'max:2048', 'mimes:pdf,docx,txt,md'],
        ]);

        $result = $this->api->submit($id, $request->file('script'), $request->file('document'));
        if (! $result->ok()) {
            return back()->with('error', $result->errorMessage());
        }

        $route = redirect()->route('submissions.show', $result->data['id']);
        if (($result->data['static'] ?? null) === 'rejected') {
            return $route->with('error', 'La evaluación estática rechazó el envío: no se ejecutó ni se encoló');
        }

        return $route->with('status', 'Solución recibida: evaluación estática aprobada, auditoría en cola');
    }

    private function failure($result)
    {
        return response()->view('errors.api', ['message' => $result->errorMessage()], $result->status ?: 500);
    }
}
