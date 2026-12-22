'use client';

import type { FeedbackLocation } from '@convene/shared-interfaces';
import { useEffect, useState } from 'react';

import { submitBugReport } from '@/shared/api/feedback.api';

import { optionalText, type UseFeedbackForm, useFeedbackForm } from './useFeedbackForm';

export interface DetectedEnvironment {
  readonly device: string;
  readonly browser: string;
  readonly network: string;
  readonly viewport: string;
  readonly language: string;
}

export interface NavigatorLike {
  readonly userAgent: string;
  readonly language?: string;
  readonly connection?: { readonly type?: string; readonly effectiveType?: string };
}

export interface ViewLike {
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly devicePixelRatio: number;
}

export interface EnvironmentRow {
  readonly label: string;
  readonly value: string;
}

const OS_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  // iOS·Android 의 UA 에는 Mac OS X·Linux 도 들어 있어 먼저 본다.
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Macintosh|Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

// Edge·Opera 의 UA 에는 Chrome 도, Chrome 에는 Safari 도 들어 있어 순서가 중요하다.
const BROWSER_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/OPR\/(\d+)/, 'Opera'],
  [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
  [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
  [/Version\/(\d+).*Safari/, 'Safari'],
];

/** 사용자에게 묻지 않고 브라우저에서 읽어 함께 보내는 사용 환경. 모르는 값은 빈 문자열. */
export function detectEnvironment(nav: NavigatorLike, view: ViewLike): DetectedEnvironment {
  const ua = nav.userAgent;
  const os = OS_PATTERNS.find(([pattern]) => pattern.test(ua))?.[1] ?? '';
  const isMobile = /Mobi|iPhone|Android/.test(ua);
  const device = os === '' ? '' : isMobile ? `${os} (모바일)` : os;

  let browser = '';
  for (const [pattern, name] of BROWSER_PATTERNS) {
    const match = pattern.exec(ua);
    if (match !== null) {
      browser = `${name} ${match[1]}`;
      break;
    }
  }

  const network = [nav.connection?.type, nav.connection?.effectiveType]
    .filter((v): v is string => v !== undefined && v !== '')
    .join(' · ');
  const viewport = `${view.innerWidth}×${view.innerHeight} · ${view.devicePixelRatio}x`;
  return { device, browser, network, viewport, language: nav.language ?? '' };
}

const EMPTY_ENVIRONMENT: DetectedEnvironment = {
  device: '',
  browser: '',
  network: '',
  viewport: '',
  language: '',
};

export interface BugReportInitial {
  readonly meetingCode?: string;
  readonly location?: FeedbackLocation;
}

export interface UseBugReportViewModel extends UseFeedbackForm {
  /** 자동으로 함께 보내는 값. 화면에는 읽기 전용으로 보여 준다. */
  readonly environment: ReadonlyArray<EnvironmentRow>;
}

/** 버그 제보 양식. 사용 환경은 묻지 않고 브라우저에서 읽어 싣는다. */
export function useBugReportViewModel(initial: BugReportInitial = {}): UseBugReportViewModel {
  const [env, setEnv] = useState<DetectedEnvironment>(EMPTY_ENVIRONMENT);

  // 정적 HTML 은 빌드 시점에 그려지므로 기기 정보는 마운트 뒤에 읽는다(하이드레이션 불일치 방지).
  useEffect(() => {
    setEnv(detectEnvironment(navigator as unknown as NavigatorLike, window));
  }, []);

  const form = useFeedbackForm(initial.location, ({ detail, ...draft }) =>
    submitBugReport({
      ...draft,
      reproduce: detail,
      meetingCode: initial.meetingCode,
      device: optionalText(env.device),
      browser: optionalText(env.browser),
      network: optionalText(env.network),
      viewport: optionalText(env.viewport),
      language: optionalText(env.language),
    }),
  );

  const environment: EnvironmentRow[] = [
    { label: '회의 코드', value: initial.meetingCode ?? '' },
    { label: '기기 / OS', value: env.device },
    { label: '브라우저', value: env.browser },
    { label: '네트워크', value: env.network },
    { label: '화면', value: env.viewport },
    { label: '언어', value: env.language },
  ].filter((row) => row.value !== '');

  return { ...form, environment };
}
