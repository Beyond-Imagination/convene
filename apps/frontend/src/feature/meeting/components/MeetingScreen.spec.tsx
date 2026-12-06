import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type {
  RemoteMediaEntry,
  UseMediasoupViewModel,
} from '@/feature/meeting/hooks/useMediasoupViewModel';
import type {
  RemoteParticipant,
  UseMeetingViewModel,
} from '@/feature/meeting/hooks/useMeetingViewModel';
import type { UseReactionViewModel } from '@/feature/meeting/hooks/useReactionViewModel';

import { MeetingScreen } from './MeetingScreen';

const baseMediasoup = (overrides: Partial<UseMediasoupViewModel> = {}): UseMediasoupViewModel => ({
  status: 'ready',
  errorMessage: null,
  localStream: null,
  localAudioTrack: null,
  remoteMedia: [],
  isSharingScreen: false,
  screenStream: null,
  isRemoteSharingScreen: false,
  canShareScreen: true,
  isAudioMuted: false,
  isVideoMuted: false,
  toggleAudio: vi.fn(),
  toggleVideo: vi.fn(),
  startScreenShare: vi.fn(async () => {}),
  stopScreenShare: vi.fn(),
  setVideoDemand: vi.fn(),
  ...overrides,
});

const fakeTrack = (kind: 'audio' | 'video'): MediaStreamTrack =>
  ({ kind }) as unknown as MediaStreamTrack;

const fakeStream = (): MediaStream => ({}) as unknown as MediaStream;

const remoteEntry = (
  overrides: Partial<RemoteMediaEntry> & Pick<RemoteMediaEntry, 'peerId' | 'kind'>,
): RemoteMediaEntry => ({
  consumerId: `c-${overrides.peerId}-${overrides.kind}`,
  producerId: `p-${overrides.peerId}-${overrides.kind}`,
  source: overrides.kind === 'video' ? 'video' : 'audio',
  track: fakeTrack(overrides.kind),
  ...overrides,
});

const baseVm = (overrides: Partial<UseMeetingViewModel> = {}): UseMeetingViewModel => ({
  code: 'abc12xyz',
  status: 'joined',
  nickname: '준',
  remoteParticipants: [],
  errorMessage: null,
  socket: null,
  rejoinGen: 0,
  isHost: false,
  leave: vi.fn(),
  endMeeting: vi.fn(async () => {}),
  ...overrides,
});

const renderScreen = (
  vmOverrides: Partial<UseMeetingViewModel> = {},
  mediasoupOverrides: Partial<UseMediasoupViewModel> = {},
) =>
  render(
    <MeetingScreen
      {...baseVm(vmOverrides)}
      mediasoup={baseMediasoup(mediasoupOverrides)}
    />,
  );

describe('MeetingScreen View', () => {
  it('회의 코드와 내 닉네임을 헤더에 노출한다', () => {
    renderScreen();
    expect(screen.getByRole('heading', { name: /abc12xyz/ })).toBeInTheDocument();
    expect(screen.getByText(/내 닉네임: 준/)).toBeInTheDocument();
  });

  it('회의 제목이 있으면 제목이 헤더 제목이 되고 코드는 아래 줄로 내려간다', () => {
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        title="주간 스프린트 회의"
      />,
    );
    expect(screen.getByRole('heading', { name: '주간 스프린트 회의' })).toBeInTheDocument();
    expect(screen.getByText(/abc12xyz/)).toBeInTheDocument();
  });

  it('나(self) 참가자는 항상 한 줄로 표시된다', () => {
    renderScreen();
    expect(screen.getByTestId('self-participant')).toHaveTextContent('준 (나)');
  });

  it('원격 참가자 목록을 participantId 순서대로 렌더한다', () => {
    const remoteParticipants: RemoteParticipant[] = [
      {
        participantId: 's2',
        nickname: '아',
        joinedAt: '2026-01-01T00:01:00.000Z',
        disconnected: false,
        handRaisedAt: null,
      },
      {
        participantId: 's3',
        nickname: '벤',
        joinedAt: '2026-01-01T00:02:00.000Z',
        disconnected: false,
        handRaisedAt: null,
      },
    ];
    renderScreen({ remoteParticipants });
    const items = screen.getAllByTestId('remote-participant');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('아');
    expect(items[1]).toHaveTextContent('벤');
  });

  it('status="connecting" 이면 role="status" 로 안내 메시지', () => {
    renderScreen({ status: 'connecting' });
    expect(screen.getByRole('status')).toHaveTextContent('연결 중');
  });

  it('헤더 제목은 회의 링크를 복사하는 버튼이다', () => {
    renderScreen();
    expect(screen.getByRole('button', { name: /회의 링크 복사/ })).toBeInTheDocument();
  });

  it('제목을 누르면 회의 링크가 클립보드에 들어가고 복사됨을 알린다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderScreen();

    fireEvent.click(screen.getByRole('button', { name: /회의 링크 복사/ }));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/meetings/abc12xyz')),
    );
    expect(await screen.findByText('링크 복사됨')).toBeInTheDocument();
  });

  it('status="error" + errorMessage가 있으면 alert로 노출', () => {
    renderScreen({ status: 'error', errorMessage: 'handshake 실패' });
    expect(screen.getByRole('alert')).toHaveTextContent('handshake 실패');
  });

  it('hasUnreadChat이면 채팅 버튼에 새 메시지 표시가 붙는다', () => {
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        onToggleChat={vi.fn()}
        hasUnreadChat
      />,
    );
    expect(screen.getByRole('button', { name: /채팅.*새 메시지/ })).toBeInTheDocument();
  });

  it('hasUnreadChat이 아니면 채팅 버튼에 새 메시지 표시가 없다', () => {
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        onToggleChat={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '채팅' })).toBeInTheDocument();
  });

  it('나가기 버튼 클릭 시 vm.leave가 호출된다', () => {
    const leave = vi.fn();
    renderScreen({ leave });
    fireEvent.click(screen.getByRole('button', { name: '나가기' }));
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it('host 면 회의 종료 버튼 클릭 시 vm.endMeeting이 호출된다', () => {
    const endMeeting = vi.fn(async () => {});
    renderScreen({ endMeeting, isHost: true });
    fireEvent.click(screen.getByRole('button', { name: '회의 종료' }));
    expect(endMeeting).toHaveBeenCalledTimes(1);
  });

  it('host가 아니면 회의 종료 버튼이 노출되지 않는다', () => {
    renderScreen({ isHost: false });
    expect(screen.queryByRole('button', { name: '회의 종료' })).toBeNull();
  });

  it('mediasoup.status="preparing" 이면 미디어 준비 중 안내가 노출된다', () => {
    renderScreen({}, { status: 'preparing' });
    expect(screen.getByTestId('mediasoup-status')).toHaveTextContent('미디어 준비 중');
  });

  it('mediasoup.status="ready" 이면 준비 중 안내가 사라진다', () => {
    renderScreen({}, { status: 'ready' });
    expect(screen.queryByTestId('mediasoup-status')).toBeNull();
  });

  it('mediasoup.status="error" + errorMessage가 있으면 미디어 오류가 alert로 노출된다', () => {
    renderScreen({}, { status: 'error', errorMessage: 'no ice' });
    const alerts = screen.getAllByRole('alert');
    expect(alerts.some((el) => el.textContent?.includes('미디어 오류'))).toBe(true);
    expect(alerts.some((el) => el.textContent?.includes('no ice'))).toBe(true);
  });

  it('localStream + 내 닉네임이 있으면 self video tile이 닉네임과 함께 렌더된다', () => {
    const stream = fakeStream();
    renderScreen({ nickname: '준' }, { localStream: stream });
    const tile = screen.getByTestId('local-video-tile');
    expect(tile).toHaveTextContent('준');
    expect(tile).toHaveTextContent('(나)');
    const video = tile.querySelector('video') as HTMLVideoElement;
    expect(video).not.toBeNull();
    expect(video.srcObject).toBe(stream);
    expect(video.muted).toBe(true);
  });

  it('localStream이 null 이면 self video tile의 video는 srcObject가 비어 있다', () => {
    renderScreen({ nickname: '준' }, { localStream: null });
    const tile = screen.getByTestId('local-video-tile');
    const video = tile.querySelector('video') as HTMLVideoElement;
    expect(video.srcObject).toBeNull();
  });

  it('각 remoteParticipant에 대해 remote video tile이 닉네임과 함께 렌더된다', () => {
    const remoteParticipants: RemoteParticipant[] = [
      {
        participantId: 's2',
        nickname: '아',
        joinedAt: '2026-01-01T00:01:00.000Z',
        disconnected: false,
        handRaisedAt: null,
      },
      {
        participantId: 's3',
        nickname: '벤',
        joinedAt: '2026-01-01T00:02:00.000Z',
        disconnected: false,
        handRaisedAt: null,
      },
    ];
    renderScreen(
      { remoteParticipants },
      { remoteMedia: [remoteEntry({ peerId: 's2', kind: 'video' })] },
    );
    const tiles = screen.getAllByTestId('remote-video-tile');
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toHaveTextContent('아');
    expect(tiles[1]).toHaveTextContent('벤');
  });

  it('peerId와 매칭되는 video track의 srcObject가 video 요소에 attach 된다', () => {
    const track = fakeTrack('video');
    const remoteParticipants: RemoteParticipant[] = [
      {
        participantId: 's2',
        nickname: '아',
        joinedAt: '2026-01-01T00:01:00.000Z',
        disconnected: false,
        handRaisedAt: null,
      },
    ];
    renderScreen(
      { remoteParticipants },
      {
        remoteMedia: [{ ...remoteEntry({ peerId: 's2', kind: 'video' }), track }],
      },
    );
    const tile = screen.getByTestId('remote-video-tile');
    const video = tile.querySelector('video') as HTMLVideoElement;
    expect(video.srcObject).not.toBeNull();
    const stream = video.srcObject as MediaStream;
    expect(stream.getVideoTracks()).toContain(track);
  });

  // NOTE: 원격 audio 출력은 RemoteAudioPlayer 별도 컴포넌트에서 검증
  // (RemoteAudioPlayer.spec.tsx). 여기서는 통합만 확인.
  it('remoteMedia에 audio가 있으면 RemoteAudioPlayer가 audio 요소를 렌더한다', () => {
    const audioTrack = fakeTrack('audio');
    const remoteParticipants: RemoteParticipant[] = [
      {
        participantId: 's2',
        nickname: '아',
        joinedAt: '2026-01-01T00:01:00.000Z',
        disconnected: false,
        handRaisedAt: null,
      },
    ];
    renderScreen(
      { remoteParticipants },
      {
        remoteMedia: [{ ...remoteEntry({ peerId: 's2', kind: 'audio' }), track: audioTrack }],
      },
    );
    const audioPlayer = screen.getByTestId('remote-audio-player');
    expect(audioPlayer.querySelectorAll('audio')).toHaveLength(1);
  });

  it('isAudioMuted=false 면 "마이크 끄기" 버튼이 노출되고 클릭 시 toggleAudio 호출', () => {
    const toggleAudio = vi.fn();
    renderScreen({}, { isAudioMuted: false, toggleAudio });
    fireEvent.click(screen.getByRole('button', { name: '마이크 끄기' }));
    expect(toggleAudio).toHaveBeenCalledTimes(1);
  });

  it('isAudioMuted=true 면 "마이크 켜기" 버튼이 노출된다', () => {
    renderScreen({}, { isAudioMuted: true });
    expect(screen.getByRole('button', { name: '마이크 켜기' })).toBeInTheDocument();
  });

  it('isVideoMuted=false 면 "카메라 끄기" 버튼이 노출되고 클릭 시 toggleVideo 호출', () => {
    const toggleVideo = vi.fn();
    renderScreen({}, { isVideoMuted: false, toggleVideo });
    fireEvent.click(screen.getByRole('button', { name: '카메라 끄기' }));
    expect(toggleVideo).toHaveBeenCalledTimes(1);
  });

  it('isVideoMuted=true 면 "카메라 켜기" 버튼이 노출된다', () => {
    renderScreen({}, { isVideoMuted: true });
    expect(screen.getByRole('button', { name: '카메라 켜기' })).toBeInTheDocument();
  });

  it('isSharingScreen=false 면 "화면 공유 시작" 버튼이 노출되고 클릭 시 startScreenShare 호출', () => {
    const startScreenShare = vi.fn(async () => {});
    renderScreen({}, { isSharingScreen: false, startScreenShare });
    const button = screen.getByRole('button', { name: '화면 공유 시작' });
    fireEvent.click(button);
    expect(startScreenShare).toHaveBeenCalledTimes(1);
  });

  it('다른 사람이 공유 중(isRemoteSharingScreen=true)이면 "화면 공유 시작" 버튼이 disabled 된다', () => {
    renderScreen({}, { isSharingScreen: false, isRemoteSharingScreen: true });
    const button = screen.getByRole('button', { name: '화면 공유 시작' });
    expect(button).toBeDisabled();
  });

  it('내가 공유 중일 때는 다른 사람 공유 여부와 무관하게 "공유 중지" 버튼이 보인다', () => {
    renderScreen(
      {},
      { isSharingScreen: true, screenStream: fakeStream(), isRemoteSharingScreen: false },
    );
    expect(screen.getByRole('button', { name: '공유 중지' })).toBeInTheDocument();
  });

  it('isSharingScreen=true 면 "공유 중지" 버튼 + screen 비디오 타일이 노출된다', () => {
    const stopScreenShare = vi.fn();
    const stream = fakeStream();
    renderScreen({}, { isSharingScreen: true, screenStream: stream, stopScreenShare });
    fireEvent.click(screen.getByRole('button', { name: '공유 중지' }));
    expect(stopScreenShare).toHaveBeenCalledTimes(1);
    const tile = screen.getByTestId('local-screen-tile');
    const video = tile.querySelector('video') as HTMLVideoElement;
    expect(video.srcObject).toBe(stream);
  });

  it('원격 참가자의 source=screen 트랙이 있으면 별도 remote-screen-tile이 노출된다', () => {
    const screenTrack = fakeTrack('video');
    const remoteParticipants: RemoteParticipant[] = [
      {
        participantId: 's2',
        nickname: '아',
        joinedAt: '2026-01-01T00:01:00.000Z',
        disconnected: false,
        handRaisedAt: null,
      },
    ];
    renderScreen(
      { remoteParticipants },
      {
        remoteMedia: [
          {
            ...remoteEntry({ peerId: 's2', kind: 'video' }),
            source: 'screen',
            track: screenTrack,
          },
        ],
      },
    );
    const tile = screen.getByTestId('remote-screen-tile');
    expect(tile).toHaveTextContent('아');
    const video = tile.querySelector('video') as HTMLVideoElement;
    expect((video.srcObject as MediaStream).getVideoTracks()).toContain(screenTrack);
  });
});

describe('MeetingScreen 리액션 말풍선', () => {
  const reactionVm = (bubbles: UseReactionViewModel['bubbles']): UseReactionViewModel => ({
    bubbles,
    canReact: true,
    isPickerOpen: false,
    togglePicker: vi.fn(),
    closePicker: vi.fn(),
    react: vi.fn(),
  });

  it('누가 어떤 리액션을 보냈는지 말풍선으로 보여 주고, 내 것은 "나"로 표시한다', () => {
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        reaction={reactionVm([
          { id: 1, kind: 'party', nickname: '앨리스', isSelf: false },
          { id: 2, kind: 'clap', nickname: '준', isSelf: true },
        ])}
      />,
    );
    expect(screen.getByRole('img', { name: '앨리스: 빵빠레' })).toHaveTextContent('🎉');
    expect(screen.getByRole('img', { name: '나: 박수' })).toHaveTextContent('👏');
  });

  it('화면 공유로 참가자 줄을 접어도 말풍선은 보인다', () => {
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup({ isSharingScreen: true, screenStream: fakeStream() })}
        isStripOpen={false}
        onToggleStrip={vi.fn()}
        reaction={reactionVm([{ id: 1, kind: 'heart', nickname: '앨리스', isSelf: false }])}
      />,
    );
    expect(screen.getByRole('img', { name: '앨리스: 하트' })).toBeVisible();
  });
});

describe('MeetingScreen 손든 사람 목록', () => {
  it('손 든 사람을 순서대로 보여 주고, 내 것은 "나"로 표시한다', () => {
    renderScreen({
      raisedHands: [
        { participantId: 'p-3', nickname: '벤', isSelf: false },
        { participantId: 'p-1', nickname: '준', isSelf: true },
      ],
    });
    const list = screen.getByRole('list', { name: '손 든 사람' });
    expect([...list.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['벤', '나']);
  });

  it('손 든 사람이 없으면 목록을 그리지 않는다', () => {
    renderScreen({ raisedHands: [] });
    expect(screen.queryByRole('list', { name: '손 든 사람' })).not.toBeInTheDocument();
  });

  it('화면 공유로 참가자 줄을 접어도 손 든 사람 목록은 보인다', () => {
    render(
      <MeetingScreen
        {...baseVm({ raisedHands: [{ participantId: 'p-2', nickname: '아', isSelf: false }] })}
        mediasoup={baseMediasoup({ isSharingScreen: true, screenStream: fakeStream() })}
        isStripOpen={false}
        onToggleStrip={vi.fn()}
      />,
    );
    expect(screen.getByRole('list', { name: '손 든 사람' })).toBeVisible();
  });
});

describe('MeetingScreen 화면 공유 보기 옵션·전체화면', () => {
  const setFullscreenSupport = (enabled: boolean): void => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: enabled, configurable: true });
  };
  const renderSharing = () =>
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup({ isSharingScreen: true, screenStream: fakeStream() })}
        isStripOpen
        onToggleStrip={vi.fn()}
      />,
    );

  afterEach(() => {
    Object.defineProperty(document, 'fullscreenElement', { value: null, configurable: true });
  });

  it('페이지가 여럿이면 ‹ › 버튼을 띄우고, hasPageButtons=false(모바일)면 띄우지 않는다', () => {
    const pagerProps = { pageCount: 3, page: 1, pageSize: 4, canPrev: true, canNext: true };
    const { rerender } = render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        {...pagerProps}
      />,
    );
    expect(screen.getByRole('button', { name: '다음 페이지' })).toBeInTheDocument();

    rerender(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        {...pagerProps}
        hasPageButtons={false}
      />,
    );
    expect(screen.queryByRole('button', { name: '다음 페이지' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '이전 페이지' })).not.toBeInTheDocument();
  });

  it('공유가 없으면 보기 옵션·전체화면 컨트롤이 없다', () => {
    setFullscreenSupport(true);
    renderScreen();
    expect(screen.queryByRole('button', { name: /보기 옵션/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '전체화면' })).not.toBeInTheDocument();
  });

  it('보기 옵션을 열면 Zoom 처럼 맞춤·채우기·원본 기준 배율이 나오고 지금 배율이 체크돼 있다', () => {
    renderSharing();
    fireEvent.click(screen.getByRole('button', { name: /보기 옵션/ }));
    const labels = [
      '창에 맞춤',
      '화면 채우기',
      '50%',
      '100% (원본 크기)',
      '150%',
      '200%',
      '300%',
    ];
    expect(screen.getAllByRole('menuitemradio')).toEqual(
      labels.map((name) => screen.getByRole('menuitemradio', { name })),
    );
    expect(screen.getByRole('menuitemradio', { name: '창에 맞춤' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('배율을 고르면 메뉴가 닫히고 버튼에 고른 배율이 보인다', () => {
    renderSharing();
    fireEvent.click(screen.getByRole('button', { name: /보기 옵션/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '150%' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /보기 옵션/ })).toHaveTextContent('150%');
  });

  it('Esc 를 누르면 고르지 않고 메뉴만 닫힌다', () => {
    renderSharing();
    fireEvent.click(screen.getByRole('button', { name: /보기 옵션/ }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /보기 옵션/ })).toHaveTextContent('창에 맞춤');
  });

  it('확대 버튼을 누르면 원본 기준 배율로 커지고 버튼에 %가 보인다', () => {
    renderSharing();
    const stage = screen.getByTestId('screen-stage');
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 960,
      bottom: 540,
      width: 960,
      height: 540,
      toJSON: () => ({}),
    });
    const video = screen.getByTestId('local-screen-tile').querySelector('video') as HTMLVideoElement;
    Object.defineProperty(video, 'videoWidth', { value: 1920, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 1080, configurable: true });
    fireEvent(video, new Event('loadedmetadata'));
    fireEvent.click(screen.getByRole('button', { name: '화면 확대' }));
    expect(screen.getByRole('button', { name: /보기 옵션/ })).toHaveTextContent('100%');
    expect(video.style.transform).toContain('scale(2)');
    fireEvent.click(screen.getByRole('button', { name: '화면 축소' }));
    expect(screen.getByRole('button', { name: /보기 옵션/ })).toHaveTextContent('50%');
  });

  it('요소 전체화면을 지원하지 않는 브라우저에는 전체화면 버튼이 없다', () => {
    setFullscreenSupport(false);
    renderSharing();
    expect(screen.queryByRole('button', { name: '전체화면' })).not.toBeInTheDocument();
  });

  it('전체화면 중에는 버튼이 "전체화면 종료"로 바뀌고 참가자 줄 토글을 숨긴다', () => {
    setFullscreenSupport(true);
    renderSharing();
    const stage = screen.getByTestId('screen-stage');
    stage.requestFullscreen = vi.fn(async () => {
      Object.defineProperty(document, 'fullscreenElement', { value: stage, configurable: true });
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    fireEvent.click(screen.getByRole('button', { name: '전체화면' }));
    expect(screen.getByRole('button', { name: '전체화면 종료' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /참가자 화면/ })).not.toBeInTheDocument();
  });
});

describe('MeetingScreen - 설정', () => {
  it('헤더의 설정 버튼을 누르면 onToggleSettings를 부른다', () => {
    const onToggleSettings = vi.fn();
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        onToggleSettings={onToggleSettings}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '설정' }));
    expect(onToggleSettings).toHaveBeenCalledTimes(1);
  });

  it('설정이 열려 있으면 회의를 떠나지 않고 설정 모달을 띄운다', () => {
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        isSettingsOpen
        onToggleSettings={vi.fn()}
      />,
    );
    expect(screen.getByRole('dialog', { name: '설정' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '다크' })).toBeInTheDocument();
  });
});

describe('MeetingScreen - 버그 리포트', () => {
  it('헤더의 버그 리포트 버튼을 누르면 onToggleBugReport를 부른다', () => {
    const onToggleBugReport = vi.fn();
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        onToggleBugReport={onToggleBugReport}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '버그 리포트' }));
    expect(onToggleBugReport).toHaveBeenCalledTimes(1);
  });

  it('열려 있으면 이 회의 코드를 채운 버그 리포트 모달을 띄운다', () => {
    render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        isBugReportOpen
        onToggleBugReport={vi.fn()}
      />,
    );
    expect(screen.getByRole('dialog', { name: '버그 리포트' })).toBeInTheDocument();
    expect(screen.getByLabelText('회의 코드')).toHaveValue('abc12xyz');
  });
});

describe('MeetingScreen - 가이드 대상', () => {
  it('가이드가 밝힐 버튼에 표시를 단다', () => {
    const { container } = render(
      <MeetingScreen
        {...baseVm()}
        mediasoup={baseMediasoup()}
        onToggleChat={vi.fn()}
        onToggleSettings={vi.fn()}
        onToggleBugReport={vi.fn()}
      />,
    );
    const marked = (id: string): number => container.querySelectorAll(`[data-guide="${id}"]`).length;
    expect(marked('media')).toBe(2);
    expect(marked('screen-share')).toBe(1);
    expect(marked('chat')).toBe(1);
    expect(marked('help')).toBe(2);
    expect(marked('leave')).toBeGreaterThanOrEqual(1);
  });
});
