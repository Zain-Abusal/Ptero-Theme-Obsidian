#!/usr/bin/env node

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'release');
const FOLDERS = ['server', 'routes', 'database', 'resources', 'dist', 'vendor'];
const SKIP = new Set(['node_modules', 'tests', 'test', 'coverage']);

function files(dir, base) {
    return readdirSync(dir).flatMap((name) => {
        if (name.startsWith('.') || SKIP.has(name)) return [];
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return files(path, base);
        return name.endsWith('.map') ? [] : [relative(base, path).replaceAll('\\', '/')];
    });
}

function zip(dir, names) {
    const body = [];
    const index = [];
    let offset = 0;
    for (const name of names) {
        const data = readFileSync(join(dir, name));
        const packed = deflateRawSync(data, { level: 9 });
        const path = Buffer.from(name);
        const fields = Buffer.alloc(26);
        fields.writeUInt16LE(20, 0);
        fields.writeUInt16LE(0x0800, 2);
        fields.writeUInt16LE(8, 4);
        fields.writeUInt16LE(0x21, 8);
        fields.writeUInt32LE(crc32(data), 10);
        fields.writeUInt32LE(packed.length, 14);
        fields.writeUInt32LE(data.length, 18);
        fields.writeUInt16LE(path.length, 22);
        const position = Buffer.alloc(14);
        position.writeUInt32LE((0o100644 << 16) >>> 0, 6);
        position.writeUInt32LE(offset, 10);
        body.push(Buffer.from('PK\x03\x04'), fields, path, packed);
        index.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 3]), fields, position, path);
        offset += 30 + path.length + packed.length;
    }
    const directory = Buffer.concat(index);
    const end = Buffer.alloc(18);
    end.writeUInt16LE(names.length, 4);
    end.writeUInt16LE(names.length, 6);
    end.writeUInt32LE(directory.length, 8);
    end.writeUInt32LE(offset, 12);
    return Buffer.concat([...body, directory, Buffer.from('PK\x05\x06'), end]);
}

mkdirSync(out, { recursive: true });
let failed = false;

for (const name of readdirSync(join(root, 'packages'))) {
    const dir = join(root, 'packages', name);
    const manifestPath = join(dir, 'extension.json');
    if (!existsSync(manifestPath)) continue;

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const problems = [];
    if (manifest.ui?.entry && !existsSync(join(dir, manifest.ui.entry)))
        problems.push(`missing ${manifest.ui.entry}; run npm run build`);
    if (manifest.theme?.stylesheet && !existsSync(join(dir, manifest.theme.stylesheet)))
        problems.push(`missing ${manifest.theme.stylesheet}`);
    const provider = manifest.provider?.split('\\').pop();
    for (const path of Object.values(manifest.autoload ?? {}))
        if (!existsSync(join(dir, path, `${provider}.php`))) problems.push(`missing ${path}/${provider}.php`);
    if (manifest.type === 'theme' && !existsSync(join(dir, 'dist/theme.json')))
        problems.push('missing dist/theme.json');
    if (problems.length) {
        console.error(`✗ ${manifest.id}: ${problems.join(', ')}`);
        failed = true;
        continue;
    }

    const list = ['extension.json'];
    if (existsSync(join(dir, 'composer.json'))) list.push('composer.json');
    for (const folder of FOLDERS) if (existsSync(join(dir, folder))) list.push(...files(join(dir, folder), dir));
    if (typeof manifest.icon === 'string' && /\.(png|jpe?g|webp)$/i.test(manifest.icon)) list.push(manifest.icon);

    const folder = join(out, manifest.type === 'theme' ? 'themes' : 'extensions');
    mkdirSync(folder, { recursive: true });
    const archive = join(folder, `${manifest.id}-${manifest.version}.pteroext`);
    writeFileSync(archive, zip(dir, list));
    const size = (statSync(archive).size / 1024).toFixed(0);
    console.log(
        `✓ ${manifest.id} ${manifest.version} → ${relative(root, archive)} (${list.length} files, ${size} KiB)`
    );
}

process.exit(failed ? 1 : 0);
