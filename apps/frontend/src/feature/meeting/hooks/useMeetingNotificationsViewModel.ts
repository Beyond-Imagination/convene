'use client';

import {
  type ChatPostedBroadcast,
  MEETING_WS_EVENTS,
  type ParticipantJoinedBroadcast,
  type ParticipantLeftBroadcast,
} from '@convene/shared-interfaces';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';

import { useNotificationPreferencesStore } from '@/shared/stores/notification-preferences.store';

const NOTICE_DURATION_MS = 4000;
const PREVIEW_LENGTH = 20;
const NO_PARTICIPANTS: ReadonlyArray<{ participantId: string }> = [];

export interface MeetingNotice {
  readonly kind: 'join' | 'chat';
  readonly text: string;
}

export interface MeetingNotificationsParams {
  readonly socket: Pick<Socket, 'on' | 'off'> | null;
  readonly selfParticipantId?: string | null;
  readonly participants?: ReadonlyArray<{ readonly participantId: string }>;
  readonly onOpenChat: () => void;
}

export interface MeetingNotificationsViewModel {
  readonly notice: MeetingNotice | null;
  readonly isActive: boolean;
  readonly unreadCount: number;
  readonly readRequest: number;
  readonly fullscreenTarget: Element | null;
  readonly notifyChat: (message: ChatPostedBroadcast) => void;
  readonly setUnreadCount: (count: number) => void;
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
  const [unreadCount, updateUnreadCount] = useState(0);
  const [readRequest, setReadRequest] = useState(0);
  const [isActive, setActive] = useState(true);
  const [fullscreenTarget, setFullscreenTarget] = useState<Element | null>(null);
  const activeRef = useRef(true);
  const knownParticipants = useRef(new Set(participants.map((p) => p.participantId)));
  const noticeRef = useRef<MeetingNotice | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const entryNotifications = useNotificationPreferencesStore((s) => s.entryNotifications);
  const dismiss = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    noticeRef.current = null;
    setNotice(null);
  }, []);
  const openChat = useCallback(() => {
    dismiss();
    updateUnreadCount(0);
    setReadRequest((request) => request + 1);
    if (document.fullscreenElement !== null && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => {});
    }
    paramsRef.current.onOpenChat();
  }, [dismiss]);
  const setUnreadCount = useCallback(
    (count: number) => {
      updateUnreadCount(count);
      if (count === 0) {
        if (noticeRef.current?.kind === 'chat') dismiss();
      }
    },
    [dismiss],
  );
  const show = useCallback(
    (next: MeetingNotice) => {
      dismiss();
      noticeRef.current = next;
      setNotice(next);
      timerRef.current = setTimeout(dismiss, NOTICE_DURATION_MS);
    },
    [dismiss],
  );
  const notifyChat = useCallback(
    (message: ChatPostedBroadcast) => {
      const text = `${message.nickname}: ${previewText(message.text)}`;
      if (activeRef.current) {
        show({ kind: 'chat', text });
        return;
      }
      dismiss();
    },
    [dismiss, show],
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
        show({ kind: 'join', text: `${participant.nickname}님이 입장했습니다` });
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
  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  return {
    notice,
    isActive,
    unreadCount,
    readRequest,
    fullscreenTarget,
    notifyChat,
    setUnreadCount,
    dismiss,
    openChat,
  };
}
