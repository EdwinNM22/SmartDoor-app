import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';

export interface DoorUpdateMessage {
  doorId: string;
  isLocked?: boolean;
  isOnline?: boolean;
}

export interface DoorLogMessage {
  id: string;
  doorId: string;
  openedAt: string;
  cardRegisteredName: string;
}

const clients = new Set<WebSocket>();

function broadcast(json: object): void {
  const msg = JSON.stringify(json);
  clients.forEach((conn) => {
    try {
      conn.send(msg);
    } catch {
      // ignore send errors
    }
  });
}

export function broadcastDoorUpdate(update: DoorUpdateMessage): void {
  broadcast({ type: 'door_update', ...update });
}

export function broadcastNewLog(log: DoorLogMessage): void {
  broadcast({ type: 'door_log', ...log });
}

export function registerDoorUpdatesWs(app: FastifyInstance): void {
  app.get('/ws', { websocket: true }, (socket: WebSocket) => {
    clients.add(socket);
    socket.on('close', () => clients.delete(socket));
  });
}
