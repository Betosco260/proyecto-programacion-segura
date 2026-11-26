<?php

namespace App\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;

// Servicio para conectar Laravel con los endpoints de Express usando JWT
class ExpressApiService
{
    private string $baseUrl;
    private int $timeout;

    public function __construct()
    {
        $this->baseUrl = rtrim((string) config('services.express.url'), '/');
        $this->timeout = (int) config('services.express.timeout', 10);
    }

    // Crea el cliente HTTP base y agrega el token JWT cuando existe
    private function client(?string $token = null): PendingRequest
    {
        $request = Http::baseUrl($this->baseUrl)
            ->timeout($this->timeout)
            ->acceptJson();

        if ($token) {
            $request = $request->withToken($token);
        }

        return $request;
    }

    // Envia credenciales al endpoint de login en Express
    public function login(string $email, string $password): Response
    {
        return $this->client()->post('/auth/login', [
            'email' => $email,
            'password' => $password,
        ]);
    }

    // Obtiene el catalogo de incidentes STRIDE
    public function getIncidents(string $token): Response
    {
        return $this->client($token)->get('/incidents');
    }

    // Obtiene el detalle de un incidente por id
    public function getIncident(string $token, string|int $id): Response
    {
        return $this->client($token)->get("/incidents/{$id}");
    }

    // Envia el script de remediacion y el documento opcional a Express
    public function submitSolution(
        string $token,
        string|int $incidentId,
        array $fields,
        UploadedFile $scriptFile,
        ?UploadedFile $documentFile = null
    ): Response {
        $request = $this->client($token)->attach(
            'script',
            file_get_contents($scriptFile->getRealPath()),
            $scriptFile->getClientOriginalName()
        );

        if ($documentFile !== null) {
            $request = $request->attach(
                'document',
                file_get_contents($documentFile->getRealPath()),
                $documentFile->getClientOriginalName()
            );
        }

        return $request->post("/incidents/{$incidentId}/submissions", $fields);
    }
}
