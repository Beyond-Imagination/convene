'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  type BrowserNotificationPermission,
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
} from '@/shared/notifications/browser-notifications';
import { useMeetingGuideStore } from '@/shared/stores/meeting-guide.store';
import { useNotificationPreferencesStore } from '@/shared/stores/notification-preferences.store';
import { type ThemePreference, useThemeStore } from '@/shared/stores/theme.store';
import { useVideoQualityStore, type VideoQuality } from '@/shared/stores/video-quality.store';

export interface UseSettingsViewModel {
  readonly theme: ThemePreference;
  readonly setTheme: (theme: ThemePreference) => void;
  /** 다음 회의 입장 때(회의 중이면 설정을 닫자마자) 가이드를 보여 줄지. */
  readonly meetingGuide: boolean;
  readonly setMeetingGuide: (show: boolean) => void;
  readonly videoQuality: VideoQuality;
  readonly setVideoQuality: (quality: VideoQuality) => void;
  readonly entryNotifications: boolean;
  readonly setEntryNotifications: (enabled: boolean) => void;
  readonly desktopNotifications: boolean;
  readonly setDesktopNotifications: (enabled: boolean) => Promise<void>;
  readonly notificationPermission: BrowserNotificationPermission;
  readonly isRequestingNotificationPermission: boolean;
}

/** 설정 페이지와 회의 중 설정 모달이 함께 쓴다. */
export function useSettingsViewModel(): UseSettingsViewModel {
  const theme = useThemeStore((s) => s.preference);
  const setTheme = useThemeStore((s) => s.setPreference);
  const hydrate = useThemeStore((s) => s.hydrate);
  const meetingGuide = useMeetingGuideStore((s) => s.showMeetingGuide);
  const setMeetingGuide = useMeetingGuideStore((s) => s.setShowMeetingGuide);
  const hydrateGuide = useMeetingGuideStore((s) => s.hydrate);

  const videoQuality = useVideoQualityStore((s) => s.quality);
  const setVideoQuality = useVideoQualityStore((s) => s.setQuality);
  const hydrateVideoQuality = useVideoQualityStore((s) => s.hydrate);
  const entryNotifications = useNotificationPreferencesStore((s) => s.entryNotifications);
  const setEntryNotifications = useNotificationPreferencesStore((s) => s.setEntryNotifications);
  const desktopNotifications = useNotificationPreferencesStore((s) => s.desktopNotifications);
  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationPermission>('unsupported');
  const [isRequestingNotificationPermission, setRequestingNotificationPermission] = useState(false);

  const setDesktopNotifications = useCallback(async (enabled: boolean) => {
    if (!enabled) {
      useNotificationPreferencesStore.getState().setDesktopNotifications(false);
      return;
    }
    setRequestingNotificationPermission(true);
    try {
      const permission = await requestBrowserNotificationPermission();
      setNotificationPermission(permission);
      useNotificationPreferencesStore.getState().setDesktopNotifications(permission === 'granted');
    } finally {
      setRequestingNotificationPermission(false);
    }
  }, []);

  useEffect(() => {
    hydrate();
    hydrateGuide();
    hydrateVideoQuality();
    useNotificationPreferencesStore.getState().hydrate();
    const updatePermission = () => setNotificationPermission(getBrowserNotificationPermission());
    updatePermission();
    window.addEventListener('focus', updatePermission);
    return () => window.removeEventListener('focus', updatePermission);
  }, [hydrate, hydrateGuide, hydrateVideoQuality]);

  return {
    theme,
    setTheme,
    meetingGuide,
    setMeetingGuide,
    videoQuality,
    setVideoQuality,
    entryNotifications,
    setEntryNotifications,
    desktopNotifications: desktopNotifications && notificationPermission === 'granted',
    setDesktopNotifications,
    notificationPermission,
    isRequestingNotificationPermission,
  };
}
