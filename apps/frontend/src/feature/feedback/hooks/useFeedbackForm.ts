'use client';

import {
  FEEDBACK_LIMITS,
  FEEDBACK_LOCATIONS,
  type FeedbackLocation,
} from '@convene/shared-interfaces';
import { useCallback, useEffect, useRef, useState } from 'react';

import { FeedbackApiError, uploadFeedbackImage } from '@/shared/api/feedback.api';

/** 사용자가 직접 적는 칸. detail 은 버그면 재현 방법, 개선이면 왜 필요한가요다. */
export interface FeedbackFields {
  readonly summary: string;
  readonly detail: string;
  readonly otherLocation: string;
}

export interface FeedbackImageItem {
  readonly id: string;
  readonly name: string;
  readonly previewUrl: string;
}

export type FeedbackImageError = 'type' | 'size' | 'count';
export type FeedbackErrorKind = 'rate-limited' | 'unavailable' | 'too-large' | 'failed';
export type FeedbackStatus = 'idle' | 'submitting' | 'done' | 'error';

/** 다듬은 입력과 올린 이미지 id. 각 ViewModel 이 자기 요청 모양으로 옮겨 보낸다. */
export interface FeedbackDraft {
  readonly summary: string;
  readonly locations: ReadonlyArray<FeedbackLocation>;
  readonly otherLocation?: string;
  readonly detail?: string;
  readonly imageUploadIds: ReadonlyArray<string>;
}

export interface UseFeedbackForm {
  readonly fields: FeedbackFields;
  readonly setField: (key: keyof FeedbackFields, value: string) => void;
  readonly locations: ReadonlyArray<FeedbackLocation>;
  readonly toggleLocation: (location: FeedbackLocation) => void;
  readonly images: ReadonlyArray<FeedbackImageItem>;
  readonly imageError: FeedbackImageError | null;
  readonly addImages: (files: ReadonlyArray<File>) => void;
  readonly removeImage: (id: string) => void;
  readonly canSubmit: boolean;
  readonly status: FeedbackStatus;
  readonly errorKind: FeedbackErrorKind | null;
  readonly submit: () => Promise<void>;
  readonly reset: () => void;
}

const BLANK: FeedbackFields = { summary: '', detail: '', otherLocation: '' };
const IMAGE_TYPES: ReadonlyArray<string> = FEEDBACK_LIMITS.imageTypes;

/** 앞뒤 공백을 걷고, 비었으면 보내지 않는다. */
export const optionalText = (value: string): string | undefined => {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

const errorKindOf = (error: unknown): FeedbackErrorKind => {
  if (!(error instanceof FeedbackApiError)) return 'failed';
  if (error.status === 429) return 'rate-limited';
  // 피드백 접수가 꺼진 배포(노션 env 미주입)에서는 엔드포인트 자체가 없다.
  if (error.status === 404) return 'unavailable';
  if (error.status === 413) return 'too-large';
  return 'failed';
};

/**
 * 버그 제보·개선 의견 양식이 같이 쓰는 상태와 제출 흐름.
 * 이미지는 보낼 때 한 장씩 먼저 올리고, 받은 id 를 send 에 넘긴다.
 */
export function useFeedbackForm(
  initialLocation: FeedbackLocation | undefined,
  send: (draft: FeedbackDraft) => Promise<void>,
): UseFeedbackForm {
  const initialLocations: ReadonlyArray<FeedbackLocation> =
    initialLocation === undefined ? [] : [initialLocation];

  const [fields, setFields] = useState<FeedbackFields>(BLANK);
  const [locations, setLocations] = useState<ReadonlyArray<FeedbackLocation>>(initialLocations);
  const [images, setImages] = useState<ReadonlyArray<FeedbackImageItem & { file: File }>>([]);
  const [imageError, setImageError] = useState<FeedbackImageError | null>(null);
  const [status, setStatus] = useState<FeedbackStatus>('idle');
  const [errorKind, setErrorKind] = useState<FeedbackErrorKind | null>(null);
  const nextImageId = useRef(0);
  const imagesRef = useRef(images);
  imagesRef.current = images;

  // 미리보기 URL 은 닫힐 때 풀어 준다.
  useEffect(
    () => () => {
      for (const image of imagesRef.current) URL.revokeObjectURL(image.previewUrl);
    },
    [],
  );

  const setField = useCallback((key: keyof FeedbackFields, value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  }, []);

  const toggleLocation = useCallback((location: FeedbackLocation) => {
    setLocations((prev) =>
      prev.includes(location)
        ? prev.filter((l) => l !== location)
        : FEEDBACK_LOCATIONS.filter((l) => l === location || prev.includes(l)),
    );
  }, []);

  const addImages = (files: ReadonlyArray<File>): void => {
    let error: FeedbackImageError | null = null;
    const accepted: Array<FeedbackImageItem & { file: File }> = [];
    for (const file of files) {
      if (images.length + accepted.length >= FEEDBACK_LIMITS.imagesMax) {
        error = 'count';
        break;
      }
      if (!IMAGE_TYPES.includes(file.type)) {
        error = 'type';
        continue;
      }
      if (file.size > FEEDBACK_LIMITS.imageBytesMax) {
        error = 'size';
        continue;
      }
      nextImageId.current += 1;
      accepted.push({
        id: String(nextImageId.current),
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        file,
      });
    }
    setImageError(error);
    if (accepted.length > 0) setImages([...images, ...accepted]);
  };

  const removeImage = (id: string): void => {
    const target = images.find((image) => image.id === id);
    if (target !== undefined) URL.revokeObjectURL(target.previewUrl);
    setImages(images.filter((image) => image.id !== id));
    setImageError(null);
  };

  const canSubmit = fields.summary.trim() !== '' && locations.length > 0 && status !== 'submitting';

  const submit = async (): Promise<void> => {
    if (!canSubmit) return;
    setStatus('submitting');
    setErrorKind(null);
    try {
      const imageUploadIds: string[] = [];
      for (const image of images) imageUploadIds.push(await uploadFeedbackImage(image.file));
      await send({
        summary: fields.summary.trim(),
        locations,
        otherLocation: locations.includes('other') ? optionalText(fields.otherLocation) : undefined,
        detail: optionalText(fields.detail),
        imageUploadIds,
      });
      setStatus('done');
    } catch (error) {
      setErrorKind(errorKindOf(error));
      setStatus('error');
    }
  };

  const reset = (): void => {
    for (const image of images) URL.revokeObjectURL(image.previewUrl);
    setImages([]);
    setImageError(null);
    setFields(BLANK);
    setLocations(initialLocations);
    setErrorKind(null);
    setStatus('idle');
  };

  return {
    fields,
    setField,
    locations,
    toggleLocation,
    images: images.map(({ id, name, previewUrl }) => ({ id, name, previewUrl })),
    imageError,
    addImages,
    removeImage,
    canSubmit,
    status,
    errorKind,
    submit,
    reset,
  };
}
