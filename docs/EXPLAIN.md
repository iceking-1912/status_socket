# WEBSOCKET Project — Detailed Documentation

Last updated: 2025-10-05

This document explains the small Socket.IO + Vite demo and provides concrete guidance for integrating the client and server into larger frontend and backend projects. It covers architecture, event contracts, frontend and backend integration patterns, scaling, testing, deployment, and security.

## Repository layout (quick view)

```text
server/                # Node + Express + Socket.IO server
  index.js
  lib/store.js
  package.json
  test/

client/                # Vite + React + Tailwind + socket.io-client
  index.html
  src/
    App.jsx
    main.jsx
  package.json

docs/
  EXPLAIN.md            # (this file)
README.md
```

## High-level architecture

The demo uses Socket.IO to provide realtime messaging between a browser client and a Node server. The client connects using `socket.io-client` and the server uses `socket.io` mounted on an HTTP server created from an Express app.

Mermaid diagram (frontend ↔ network ↔ backend):

```mermaid
flowchart LR
  subgraph Frontend
    A[React + Vite]
  end
  subgraph Network
    B[Socket.IO / WebSocket]
  end
  subgraph Backend
    C[Socket.IO server]
    D[Express app]
    E[Database]
  end
  A --> B
  B --> C
  C --> D
  C --> E
```

---

## Core idea and flow

- Roles (examples): `FrontDesk`, `Doctor`, `Monitor` connect to the same Socket.IO server.
- Each appointment has a canonical `status` (e.g. `INPROGRESS`, `ARRIVED`, `COMPLETED`).
- A role requests a status change by emitting `appointment:updateStatus` to the server.
- The server authoritatively validates and persists the change, then broadcasts the canonical `appointment:status` to interested rooms (for example `clinic:<clinicId>`, `appointment:<appointmentId>`, `role:doctor:<clinicId>`).

This approach keeps the server as the single source of truth and prevents client-side conflicts.

## Event contract (recommended)

- Client -> Server
  - `appointment:updateStatus` — payload:
    - `appointmentId` (string)
    - `clinicId` (string)
    - `status` (string; allowed values enforced server-side)
    - `meta?` (object; optional)

- Server -> Clients
  - `appointment:status` — authoritative update broadcast:
    - `appointmentId`, `clinicId`, `status`, `updatedBy`, `timestamp`, `seq?`
  - `appointment:error` — when a requested update is invalid

Use Socket.IO acks for write confirmations. Clients should optimistically update the UI but roll back if ack indicates failure.

## Frontend integration (React/Vite)

Goal: a small socket wrapper + React Context so components can subscribe to appointment updates and emit writes.

Recommended additions:

- `client/src/lib/socket.js` — createSocket wrapper
- `client/src/contexts/SocketContext.jsx` — provider + hook `useSocket()`
- `client/src/hooks/useAppointment.js` — small hook to join `appointment:<id>` and listen for `appointment:status` events

createSocket example (`client/src/lib/socket.js`):

```js
import { io } from 'socket.io-client';

export function createSocket({ url, token } = {}) {
  const socket = io(url, {
    auth: { token },
    transports: ['websocket'],
    reconnectionAttempts: 5,
  });

  socket.on('connect_error', (err) => console.error('Socket connect_error', err));
  return socket;
}
```

SocketProvider example (`client/src/contexts/SocketContext.jsx`):

```jsx
import React, { createContext, useContext, useEffect, useRef } from 'react';
import { createSocket } from '../lib/socket';

const SocketContext = createContext(null);

export function SocketProvider({ url, token, children }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current = createSocket({ url, token });
    return () => ref.current?.disconnect();
  }, [url, token]);
  return <SocketContext.Provider value={ref.current}>{children}</SocketContext.Provider>;
}
export const useSocket = () => useContext(SocketContext);
```

Hook to subscribe to appointment updates:

```js
// client/src/hooks/useAppointment.js
import { useEffect, useState } from 'react';
import { useSocket } from '../contexts/SocketContext';

export function useAppointment(appointmentId, clinicId) {
  const socket = useSocket();
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!socket) return;
    const room = `appointment:${appointmentId}`;
    socket.emit('join', { room });

    const handler = (payload) => {
      if (payload.appointmentId === appointmentId) setState(payload);
    };
    socket.on('appointment:status', handler);

    // initial canonical state can be fetched via REST if needed

    return () => {
      socket.off('appointment:status', handler);
      socket.emit('leave', { room });
    };
  }, [socket, appointmentId, clinicId]);

  return state;
}
```

Example: updating an appointment with ack

```js
socket.emit('appointment:updateStatus', { appointmentId, clinicId, status }, (ack) => {
  if (!ack.ok) showError(ack.error);
});
```

Frontend best practices

- Rejoin rooms on `connect` (Socket.IO will reconnect automatically; re-join rooms and re-sync state)
- Fetch canonical state via REST once on load to avoid flicker
- Use optimistic updates with ack-based confirmation

## Backend integration (Express + Socket.IO)

Goal: server is authoritative — validate requests, persist to DB, and broadcast canonical updates.

Key plumbing (simplified):

```js
// server/index.js (core bits)
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: 'http://localhost:5173' } });

io.on('connection', (socket) => {
  socket.on('join', ({ room }) => socket.join(room));
  socket.on('leave', ({ room }) => socket.leave(room));

  socket.on('appointment:updateStatus', async (payload, cb) => {
    try {
      // validate payload + permissions
      const updated = await persistStatus(payload.appointmentId, payload.status, { by: socket.id });
      const broadcast = { appointmentId: payload.appointmentId, clinicId: payload.clinicId, status: updated.status, updatedBy: socket.id, timestamp: updated.timestamp };
      io.to(`clinic:${payload.clinicId}`).emit('appointment:status', broadcast);
      io.to(`appointment:${payload.appointmentId}`).emit('appointment:status', broadcast);
      cb?.({ ok: true, ...broadcast });
    } catch (err) {
      console.error(err);
      cb?.({ ok: false, error: 'server_error' });
    }
  });
});

server.listen(process.env.PORT || 4000);
```

Backend best practices

- Perform permission checks using `socket.data` (set by auth middleware).
- Persist updates transactionally and return a monotonic `seq` or server `timestamp` for ordering.
- For multi-process deployments, use the Redis adapter (see Scaling below).

## Scaling

- Use the official Redis adapter to broadcast across Node processes:

```js
const { createAdapter } = require('@socket.io/redis-adapter');
const { createClient } = require('redis');
const pubClient = createClient({ url: process.env.REDIS_URL });
const subClient = pubClient.duplicate();
await pubClient.connect();
await subClient.connect();
io.adapter(createAdapter(pubClient, subClient));
```

- With the adapter you do not need sticky sessions on the load balancer.

## Security

- Authenticate at socket connection time (e.g., JWT in `auth` or session cookie) and attach the user to `socket.data`.
- Validate all client input server-side (types and allowed state transitions).
- Rate-limit critical events and sanitize logs.

## Testing

- Unit: test `persistStatus` and business rules.
- Integration: use `socket.io-client` in tests to connect and assert broadcasts.

Quick integration test sketch (node):

```js
const { io } = require('socket.io-client');
const client = io('http://localhost:4000', { auth: { token: 'test' } });
client.on('connect', () => {
  client.emit('appointment:updateStatus', { appointmentId:'a1', clinicId:'c1', status:'ARRIVED' }, (ack) => {
    console.log('ack', ack);
    client.close();
  });
});
```

## Edge cases & robustness

- Out-of-order updates: include server `seq` or `timestamp` and have clients apply only newer updates.
- Duplicate writes: make `persistStatus` idempotent or use operation IDs.
- Reconnect: on `connect` re-join rooms and re-fetch canonical state.

## Mapping to the included diagram

- FrontDesk triggers `appointment:updateStatus` (INPROGRESS / ARRIVED) → Server validates/persists → Server broadcasts `appointment:status` to FrontDesk, Doctor and any monitors.
- Doctor triggers `appointment:updateStatus` (COMPLETED) → Server persists and broadcasts.

## Checklist to integrate into a larger app

- Backend:
  - [ ] Add `appointment:updateStatus` handler with validation and persistence
  - [ ] Broadcast `appointment:status` to `clinic:<id>` and `appointment:<id>` rooms
  - [ ] Add socket auth middleware (`io.use`)
  - [ ] Add Redis adapter for multi-process scale

- Frontend:
  - [ ] Add `createSocket` wrapper and `SocketProvider`
  - [ ] Join `clinic:<clinicId>` and `appointment:<id>` rooms on mount
  - [ ] Use `socket.emit(..., ack => {})` for writes and update UI from `appointment:status`
  - [ ] Rejoin rooms on reconnect and optionally fetch canonical state via REST

---

If you want, I can now add the concrete client files (`client/src/lib/socket.js`, `client/src/contexts/SocketContext.jsx`) and a sample server handler file plus an example Redis-adapter wiring in `server/`. Tell me which to add first and I'll create and test the files locally.
