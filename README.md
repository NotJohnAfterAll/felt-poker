# FELT — Live Poker Chip & Pot Companion

Real-time poker betting and chip-tracking companion for friends playing with physical cards when no physical chips are available.

## Architecture

- **Frontend (`src/`)**: Next.js (App Router), React, TypeScript, Tailwind CSS, Framer Motion, Lucide React, Web Audio API chip sound synthesizer.
- **Shared Engine (`shared/`)**: Shared Socket.io types (`types.ts`) and winner-takes-all pot calculator (`calculatePots.ts`).
- **Backend (`server/`)**: Custom Node.js HTTP server (`server/index.ts`) hosting Next.js and Socket.io together on a single port, with in-memory room state, `stateHistory[]` undo stack, and automatic 6-hour inactive room cleanup.

## Setup & Running

1. Install dependencies:

```bash
npm install
```

2. Run unit tests (pot calculator + game engine):

```bash
npm test
```

3. Run typecheck:

```bash
npm run typecheck
```

4. Start in **development** mode (runs both Next.js + Socket.io on `http://localhost:3000`):

```bash
npm run dev
```

5. Build and run in **production** mode:

```bash
npm run build
npm start
```

> **Tip for live games:** Run `npm run dev` or `npm start` on a laptop on the same Wi-Fi network and share `http://<your-local-ip>:3000` (or let friends scan the QR code from the room header).
