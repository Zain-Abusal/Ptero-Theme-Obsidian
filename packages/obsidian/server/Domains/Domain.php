<?php

declare(strict_types=1);

namespace ObsidianTheme\Domains;

use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $server_uuid
 * @property string $hostname
 * @property bool $managed
 * @property string $status
 * @property string|null $target
 * @property int|null $port
 * @property list<array{zone: string, id: string}> $records
 */
final class Domain extends Model
{
    public const string ACTIVE = 'active';

    public const string PENDING = 'pending';

    public const string FAILED = 'failed';

    protected $table = 'obsidian_domains';

    protected $guarded = [];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['managed' => 'boolean', 'port' => 'integer', 'records' => 'array'];
    }
}
