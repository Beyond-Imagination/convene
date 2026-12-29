import {
  ConsumeResponse,
  CreateTransportResponse,
  type ListProducersResponse,
  MEDIASOUP_EVENTS,
  MediaType,
  TransportDirection,
} from '@convene/shared-interfaces';
import { Inject, Injectable } from '@nestjs/common';

import { ParticipantMedia, ReleasedTransport } from '@/mediasoup/domain/participant-media';
import { AUDIO_CAPTURE, AudioCapturePort } from '@/mediasoup/domain/ports/audio-capture.port';
import { MEDIA_ROUTER, MediaRouterPort } from '@/mediasoup/domain/ports/media-router.port';
import { MEDIA_TRANSPORT, MediaTransportPort } from '@/mediasoup/domain/ports/media-transport.port';
import { PARTICIPANT_MEDIA_REPOSITORY, ParticipantMediaRepository } from '@/mediasoup/domain/ports/participant-media.repository';
import { KeyedMutex } from '@/shared-kernel/infrastructure/keyed-mutex';
import { NestEventBusDomainEventPublisher } from '@/shared-kernel/infrastructure/nest-event-bus.publisher';

import { ParticipantMediaNotFoundError, ScreenShareConflictError } from './mediasoup.errors';

interface RoomCommand {
  meetingCode: string;
}

interface ParticipantCommand extends RoomCommand {
  participantId: string;
}

interface CreateTransportCommand extends ParticipantCommand {
  direction: TransportDirection;
}

interface ConnectTransportCommand extends ParticipantCommand {
  transportId: string;
  dtlsParameters: unknown;
}

interface RestartIceCommand extends ParticipantCommand {
  transportId: string;
}

interface ProduceCommand extends ParticipantCommand {
  transportId: string;
  kind: 'audio' | 'video';
  source: MediaType;
  rtpParameters: unknown;
  paused?: boolean;
}

interface ConsumeCommand extends ParticipantCommand {
  transportId: string;
  producerId: string;
  rtpCapabilities: unknown;
}

interface ResumeConsumerCommand extends ParticipantCommand {
  consumerId: string;
}

interface SetConsumerPreferenceCommand extends ParticipantCommand {
  consumerId: string;
  paused: boolean;
  spatialLayer?: number;
}

interface ToggleProducerCommand extends ParticipantCommand {
  producerId: string;
  paused: boolean;
}

interface CloseProducerCommand extends ParticipantCommand {
  producerId: string;
}

/**
 * mediasoup 시그널링을 처리하는 서비스.
 *
 * Meeting BC의 도메인 이벤트에 반응해 회의 단위 라우터 풀과 참가자 단위 ParticipantMedia를 관리하고,
 * WebSocket 시그널링 RPC 진입점에서 호출되어 transport/producer/consumer lifecycle을 진행시키며 도메인 이벤트를 발행한다.
 */
@Injectable()
export class MediasoupSignalingService {
  /** participantId별. 미디어 작업이 길어져도 막히지 않게 기록을 읽고 저장하는 구간만 잠근다. */
  private readonly locks = new KeyedMutex();

  constructor(
    @Inject(MEDIA_ROUTER) private readonly routerPort: MediaRouterPort,
    @Inject(MEDIA_TRANSPORT) private readonly transportPort: MediaTransportPort,
    @Inject(PARTICIPANT_MEDIA_REPOSITORY)
    private readonly participantMediaRepository: ParticipantMediaRepository,
    @Inject(AUDIO_CAPTURE) private readonly audioCapture: AudioCapturePort,
    private readonly eventPublisher: NestEventBusDomainEventPublisher,
  ) {}

  // ---------- room lifecycle ----------

  async openRoom(command: RoomCommand): Promise<void> {
    await this.routerPort.createRoom(command.meetingCode);
  }

  async closeRoom(command: RoomCommand): Promise<void> {
    // 회의 단위로 모든 audio capture 종료(stdin end → SIGTERM 대비).
    // 이후 router 정리 시 PlainTransport도 함께 close 되지만 stopAll이 명시적으로 ffmpeg subprocess까지 cleanup 한다.
    await this.audioCapture.stopAll(command.meetingCode);
    await this.participantMediaRepository.removeAllByMeetingCode(command.meetingCode);
    await this.routerPort.closeRoom(command.meetingCode);
  }

  // ---------- participant lifecycle ----------

  async admitParticipant(command: ParticipantCommand): Promise<ParticipantMedia> {
    const routerIndex = await this.routerPort.assignParticipant(
      command.meetingCode,
      command.participantId,
    );
    const media = ParticipantMedia.spawn({
      participantId: command.participantId,
      meetingCode: command.meetingCode,
      routerIndex,
    });
    await this.locks.run(command.participantId, () => this.participantMediaRepository.save(media));
    return media;
  }

  async dismissParticipant(command: ParticipantCommand): Promise<void> {
    // audio capture가 진행 중이라면 먼저 정리한다. capture context가 없으면 no-op.
    await this.audioCapture.stop(command.meetingCode, command.participantId, 'left');
    await this.locks.run(command.participantId, () =>
      this.participantMediaRepository.removeByParticipantId(command.participantId),
    );
    await this.routerPort.releaseParticipant(command.meetingCode, command.participantId);
  }

  // ---------- signaling RPC ----------

  async getRtpCapabilities(command: RoomCommand): Promise<unknown> {
    return this.routerPort.getRtpCapabilities(command.meetingCode);
  }

  /**
   * 재연결로 다시 요청하면 이전 transport를 교체한다. 유예 동안 미디어를 살려 두므로
   * 전면 재생성(ICE restart 실패 등)이 올 때 슬롯이 차 있는 상태로 도착한다.
   */
  async createTransport(command: CreateTransportCommand): Promise<CreateTransportResponse> {
    await this.requireParticipantMedia(command.participantId);
    const res = await this.transportPort.createWebRtcTransport({
      meetingCode: command.meetingCode,
      participantId: command.participantId,
      direction: command.direction,
    });
    const released = await this.updateParticipantMedia(command.participantId, (media) => {
      const previous = media.releaseTransport(command.direction);
      media.attachTransport(command.direction, res.id);
      return previous;
    });
    if (released) await this.discardReleasedTransport(command, released);
    return res;
  }

  private async discardReleasedTransport(
    command: CreateTransportCommand,
    released: ReleasedTransport,
  ): Promise<void> {
    // transport를 닫으면 그 위의 producer·consumer도 함께 죽는다.
    await this.transportPort.closeTransport(released.transportId);
    if (released.producerIds.length > 0) {
      // 배선이 죽은 producer를 물고 있으면 새 producer의 start가 dedup으로 무시된다.
      await this.audioCapture.stop(command.meetingCode, command.participantId, 'left');
    }
    for (const producerId of released.producerIds) {
      await this.routerPort.cleanupPipeProducers(command.meetingCode, producerId);
      await this.eventPublisher.publish(MEDIASOUP_EVENTS.PRODUCER_CLOSED, {
        meetingCode: command.meetingCode,
        participantId: command.participantId,
        producerId,
      });
    }
  }

  async connectTransport(command: ConnectTransportCommand): Promise<void> {
    await this.transportPort.connectTransport(command.transportId, command.dtlsParameters);
  }

  /** transport·producer·consumer를 유지한 채 ICE만 재협상한다. 남의 transport면 거부. */
  async restartIce(command: RestartIceCommand): Promise<{ iceParameters: unknown }> {
    const media = await this.requireParticipantMedia(command.participantId);
    if (!media.ownsTransport(command.transportId)) {
      throw new Error(
        `ParticipantMedia(${command.participantId}) does not own transport ${command.transportId}`,
      );
    }
    return this.transportPort.restartIce(command.transportId);
  }

  async produce(command: ProduceCommand): Promise<{ producerId: string }> {
    const media = await this.requireParticipantMedia(command.participantId);
    // 화면 공유는 회의당 동시 1인.
    // 다른 참가자가 이미 screen producer를 갖고 있으면 거부한다(자기 자신 제외).
    // produce RPC는 순차 처리되고 frontend가 버튼을 disabled로 1차 차단한다.
    if (command.source === 'screen') {
      const peers = await this.participantMediaRepository.findByMeetingCode(
        command.meetingCode,
      );
      const otherSharing = peers.some(
        (p) =>
          p.participantId !== command.participantId &&
          p.producers.some((pr) => pr.source === 'screen'),
      );
      if (otherSharing) {
        throw new ScreenShareConflictError(command.meetingCode);
      }
    }
    const { producerId } = await this.transportPort.produce({
      meetingCode: command.meetingCode,
      participantId: command.participantId,
      transportId: command.transportId,
      kind: command.kind,
      source: command.source,
      rtpParameters: command.rtpParameters,
      paused: command.paused,
    });
    await this.updateParticipantMedia(command.participantId, (latest) =>
      latest.addProducer(producerId, {
        kind: command.kind,
        source: command.source,
        paused: command.paused,
      }),
    );

    // 다른 모든 router에 동일 producer가 보이도록 즉시 pipe. routersPerRoom <= 1이면 adapter가 no-op.
    await this.routerPort.pipeProducerToAllRouters(
      command.meetingCode,
      producerId,
      media.routerIndex,
    );

    // audio producer만 STT 용으로 capture. video는 capture 대상이 아니다.
    // 같은 (meetingCode, participantId)에 대한 중복 호출은 어댑터가 dedup.
    if (command.kind === 'audio') {
      await this.audioCapture.start({
        meetingCode: command.meetingCode,
        participantId: command.participantId,
        producerId,
      });
    }

    await this.eventPublisher.publish(MEDIASOUP_EVENTS.PRODUCER_CREATED, {
      meetingCode: command.meetingCode,
      participantId: command.participantId,
      producerId,
      kind: command.kind,
      source: command.source,
      paused: command.paused ?? false, // NEW_PRODUCER 브로드캐스트가 처음부터 mute 상태로 생성되도록 설정
    });
    return { producerId };
  }

  async consume(command: ConsumeCommand): Promise<ConsumeResponse> {
    await this.requireParticipantMedia(command.participantId);
    const source = await this.lookupProducerSource(command.meetingCode, command.producerId);
    if (source === null) {
      throw new Error(
        `Producer "${command.producerId}" not found in meeting "${command.meetingCode}"`,
      );
    }
    const res = await this.transportPort.consume({
      meetingCode: command.meetingCode,
      participantId: command.participantId,
      transportId: command.transportId,
      producerId: command.producerId,
      rtpCapabilities: command.rtpCapabilities,
    });
    await this.updateParticipantMedia(command.participantId, (media) =>
      media.addConsumer(res.id, { producerId: command.producerId, kind: res.kind, source }),
    );
    return res;
  }

  async resumeConsumer(command: ResumeConsumerCommand): Promise<void> {
    await this.transportPort.resumeConsumer(command.consumerId);
  }

  async setConsumerPreference(command: SetConsumerPreferenceCommand): Promise<void> {
    await this.transportPort.setConsumerPreference(command.consumerId, {
      paused: command.paused,
      spatialLayer: command.spatialLayer,
    });
  }

  async toggleProducer(command: ToggleProducerCommand): Promise<void> {
    const media = await this.requireParticipantMedia(command.participantId);
    const owns = media.producers.some((p) => p.id === command.producerId);
    if (!owns) {
      throw new Error(
        `Producer "${command.producerId}" is not owned by participant "${command.participantId}"`,
      );
    }
    if (command.paused) {
      await this.transportPort.pauseProducer(command.producerId);
    } else {
      await this.transportPort.resumeProducer(command.producerId);
    }
    // 도메인에도 mute 상태를 반영·저장해, 늦게 입장한 참가자의 LIST_PRODUCERS 응답에 정확한 paused가 실리도록 한다(검은 화면 방지).
    await this.updateParticipantMedia(command.participantId, (latest) =>
      latest.setProducerPaused(command.producerId, command.paused),
    );
  }

  /**
   * 자기 producer를 닫는다(예: 화면 공유 중지).
   * 서버 측 producer/pipe를 정리하고 participantMedia에서도 제거해, 화면 공유 동시 1인 제약이 중지 후 정확히 풀리도록 한다.
   */
  async closeProducer(command: CloseProducerCommand): Promise<void> {
    const media = await this.requireParticipantMedia(command.participantId);
    const owned = media.producers.find((p) => p.id === command.producerId);
    if (!owned) {
      throw new Error(
        `Producer "${command.producerId}" is not owned by participant "${command.participantId}"`,
      );
    }
    // 마이크를 끄면 producer가 닫히고 consumer도 따라 닫힌다. capture를 같이 내리지 않으면
    // ffmpeg만 RTP 없이 남아 죽고, 죽은 context가 어댑터에 잔류해 다시 켤 때 start()가
    // dedup에 걸린다 — 남은 회의 내내 캡처가 복구되지 않는다.
    if (owned.kind === 'audio') {
      await this.audioCapture.stop(command.meetingCode, command.participantId, 'muted');
    }
    await this.transportPort.closeProducer(command.producerId);
    await this.routerPort.cleanupPipeProducers(command.meetingCode, command.producerId);
    await this.updateParticipantMedia(command.participantId, (latest) =>
      latest.removeProducer(command.producerId),
    );
  }

  async listProducers(command: ParticipantCommand): Promise<ListProducersResponse> {
    const peers = await this.participantMediaRepository.findByMeetingCode(command.meetingCode);
    const producers: ListProducersResponse['producers'] = [];
    for (const peer of peers) {
      if (peer.participantId === command.participantId) continue;
      for (const producer of peer.producers) {
        producers.push({
          peerId: peer.participantId,
          producerId: producer.id,
          kind: producer.kind,
          source: producer.source,
          paused: producer.paused,
        });
      }
    }
    return { producers };
  }

  /** 미디어 작업 중 다른 요청이 저장했을 수 있으니 최신 기록을 다시 읽어 고친다. */
  private updateParticipantMedia<T>(
    participantId: string,
    change: (media: ParticipantMedia) => T,
  ): Promise<T> {
    return this.locks.run(participantId, async () => {
      const media = await this.requireParticipantMedia(participantId);
      const result = change(media);
      await this.participantMediaRepository.save(media);
      return result;
    });
  }

  private async requireParticipantMedia(participantId: string): Promise<ParticipantMedia> {
    const media = await this.participantMediaRepository.findByParticipantId(participantId);
    if (!media) {
      throw new ParticipantMediaNotFoundError(participantId);
    }
    return media;
  }

  private async lookupProducerSource(
    meetingCode: string,
    producerId: string,
  ): Promise<MediaType | null> {
    const peers = await this.participantMediaRepository.findByMeetingCode(meetingCode);
    for (const peer of peers) {
      const producer = peer.producers.find((p) => p.id === producerId);
      if (producer) return producer.source;
    }
    return null;
  }
}
