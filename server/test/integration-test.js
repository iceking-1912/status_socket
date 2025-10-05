const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const ioClient = require('socket.io-client');
const jwt = require('jsonwebtoken');
const assert = require('assert');
const { seedClinic } = require('../lib/store');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-for-demo';

async function run() {
  console.log('Running integration test...');
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });

  // minimal auth and events reused from index.js
  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) return next(new Error('no token'));
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      socket.user = payload;
      return next();
    } catch (err) {
      return next(new Error('invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const clinicId = socket.user.clinicId;
    seedClinic(clinicId);
    const room = `clinic:${clinicId}`;
    socket.join(room);
    socket.emit('appointments:init', []);
    socket.on('appointments:update', (payload) => {
      io.to(room).emit('appointments:update', { id: payload.id, status: payload.status });
    });
  });

  await new Promise(r => server.listen(0, r));
  const port = server.address().port;

  const tokenA = jwt.sign({ userId: 'a', role: 'Doctor', clinicId: '900' }, JWT_SECRET);
  const tokenB = jwt.sign({ userId: 'b', role: 'Frontdesk', clinicId: '900' }, JWT_SECRET);

  const socketA = ioClient.connect(`http://localhost:${port}`, { auth: { token: tokenA } });
  const socketB = ioClient.connect(`http://localhost:${port}`, { auth: { token: tokenB } });

  await new Promise((resolve, reject) => {
    let gotA = false;
    let gotB = false;

    function checkDone() {
      if (gotA && gotB) {
        socketA.disconnect();
        socketB.disconnect();
        server.close();
        console.log('integration test passed');
        resolve();
      }
    }

    socketA.on('connect', () => {
      socketA.emit('appointments:update', { id: 1, status: 'completed' });
      socketA.on('appointments:update', (payload) => {
        gotA = true;
        checkDone();
      });
    });

    socketB.on('connect', () => {
      socketB.on('appointments:update', (payload) => {
        gotB = true;
        checkDone();
      });
    });

    setTimeout(() => reject(new Error('timeout')), 3000);
  });
}

run().catch(err => {
  console.error('integration test failed', err);
  process.exit(1);
});
