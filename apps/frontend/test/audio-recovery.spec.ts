import { type Browser, chromium, expect, type Page, test } from '@playwright/test';

/*
 * 듣는 사람 1명 + 말하는 사람 2명이 실제 mediasoup 서버를 거쳐 음성을 주고받는다.
 * 한 사람의 음성만 재생이 멈춰도 새로고침 없이 돌아오는지 본다.
 */

/** 재생 중이고 재생 위치가 실제로 움직이는 원격 audio 수. */
const countPlaying = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const audios = [
      ...document.querySelectorAll<HTMLAudioElement>('[data-testid="remote-audio-player"] audio'),
    ];
    const before = audios.map((a) => a.currentTime);
    await new Promise((resolve) => setTimeout(resolve, 400));
    return audios.filter((a, i) => !a.paused && a.currentTime > before[i]).length;
  });

const countAudio = (page: Page): Promise<number> =>
  page.getByTestId('remote-audio-player').locator('audio').count();

const expectPlaying = (page: Page, count: number) =>
  expect.poll(() => countPlaying(page), { timeout: 15_000 }).toBe(count);

const enter = async (browser: Browser, nickname: string, code?: string): Promise<Page> => {
  const context = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const page = await context.newPage();
  await page.addInitScript(() => window.localStorage.setItem('convene.meetingGuide', 'seen'));
  await page.goto('/');
  const form = page.locator(`form[aria-label="${code === undefined ? 'create' : 'join'}-form"]`);
  if (code !== undefined) await form.getByLabel('회의 코드').fill(code);
  await form.getByLabel('닉네임').fill(nickname);
  await form.locator('button[type="submit"]').click();
  await page.waitForURL(/\/meetings\/[A-Za-z0-9]{8}/, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: '마이크 켜기' })).toBeEnabled({ timeout: 15_000 });
  return page;
};

const toggle = async (page: Page, name: string) => {
  await page.getByRole('button', { name }).click({ timeout: 15_000 });
};

test.describe('원격 음성 복구', () => {
  test.setTimeout(180_000);

  let browser: Browser;
  let listener: Page;
  let alice: Page;

  test.beforeEach(async () => {
    // 휴대폰처럼 사용자가 화면을 건드리기 전에는 소리 재생을 막는다.
    browser = await chromium.launch({
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--autoplay-policy=document-user-activation-required',
      ],
    });
    listener = await enter(browser, 'listener');
    const code = new URL(listener.url()).pathname.split('/').filter(Boolean)[1];
    alice = await enter(browser, 'alice', code);
    const bob = await enter(browser, 'bob', code);
    await toggle(alice, '마이크 켜기');
    await expectPlaying(listener, 1);
    await toggle(bob, '마이크 켜기');
    await expectPlaying(listener, 2);
  });

  test.afterEach(async () => {
    await browser.close();
  });

  test('회의 중 한 사람의 재생만 멈춰도 저절로 돌아온다', async () => {
    await listener.evaluate(() =>
      document
        .querySelector<HTMLAudioElement>('[data-testid="remote-audio-player"] audio')!
        .pause(),
    );
    await expectPlaying(listener, 2);
  });

  test('새로고침 뒤 재생이 막혀도 마이크 버튼을 누르면 모두 들린다', async () => {
    // evaluate는 사용자 조작으로 취급돼 재생 차단을 풀어 버린다. 페이지가 스스로 콘솔에 알리게 한다.
    await listener.addInitScript(() => {
      setInterval(() => {
        const audios = [...document.querySelectorAll('audio')];
        console.debug(`blocked-audio:${audios.filter((a) => a.paused).length}`);
      }, 200);
    });
    const blocked = listener.waitForEvent('console', {
      predicate: (message) => message.text() === 'blocked-audio:2',
      timeout: 15_000,
    });
    await listener.reload();
    await blocked;
    await toggle(listener, '마이크 켜기');
    await expectPlaying(listener, 2);
  });

  test('상대가 말하는 동안 내 마이크·카메라를 반복해서 켜고 꺼도 계속 들린다', async () => {
    for (const device of ['마이크', '카메라']) {
      for (let i = 0; i < 5; i += 1) {
        await toggle(listener, `${device} 켜기`);
        await expectPlaying(listener, 2);
        await toggle(listener, `${device} 끄기`);
        await expectPlaying(listener, 2);
      }
    }
  });

  test('나와 상대가 동시에 마이크를 켜고 꺼도 상대 음성이 돌아온다', async () => {
    for (let i = 0; i < 5; i += 1) {
      await Promise.all([toggle(alice, '마이크 끄기'), toggle(listener, '마이크 켜기')]);
      await expect.poll(() => countAudio(listener), { timeout: 15_000 }).toBe(1);
      await Promise.all([toggle(alice, '마이크 켜기'), toggle(listener, '마이크 끄기')]);
      await expectPlaying(listener, 2);
    }
  });
});
