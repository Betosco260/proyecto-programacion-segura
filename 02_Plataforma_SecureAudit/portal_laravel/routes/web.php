<?php

use App\Http\Controllers\AnalystController;
use App\Http\Controllers\AuditorController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\SubmissionController;
use Illuminate\Support\Facades\Route;

Route::redirect('/', '/login');

Route::middleware('throttle:20,1')->group(function () {
    Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
    Route::post('/login', [AuthController::class, 'login']);
    Route::get('/registro', [AuthController::class, 'showRegister'])->name('register');
    Route::post('/registro', [AuthController::class, 'register']);
});

Route::middleware('api.auth')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

    // Intentos: visibles para ambos roles (Express restringe a lo propio para el Analista).
    Route::get('/intentos', [SubmissionController::class, 'index'])->name('submissions.index');
    Route::get('/intentos/{id}', [SubmissionController::class, 'show'])->whereNumber('id')->name('submissions.show');
    Route::get('/intentos/{id}/reporte', [SubmissionController::class, 'report'])->whereNumber('id')->name('submissions.report');
    Route::get('/cuenta', [AuthController::class, 'showAccount'])->name('account');
    Route::post('/cuenta/contrasena', [AuthController::class, 'changePassword'])->name('account.password');
    Route::get('/intentos/{id}/documento', [SubmissionController::class, 'document'])->whereNumber('id')->name('submissions.document');

    Route::middleware('api.role:analyst')->group(function () {
        Route::get('/catalogo', [AnalystController::class, 'catalog'])->name('catalog');
        Route::get('/catalogo/{id}', [AnalystController::class, 'showCase'])->whereNumber('id')->name('case.show');
        Route::post('/catalogo/{id}/enviar', [AnalystController::class, 'submit'])->whereNumber('id')->name('case.submit');
    });

    Route::middleware('api.role:auditor')->prefix('auditor')->group(function () {
        Route::get('/consola', [AuditorController::class, 'console'])->name('console');
        Route::get('/incidentes', [AuditorController::class, 'cases'])->name('auditor.cases');
        Route::get('/incidentes/nuevo', [AuditorController::class, 'create'])->name('auditor.create');
        Route::post('/incidentes', [AuditorController::class, 'store'])->name('auditor.store');
        Route::get('/incidentes/{id}/editar', [AuditorController::class, 'edit'])->whereNumber('id')->name('auditor.edit');
        Route::put('/incidentes/{id}', [AuditorController::class, 'update'])->whereNumber('id')->name('auditor.update');
        Route::post('/incidentes/{id}/publicar', [AuditorController::class, 'publish'])->whereNumber('id')->name('auditor.publish');
        Route::get('/bitacora', [AuditorController::class, 'auditLog'])->name('auditor.log');
        Route::post('/bitacora/verificar', [AuditorController::class, 'verifyLog'])->name('auditor.log.verify');
        Route::get('/usuarios', [AuditorController::class, 'users'])->name('auditor.users');
        Route::post('/usuarios', [AuditorController::class, 'createUser'])->name('auditor.users.create');
        Route::post('/usuarios/{id}/estado', [AuditorController::class, 'toggleUser'])->whereNumber('id')->name('auditor.users.toggle');
    });
});
