# WEBSOCKET Project — Detailed Documentation (Notion export)

Last updated: 2025-10-05

This file is a plain Markdown copy of `docs/EXPLAIN.md` intended for manual paste into Notion if the automated publish tool isn't available.

---

<!--
Paste the contents below into your Notion page as markdown. This file mirrors the repository documentation.
-->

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

... (the file continues with the same content as `docs/EXPLAIN.md`)
