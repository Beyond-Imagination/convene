'use client';

import {
  FEEDBACK_KINDS,
  type FeedbackKind,
  type FeedbackLocation,
} from '@convene/shared-interfaces';
import { useCallback, useState } from 'react';

import { type UseBugReportViewModel, useBugReportViewModel } from './useBugReportViewModel';
import type { UseFeedbackForm } from './useFeedbackForm';
import { useImprovementReportViewModel } from './useImprovementReportViewModel';

export interface FeedbackInitial {
  readonly meetingCode?: string;
  readonly location?: FeedbackLocation;
}

export interface UseFeedbackViewModel {
  readonly tab: FeedbackKind;
  /** 새 탭 내용이 들어오는 쪽. 전환 애니메이션 방향에 쓴다. */
  readonly direction: 'left' | 'right';
  readonly selectTab: (tab: FeedbackKind) => void;
  readonly bug: UseBugReportViewModel;
  readonly improvement: UseFeedbackForm;
}

/** 피드백 패널 — 버그 제보·개선 의견 탭. 두 양식은 함께 살아 있어 탭을 오가도 입력이 남는다. */
export function useFeedbackViewModel(initial: FeedbackInitial = {}): UseFeedbackViewModel {
  const [tab, setTab] = useState<FeedbackKind>('bug');
  const [direction, setDirection] = useState<'left' | 'right'>('right');
  const bug = useBugReportViewModel(initial);
  const improvement = useImprovementReportViewModel({ location: initial.location });

  const selectTab = useCallback(
    (next: FeedbackKind) => {
      if (next === tab) return;
      setDirection(FEEDBACK_KINDS.indexOf(next) > FEEDBACK_KINDS.indexOf(tab) ? 'right' : 'left');
      setTab(next);
    },
    [tab],
  );

  return { tab, direction, selectTab, bug, improvement };
}
