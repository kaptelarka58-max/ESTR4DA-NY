import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream';
import { handleRelease } from './lib/release.mjs';

export function makeServer({ preview = false } = {}) {
    const key = preview ? randomBytes(32) : undefined;
    return createServer((req, res) => {
        const path = req.url.split('?')[0];
        if (path === '/' || path === '/index.html' || path === '/masonss.png') {
            const image = path === '/masonss.png';
            res.setHeader('Content-Type', image ? 'image/png' : 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            if (req.method === 'HEAD') return res.end();
            return pipeline(createReadStream(image ? 'public/masonss.png' : 'public/index.html'), res, () => {});
        }
        const request = new Request('http://localhost' + req.url, {
            method: req.method, headers: req.headers,
        });
        const response = handleRelease(request, path.replace(/^\/api\//, '/'), key);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (!response.body || req.method === 'HEAD') return res.end();
        pipeline(response.body, res, () => {});
    });
}

if (import.meta.main) {
    const preview = process.argv.includes('--preview');
    const port = Number(process.env.PORT || 3000);
    makeServer({ preview }).listen(port, '127.0.0.1', () =>
        console.log(`${preview ? 'Preview' : 'Production'} http://127.0.0.1:${port}`));
}
