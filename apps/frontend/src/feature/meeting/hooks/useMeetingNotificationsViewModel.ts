'use client';

import {
  type ChatPostedBroadcast,
  MEETING_WS_EVENTS,
  type ParticipantJoinedBroadcast,
  type ParticipantLeftBroadcast,
} from '@convene/shared-interfaces';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Socket } from 'socket.io-client';

import { useNotificationPreferencesStore } from '@/shared/stores/notification-preferences.store';

const NOTICE_DURATION_MS = 3000;
const NOTICE_FADE_MS = 200;
const PREVIEW_LENGTH = 20;
const NO_PARTICIPANTS: ReadonlyArray<{ participantId: string }> = [];

export type MeetingNotice =
  | { readonly kind: 'join'; readonly nickname: string }
  | { readonly kind: 'chat'; readonly text: string };

type NoticeInteraction = 'hover' | 'focus';

export interface MeetingNotificationsParams {
  readonly socket: Pick<Socket, 'on' | 'off'> | null;
  readonly selfParticipantId?: string | null;
  readonly participants?: ReadonlyArray<{ readonly participantId: string }>;
  readonly onOpenChat: () => void;
}

export interface MeetingNotificationsViewModel {
  readonly notice: MeetingNotice | null;
  readonly isClosing: boolean;
  readonly isActive: boolean;
  readonly unreadCount: number;
  readonly readRequest: number;
  readonly fullscreenTarget: Element | null;
  readonly notifyChat: (message: ChatPostedBroadcast) => void;
  readonly setUnreadCount: (count: number) => void;
  readonly setNoticeElement: (element: HTMLDivElement | null) => void;
  readonly setInteraction: (interaction: NoticeInteraction, active: boolean) => void;
  readonly dismiss: () => void;
  readonly openChat: () => void;
}

export const MeetingNotificationsContext = createContext<MeetingNotificationsViewModel | null>(
  null,
);
export const useMeetingNotifications = () => useContext(MeetingNotificationsContext);

const previewText = (text: string): string => {
  const normalized = text.replace(/\s+/gu, ' ').trim();
  const characters =
    typeof Intl.Segmenter === 'function'
      ? Array.from(
          new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(normalized),
          (part) => part.segment,
        )
      : Array.from(normalized);
  return characters.length > PREVIEW_LENGTH
    ? `${characters.slice(0, PREVIEW_LENGTH).join('')}...`
    : normalized;
};

const isPageActive = (): boolean => document.visibilityState === 'visible' && document.hasFocus();

export function useMeetingNotificationsViewModel(
  params: MeetingNotificationsParams,
): MeetingNotificationsViewModel {
  const { socket, participants = NO_PARTICIPANTS } = params;
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const [notice, setNotice] = useState<MeetingNotice | null>(null);
  const [isClosing, setClosing] = useState(false);
  const [unreadCount, updateUnreadCount] = useState(0);
  const [readRequest, setReadRequest] = useState(0);
  const [isActive, setActive] = useState(true);
  const [fullscreenTarget, setFullscreenTarget] = useState<Element | null>(null);
  const activeRef = useRef(true);
  const knownParticipants = useRef(new Set(participants.map((p) => p.participantId)));
  const noticeRef = useRef<MeetingNotice | null>(null);
  const noticeElementRef = useRef<HTMLDivElement | null>(null);
  const interactionRef = useRef({ hover: false, focus: false });
  const autoDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fadeTimerRef = useRef<{ id: ReturnType<typeof setTimeout>; automatic: boolean } | null>(
    null,
  );
  const entryNotifications = useNotificationPreferencesStore((s) => s.entryNotifications);
  const clearAutoDismiss = useCallback(() => {
    if (autoDismissTimerRef.current !== null) clearTimeout(autoDismissTimerRef.current);
    autoDismissTimerRef.current = null;
  }, []);
  const clearTimers = useCallback(() => {
    clearAutoDismiss();
    if (fadeTimerRef.current !== null) clearTimeout(fadeTimerRef.current.id);
    fadeTimerRef.current = null;
  }, [clearAutoDismiss]);
  const hide = useCallback(() => {
    clearTimers();
    noticeRef.current = null;
    setNotice(null);
    setClosing(false);
  }, [clearTimers]);
  const startDismiss = useCallback(
    (automatic: boolean) => {
      if (noticeRef.current === null || fadeTimerRef.current !== null) return;
      clearAutoDismiss();
      setClosing(true);
      fadeTimerRef.current = { id: setTimeout(hide, NOTICE_FADE_MS), automatic };
    },
    [clearAutoDismiss, hide],
  );
  const dismiss = useCallback(() => {
    startDismiss(false);
  }, [startDismiss]);
  const scheduleAutoDismiss = useCallback(() => {
    const { hover, focus } = interactionRef.current;
    if (noticeRef.current === null || hover || focus || fadeTimerRef.current !== null) return;
    autoDismissTimerRef.current = setTimeout(
      () => startDismiss(true),
      NOTICE_DURATION_MS - NOTICE_FADE_MS,
    );
  }, [startDismiss]);
  const setInteraction = useCallback(
    (interaction: NoticeInteraction, active: boolean) => {
      const interactions = interactionRef.current;
      if (interactions[interaction] === active) return;
      interactions[interaction] = active;
      if (!interactions.hover && !interactions.focus) {
        scheduleAutoDismiss();
        return;
      }
      clearAutoDismiss();
      if (fadeTimerRef.current?.automatic) {
        clearTimeout(fadeTimerRef.current.id);
        fadeTimerRef.current = null;
        setClosing(false);
      }
    },
    [clearAutoDismiss, scheduleAutoDismiss],
  );
  const setNoticeElement = useCallback(
    (element: HTMLDivElement | null) => {
      noticeElementRef.current = element;
      if (element === null) {
        setInteraction('hover', false);
        setInteraction('focus', false);
      }
    },
    [setInteraction],
  );
  const openChat = useCallback(() => {
    hide();
    updateUnreadCount(0);
    setReadRequest((request) => request + 1);
    if (document.fullscreenElement !== null && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => {});
    }
    paramsRef.current.onOpenChat();
  }, [hide]);
  const setUnreadCount = useCallback(
    (count: number) => {
      updateUnreadCount(count);
      if (count === 0) {
        if (noticeRef.current?.kind === 'chat') hide();
      }
    },
    [hide],
  );
  const show = useCallback(
    (next: MeetingNotice) => {
      hide();
      noticeRef.current = next;
      setNotice(next);
      scheduleAutoDismiss();
    },
    [hide, scheduleAutoDismiss],
  );
  const notifyChat = useCallback(
    (message: ChatPostedBroadcast) => {
      const text = `${message.nickname}: ${previewText(message.text)}`;
      if (activeRef.current) {
        show({ kind: 'chat', text });
        return;
      }
      hide();
    },
    [hide, show],
  );

  useEffect(() => {
    useNotificationPreferencesStore.getState().hydrate();
    const update = () => {
      activeRef.current = isPageActive();
      setActive(activeRef.current);
    };
    update();
    window.addEventListener('focus', update);
    window.addEventListener('blur', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.removeEventListener('focus', update);
      window.removeEventListener('blur', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  useEffect(() => {
    const update = () => setFullscreenTarget(document.fullscreenElement ?? null);
    update();
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  useEffect(() => {
    knownParticipants.current = new Set(participants.map((p) => p.participantId));
  }, [participants]);
  useEffect(() => {
    if (socket === null) return;
    const joined = (participant: ParticipantJoinedBroadcast) => {
      if (
        participant.participantId === paramsRef.current.selfParticipantId ||
        knownParticipants.current.has(participant.participantId)
      )
        return;
      knownParticipants.current.add(participant.participantId);
      if (activeRef.current && useNotificationPreferencesStore.getState().entryNotifications) {
        show({ kind: 'join', nickname: participant.nickname });
      }
    };
    const left = (participant: ParticipantLeftBroadcast) => {
      knownParticipants.current.delete(participant.participantId);
    };
    socket.on(MEETING_WS_EVENTS.PARTICIPANT_JOINED, joined);
    socket.on(MEETING_WS_EVENTS.PARTICIPANT_LEFT, left);
    return () => {
      socket.off(MEETING_WS_EVENTS.PARTICIPANT_JOINED, joined);
      socket.off(MEETING_WS_EVENTS.PARTICIPANT_LEFT, left);
    };
  }, [socket, show]);
  useEffect(() => {
    if (!entryNotifications && noticeRef.current?.kind === 'join') dismiss();
  }, [entryNotifications, dismiss]);
  useEffect(() => {
    // 새 알림이 포커스된 버튼을 제거하면 blur가 발생하지 않을 수 있다.
    if (!noticeElementRef.current?.contains(document.activeElement)) setInteraction('focus', false);
  }, [notice, fullscreenTarget, setInteraction]);
  useEffect(() => clearTimers, [clearTimers]);

  return useMemo(
    () => ({
      notice,
      isClosing,
      isActive,
      unreadCount,
      readRequest,
      fullscreenTarget,
      notifyChat,
      setUnreadCount,
      setNoticeElement,
      setInteraction,
      dismiss,
      openChat,
    }),
    [
      notice,
      isClosing,
      isActive,
      unreadCount,
      readRequest,
      fullscreenTarget,
      notifyChat,
      setUnreadCount,
      setNoticeElement,
      setInteraction,
      dismiss,
      openChat,
    ],
  );
}
