<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

/**
 * Cliente de la API Express. Laravel NO decide la autorización: reenvía el JWT de la sesión y
 * Express valida firma, vencimiento y rol en cada solicitud (sin duplicar reglas de permisos).
 */
class ApiClient
{
    private function request(): PendingRequest
    {
        $request = Http::baseUrl(config('services.api.url'))
            ->acceptJson()
            ->timeout(20)
            ->withHeaders(['X-Forwarded-For' => request()->ip()]);
        $token = session('api_token');

        return $token ? $request->withToken($token) : $request;
    }

    private function wrap(callable $call): ApiResult
    {
        try {
            /** @var Response $response */
            $response = $call();
        } catch (ConnectionException) {
            return new ApiResult(503, null, 'El servicio de auditoría no está disponible');
        }

        return new ApiResult($response->status(), $response->json(), $response->json('error'));
    }

    public function get(string $path, array $query = []): ApiResult
    {
        return $this->wrap(fn () => $this->request()->get($path, $query));
    }

    public function post(string $path, array $data = []): ApiResult
    {
        return $this->wrap(fn () => $this->request()->post($path, $data));
    }

    public function put(string $path, array $data = []): ApiResult
    {
        return $this->wrap(fn () => $this->request()->put($path, $data));
    }

    /** Envío multipart de script + documento; el contenido se reenvía tal cual (Express valida tipo y firma). */
    public function submit(int $caseId, $script, $document = null): ApiResult
    {
        return $this->wrap(function () use ($caseId, $script, $document) {
            $request = $this->request()->attach('script', file_get_contents($script->getRealPath()), $script->getClientOriginalName());
            if ($document) {
                $request = $request->attach('document', file_get_contents($document->getRealPath()), $document->getClientOriginalName());
            }

            return $request->post("/submissions/cases/{$caseId}");
        });
    }

    /** Descarga binaria autorizada (código fuente o documento). */
    public function raw(string $path): Response
    {
        return $this->request()->get($path);
    }
}
