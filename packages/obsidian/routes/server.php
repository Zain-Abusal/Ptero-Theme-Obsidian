<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use ObsidianTheme\Http\DomainController;
use ObsidianTheme\Http\StartupController;

Route::get('/', [StartupController::class, 'overview']);
Route::put('/startup', [StartupController::class, 'command']);
Route::get('/eggs', [StartupController::class, 'eggs']);
Route::put('/egg', [StartupController::class, 'egg'])->middleware('throttle:10,1');
Route::get('/domains', [DomainController::class, 'index']);
Route::post('/domains', [DomainController::class, 'store'])->middleware('throttle:10,1');
Route::post('/domains/{domain}/check', [DomainController::class, 'check'])->whereNumber('domain')->middleware('throttle:20,1');
Route::delete('/domains/{domain}', [DomainController::class, 'destroy'])->whereNumber('domain')->middleware('throttle:20,1');
