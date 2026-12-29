import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { once } from 'node:events';
import { makeServer } from './server.mjs';

test('Доступ до и после релиза', async t => {
    const release = Date.parse('2026-12-30T21:00:00Z');
    t.mock.timers.enable({ apis: ["Date"], now: release - 1 });
    const server = makeServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const get = (path, options) => fetch('http://127.0.0.1:' + server.address().port + path, options);
    const name = 'Estr4da NY MUSICLE.mp3';
    const html = await (await get('/')).text();
    assert.deepEqual(readdirSync('public').filter(name => !name.startsWith('.')).sort(), ['index.html', 'masonss.png']);
    const photo = await get('/masonss.png');
    assert.equal(photo.headers.get('content-type'), 'image/png');
    assert.ok(readFileSync('public/masonss.png').equals(Buffer.from(await photo.arrayBuffer())));
    assert.doesNotMatch(html, /демо|preview|demo/i);
    assert.match(html, /timer-display/);
    assert.doesNotMatch(html, /\.mp3|\.wav\b|Date\.now/);
    assert.deepEqual(await (await get('/status')).json(), { remaining: 1 });
    for (const path of ['/preview', '/local-preview.html', '/demo', '/audio', '/audio?demo=1', '/' + name, '/private/' + name, '/server.mjs']) {
        for (const options of [{}, {method:'HEAD'}, {headers:{Range:'bytes=0-9'}}]) {
            const response = await get(path, options);
            assert.equal(response.status, 404);
            assert.equal(await response.text(), '');
            assert.match(response.headers.get('cache-control'), /no-store/);
        }
    }
    t.mock.timers.tick(1);
    const status = await (await get('/status')).json();
    assert.equal(status.remaining, 0);
    assert.equal(status.levels.length, 2909);
    assert.ok(status.levels.every(Number.isFinite));
    assert.equal(status.bass.length, status.levels.length);
    assert.ok(status.bass.every(Number.isFinite));
    const file = readFileSync('./private/' + name);
    const full = await get(status.audio);
    assert.equal(full.status, 200);
    assert.ok(file.equals(Buffer.from(await full.arrayBuffer())));
    for (const range of ['0-9', '-10', '100-']) {
        const part = await get(status.audio, {headers:{Range:'bytes=' + range}});
        assert.equal(part.status, 206);
        const expected = range === '-10' ? file.subarray(-10) :
            range === '0-9' ? file.subarray(0,10) : file.subarray(100);
        assert.ok(expected.equals(Buffer.from(await part.arrayBuffer())));
    }
    assert.equal((await get('/audio', {headers:{Range:'bytes=99999999-'}})).status, 416);
    assert.equal((await get('/private/' + name)).status, 404);
});

test('Preview даёт каждой странице 10 секунд, Production игнорирует тестовый срок', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-29T00:00Z') });
    const preview = makeServer({ preview: true }).listen(0, '127.0.0.1');
    await once(preview, 'listening');
    t.after(() => preview.close());
    const get = path => fetch('http://127.0.0.1:' + preview.address().port + path);
    const start = await (await get('/status')).json();
    assert.equal(start.remaining, 10000);
    const query = '?session=' + start.session;
    t.mock.timers.tick(9999);
    assert.equal((await get('/audio' + query)).status, 404);
    assert.equal((await (await get('/status' + query)).json()).remaining, 1);
    const reload = await (await get('/status')).json();
    assert.equal(reload.remaining, 10000);
    t.mock.timers.tick(1);
    const info = await (await get('/api/status' + query)).json();
    assert.equal(info.remaining, 0);
    assert.equal((await get('/audio')).status, 404);
    assert.equal((await get('/api/audio?session=' + reload.session)).status, 404);
    assert.equal((await get('/audio' + query.replace(/\d{13}/, '1000000000000'))).status, 404);
    const full = await get(info.audio);
    assert.ok(readFileSync('private/' + info.filename).equals(Buffer.from(await full.arrayBuffer())));
    const { default: audio } = await import('./api/audio.mjs');
    const { default: status } = await import('./api/status.mjs');
    const env = process.env.VERCEL_ENV;
    try {
        process.env.VERCEL_ENV = 'production';
        const req = new Request('https://example.test/api/audio' + query);
        assert.equal(audio.fetch(req).status, 404);
        assert.ok((await status.fetch(new Request('https://example.test/api/status' + query)).json()).remaining > 10000);
        t.mock.timers.setTime(Date.parse('2026-12-30T21:00:00Z'));
        const response = audio.fetch(req);
        assert.ok(response.body instanceof ReadableStream);
        assert.ok(readFileSync('private/' + info.filename).equals(Buffer.from(await response.arrayBuffer())));
    } finally {
        if (env === undefined) delete process.env.VERCEL_ENV;
        else process.env.VERCEL_ENV = env;
    }
});
