'use client';

import type { Socket } from 'socket.io-client';

import {
  type ReportAudioPlayback,
  useAudioPlaybackReport,
} from '@/feature/meeting/hooks/useAudioPlaybackGuard';
import { useLocalMedia } from '@/feature/meeting/hooks/useLocalMedia';
import {
  type MediasoupConnectionStatus,
  useMediasoupTransport,
} from '@/feature/meeting/hooks/useMediasoupTransport';
import {
  type RemoteMediaEntry,
  useRemoteMedia,
  type VideoDemand,
} from '@/feature/meeting/hooks/useRemoteMedia';

export type { MediasoupConnectionStatus, RemoteMediaEntry, VideoDemand };

export interface UseMediasoupViewModel {
  readonly status: MediasoupConnectionStatus;
  readonly errorMessage: string | null;
  readonly localStream: MediaStream | null;
  /** 내 마이크 트랙. 꺼져 있으면 null. */
  readonly localAudioTrack: MediaStreamTrack | null;
  readonly remoteMedia: ReadonlyArray<RemoteMediaEntry>;
  readonly isSharingScreen: boolean;
  readonly screenStream: MediaStream | null;
  readonly isRemoteSharingScreen: boolean;
  readonly canShareScreen: boolean;
  readonly isAudioMuted: boolean;
  readonly isAudioToggling: boolean;
  readonly isVideoMuted: boolean;
  readonly toggleAudio: () => void;
  readonly toggleVideo: () => void;
  readonly startScreenShare: () => Promise<void>;
  readonly stopScreenShare: () => void;
  /** 화면에 보이는 영상만 받도록 알려 준다(useVideoDemandViewModel). */
  readonly setVideoDemand: (demand: VideoDemand) => void;
  readonly reportAudioPlayback: ReportAudioPlayback;
}

/**
 * 회의 화면이 쓰는 mediasoup ViewModel — 세 hook을 조립해 하나의 인터페이스로 내보낸다.
 *
 *   useMediasoupTransport : device + send/recv transport 준비, status/errorMessage 소유
 *   useRemoteMedia        : 다른 참가자 미디어 consume (recv 쪽)
 *   useLocalMedia         : 내 마이크/카메라/화면 공유 produce (send 쪽)
 *
 * transport가 만든 ref를 나머지 둘에게 넘기는 것이 유일한 결합점이라, 기능별로
 * (송출 → useLocalMedia, 수신 → useRemoteMedia) 한 파일만 열면 된다.
 */
export function useMediasoupViewModel(
  socket: Socket | null,
  code: string,
  rejoinGen = 0,
  rejoinPreservedMedia = false,
): UseMediasoupViewModel {
  const transport = useMediasoupTransport(socket, code, rejoinGen, rejoinPreservedMedia);

  const remote = useRemoteMedia({
    socket,
    code,
    status: transport.status,
    deviceRef: transport.deviceRef,
    recvTransportRef: transport.recvTransportRef,
    resumeGen: transport.resumeGen,
  });

  const local = useLocalMedia({
    socket,
    code,
    status: transport.status,
    sendTransportRef: transport.sendTransportRef,
    reportError: transport.reportError,
  });

  const reportAudioPlayback = useAudioPlaybackReport(socket, code, local.isAudioMuted);

  return {
    status: transport.status,
    errorMessage: transport.errorMessage,
    localStream: local.localStream,
    localAudioTrack: local.localAudioTrack,
    remoteMedia: remote.remoteMedia,
    isSharingScreen: local.isSharingScreen,
    screenStream: local.screenStream,
    isRemoteSharingScreen: remote.isRemoteSharingScreen,
    canShareScreen: local.canShareScreen,
    isAudioMuted: local.isAudioMuted,
    isAudioToggling: local.isAudioToggling,
    isVideoMuted: local.isVideoMuted,
    toggleAudio: local.toggleAudio,
    toggleVideo: local.toggleVideo,
    startScreenShare: local.startScreenShare,
    stopScreenShare: local.stopScreenShare,
    setVideoDemand: remote.setVideoDemand,
    reportAudioPlayback,
  };
}
