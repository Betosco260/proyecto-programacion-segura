<?php

namespace App\Http\Controllers;

use App\Services\ApiClient;

class SubmissionController extends Controller
{
    public function __construct(private ApiClient $api) {}

    public function index()
    {
        $result = $this->api->get('/submissions', array_filter([
            'status' => request('status'),
            'case_id' => request('case_id'),
        ]));
        abort_unless($result->ok(), $result->status ?: 500, $result->errorMessage());

        return view('partials.submissions', ['submissions' => $result->data]);
    }

    public function show(int $id)
    {
        $result = $this->api->get("/submissions/{$id}");
        abort_unless($result->ok(), $result->status === 404 ? 404 : 500);
        $submission = $result->data;
        $submission['stages'] = is_string($submission['stages'] ?? null) ? json_decode($submission['stages'], true) : $submission['stages'];

        $source = $this->api->get("/submissions/{$id}/source");

        return view('partials.submission', [
            's' => $submission,
            'source' => $source->ok() ? $source->data : null,
            'pending' => in_array($submission['status'], ['queued', 'running'], true),
        ]);
    }

    public function report(int $id)
    {
        $response = $this->api->raw("/submissions/{$id}/report");
        abort_unless($response->successful(), 404);

        return response($response->body(), 200, [
            'Content-Type' => 'text/plain; charset=utf-8',
            'Content-Disposition' => $response->header('Content-Disposition'),
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function document(int $id)
    {
        $response = $this->api->raw("/submissions/{$id}/document");
        abort_unless($response->successful(), 404);

        return response($response->body(), 200, [
            'Content-Type' => $response->header('Content-Type'),
            'Content-Disposition' => $response->header('Content-Disposition'),
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
