<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\IncidentController;
use Illuminate\Support\Facades\Route;

// Redirige segun si ya existe sesion con JWT
Route::get('/', function () {
    return session()->has('jwt_token')
        ? redirect()->route('incidents.index')
        : redirect()->route('login');
});

// Rutas publicas de acceso
Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
Route::post('/login', [AuthController::class, 'login'])->name('login.submit');

// Rutas protegidas por sesion web con JWT
Route::middleware('jwt.session')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

    Route::get('/incidentes', [IncidentController::class, 'index'])->name('incidents.index');
    Route::get('/incidentes/{id}', [IncidentController::class, 'show'])->name('incidents.show');
    Route::post('/incidentes/{id}/soluciones', [IncidentController::class, 'submitSolution'])->name('incidents.submit');
});
