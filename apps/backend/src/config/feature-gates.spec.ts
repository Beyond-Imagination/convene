import { resolveFeatureGates } from './feature-gates';

describe('resolveFeatureGates', () => {
  it('아무 env도 없으면 전부 off', () => {
    expect(resolveFeatureGates({})).toEqual({
      notionReportPush: false,
      notionPolling: false,
      notionButton: false,
      notionBugReport: false,
      summarizer: false,
      adminApi: false,
    });
  });

  it('NOTION_TOKEN만 있으면 회의록 push만 켜진다', () => {
    const gates = resolveFeatureGates({ NOTION_TOKEN: 'ntn_x' });

    expect(gates.notionReportPush).toBe(true);
    expect(gates.notionPolling).toBe(false);
    expect(gates.notionButton).toBe(false);
  });

  it('NOTION_DB_IDS가 있어야 폴링이 켜진다', () => {
    const gates = resolveFeatureGates({ NOTION_TOKEN: 'ntn_x', NOTION_DB_IDS: 'db1,db2' });

    expect(gates.notionPolling).toBe(true);
  });

  it('NOTION_BUG_REPORT_DB_ID가 있어야 버그 리포트 접수가 켜진다', () => {
    expect(resolveFeatureGates({ NOTION_TOKEN: 'ntn_x' }).notionBugReport).toBe(false);
    expect(
      resolveFeatureGates({ NOTION_TOKEN: 'ntn_x', NOTION_BUG_REPORT_DB_ID: 'db-bug' }).notionBugReport,
    ).toBe(true);
    expect(resolveFeatureGates({ NOTION_BUG_REPORT_DB_ID: 'db-bug' }).notionBugReport).toBe(false);
  });

  it('NOTION_SIGNING_SECRET이 있어야 버튼 경로가 켜진다', () => {
    const gates = resolveFeatureGates({ NOTION_TOKEN: 'ntn_x', NOTION_SIGNING_SECRET: 's' });

    expect(gates.notionButton).toBe(true);
  });

  it('토큰이 없으면 DB_IDS·서명키가 있어도 노션은 전부 off', () => {
    const gates = resolveFeatureGates({ NOTION_DB_IDS: 'db1', NOTION_SIGNING_SECRET: 's' });

    expect(gates.notionPolling).toBe(false);
    expect(gates.notionButton).toBe(false);
  });

  it('GEMINI_API_KEY·ADMIN_API_TOKEN 유무가 요약·관리자 API를 가른다', () => {
    expect(resolveFeatureGates({ GEMINI_API_KEY: 'k' }).summarizer).toBe(true);
    expect(resolveFeatureGates({ ADMIN_API_TOKEN: 't' }).adminApi).toBe(true);
  });

  it('제공자가 bedrock이면 Gemini 키와 무관하게 Bedrock 설정으로 요약 여부를 가른다', () => {
    const bedrock = {
      SUMMARIZER_PROVIDER: 'bedrock',
      AWS_REGION: 'ap-northeast-2',
      BEDROCK_MODEL: 'anthropic.claude-haiku-5-5',
      AWS_BEARER_TOKEN_BEDROCK: 'token',
    };
    expect(resolveFeatureGates(bedrock).summarizer).toBe(true);
    expect(() =>
      resolveFeatureGates({ SUMMARIZER_PROVIDER: 'bedrock', GEMINI_API_KEY: 'k' }),
    ).toThrow();
  });
});
