const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const cors = require('cors');

// Simple config - in a real app move to env vars
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-for-demo';
const PORT = process.env.PORT || 4000;

const app = express();
// Enable CORS so the front-end (Vite) can call the login endpoint
app.use(cors({ origin: true }));
app.use(express.json());

// In-memory appointments store keyed by clinicId
// Each appointment: { id, patientName, time, status }
const appointments = new Map();

// Seed helper
function seedClinic(clinicId) {
  if (appointments.has(clinicId)) return;
  const list = [
    { id: 1, patientName: 'Alice', time: '09:00', status: 'scheduled' },
    { id: 2, patientName: 'Bob', time: '09:30', status: 'scheduled' },
    { id: 3, patientName: 'Charlie', time: '10:00', status: 'checked_in' },
  ];
  appointments.set(String(clinicId), list);
}

app.get('/', (req, res) => res.send('Appointment Socket.IO server running'));

// Simple HTTP login that issues a JWT for demo/test purposes
// Accepts { userId, role, clinicId }
// In-memory demo users (username/password) - used by the login endpoint
const demoUsers = [
  { username: 'dr1', password: 'pass1', userId: 'dr-1', role: 'Doctor', clinicId: '100' },
  { username: 'fd1', password: 'pass1', userId: 'fd-1', role: 'Frontdesk', clinicId: '100' },
  { username: 'dr2', password: 'pass2', userId: 'dr-2', role: 'Doctor', clinicId: '200' },
  { username: 'dr3', password: 'pass2', userId: 'dr-3', role: 'Doctor', clinicId: '200' },
    { username: 'fr2', password: 'pass2', userId: 'fr-2', role: 'Frontdesk', clinicId: '200' },
];

// Appointment status enum (upper-case as requested)
const STATUS_ENUM = ['BOOKED','ARRIVED','PENDING','COMPLETED','MISSED','IN_PROGRESS','IN_COMPLETE','CANCELLED'];
const PAYMENT_ENUM = ['PENDING','PAID'];

// Seed helper - create 20 fake appointments for clinicId
function seedClinic(clinicId) {
  const key = String(clinicId);
  if (appointments.has(key)) return;
  const list = [];
  const startHour = 9;
  for (let i = 1; i <= 20; i++) {
    const hour = startHour + Math.floor((i - 1) / 4);
    const minute = ((i - 1) % 4) * 15;
    const time = `${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
    const patientName = `Patient ${i}`;
    // choose a status from STATUS_ENUM to vary values
    const status = (i % STATUS_ENUM.length === 0) ? STATUS_ENUM[0] : STATUS_ENUM[i % STATUS_ENUM.length];
    // vary payment status for some
    const paymentStatus = (i % 6 === 0) ? 'PAID' : (i % 4 === 0) ? 'PENDING' : 'PAID';
    list.push({ id: i, patientName, time, status, paymentStatus });
  }
  appointments.set(key, list);
}

// POST /login expects { username, password }
app.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'username and password required' });
  }

  const user = demoUsers.find(u => u.username === username && u.password === password);
  if (!user) {
    return res.status(401).json({ error: 'invalid credentials' });
  }

  const token = jwt.sign({ userId: user.userId, role: user.role, clinicId: user.clinicId }, JWT_SECRET, { expiresIn: '8h' });
  // seed clinic appointments
  seedClinic(user.clinicId);
  return res.json({ token, user: { userId: user.userId, role: user.role, clinicId: user.clinicId } });
});

const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: '*' },
});

// Socket auth middleware - expects token in socket.handshake.auth.token
io.use((socket, next) => {
  const token = (socket.handshake.auth && socket.handshake.auth.token) || null;
  if (!token) return next(new Error('Authentication error: token required'));
  try {
    const payload = jwt.verify(token, JWT_SECRET);

    // Verify that the user from the token exists in demoUsers
    const matchedUser = demoUsers.find(u =>
      u.userId === payload.userId &&
      String(u.clinicId) === String(payload.clinicId) &&
      u.role === payload.role
    );

    if (!matchedUser) {
      // Reject connection if user is not found in demoUsers
      return next(new Error('Authentication error: user not found'));
    }

    // attach auth info to socket using the authoritative demo user record
    socket.user = {
      userId: matchedUser.userId,
      role: matchedUser.role,
      clinicId: matchedUser.clinicId,
    };
    socket.emit("user",socket.user)
    return next();
  } catch (err) {
    console.warn('JWT verify failed', err.message);
    return next(new Error('Authentication error: invalid token'));
  }
});

io.on('connection', (socket) => {
  const { userId, role, clinicId } = socket.user;
  console.log(`socket connected: ${socket.id} user:${userId} role:${role} clinic:${clinicId}`);

  // ensure clinic seeded
  seedClinic(clinicId);

  const room = `clinic:${clinicId}`;
  // join clinic room
  socket.join(room);

  // send initial appointment list to the client (full for initial render)
  const clinicAppointments = appointments.get(String(clinicId)) || [];
  socket.emit('appointments:init', clinicAppointments);

  // handle appointment updates from client
  socket.on('appointments:update', (payload) => {
    // payload: { id, status?, paymentStatus? }
    try {
      if (!payload || typeof payload.id === 'undefined') {
        socket.emit('error', { message: 'Invalid payload for appointments:update' });
        return;
      }

      const clinicKey = String(clinicId);
      const list = appointments.get(clinicKey) || [];
      const idx = list.findIndex(a => a.id === payload.id);
      if (idx === -1) {
        socket.emit('error', { message: 'Appointment not found' });
        return;
      }

      // Update only provided fields
      const updated = { ...list[idx] };
      if (typeof payload.status === 'string') updated.status = payload.status;
      if (typeof payload.paymentStatus === 'string') updated.paymentStatus = payload.paymentStatus;

      list[idx] = updated;
      appointments.set(clinicKey, list);

      // broadcast minimal update (id + changed fields) to room
      const minimal = { id: updated.id, status: updated.status, paymentStatus: updated.paymentStatus };
      io.to(room).emit('appointments:update', minimal);

      console.log(`appointment ${payload.id} updated by user ${userId}`, minimal);
    } catch (err) {
      console.error('appointments:update error', err);
      socket.emit('error', { message: 'Failed to update appointment' });
    }
  });

  socket.on('disconnect', (reason) => {
    console.log('socket disconnected', socket.id, reason);
  });
});

server.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));
