import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { branchRoom, roleRoom, SocketEvents } from '@pos/shared';

@WebSocketGateway({
  cors: { origin: '*' },
})
export class EventsGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage(SocketEvents.JOIN_BRANCH)
  handleJoinBranch(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { branchId: string; role?: string },
  ) {
    if (!payload?.branchId) return { ok: false };
    client.join(branchRoom(payload.branchId));
    if (payload.role) {
      client.join(roleRoom(payload.branchId, payload.role));
    }
    return { ok: true, rooms: Array.from(client.rooms) };
  }

  emitToBranch(branchId: string, event: string, data: unknown): void {
    if (!this.server) return;
    this.server.to(branchRoom(branchId)).emit(event, data);
  }

  emitToRole(branchId: string, roleCode: string, event: string, data: unknown): void {
    if (!this.server) return;
    this.server.to(roleRoom(branchId, roleCode)).emit(event, data);
  }
}
