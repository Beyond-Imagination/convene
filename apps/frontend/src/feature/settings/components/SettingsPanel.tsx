'use client';

import { type ReactNode, useId } from 'react';

import {
  type UseSettingsViewModel,
  useSettingsViewModel,
} from '@/feature/settings/hooks/useSettingsViewModel';
import { Dialog } from '@/shared/Dialog';
import type { ThemePreference } from '@/shared/stores/theme.store';
import type { VideoQuality } from '@/shared/stores/video-quality.store';

const icon = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

function SunIcon() {
  return (
    <svg {...icon}>
      <circle
        cx="12"
        cy="12"
        r="4"
      />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg {...icon}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function MonitorIcon() {
  return (
    <svg {...icon}>
      <rect
        x="2"
        y="3"
        width="20"
        height="14"
        rx="2"
      />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

const THEME_OPTIONS: ReadonlyArray<{
  readonly value: ThemePreference;
  readonly label: string;
  readonly icon: ReactNode;
  /** `<html data-theme-pref>` 가 이 값일 때 칠한다(theme.store 참고). */
  readonly selectedClass: string;
}> = [
  {
    value: 'light',
    label: '라이트',
    icon: <SunIcon />,
    selectedClass:
      '[[data-theme-pref=light]_&]:bg-accent [[data-theme-pref=light]_&]:text-accent-fg',
  },
  {
    value: 'dark',
    label: '다크',
    icon: <MoonIcon />,
    selectedClass: '[[data-theme-pref=dark]_&]:bg-accent [[data-theme-pref=dark]_&]:text-accent-fg',
  },
  {
    value: 'system',
    label: '시스템',
    icon: <MonitorIcon />,
    selectedClass:
      '[[data-theme-pref=system]_&]:bg-accent [[data-theme-pref=system]_&]:text-accent-fg',
  },
];

const VIDEO_QUALITY_OPTIONS: ReadonlyArray<{
  readonly value: VideoQuality;
  readonly label: string;
}> = [
  { value: 'auto', label: '자동' },
  { value: 'saver', label: '데이터 절약' },
  { value: 'high', label: '고화질' },
];

/** 설정 한 줄 — 왼쪽에 이름·설명, 오른쪽에 컨트롤. 항목이 늘어도 같은 모양으로 쌓인다. */
function SettingRow({
  title,
  description,
  children,
}: {
  readonly title: string;
  readonly description?: string;
  readonly children: (labelId: string) => ReactNode;
}) {
  const labelId = useId();
  return (
    <div className="border-border flex items-center justify-between gap-6 border-b py-4 last:border-b-0">
      <div className="min-w-0">
        <div
          id={labelId}
          className="text-body text-text font-semibold"
        >
          {title}
        </div>
        {description !== undefined && <p className="text-muted text-meta mt-0.5">{description}</p>}
      </div>
      <div className="shrink-0">{children(labelId)}</div>
    </div>
  );
}

/** 아이콘만 보이고 이름은 툴팁으로 — 툴팁 글자가 곧 라디오의 접근성 이름이다. */
export function ThemeSetting({
  value,
  onChange,
}: {
  readonly value: ThemePreference;
  readonly onChange: (value: ThemePreference) => void;
}) {
  return (
    <SettingRow
      title="화면 테마"
      description="시스템은 기기의 라이트/다크 설정을 따릅니다."
    >
      {(labelId) => (
        <div
          role="radiogroup"
          aria-labelledby={labelId}
          className="border-border bg-surface flex gap-0.5 rounded-xl border p-1"
        >
          {THEME_OPTIONS.map((o) => (
            <label
              key={o.value}
              className="group relative"
            >
              <input
                type="radio"
                name="theme"
                value={o.value}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
                className="peer sr-only"
              />
              <span
                className={`text-muted group-hover:text-text peer-focus-visible:ring-accent grid h-9 w-9 cursor-pointer place-items-center rounded-lg peer-focus-visible:ring-2 ${o.selectedClass}`}
              >
                {o.icon}
              </span>
              <span
                role="tooltip"
                className="bg-text text-paper text-cap pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md px-2 py-1 font-semibold opacity-0 transition-opacity group-hover:opacity-100 peer-focus-visible:opacity-100"
              >
                {o.label}
              </span>
            </label>
          ))}
        </div>
      )}
    </SettingRow>
  );
}

export function VideoQualitySetting({
  value,
  onChange,
}: {
  readonly value: VideoQuality;
  readonly onChange: (value: VideoQuality) => void;
}) {
  return (
    <SettingRow
      title="영상 화질"
      description="데이터 절약은 받고 보내는 화질을 모두 낮춰요."
    >
      {(labelId) => (
        <div
          role="radiogroup"
          aria-labelledby={labelId}
          className="border-border bg-surface flex gap-0.5 rounded-xl border p-1"
        >
          {VIDEO_QUALITY_OPTIONS.map((o) => (
            <label key={o.value}>
              <input
                type="radio"
                name="video-quality"
                value={o.value}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
                className="peer sr-only"
              />
              <span className="text-muted text-meta hover:text-text peer-checked:bg-accent peer-checked:text-accent-fg peer-focus-visible:ring-accent flex h-9 cursor-pointer items-center whitespace-nowrap rounded-lg px-3 font-semibold peer-focus-visible:ring-2">
                {o.label}
              </span>
            </label>
          ))}
        </div>
      )}
    </SettingRow>
  );
}

export function MeetingGuideSetting({
  value,
  onChange,
}: {
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
}) {
  return (
    <SettingRow
      title="회의 화면 가이드"
      description="켜 두면 다음 회의에 들어갈 때 버튼 사용법을 보여 줘요. 회의 중에 켜면 설정을 닫자마자 시작해요."
    >
      {() => (
        <label className="relative inline-flex cursor-pointer items-center">
          <input
            type="checkbox"
            checked={value}
            onChange={(e) => onChange(e.target.checked)}
            aria-label="회의 화면 가이드 보기"
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className="bg-text/20 peer-checked:bg-accent peer-focus-visible:ring-accent/30 h-6 w-11 rounded-full transition-colors peer-focus-visible:ring-4"
          />
          <span
            aria-hidden="true"
            className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5"
          />
        </label>
      )}
    </SettingRow>
  );
}

function NotificationSettings({ vm }: { readonly vm: UseSettingsViewModel }) {
  const description =
    vm.notificationPermission === 'unsupported'
      ? '이 브라우저에서는 시스템 알림을 사용할 수 없어요.'
      : vm.notificationPermission === 'denied'
        ? '브라우저의 사이트 설정에서 알림을 허용해 주세요.'
        : '켜면 알림 권한을 요청해요. 다른 탭이나 앱을 볼 때 채팅을 알려 줘요.';
  const options = [
    {
      label: '참가자 입장 알림',
      description: '누군가 입장하면 회의 화면 위에 잠시 표시해요.',
      value: vm.entryNotifications,
      onChange: vm.setEntryNotifications,
      disabled: false,
    },
    {
      label: '다른 앱에서 채팅 알림',
      description,
      value: vm.desktopNotifications,
      onChange: vm.setDesktopNotifications,
      disabled:
        vm.notificationPermission === 'unsupported' || vm.isRequestingNotificationPermission,
    },
  ];
  return (
    <>
      {options.map((option) => (
        <SettingRow
          key={option.label}
          title={option.label}
          description={option.description}
        >
          {() => (
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                checked={option.value}
                disabled={option.disabled}
                onChange={(event) => {
                  void option.onChange(event.target.checked);
                }}
                aria-label={option.label}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="bg-text/20 peer-checked:bg-accent peer-focus-visible:ring-accent/30 h-6 w-11 rounded-full transition-colors peer-focus-visible:ring-4 peer-disabled:opacity-40"
              />
              <span
                aria-hidden="true"
                className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 peer-disabled:opacity-40"
              />
            </label>
          )}
        </SettingRow>
      ))}
    </>
  );
}

/** 설정 페이지와 회의 중 설정 모달이 같은 내용을 보여 준다. 항목이 늘면 여기에 줄을 더한다. */
export function SettingsPanel() {
  const vm = useSettingsViewModel();
  return (
    <div className="flex flex-col">
      <ThemeSetting
        value={vm.theme}
        onChange={vm.setTheme}
      />
      <VideoQualitySetting
        value={vm.videoQuality}
        onChange={vm.setVideoQuality}
      />
      <MeetingGuideSetting
        value={vm.meetingGuide}
        onChange={vm.setMeetingGuide}
      />
      <NotificationSettings vm={vm} />
    </div>
  );
}

/** 회의를 떠나지 않고 설정을 바꾸는 모달. */
export function SettingsDialog({
  isOpen,
  onClose,
}: {
  readonly isOpen: boolean;
  readonly onClose: () => void;
}) {
  if (!isOpen) return null;
  return (
    <Dialog
      title="설정"
      closeLabel="설정 닫기"
      onClose={onClose}
      backdropTestId="settings-backdrop"
    >
      <SettingsPanel />
    </Dialog>
  );
}
