import type {
  BugReportRequest,
  FeedbackImageUploadResponse,
  ImprovementReportRequest,
} from '@convene/shared-interfaces';

import { API_BASE_URL } from './config';
import { ApiError } from './errors';

export class FeedbackApiError extends ApiError {
  // minify-safe: 하위 클래스도 자기 name을 하드코딩(상속받은 'ApiError'를 덮어씀).
  readonly name = 'FeedbackApiError';
}

const fail = async (res: Response, label: string): Promise<never> => {
  const text = await res.text().catch(() => '');
  throw new FeedbackApiError(res.status, text || `${label} failed (${res.status})`);
};

const postJson = async (path: string, body: unknown): Promise<void> => {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) await fail(res, `POST ${path}`);
};

/** 이미지는 본문보다 먼저 한 장씩 올린다. 돌려받은 id 를 본문에 싣는다. 버그·개선 공용. */
export async function uploadFeedbackImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('image', file);
  const res = await fetch(`${API_BASE_URL}/bug-reports/images`, { method: 'POST', body: form });
  if (!res.ok) return fail(res, 'POST /bug-reports/images');
  return ((await res.json()) as FeedbackImageUploadResponse).uploadId;
}

export const submitBugReport = (request: BugReportRequest): Promise<void> =>
  postJson('/bug-reports', request);

export const submitImprovementReport = (request: ImprovementReportRequest): Promise<void> =>
  postJson('/improvement-reports', request);
