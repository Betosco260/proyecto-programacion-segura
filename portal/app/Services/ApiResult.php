<?php

namespace App\Services;

class ApiResult
{
    public function __construct(
        public readonly int $status,
        public readonly mixed $data,
        public readonly ?string $error = null,
    ) {}

    public function ok(): bool
    {
        return $this->status >= 200 && $this->status < 300;
    }

    public function errorMessage(): string
    {
        return $this->error ?? 'Ocurrió un error inesperado';
    }
}
