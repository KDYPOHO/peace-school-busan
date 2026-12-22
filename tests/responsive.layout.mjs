// 반응형 배치 시험 (앱 반응형 개발 계획(안) 2026. 12. 11. 7장)
// 시연판(PSB_BUILD_MODE=demo, 가상 자료)을 8개 화면 폭에서 참가자·운영진으로 열어
// 화면 단계, 메뉴 위치, 가로 넘침, 앱 틀 높이를 확인함. 사회적 대화 화면도 넘침을 봄. 서버·에뮬레이터 없이 실행됨.
// 화면별 자세한 배치(2분할·빈 칸·끝선 등)는 개발용 빌드로 도는 tests/responsive.screen.mjs(npm run test:responsive)가 봄.
// 메뉴 폭은 css/ui.css의 토큰(--rail-w 세로 메뉴, --menu-w 펼침 메뉴)과 대조함.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { extname, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';

const root = resolve('www');
const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json'
};
// [이름, 폭, 높이, 기대 화면 단계]
export const VIEWPORTS = [
  ['보급형 Android', 360, 800, 'compact'],
  ['iPhone 표준', 390, 844, 'compact'],
  ['iPhone SE', 375, 667, 'compact'],
  ['iPad 분할 화면 1/3', 375, 1024, 'compact'],
  ['iPad mini 세로', 744, 1133, 'medium'],
  ['iPad 세로', 820, 1180, 'medium'],
  ['iPad 가로', 1180, 820, 'expanded'],
  ['PC 웹', 1440, 900, 'expanded']
];
const ROLES = [['참가자', 'p'], ['운영진', 'a']];

async function serve() {
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    try {
      assert.ok(file.startsWith(root + sep));
      const bytes = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
      res.end(bytes);
    } catch { res.statusCode = 404; res.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, url: `http://127.0.0.1:${server.address().port}/?lang=ko` };
}

async function measure(page) {
  return page.evaluate(() => {
    const nav = document.querySelector('nav.tabs').getBoundingClientRect();
    const main = document.querySelector('main').getBoundingClientRect();
    const phone = document.querySelector('#phone').getBoundingClientRect();
    const overflow = [...document.querySelectorAll('main *')]
      .filter(el => getComputedStyle(el).position !== 'fixed' && el.getBoundingClientRect().right > main.right + 1)
      .map(el => el.className || el.tagName).slice(0, 5);
    const token = name => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
    return {
      size: document.documentElement.dataset.size,
      rail: token('--rail-w'), menu: token('--menu-w'),
      nav: { x: nav.x, y: nav.y, w: nav.width, h: nav.height },
      main: { x: main.x, w: main.width },
      phoneH: phone.height,
      docW: document.documentElement.scrollWidth,
      overflow,
      buttons: [...document.querySelectorAll('nav.tabs button')].map(b => b.getBoundingClientRect().height)
    };
  });
}

const wanted = (process.env.PSB_LAYOUT_BROWSERS || 'chromium,webkit').split(',');
const engines = [['chromium', chromium], ['webkit', webkit]].filter(([n]) => wanted.includes(n));

for (const [engineName, engine] of engines) {
  test(`${engineName}: 8개 화면 폭에서 화면 단계와 메뉴 위치가 맞고 가로로 넘치지 않음`, async () => {
    const { server, url } = await serve();
    const launch = engineName === 'chromium' && process.env.PSB_CHROMIUM_PATH ? { executablePath: process.env.PSB_CHROMIUM_PATH } : {};
    const browser = await engine.launch(launch);
    try {
      for (const [label, width, height, size] of VIEWPORTS) {
        for (const [roleLabel, role] of ROLES) {
          const page = await browser.newPage({ viewport: { width, height } });
          await page.goto(url);
          await page.locator(`[data-demo="${role}"]`).click();
          await page.locator('nav.tabs button').first().waitFor();
          const m = await measure(page);
          const where = `${label} ${width}×${height} ${roleLabel}`;
          assert.equal(m.size, size, `${where}: 화면 단계`);
          assert.ok(m.docW <= width, `${where}: 문서 폭 ${m.docW}px이 화면보다 넓음`);
          assert.deepEqual(m.overflow, [], `${where}: 본문 밖으로 넘친 요소`);
          assert.ok(Math.abs(m.phoneH - height) <= 1, `${where}: 앱 틀 높이 ${m.phoneH}px (화면 ${height}px)`);
          assert.ok(m.buttons.every(h => h >= 44), `${where}: 메뉴 버튼 높이 44px 미만`);
          if (size === 'compact') {
            assert.ok(m.nav.y + m.nav.h > height - 120 && m.nav.w > width * 0.8, `${where}: 하단 탭이어야 함`);
          } else {
            assert.ok(m.nav.x < m.main.x && m.nav.h > height * 0.5, `${where}: 왼쪽 세로 메뉴여야 함`);
            assert.ok(m.main.x >= m.nav.x + m.nav.w - 1, `${where}: 본문이 메뉴와 겹침`);
            assert.ok(m.rail > 0 && m.menu > m.rail, `${where}: 메뉴 폭 토큰(--rail-w ${m.rail} · --menu-w ${m.menu})`);
            assert.equal(Math.round(m.nav.w), size === 'medium' ? m.rail : m.menu, `${where}: 메뉴 폭`);
          }
          // 사회적 대화 화면(자문위원 '대화' 탭, 운영진 '과정 > 사회적 대화')도 넘치지 않음
          await page.locator(role === 'p' ? '[data-tab="dlg"]' : '[data-tab="course"]').click();
          await page.locator(role === 'p' ? '#note_ideas' : '#dlgProgram').waitFor();
          const d = await measure(page);
          assert.ok(d.docW <= width, `${where} 사회적 대화: 문서 폭 ${d.docW}px`);
          assert.deepEqual(d.overflow, [], `${where} 사회적 대화: 본문 밖으로 넘친 요소`);
          await page.close();
        }
      }
    } finally {
      await browser.close();
      server.close();
    }
  });
}

// 2.1.0 행사 마무리를 웹(PC·휴대폰 폭)에서 실제로 눌러 봄: 의견 쪽지 보내기, 운영진 결과보고서 초안
if (engines.length) test('웹: 의견 쪽지를 보내면 진행자 목록에 오고, 운영진은 결과보고서 초안을 봄', async () => {
  const { server, url } = await serve();
  const [, engine] = engines[0];
  const launch = engines[0][0] === 'chromium' && process.env.PSB_CHROMIUM_PATH ? { executablePath: process.env.PSB_CHROMIUM_PATH } : {};
  const browser = await engine.launch(launch);
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const where = `${width}×${height}`;
      const p = await browser.newPage({ viewport: { width, height } });
      await p.goto(url);
      await p.locator('[data-demo="p"]').click();
      await p.locator('[data-tab="dlg"]').click();
      await p.locator('[data-fold="opinion"] > summary').click();
      await p.locator('#opText').fill('청년 참여 사례를 더 듣고 싶어요');
      await p.locator('#opSend').click();
      await p.getByText('1 / 3', { exact: true }).waitFor();
      await p.locator('#slipCount').waitFor();
      assert.ok(await p.getByText('청년 참여 사례를 더 듣고 싶어요').count() >= 1, `${where}: 보낸 쪽지가 진행자 목록에 없음`);
      const d = await measure(p);
      assert.deepEqual(d.overflow, [], `${where} 의견 쪽지: 본문 밖으로 넘친 요소`);
      await p.close();

      const a = await browser.newPage({ viewport: { width, height } });
      await a.goto(url);
      await a.locator('[data-demo="a"]').click();
      await a.locator('[data-tab="course"]').click();
      await a.locator('#dlgReportBtn').click();
      const report = await a.locator('#dRpt').inputValue();
      assert.match(report, /사회적 대화 결과보고\(초안\)/, `${where}: 결과보고서 제목`);
      assert.match(report, /의견 쪽지 합계: \d+건/, `${where}: 의견 쪽지 집계`);
      assert.match(report, /5\. 만족도 조사/, `${where}: 만족도 항목`);
      await a.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
