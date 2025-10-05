# Project overview and "what's next"

Summary
- This project is a small demo: an Express HTTP server that issues demo JWTs via POST /login and a Socket.IO realtime server that authenticates sockets using the JWT.
- Appointments are held in-memory (Map keyed by clinicId). Clients receive an initial full list (`appointments:init`) and minimal incremental updates (`appointments:update`).

Key pieces in server/index.js
- Express app with POST /login:
  - Validates username/password against `demoUsers`.
  - Signs a JWT containing { userId, role, clinicId } and returns token + user info.
  - Calls `seedClinic(clinicId)` to populate in-memory appointments for that clinic.
- Socket.IO:
  - CORS enabled for clients.
  - Middleware reads token from `socket.handshake.auth.token`, verifies it, then finds the authoritative demo user and attaches `socket.user`.
  - On connection:
    - Ensures clinic seeded, joins a room `clinic:<clinicId>`.
    - Emits `appointments:init` (full list).
    - Listens for `appointments:update` from clients and applies partial updates (status/paymentStatus), then broadcasts a minimal update `{ id, status, paymentStatus }` to the room.
- Client flow (from your React app):
  - Login via HTTP POST /login to obtain JWT.
  - Connect Socket.IO using `{ auth: { token } }`.
  - Receive `appointments:init` and then `appointments:update` events, and emit `appointments:update` when user changes status (optimistic update on client).

Important notes & fixes
- There was a duplicate `seedClinic` helper earlier in the file that used different status names (e.g., 'scheduled', 'checked_in'). The file keeps the later 20-item seeder that uses the STATUS_ENUM and paymentStatus — the earlier simple seeder was removed to avoid inconsistent status values.
- Status values are uppercase in STATUS_ENUM and should match client UI values (e.g., 'BOOKED', 'ARRIVED', ...).

How to run locally
1. From server folder:
   - npm install
   - node index.js
   - Server listens by default on port 4000 (or set PORT env var).
2. From client (Vite):
   - ensure VITE_SERVER_URL points to http://localhost:4000
   - npm run dev (or similar) to start the React app.
3. Test:
   - Use demo accounts (dr1, fd1, dr2...) shown in client. Login -> socket connects -> UI receives appointments.

Quick curl test for login
- curl -X POST http://localhost:4000/login -H 'Content-Type: application/json' -d '{"username":"dr1","password":"pass1"}'
- Response contains token and user object.

Next improvements (suggested)
- Persist appointments in a real DB instead of in-memory Map.
- Add input validation and stricter status checks on updates (ensure status/paymentStatus values are within enums).
- Better error handling and socket reconnection strategy on client.
- Add authorization rules (e.g., only frontdesk can change certain fields).
- Add unit/integration tests and a small admin endpoint to inspect in-memory state (dev only).
- If you want to extend, add event logging and optimistic update reconciliation.

If you want, I can:
- Add validation for appointments:update (server-side) to only accept STATUS_ENUM and PAYMENT_ENUM values.
- Add a small admin HTTP endpoint to inspect appointments per clinic.
- Show exact commands to run and test sockets with a simple client script.
