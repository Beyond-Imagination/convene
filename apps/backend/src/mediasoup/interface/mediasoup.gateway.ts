import {
  type ConsumeResponse,
  type CreateTransportResponse,
  type GetRtpCapabilitiesResponse,
  type ListProducersResponse,
  MEDIASOUP_EVENTS,
  MEDIASOUP_WS_EVENTS,
  type MediaType,
  type NewProducerBroadcast,
  type ProducerClosedBroadcast,
  type ProduceResponse,
  type ProducerToggledBroadcast,
  type RestartIceResponse,
  type ToggleProducerResponse,
} from '@convene/shared-interfaces';
import { UsePipes } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Server, Socket } from 'socket.io';

import { MediasoupSignalingService } from '@/mediasoup/application/mediasoup-signaling.service';
import {
  CloseProducerDto,
  ConnectTransportDto,
  ConsumeDto,
  CreateTransportDto,
  GetRtpCapabilitiesDto,
  ListProducersDto,
  ProduceDto,
  ReportAudioPlaybackDto,
  RestartIceDto,
  ResumeConsumerDto,
  SetConsumerPreferenceDto,
  ToggleProducerDto,
} from '@/mediasoup/interface/mediasoup.dto';
import { wsValidationPipe } from '@/shared-kernel/interface/ws-validation.pipe';

const roomOf = (code: string): string => `meeting:${code}`;

interface ProducerClosedPayload {
  meetingCode: string;
  participantId: string;
  producerId: string;
}

interface ProducerCreatedPayload {
  meetingCode: string;
  participantId: string;
  producerId: string;
  kind: 'audio' | 'video';
  source: MediaType;
  paused?: boolean;
}

/**
 * mediasoup:* RPC 핸들러 + `mediasoup.producer.created` 도메인 이벤트 구독.
 *
 * Meeting BC의 `MeetingGateway`와 동일한 socket.io 네임스페이스(/)를 공유한다.
 * 회의 room 이름은 `roomOf(code)`로 양쪽이 일관되게 사용.
 */
@WebSocketGateway()
@UsePipes(wsValidationPipe())
export class MediasoupGateway {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly service: MediasoupSignalingService,
    @InjectPinoLogger(MediasoupGateway.name) private readonly logger: PinoLogger,
  ) {}

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.GET_RTP_CAPABILITIES)
  async handleGetRtpCapabilities(
    @MessageBody() dto: GetRtpCapabilitiesDto,
    @ConnectedSocket() _client: Socket,
  ): Promise<GetRtpCapabilitiesResponse> {
    const rtpCapabilities = await this.service.getRtpCapabilities({ meetingCode: dto.code });
    return { rtpCapabilities };
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.CREATE_TRANSPORT)
  async handleCreateTransport(
    @MessageBody() dto: CreateTransportDto,
    @ConnectedSocket() client: Socket,
  ): Promise<CreateTransportResponse> {
    return this.service.createTransport({
      meetingCode: dto.code,
      participantId: this.participantIdOf(client),
      direction: dto.direction,
    });
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.CONNECT_TRANSPORT)
  async handleConnectTransport(
    @MessageBody() dto: ConnectTransportDto,
    @ConnectedSocket() client: Socket,
  ): Promise<{ ok: true }> {
    // warn: Promise<void> 반환 시 NestJS+socket.io가 ack callback을 호출하지 않아 client emitWithAck가 영원히 대기한다.
    // 명시 응답 객체 반환 필수.
    try {
      await this.service.connectTransport({
        meetingCode: dto.code,
        participantId: this.participantIdOf(client),
        transportId: dto.transportId,
        dtlsParameters: dto.dtlsParameters,
      });
      this.logger.info(
        { participantId: this.participantIdOf(client), transportId: dto.transportId },
        'connectTransport completed',
      );
      return { ok: true };
    } catch (err) {
      this.logger.error(
        { participantId: this.participantIdOf(client), transportId: dto.transportId, err },
        'connectTransport failed',
      );
      throw err;
    }
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.PRODUCE)
  async handleProduce(
    @MessageBody() dto: ProduceDto,
    @ConnectedSocket() client: Socket,
  ): Promise<ProduceResponse> {
    try {
      const res = await this.service.produce({
        meetingCode: dto.code,
        participantId: this.participantIdOf(client),
        transportId: dto.transportId,
        kind: dto.kind,
        source: dto.source,
        rtpParameters: dto.rtpParameters,
        paused: dto.paused,
      });
      this.logger.info(
        {
          participantId: this.participantIdOf(client),
          kind: dto.kind,
          source: dto.source,
          producerId: res.producerId,
        },
        'produce completed',
      );
      return res;
    } catch (err) {
      this.logger.error(
        { participantId: this.participantIdOf(client), kind: dto.kind, err },
        'produce failed',
      );
      throw err;
    }
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.CONSUME)
  async handleConsume(
    @MessageBody() dto: ConsumeDto,
    @ConnectedSocket() client: Socket,
  ): Promise<ConsumeResponse> {
    try {
      const res = await this.service.consume({
        meetingCode: dto.code,
        participantId: this.participantIdOf(client),
        transportId: dto.transportId,
        producerId: dto.producerId,
        rtpCapabilities: dto.rtpCapabilities,
      });
      this.logger.info(
        {
          participantId: this.participantIdOf(client),
          producerId: dto.producerId,
          consumerId: res.id,
        },
        'consume completed',
      );
      return res;
    } catch (err) {
      this.logger.error(
        { participantId: this.participantIdOf(client), producerId: dto.producerId, err },
        'consume failed',
      );
      throw err;
    }
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.RESUME_CONSUMER)
  async handleResumeConsumer(
    @MessageBody() dto: ResumeConsumerDto,
    @ConnectedSocket() client: Socket,
  ): Promise<{ ok: true }> {
    // Promise<void> 회피 — handleConnectTransport 주석 참조.
    const participantId = this.participantIdOf(client);
    try {
      await this.service.resumeConsumer({
        meetingCode: dto.code,
        participantId,
        consumerId: dto.consumerId,
      });
      this.logger.info({ participantId, consumerId: dto.consumerId }, 'resumeConsumer completed');
      return { ok: true };
    } catch (err) {
      this.logger.error(
        { participantId, consumerId: dto.consumerId, err },
        'resumeConsumer failed',
      );
      throw err;
    }
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.SET_CONSUMER_PREFERENCE)
  async handleSetConsumerPreference(
    @MessageBody() dto: SetConsumerPreferenceDto,
    @ConnectedSocket() client: Socket,
  ): Promise<{ ok: true }> {
    await this.service.setConsumerPreference({
      meetingCode: dto.code,
      participantId: this.participantIdOf(client),
      consumerId: dto.consumerId,
      paused: dto.paused,
      spatialLayer: dto.spatialLayer,
    });
    return { ok: true };
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.LIST_PRODUCERS)
  async handleListProducers(
    @MessageBody() dto: ListProducersDto,
    @ConnectedSocket() client: Socket,
  ): Promise<ListProducersResponse> {
    return this.service.listProducers({
      meetingCode: dto.code,
      participantId: this.participantIdOf(client),
    });
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.TOGGLE_PRODUCER)
  async handleToggleProducer(
    @MessageBody() dto: ToggleProducerDto,
    @ConnectedSocket() client: Socket,
  ): Promise<ToggleProducerResponse> {
    // 소유 검증 + pause/resume 위임. 남의 producerId 면 service가 throw.
    await this.service.toggleProducer({
      meetingCode: dto.code,
      participantId: this.participantIdOf(client),
      producerId: dto.producerId,
      paused: dto.paused,
    });
    // 같은 회의의 다른 참가자에게 mute 상태 변경을 broadcast (본인 제외).
    const broadcast: ProducerToggledBroadcast = {
      producerId: dto.producerId,
      paused: dto.paused,
    };
    this.server
      .to(roomOf(dto.code))
      .except(this.participantIdOf(client))
      .emit(MEDIASOUP_WS_EVENTS.PRODUCER_TOGGLED, broadcast);
    return { ok: true };
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.CLOSE_PRODUCER)
  async handleCloseProducer(
    @MessageBody() dto: CloseProducerDto,
    @ConnectedSocket() client: Socket,
  ): Promise<{ ok: true }> {
    await this.service.closeProducer({
      meetingCode: dto.code,
      participantId: this.participantIdOf(client),
      producerId: dto.producerId,
    });
    this.logger.info(
      { participantId: this.participantIdOf(client), producerId: dto.producerId },
      'closeProducer completed',
    );
    // 같은 회의의 다른 참가자에게 producer 종료를 알린다(본인은 이미 닫음).
    const broadcast: ProducerClosedBroadcast = { producerId: dto.producerId };
    this.server
      .to(roomOf(dto.code))
      .except(this.participantIdOf(client))
      .emit(MEDIASOUP_WS_EVENTS.PRODUCER_CLOSED, broadcast);
    return { ok: true };
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.REPORT_AUDIO_PLAYBACK)
  handleReportAudioPlayback(
    @MessageBody() dto: ReportAudioPlaybackDto,
    @ConnectedSocket() client: Socket,
  ): void {
    const { code: meetingCode, ...report } = dto;
    const fields = { meetingCode, participantId: this.participantIdOf(client), ...report };
    if (dto.outcome === 'recovered') this.logger.info(fields, 'audio playback recovered');
    else this.logger.warn(fields, 'audio playback blocked');
  }

  @SubscribeMessage(MEDIASOUP_WS_EVENTS.RESTART_ICE)
  async handleRestartIce(
    @MessageBody() dto: RestartIceDto,
    @ConnectedSocket() client: Socket,
  ): Promise<RestartIceResponse> {
    return this.service.restartIce({
      meetingCode: dto.code,
      participantId: this.participantIdOf(client),
      transportId: dto.transportId,
    });
  }

  @OnEvent(MEDIASOUP_EVENTS.PRODUCER_CLOSED)
  onProducerClosed(payload: ProducerClosedPayload): void {
    const broadcast: ProducerClosedBroadcast = { producerId: payload.producerId };
    this.server
      .to(roomOf(payload.meetingCode))
      .except(payload.participantId)
      .emit(MEDIASOUP_WS_EVENTS.PRODUCER_CLOSED, broadcast);
  }

  @OnEvent(MEDIASOUP_EVENTS.PRODUCER_CREATED)
  onProducerCreated(payload: ProducerCreatedPayload): void {
    const room = roomOf(payload.meetingCode);
    const broadcast: NewProducerBroadcast = {
      peerId: payload.participantId,
      producerId: payload.producerId,
      kind: payload.kind,
      source: payload.source,
      paused: payload.paused ?? false,
    };
    this.server
      .to(room)
      .except(payload.participantId)
      .emit(MEDIASOUP_WS_EVENTS.NEW_PRODUCER, broadcast);
  }

  /** MeetingGateway가 join 때 심어 둔 안정 ID. join 이전 요청은 socket.id로 대체한다. */
  private participantIdOf(client: Socket): string {
    return (client.data?.participantId as string | undefined) ?? client.id;
  }
}
