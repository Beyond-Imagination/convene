'use client';

import type { ChatPostedBroadcast } from '@convene/shared-interfaces';
import type { Socket } from 'socket.io-client';

import { ChatPanel } from '@/feature/meeting/components/ChatPanel';
import { EmbedGate } from '@/feature/meeting/components/EmbedGate';
import { MeetingEntryGate } from '@/feature/meeting/components/MeetingEntryGate';
import { MeetingGuide } from '@/feature/meeting/components/MeetingGuide';
import { MeetingNotificationsProvider } from '@/feature/meeting/components/MeetingNotifications';
import { MeetingScreen } from '@/feature/meeting/components/MeetingScreen';
import { NicknameGate } from '@/feature/meeting/components/NicknameGate';
import { useChatScrollViewModel, useChatViewModel } from '@/feature/meeting/hooks/useChatViewModel';
import { useEmbedGateViewModel } from '@/feature/meeting/hooks/useEmbedGateViewModel';
import { useMediasoupViewModel } from '@/feature/meeting/hooks/useMediasoupViewModel';
import { useMeetingCardViewModel } from '@/feature/meeting/hooks/useMeetingCardViewModel';
import { useMeetingEntryViewModel } from '@/feature/meeting/hooks/useMeetingEntryViewModel';
import { useMeetingGuideViewModel } from '@/feature/meeting/hooks/useMeetingGuideViewModel';
import { useMeetingLayoutViewModel } from '@/feature/meeting/hooks/useMeetingLayoutViewModel';
import { useMeetingNotifications } from '@/feature/meeting/hooks/useMeetingNotificationsViewModel';
import { useMeetingViewModel } from '@/feature/meeting/hooks/useMeetingViewModel';
import { useNicknameGateViewModel } from '@/feature/meeting/hooks/useNicknameGateViewModel';
import { useReactionViewModel } from '@/feature/meeting/hooks/useReactionViewModel';
import {
  useSpeakerOrderViewModel,
  useSpeakerViewModel,
} from '@/feature/meeting/hooks/useSpeakerViewModel';
import { useVideoDemandViewModel } from '@/feature/meeting/hooks/useVideoDemandViewModel';
import { useRouteSegment } from '@/shared/hooks/useRouteSegment';

/**
 * 채팅 ViewModel 을 회의 화면과 같은 컴포넌트에 두면 draft 한 글자마다 비디오 타일 전체가
 * 다시 그려진다(참가자 수만큼 곱해진다). 채팅 상태를 이 경계 안에 가둬 비디오 트리와 끊는다.
 * — `MeetingScreen.rerender.spec.tsx`
 */
function ChatSection({
  socket,
  code,
  myNickname,
  history,
  isOpen,
  onClose,
  onUnreadChange,
}: {
  readonly socket: Socket | null;
  readonly code: string;
  readonly myNickname: string | null;
  readonly history: ReadonlyArray<ChatPostedBroadcast>;
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onUnreadChange: (hasUnread: boolean) => void;
}) {
  const chatVm = useChatViewModel(socket, code, history);
  const notifications = useMeetingNotifications();
  const scrollVm = useChatScrollViewModel({
    messages: chatVm.messages,
    arrivals: chatVm.arrivals,
    isOpen,
    myNickname,
    onUnreadChange,
    isActive: notifications?.isActive,
    readRequest: notifications?.readRequest,
    onUnreadMessage: notifications?.notifyChat,
    onUnreadCountChange: notifications?.setUnreadCount,
  });
  return (
    <ChatPanel
      {...chatVm}
      myNickname={myNickname}
      onClose={onClose}
      listRef={scrollVm.listRef}
      onListScroll={scrollVm.onListScroll}
      hasUnread={scrollVm.hasUnread}
      onJumpToLatest={scrollVm.jumpToLatest}
    />
  );
}

/**
 * 실제 회의 세션. 일곱 ViewModel hook을 합성한다:
 *   - `useMeetingEntryViewModel`
 *   - `useMeetingViewModel`
 *   - `useMediasoupViewModel`
 *   - `useReactionViewModel`
 *   - `useSpeakerViewModel` (+ 발화자를 첫 페이지로 올리는 `useSpeakerOrderViewModel`)
 *   - `useMeetingGuideViewModel` (처음 입장 때 버튼 사용법 가이드)
 *   - `useVideoDemandViewModel` (화면에 보이는 영상만 받기)
 *
 * 채팅은 `ChatSection` 이 자기 ViewModel 을 직접 들고 있다(위 주석 참조).
 */
function MeetingSession({ code }: { readonly code: string }) {
  const entry = useMeetingEntryViewModel(code);
  const meetingVm = useMeetingViewModel(code, entry.state === 'ready');
  // 예약 회의는 join이 처리되는 순간 방이 열린다. 입장이 확인되기 전에는 socket을 넘기지 않아
  // 미디어 협상이 방보다 먼저 도착하는 것을 막는다.
  // 재연결 중에도 socket을 유지해야 살아 있는 transport를 버리지 않고 복귀할 수 있다.
  const joinedSocket =
    meetingVm.status === 'joined' || meetingVm.status === 'reconnecting' ? meetingVm.socket : null;
  const mediasoupVm = useMediasoupViewModel(
    joinedSocket,
    code,
    meetingVm.rejoinGen,
    meetingVm.rejoinPreservedMedia,
  );
  const reactionVm = useReactionViewModel(joinedSocket, code, meetingVm.selfParticipantId);
  // self 타일(항상 1) + 원격 참가자 수 = 전체 비디오 타일 수.
  const totalTiles = 1 + meetingVm.remoteParticipants.length;
  const layout = useMeetingLayoutViewModel(
    totalTiles,
    mediasoupVm.isSharingScreen || mediasoupVm.isRemoteSharingScreen,
  );
  const speakerVm = useSpeakerViewModel(mediasoupVm.localAudioTrack, mediasoupVm.remoteMedia);
  // 첫 페이지의 원격 칸 수 = 페이지 크기 - 내 타일.
  const orderedParticipants = useSpeakerOrderViewModel(
    meetingVm.remoteParticipants,
    speakerVm.activeSpeaker,
    layout.pageSize - 1,
  );
  useVideoDemandViewModel({
    participants: orderedParticipants,
    layout,
    isSharing: mediasoupVm.isSharingScreen || mediasoupVm.isRemoteSharingScreen,
    isRemoteSharingScreen: mediasoupVm.isRemoteSharingScreen,
    setVideoDemand: mediasoupVm.setVideoDemand,
  });
  const gateVm = useNicknameGateViewModel(code, meetingVm.nicknameError);
  const guideVm = useMeetingGuideViewModel({
    ready: meetingVm.status === 'joined',
    blocked: layout.isSettingsOpen || layout.isBugReportOpen,
  });

  if (entry.state !== 'ready') {
    return (
      <MeetingEntryGate
        code={code}
        state={entry.state}
      />
    );
  }

  // 닉네임이 없는 두 경우를 구분한다:
  //  - 회의 종료 후 이동 중(isNavigatingAway): 화면을 그리지 않아 "(미인증)" 깜박임 방지.
  //  - 링크로 직접 접속(미인증): 닉네임 입력 모달을 띄워 그 자리에서 입장하게 한다.
  if (meetingVm.nickname === null) {
    if (meetingVm.isNavigatingAway) return null;
    return (
      <NicknameGate
        code={code}
        title={entry.meeting?.title ?? null}
        {...gateVm}
      />
    );
  }

  if (meetingVm.entryBlock !== null) {
    return (
      <MeetingEntryGate
        code={code}
        state={meetingVm.entryBlock}
        message={meetingVm.errorMessage}
      />
    );
  }

  return (
    <MeetingNotificationsProvider
      socket={joinedSocket}
      code={code}
      title={entry.meeting?.title ?? null}
      selfParticipantId={meetingVm.selfParticipantId}
      participants={meetingVm.remoteParticipants}
      onOpenChat={layout.openChat}
    >
      <div className="bg-bg text-text flex h-dvh overflow-hidden">
        <MeetingScreen
          {...meetingVm}
          remoteParticipants={orderedParticipants}
          mediasoup={mediasoupVm}
          reaction={reactionVm}
          title={entry.meeting?.title ?? null}
          startedAt={entry.meeting?.startedAt ?? null}
          isChatOpen={layout.isChatOpen}
          onToggleChat={layout.toggleChat}
          hasUnreadChat={layout.hasUnreadChat}
          isSettingsOpen={layout.isSettingsOpen}
          onToggleSettings={layout.toggleSettings}
          isBugReportOpen={layout.isBugReportOpen}
          onToggleBugReport={layout.toggleBugReport}
          tileAreaRef={layout.tileAreaRef}
          tileSize={layout.tileSize}
          tileGap={layout.tileGap}
          shareView={layout.shareView}
          isSwipeable={layout.isSwipeable}
          hasPageButtons={layout.hasPageButtons}
          isStripOpen={layout.isStripOpen}
          onToggleStrip={layout.toggleStrip}
          page={layout.page}
          pageSize={layout.pageSize}
          pageCount={layout.pageCount}
          canPrev={layout.canPrev}
          canNext={layout.canNext}
          onPrevPage={layout.prevPage}
          onNextPage={layout.nextPage}
        />
        {/* 닫아도 unmount 하지 않는다 — 안 그러면 채팅 기록이 사라지고 그 동안의 메시지도 놓친다. */}
        <aside
          className={`border-border bg-paper fixed inset-0 z-20 flex-col border-l md:static md:z-auto md:w-[clamp(18rem,24vw,25rem)] md:shrink-0 md:pl-7 md:pr-8 ${
            layout.isChatOpen ? 'flex' : 'hidden'
          }`}
        >
          <ChatSection
            socket={meetingVm.socket}
            code={code}
            myNickname={meetingVm.nickname}
            history={meetingVm.chatHistory}
            isOpen={layout.isChatOpen}
            onClose={layout.toggleChat}
            onUnreadChange={layout.setHasUnreadChat}
          />
        </aside>
        <MeetingGuide {...guideVm} />
      </div>
    </MeetingNotificationsProvider>
  );
}

/** 임베드 진입 카드. 회의에 들어가지 않고 상태만 조회해 보여준다. */
function EmbedGateSection({ code, pageUrl }: { readonly code: string; readonly pageUrl: string }) {
  const card = useMeetingCardViewModel(code);
  return (
    <EmbedGate
      code={code}
      pageUrl={pageUrl}
      status={card.status}
      meeting={card.meeting}
    />
  );
}

/**
 * `/meetings/[code]`의 client wrapper.
 *
 * URL에서 회의 코드를 읽고, 임베드 여부에 따라 회의 세션과 진입 카드를 가른다.
 * 임베드 판정 전에 세션을 마운트하면 소켓·미디어가 붙었다가 곧바로 정리되므로
 * 판정이 끝난 뒤에만 `MeetingSession`을 그린다.
 */
export function MeetingPageClient() {
  const code = useRouteSegment('meetings', 'code');
  const embed = useEmbedGateViewModel();

  if (embed.status === 'checking') return null;
  if (embed.status === 'embedded') {
    return (
      <EmbedGateSection
        code={code}
        pageUrl={embed.pageUrl}
      />
    );
  }
  return <MeetingSession code={code} />;
}
