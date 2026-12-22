const http = require('http');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const PORT = 8084;
const BASE_DIR = path.join(__dirname, '..');

const mimeTypes = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml'
};

function sendJson(res, status, data) {
    res.writeHead(status, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify(data));
}

async function handleResearch(reqUrl, res) {
    try {
        const mod = await import(pathToFileURL(path.join(BASE_DIR, 'src/research-api.mjs')).href);
        const q = reqUrl.searchParams.get('q') || '';
        const result = await mod.researchCompany(q);
        sendJson(res, result.ok === false ? 400 : 200, result);
    } catch (err) {
        sendJson(res, 502, { ok: false, error: err.message || 'Research lookup failed' });
    }
}

const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, `http://localhost:${PORT}`);

    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        });
        res.end();
        return;
    }

    if (reqUrl.pathname === '/api/research') {
        if (req.method !== 'GET') {
            sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
            return;
        }
        handleResearch(reqUrl, res);
        return;
    }

    if (reqUrl.pathname === '/api/refresh') {
        sendJson(res, 501, { error: 'Refresh is only available on the deployed Cloudflare worker.' });
        return;
    }

    let rel = reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname.replace(/^\/+/, '');
    const filePath = path.normalize(path.join(BASE_DIR, rel));
    if (!filePath.startsWith(BASE_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
    }

    const extname = String(path.extname(filePath)).toLowerCase();
    const contentType = mimeTypes[extname] || 'application/octet-stream';

    fs.readFile(filePath, (error, content) => {
        if (error) {
            if (error.code === 'ENOENT') {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end('<h1>404 - Not Found</h1>', 'utf-8');
            } else {
                res.writeHead(500);
                res.end('Server Error: ' + error.code);
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content);
        }
    });
});

server.listen(PORT, () => {
    console.log(`Macro Dashboard Server running at http://localhost:${PORT}/`);
});
