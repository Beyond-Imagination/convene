/**
 * 요약 LLM 제공자 선택과 Bedrock(Claude) 어댑터의 환경변수 해석 모듈.
 *
 * - `SUMMARIZER_PROVIDER` 미설정이면 기존 Gemini 경로를 그대로 쓴다.
 * - 자격 증명 값은 SDK가 env에서 직접 읽는다. 여기서는 있는지만 확인해 부팅 시 드러낸다.
 */

export type SummarizerProvider = 'gemini' | 'bedrock';

export const DEFAULT_BEDROCK_TIMEOUT_MS = 60_000;
export const DEFAULT_BEDROCK_MAX_ATTEMPTS = 3;

export interface BedrockConfig {
  readonly region: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
}

export function resolveSummarizerProvider(
  _env: NodeJS.ProcessEnv = process.env,
): SummarizerProvider {
  throw new Error('not implemented');
}

export function resolveBedrockConfig(_env: NodeJS.ProcessEnv = process.env): BedrockConfig | null {
  throw new Error('not implemented');
}
