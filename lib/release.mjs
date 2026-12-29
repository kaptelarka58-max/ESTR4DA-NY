import bass from './bass.mjs';
import levels from './levels.mjs';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { Readable } from 'node:stream';

import { createHmac, timingSafeEqual } from 'node:crypto';
const release = Date.parse('2026-12-31T00:00:00+03:00');
const filename = 'Estr4da NY MUSICLE.mp3';
const track = 'private/' + filename;
const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
};

function parseRange(header, size) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(header);
    if (!match || (!match[1] && !match[2])) return null;
    const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
    return start <= end ? { start, end } : null;
}

function serveTrack(request) {
    const { size } = statSync(track);
    const partial = request.headers.has('range') && request.method === 'GET';
    const range = partial ? parseRange(request.headers.get('range'), size) : { start: 0, end: size - 1 };
    const meta = { ...headers, 'Accept-Ranges': 'bytes' };
    if (!range) {
        meta['Content-Range'] = 'bytes */' + size;
        return new Response(null, { status: 416, headers: meta });
    }
    const { start, end } = range;
    if (partial) meta['Content-Range'] = `bytes ${start}-${end}/${size}`;
    const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(track, range));
    return new Response(body, {
        status: partial ? 206 : 200,
        headers: {
            ...meta,
            'Content-Type': 'audio/mpeg',
            'Content-Length': String(end - start + 1),
            'Content-Disposition': `inline; filename="${filename}"`,
        },
    });
}

function sign(deadline, key) {
    return createHmac('sha256', key).update(String(deadline)).digest('hex');
}

// The production route never reads a deadline from the browser.
export function vercelEndpoint(request, path) {
    if (process.env.VERCEL_ENV !== 'preview') return handleRelease(request, path);
    return handleRelease(request, path, readFileSync('private/preview.key'));
}

export function handleRelease(request, path, previewKey) {
    if (!['GET', 'HEAD'].includes(request.method)) {
        return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
    }
    const now = Date.now();
    let releaseAt = release;
    let suffix = '';
    if (previewKey) {
        const session = new URL(request.url).searchParams.get('session');
        if (!session && path === '/status') {
            const deadline = now + 10_000;
            return Response.json({
                remaining: 10_000,
                session: deadline + '.' + sign(deadline, previewKey),
            }, { headers });
        }
        const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(session ?? '');
        if (!match || !timingSafeEqual(Buffer.from(match[2]), Buffer.from(sign(match[1], previewKey)))) {
            return new Response(null, { status: 404, headers });
        }
        releaseAt = Number(match[1]);
        suffix = '?session=' + session;
    }
    const remaining = Math.max(0, releaseAt - now);
    if (path === '/status') {
        return Response.json(remaining === 0
            ? { remaining, audio: '/audio' + suffix, filename, levels, bass }
            : { remaining }, { headers });
    }
    if (path === '/audio' && remaining === 0) {
        try {
            return serveTrack(request);
        } catch (error) {
            console.error(error);
            return new Response(null, { status: 503, headers });
        }
    }
    return new Response(null, { status: 404, headers });
}
