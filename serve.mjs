import {createHash} from 'node:crypto';
import {readdir, readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname, join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import './build.mjs';

const root = fileURLToPath(new URL('./dist/', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8'
};
const files = new Map();

// The standalone bundle fits in memory. Prepare each representation once so
// navigating between screens never waits for file I/O or compression.
function representation(body) {
  return {body, etag: '"' + createHash('sha256').update(body).digest('base64url') + '"'};
}
for (const entry of await readdir(root, {recursive: true, withFileTypes: true})) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  const type = mime[extname(path)] || 'application/octet-stream';
  const body = await readFile(path);
  const gzip = body.length > 512 && /^(text\/|image\/svg|application\/json)/.test(type)
    ? representation(gzipSync(body)) : null;
  files.set('/' + relative(root, path).split(sep).join('/'), {type, plain: representation(body), gzip});
}
files.set('/', files.get('/index.html'));

function acceptsGzip(header = '') {
  const encodings = new Map(header.toLowerCase().split(',').map(item => {
    const [name, weight] = item.trim().split(/\s*;\s*q\s*=\s*/);
    return [name, weight === undefined ? 1 : Number(weight)];
  }));
  return (encodings.get('gzip') ?? encodings.get('*') ?? 0) > 0;
}

const port = Number(process.argv[2] ?? 4173);
createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow: 'GET, HEAD'}).end();
    return;
  }
  const path = (req.url || '/').split('?', 1)[0];
  const file = files.get(path);
  if (!file) {
    res.writeHead(404).end();
    return;
  }

  const encoded = file.gzip && acceptsGzip(req.headers['accept-encoding']);
  const {body, etag} = encoded ? file.gzip : file.plain;
  res.setHeader('Cache-Control', 'private, no-cache');
  res.setHeader('ETag', etag);
  if (file.gzip) res.setHeader('Vary', 'Accept-Encoding');
  if (encoded) res.setHeader('Content-Encoding', 'gzip');
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304).end();
    return;
  }
  res.writeHead(200, {'Content-Type': file.type, 'Content-Length': body.length});
  res.end(req.method === 'HEAD' ? undefined : body);
}).listen(port, '127.0.0.1', () => console.log('Standalone patient worklist: http://127.0.0.1:' + port + '/'));
