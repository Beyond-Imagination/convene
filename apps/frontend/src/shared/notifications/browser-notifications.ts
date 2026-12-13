const WORKER_PATH = '/notification-worker.js';
export const OPEN_CHAT_MESSAGE = 'convene:open-chat';

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export interface ChatNotificationParams {
  readonly code: string;
  readonly title: string | null;
  readonly body: string;
  readonly onOpen: () => void;
  readonly isCurrent?: () => boolean;
}

export interface BrowserNotificationHandle {
  readonly close: () => Promise<void>;
}

export const getBrowserNotificationPermission = (): BrowserNotificationPermission =>
  typeof window !== 'undefined' &&
  typeof Notification !== 'undefined' &&
  window.isSecureContext !== false
    ? Notification.permission
    : 'unsupported';

export const requestBrowserNotificationPermission =
  async (): Promise<BrowserNotificationPermission> => {
    const permission = getBrowserNotificationPermission();
    if (permission !== 'default') return permission;
    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  };

export async function showChatNotification({
  code,
  title,
  body,
  onOpen,
  isCurrent = () => true,
}: ChatNotificationParams): Promise<BrowserNotificationHandle | null> {
  if (!isCurrent() || getBrowserNotificationPermission() !== 'granted') return null;
  const notificationId = crypto.randomUUID();
  const tag = `convene-chat:${code}`;
  const heading = `Convene · ${title ?? `회의 ${code}`}`;
  const options: NotificationOptions = {
    body,
    tag,
    silent: true,
    icon: '/logo.svg',
    data: { code, notificationId, url: `/meetings/${encodeURIComponent(code)}/?chat=open` },
  };
  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.register(WORKER_PATH);
      await navigator.serviceWorker.ready;
      if (!isCurrent()) return null;
      await registration.showNotification(heading, options);
      return {
        close: async () => {
          const notifications = await registration.getNotifications({ tag });
          for (const notification of notifications) {
            if (notification.data?.notificationId === notificationId) notification.close();
          }
        },
      };
    } catch {
      // 생성자를 지원하는 데스크톱에서는 서비스 워커 등록이 막혀도 알릴 수 있다.
    }
  }
  if (!isCurrent()) return null;
  try {
    const notification = new Notification(heading, options);
    notification.onclick = () => {
      notification.close();
      onOpen();
    };
    return {
      close: async () => {
        notification.close();
      },
    };
  } catch {
    return null;
  }
}
