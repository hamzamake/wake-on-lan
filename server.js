// Wake-on-LAN backend server
// Requirements: Node.js (no npm install needed — uses built-in modules)
//
// Run: node server.js
// Default port: 3000

const http = require('http');
const dgram = require('dgram');

const PORT = 3000;

// Build WoL magic packet: 6x FF + 16x target MAC
function buildMagicPacket(mac) {
  const macBytes = mac.replace(/[:\-]/g, '').match(/.{2}/g).map(b => parseInt(b, 16));
  if (macBytes.length !== 6) throw new Error('Invalid MAC address');

  const buf = Buffer.alloc(102);
  buf.fill(0xff, 0, 6);
  for (let i = 0; i < 16; i++) {
    macBytes.forEach((byte, j) => { buf[6 + i * 6 + j] = byte; });
  }
  return buf;
}

function sendPacket(mac, broadcast, port) {
  return new Promise((resolve, reject) => {
    const packet = buildMagicPacket(mac);
    const socket = dgram.createSocket('udp4');

    socket.once('error', (err) => {
      socket.close();
      reject(err);
    });

    socket.bind(() => {
      socket.setBroadcast(true);
      socket.send(packet, 0, packet.length, port, broadcast, (err) => {
        socket.close();
        if (err) reject(err);
        else resolve();
      });
    });
  });
}

const server = http.createServer(async (req, res) => {
  // CORS headers so the HTML page can reach it
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    const fs = require('fs');
    const path = require('path');
    const file = path.join(__dirname, 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('index.html not found'); return; }
      res.setHeader('Content-Type', 'text/html');
      res.writeHead(200);
      res.end(data);
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/wake') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { mac, broadcast = '255.255.255.255', port = 9 } = JSON.parse(body);

        if (!mac) {
          res.writeHead(400);
          res.end(JSON.stringify({ success: false, error: 'MAC address required' }));
          return;
        }

        const macClean = mac.replace(/[:\-]/g, '');
        if (!/^[0-9A-Fa-f]{12}$/.test(macClean)) {
          res.writeHead(400);
          res.end(JSON.stringify({ success: false, error: 'Invalid MAC address' }));
          return;
        }

        await sendPacket(mac, broadcast, parseInt(port));

        console.log(`[WoL] Sent magic packet → ${mac} via ${broadcast}:${port}`);
        res.writeHead(200);
        res.end(JSON.stringify({ success: true, mac, broadcast, port }));

      } catch (err) {
        console.error('[WoL] Error:', err.message);
        res.writeHead(500);
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
  console.log(`\n  Wake-on-LAN server running`);
  console.log(`  http://localhost:${PORT}`);
  console.log(`\n  Open index.html in your browser to use the app\n`);
});