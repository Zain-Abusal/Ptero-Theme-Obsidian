<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('obsidian_domains', function (Blueprint $table): void {
            $table->id();
            $table->char('server_uuid', 36)->index();
            $table->string('hostname', 191);
            $table->boolean('managed');
            $table->string('status', 16);
            $table->string('target', 253)->nullable();
            $table->unsignedInteger('port')->nullable();
            $table->json('records');
            $table->timestamps();
            $table->unique(['hostname', 'server_uuid']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('obsidian_domains');
    }
};
