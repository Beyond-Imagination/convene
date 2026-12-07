import {
  DEFAULT_BEDROCK_MAX_ATTEMPTS,
  DEFAULT_BEDROCK_TIMEOUT_MS,
  resolveBedrockConfig,
  resolveSummarizerProvider,
} from './bedrock.config';

describe('resolveSummarizerProvider', () => {
  it('미설정이면 gemini', () => {
    expect(resolveSummarizerProvider({})).toBe('gemini');
    expect(resolveSummarizerProvider({ SUMMARIZER_PROVIDER: '  ' })).toBe('gemini');
  });

  it('gemini·bedrock을 받는다', () => {
    expect(resolveSummarizerProvider({ SUMMARIZER_PROVIDER: 'gemini' })).toBe('gemini');
    expect(resolveSummarizerProvider({ SUMMARIZER_PROVIDER: ' bedrock ' })).toBe('bedrock');
  });

  it('모르는 값이면 부팅을 세운다', () => {
    expect(() => resolveSummarizerProvider({ SUMMARIZER_PROVIDER: 'openai' })).toThrow();
  });
});

describe('resolveBedrockConfig', () => {
  const bedrockEnv = {
    SUMMARIZER_PROVIDER: 'bedrock',
    AWS_REGION: 'ap-northeast-2',
    BEDROCK_MODEL: 'anthropic.claude-haiku-5-5',
    AWS_BEARER_TOKEN_BEDROCK: 'token',
  };

  it('제공자가 bedrock이 아니면 null', () => {
    expect(resolveBedrockConfig({})).toBeNull();
    expect(resolveBedrockConfig({ ...bedrockEnv, SUMMARIZER_PROVIDER: 'gemini' })).toBeNull();
  });

  it('리전·모델만 있으면 타임아웃·재시도는 디폴트로 채운다', () => {
    expect(resolveBedrockConfig(bedrockEnv)).toEqual({
      region: 'ap-northeast-2',
      model: 'anthropic.claude-haiku-5-5',
      timeoutMs: DEFAULT_BEDROCK_TIMEOUT_MS,
      maxAttempts: DEFAULT_BEDROCK_MAX_ATTEMPTS,
    });
  });

  it('타임아웃·재시도 환경변수를 적용한다', () => {
    expect(
      resolveBedrockConfig({
        ...bedrockEnv,
        BEDROCK_TIMEOUT_MS: '90000',
        BEDROCK_MAX_ATTEMPTS: '1',
      }),
    ).toEqual(expect.objectContaining({ timeoutMs: 90000, maxAttempts: 1 }));
    expect(() => resolveBedrockConfig({ ...bedrockEnv, BEDROCK_TIMEOUT_MS: 'soon' })).toThrow();
  });

  it('리전이나 모델이 없으면 부팅을 세운다', () => {
    const { AWS_REGION: _region, ...noRegion } = bedrockEnv;
    const { BEDROCK_MODEL: _model, ...noModel } = bedrockEnv;
    expect(() => resolveBedrockConfig(noRegion)).toThrow();
    expect(() => resolveBedrockConfig(noModel)).toThrow();
  });

  it('API 키 또는 access key 쌍 중 하나는 있어야 한다', () => {
    const { AWS_BEARER_TOKEN_BEDROCK: _token, ...noCredential } = bedrockEnv;
    expect(() => resolveBedrockConfig(noCredential)).toThrow();
    expect(() => resolveBedrockConfig({ ...noCredential, AWS_ACCESS_KEY_ID: 'id' })).toThrow();
    expect(
      resolveBedrockConfig({
        ...noCredential,
        AWS_ACCESS_KEY_ID: 'id',
        AWS_SECRET_ACCESS_KEY: 'secret',
      }),
    ).not.toBeNull();
  });
});
