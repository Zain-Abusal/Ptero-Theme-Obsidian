<?php

declare(strict_types=1);

namespace ObsidianTheme\Http;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use ObsidianTheme\Regions;

final class RegionController
{
    public function __invoke(Request $request, Regions $regions): JsonResponse
    {
        $data = $regions->forUser($request->user());

        return new JsonResponse(['data' => [...$data, 'servers' => (object) $data['servers']]]);
    }
}
