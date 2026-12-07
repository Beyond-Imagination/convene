/**
 * 요약 LLM 제공자 선택과 Bedrock(Claude) 어댑터의 환경변수 해석 모듈.
 *
 * - `SUMMARIZER_PROVIDER` 미설정이면 기존 Gemini 경로를 그대로 쓴다.
 * - 자격 증명 값은 SDK가 env에서 직접 읽는다. 여기서는 있는지만 확인해 부팅 시 드러낸다.
 */

import { positiveInteger } from './required-env';

export type SummarizerProvider = 'gemini' | 'bedrock';

export const DEFAULT_BEDROCK_TIMEOUT_MS = 60_000;
export const DEFAULT_BEDROCK_MAX_ATTEMPTS = 3;

export interface BedrockConfig {
  readonly region: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
}

function present(env: NodeJS.ProcessEnv, name: string): string | null {
  const value = env[name]?.trim();
  return value === undefined || value.length === 0 ? null : value;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = present(env, name);
  if (value === null) {
    throw new Error(`${name} must be set when SUMMARIZER_PROVIDER=bedrock`);
  }
  return value;
}

export function resolveSummarizerProvider(
  env: NodeJS.ProcessEnv = process.env,
): SummarizerProvider {
  const raw = present(env, 'SUMMARIZER_PROVIDER');
  if (raw === null || raw === 'gemini') return 'gemini';
  if (raw === 'bedrock') return 'bedrock';
  throw new Error(`SUMMARIZER_PROVIDER must be "gemini" or "bedrock": "${raw}"`);
}

export function resolveBedrockConfig(env: NodeJS.ProcessEnv = process.env): BedrockConfig | null {
  if (resolveSummarizerProvider(env) !== 'bedrock') return null;

  const hasApiKey = present(env, 'AWS_BEARER_TOKEN_BEDROCK') !== null;
  const hasAccessKey =
    present(env, 'AWS_ACCESS_KEY_ID') !== null && present(env, 'AWS_SECRET_ACCESS_KEY') !== null;
  if (!hasApiKey && !hasAccessKey) {
    throw new Error(
      'AWS_BEARER_TOKEN_BEDROCK or AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY must be set when SUMMARIZER_PROVIDER=bedrock',
    );
  }

  return {
    region: required(env, 'AWS_REGION'),
    model: required(env, 'BEDROCK_MODEL'),
    timeoutMs: positiveInteger(env, 'BEDROCK_TIMEOUT_MS', DEFAULT_BEDROCK_TIMEOUT_MS),
    maxAttempts: positiveInteger(env, 'BEDROCK_MAX_ATTEMPTS', DEFAULT_BEDROCK_MAX_ATTEMPTS),
  };
}
