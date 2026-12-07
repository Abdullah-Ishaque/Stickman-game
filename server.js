// =============================================================================
// server.js — a tiny web server so the browser can load our JS modules.
// (Browsers refuse to load modules from file://, so we need http://.)
//
//   Run:  node server.js        then open http://localhost:8000
//
// It also listens on your local network, so friends on the same Wi-Fi can
// open the "Network" address it prints. No npm install needed.
// =============================================================================
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 8000;
const ROOT = __dirname;
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  let file = decodeURIComponent(req.url.split('?')[0]);
  if (file === '/') file = '/index.html';
  const full = path.join(ROOT, file);
  if (!full.startsWith(ROOT)) { res.writeHead(403); res.end(); return; } // stay inside this folder
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// If the port is already taken (e.g. the game is already running in another
// window), try the next one instead of crashing.
let port = PORT;
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && port < PORT + 10) {
    console.log(`  Port ${port} is busy, trying ${port + 1}...`);
    port++;
    server.listen(port, '0.0.0.0');
  } else throw err;
});
server.on('listening', () => {
  console.log(`\n  Neon Stickman Duel is running!\n`);
  console.log(`  Local:    http://localhost:${port}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`  Network:  http://${a.address}:${port}   (friends on the same Wi-Fi)`);
  }
  console.log('\n  Press Ctrl+C to stop.\n');
});
server.listen(port, '0.0.0.0');
