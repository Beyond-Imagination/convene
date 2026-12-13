import { create } from 'zustand';

export const NOTIFICATION_PREFERENCES_KEY = 'convene.notifications';

interface NotificationPreferences {
  readonly entryNotifications: boolean;
  readonly desktopNotifications: boolean;
}

interface NotificationPreferencesState extends NotificationPreferences {
  readonly hydrate: () => void;
  readonly setEntryNotifications: (enabled: boolean) => void;
  readonly setDesktopNotifications: (enabled: boolean) => void;
}

const DEFAULTS: NotificationPreferences = { entryNotifications: true, desktopNotifications: false };

const readStored = (): NotificationPreferences => {
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(NOTIFICATION_PREFERENCES_KEY) ?? 'null',
    );
    if (typeof value !== 'object' || value === null) return DEFAULTS;
    return {
      entryNotifications: !('entryNotifications' in value) || value.entryNotifications !== false,
      desktopNotifications: 'desktopNotifications' in value && value.desktopNotifications === true,
    };
  } catch {
    return DEFAULTS;
  }
};

export const useNotificationPreferencesStore = create<NotificationPreferencesState>((set, get) => {
  const save = (patch: Partial<NotificationPreferences>): void => {
    const preferences = {
      entryNotifications: get().entryNotifications,
      desktopNotifications: get().desktopNotifications,
      ...patch,
    };
    try {
      window.localStorage.setItem(NOTIFICATION_PREFERENCES_KEY, JSON.stringify(preferences));
    } catch {
      // 저장이 막힌 환경에서는 현재 화면에만 적용한다.
    }
    set(preferences);
  };
  return {
    ...DEFAULTS,
    hydrate: () => set(readStored()),
    setEntryNotifications: (entryNotifications) => save({ entryNotifications }),
    setDesktopNotifications: (desktopNotifications) => save({ desktopNotifications }),
  };
});
