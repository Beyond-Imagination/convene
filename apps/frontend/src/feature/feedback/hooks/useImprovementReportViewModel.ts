'use client';

import type { FeedbackLocation } from '@convene/shared-interfaces';

import { submitImprovementReport } from '@/shared/api/feedback.api';

import { type UseFeedbackForm, useFeedbackForm } from './useFeedbackForm';

export interface ImprovementReportInitial {
  readonly location?: FeedbackLocation;
}

export function useImprovementReportViewModel(
  initial: ImprovementReportInitial = {},
): UseFeedbackForm {
  return useFeedbackForm(initial.location, ({ detail, ...draft }) =>
    submitImprovementReport({ ...draft, reason: detail }),
  );
}
