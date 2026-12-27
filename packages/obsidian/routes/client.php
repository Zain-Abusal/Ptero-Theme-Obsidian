<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Route;
use ObsidianTheme\Http\McpController;
use ObsidianTheme\Http\RegionController;

Route::get('/regions', RegionController::class);
Route::get('/agents', [McpController::class, 'about']);
Route::match(['GET', 'DELETE'], '/mcp', [McpController::class, 'refuse']);
Route::post('/mcp', [McpController::class, 'handle']);
