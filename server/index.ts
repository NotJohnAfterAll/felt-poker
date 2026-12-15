import { createServer } from 'node:http';
import os from 'node:os';
import next from 'next';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../shared/types';
import {
  awardPotToWinner,
  cancelPayout,
  collectStreetBets,
  createRoom,
  disconnectSocket,
  executeDelayedAutoBlinds,
  joinRoom,
  kickPlayer,
  leaveRoom,
  performPlayerAction,
  postBlindsForHand,
  rebuyPlayer,
  reconnectRoom,
  resetBlindsForHand,
  startPayout,
  undoLastAction,
  updateTableSettings,
} from './gameEngine';
import { cleanupInactiveRooms, getRoom } from './roomStore';

const dev = process.env.NODE_ENV !== 'production';
const hostname = process.env.HOSTNAME || '0.0.0.0';
const port = parseInt(process.env.PORT || '3000', 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function main() {
  await app.prepare();

  const httpServer = createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    handle(req, res);
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: '*',
    },
    pingInterval: 5000,
    pingTimeout: 8000,
  });

  // Periodically clean up rooms inactive for > 6 hours
  const cleanupTimer = setInterval(() => {
    const removed = cleanupInactiveRooms();
    if (removed.length > 0) {
      console.log(`[cleanup] Expired ${removed.length} inactive room(s): ${removed.join(', ')}`);
    }
  }, 10 * 60 * 1000);
  cleanupTimer.unref();

  const blindTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const clearBlindTimer = (code: string) => {
    const existing = blindTimers.get(code);
    if (existing) {
      clearTimeout(existing);
      blindTimers.delete(code);
    }
  };

  const scheduleAutoBlinds = (code: string, handNumber: number) => {
    clearBlindTimer(code);
    const timer = setTimeout(() => {
      blindTimers.delete(code);
      const nextState = executeDelayedAutoBlinds(code, handNumber);
      if (nextState) {
        io.to(code).emit('room:state', nextState);
      }
    }, 4300);
    blindTimers.set(code, timer);
  };

  io.on('connection', (socket) => {
    socket.on('room:create', (payload, cb) => {
      const result = createRoom(payload.displayName, payload.startingStack, socket.id);
      if (result.ok && result.roomCode) {
        socket.join(result.roomCode);
      }
      cb(result);
    });

    socket.on('room:join', (payload, cb) => {
      const result = joinRoom(
        payload.roomCode,
        payload.displayName,
        socket.id,
        payload.playerToken
      );
      if (result.ok && result.roomCode && result.state) {
        socket.join(result.roomCode);
        socket.to(result.roomCode).emit('room:state', result.state);
      }
      cb(result);
    });

    socket.on('room:reconnect', (payload, cb) => {
      const result = reconnectRoom(payload.roomCode, payload.playerToken, socket.id);
      if (result.ok && result.roomCode && result.state) {
        socket.join(result.roomCode);
        socket.to(result.roomCode).emit('room:state', result.state);
      }
      cb(result);
    });

    socket.on('room:leave', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state, roomDeleted } = leaveRoom(code, payload.playerToken);
      if (res.ok) {
        socket.leave(code);
        if (!roomDeleted && state) {
          io.to(code).emit('room:state', state);
        }
      }
      cb?.(res);
    });

    socket.on('game:action', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state } = performPlayerAction(payload);
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:collect', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state } = collectStreetBets(code, payload.playerToken);
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:post-blinds', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      clearBlindTimer(code);
      const { res, state } = postBlindsForHand(code, payload.playerToken);
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:reset-blinds', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      clearBlindTimer(code);
      const { res, state } = resetBlindsForHand(code, payload.playerToken);
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:settings', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state } = updateTableSettings(code, payload.playerToken, {
        orderedPlayerIds: payload.orderedPlayerIds,
        dealerPlayerId: payload.dealerPlayerId,
        lowBlind: payload.lowBlind,
      });
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:payout:start', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state } = startPayout(code, payload.playerToken);
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:payout:cancel', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state } = cancelPayout(code, payload.playerToken);
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:payout:award', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state } = awardPotToWinner(code, payload.playerToken, payload.winnerId);
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
        if (state.autoBlindsPending && !state.blindsPosted && state.lowBlind > 0) {
          scheduleAutoBlinds(code, state.handNumber);
        }
      }
      cb?.(res);
    });

    socket.on('game:undo', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      clearBlindTimer(code);
      const { res, state } = undoLastAction(code, payload.playerToken);
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:rebuy', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state } = rebuyPlayer(
        code,
        payload.playerToken,
        payload.targetPlayerId,
        payload.amount
      );
      if (res.ok && state) {
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('game:kick', (payload, cb) => {
      const code = payload.roomCode.trim().toUpperCase();
      const { res, state, kickedSocketId } = kickPlayer(
        code,
        payload.playerToken,
        payload.targetPlayerId
      );
      if (res.ok && state) {
        if (kickedSocketId) {
          const targetSocket = io.sockets.sockets.get(kickedSocketId);
          targetSocket?.emit('room:kicked', {
            roomCode: code,
            reason: 'You were removed from the table by the host.',
          });
          targetSocket?.leave(code);
        }
        io.to(code).emit('room:state', state);
      }
      cb?.(res);
    });

    socket.on('disconnect', () => {
      const result = disconnectSocket(socket.id);
      if (result && getRoom(result.roomCode)) {
        io.to(result.roomCode).emit('room:state', result.state);
      }
    });
  });

  httpServer.listen(port, hostname, () => {
    console.log(`> FeltPoker server ready on http://localhost:${port} (${dev ? 'dev' : 'prod'})`);
    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
      for (const entry of iface ?? []) {
        if (entry.family === 'IPv4' && !entry.internal) {
          console.log(`> Phone / LAN access: http://${entry.address}:${port}`);
        }
      }
    }
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
