@extends('layouts.app')
@section('title', 'Intentos')
@section('content')
<h1 class="h3 mb-3">{{ session('user.role') === 'auditor' ? 'Intentos de los analistas' : 'Mis intentos' }}</h1>
@include('partials.submissions-table', ['submissions' => $submissions])
@endsection
