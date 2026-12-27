'use client';

import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { ChatIcon, CloseIcon, UserPlusIcon } from '@/feature/meeting/components/icons';
import {
  MeetingNotificationsContext,
  type MeetingNotificationsParams,
  useMeetingNotifications,
  useMeetingNotificationsViewModel,
} from '@/feature/meeting/hooks/useMeetingNotificationsViewModel';

export function MeetingNotificationsProvider({
  children,
  ...params
}: MeetingNotificationsParams & { readonly children: ReactNode }) {
  const vm = useMeetingNotificationsViewModel(params);
  return (
    <MeetingNotificationsContext.Provider value={vm}>
      {children}
    </MeetingNotificationsContext.Provider>
  );
}

export function MeetingChatUnreadBadge({ fallback = false }: { readonly fallback?: boolean }) {
  const notifications = useMeetingNotifications();
  const count = notifications?.unreadCount ?? 0;
  if (count > 0)
    return (
      <>
        <span
          aria-hidden="true"
          className="bg-accent text-accent-fg ml-1 inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px]"
        >
          {count > 99 ? '99+' : count}
        </span>
        <span className="sr-only">, 새 메시지 {count}개</span>
      </>
    );
  if (notifications !== null || !fallback) return null;
  return (
    <>
      <span
        aria-hidden="true"
        className="bg-danger inline-block h-2 w-2 rounded-full"
      />
      <span className="sr-only">, 새 메시지 있음</span>
    </>
  );
}

export function MeetingNotifications() {
  const vm = useMeetingNotifications();
  if (vm === null || vm.notice === null) return null;
  const notice = vm.notice;
  const isEntry = notice.kind === 'join';
  const content = (
    <div
      className={`pointer-events-none absolute inset-x-0 flex justify-center px-4 ${vm.fullscreenTarget === null ? 'top-full z-40 mt-2' : 'top-3 z-50'}`}
    >
      <div
        ref={vm.setNoticeElement}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-kind={notice.kind}
        data-closing={vm.isClosing}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'touch') vm.setInteraction('hover', true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== 'touch') vm.setInteraction('hover', false);
        }}
        onFocus={() => vm.setInteraction('focus', true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) vm.setInteraction('focus', false);
        }}
        className={`border-border bg-surface text-text relative z-10 grid max-w-full items-center rounded-full border py-1.5 pl-3 pr-[7px] shadow-[0_4px_14px_rgba(0,0,0,0.08)] ${vm.isClosing ? 'pointer-events-none opacity-0 transition-opacity duration-200 ease-out motion-reduce:transition-none' : 'pointer-events-auto opacity-100'} ${isEntry ? 'w-auto grid-cols-[24px_minmax(0,1fr)_24px] gap-1' : 'w-[340px] grid-cols-[18px_minmax(0,1fr)_auto_28px] gap-2'}`}
      >
        <span className="text-accent-on grid h-6 place-items-center">
          {isEntry ? (
            <UserPlusIcon className="h-4 w-4" />
          ) : (
            <ChatIcon className="h-[18px] w-[18px]" />
          )}
        </span>
        {isEntry ? (
          <span className="flex min-w-0 justify-center text-xs">
            <span className="truncate">{notice.nickname}</span>
            <span className="shrink-0 whitespace-nowrap">님이 입장했습니다</span>
          </span>
        ) : (
          <>
            <span
              className="truncate text-center text-[13px]"
              aria-label={notice.text}
            >
              {notice.text}
            </span>
            <button
              type="button"
              onClick={vm.openChat}
              className="text-accent-on min-h-8 text-[13px] font-semibold"
            >
              보기
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="알림 닫기"
          onClick={vm.dismiss}
          className={`text-muted hover:bg-text/5 relative grid place-items-center rounded-full border-0 p-0 after:absolute after:-inset-2.5 after:content-[''] ${isEntry ? 'h-6 w-6' : 'h-7 w-7'}`}
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
  return vm.fullscreenTarget === null ? content : createPortal(content, vm.fullscreenTarget);
}
