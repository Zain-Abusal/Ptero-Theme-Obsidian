<?php

declare(strict_types=1);

return [
    'server' => [
        'startup' => [
            'command' => 'Changed the startup command from ":old" to ":new"',
            'egg' => 'Changed the egg from :old to :new',
        ],
        'domain' => [
            'create' => 'Added the domain :hostname',
            'delete' => 'Removed the domain :hostname',
        ],
    ],
];
