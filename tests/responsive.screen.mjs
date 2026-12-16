// 8개 화면 폭 자동 시험 (「앱 반응형 개발 계획(안)」 7장)
// 시연 자료(가상 참가자·운영진·심사위원)로 모든 화면을 열어, 화면 폭마다 아래를 확인한다.
//   ① 화면 단계(좁은·중간·넓은)와 메뉴 모양(하단 / 왼쪽 세로 / 왼쪽 펼침), 메뉴 이름·순서가 같은지
//   ② 가로 넘침 0, 카드 밖으로 나간 내용 0, 잘린 글자 0, 화면 아래 빈 띠 0
//   ③ 머리줄·메뉴·본문의 끝선 일치, 본문 최대 폭
//   ④ 회전·창 나누기로 단계가 바뀌어도 다시 불러오지 않고 쓰던 내용이 남는지
//   ⑤ 수강 신청 양식(3단계)이 모든 폭에서 넘치지 않고 단추까지 닿는지
//   ⑥ 개인정보 처리방침·이용약관(문서와 앱 안의 창)의 표가 화면 밖으로 나가지 않는지
//   ⑦ 목록·상세 2분할: 좁은 화면은 목록 → 상세 창, 중간·넓은 화면은 목록 | 상세 칸.
//      고른 항목이 주소(#화면/항목)에 남고, 단계가 바뀌면 보던 상세를 이어서 보여 주는지
//   ⑧ 알림함의 알림 유형(공지·문의 답변·출석·심화 결과)이 화면 단계마다 맞는 자리로 열리는지
//
// 실행:  PSB_BUILD_MODE=development npm run build:web && npm run test:responsive
// 선택:  PSB_BROWSERS=chromium,webkit (기본) · PSB_CHROMIUM=<Chromium 실행 파일> · PSB_SIZES=360x800,1440x900
//        PSB_SHOTS=<폴더> 를 주면 화면 사진을 <폴더>/<브라우저>/<폭>/<화면>.png 로 남긴다.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { extname, resolve, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { sizeClass } from '../www/js/layout.js';
import { LECTURES } from '../www/js/config.js';

const root = resolve('www');
const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json'
};
// 계획(안) 7장의 시험 화면 8개
const PLAN = [
  [360, 800, '안드로이드 기본'], [390, 844, '아이폰'], [375, 667, '작은 아이폰'], [375, 1024, 'iPad 화면 나누기 1/3'],
  [744, 1133, 'iPad mini 세로'], [820, 1180, 'iPad 세로'], [1180, 820, 'iPad 가로'], [1440, 900, 'PC·Mac']
];
// 보조: 단계가 바뀌는 경계와 큰 모니터
const EXTRA = [[599, 900, '좁은 화면의 끝'], [600, 960, '중간 화면의 시작'], [839, 1000, '중간 화면의 끝'], [840, 1000, '넓은 화면의 시작'], [1920, 1080, '큰 모니터']];
const picked = (process.env.PSB_SIZES || '').split(',').filter(Boolean);
const sizes = [...PLAN, ...EXTRA]
  .map(([width, height, label]) => ({ width, height, label, key: `${width}x${height}`, size: sizeClass(width) }))
  .filter(s => !picked.length || picked.includes(s.key));
const engines = (process.env.PSB_BROWSERS || 'chromium,webkit').split(',').filter(Boolean);
const shots = process.env.PSB_SHOTS ? resolve(process.env.PSB_SHOTS) : null;

const MENU = {
  p: ['홈', '과정', '수강증', '소식', '나'],
  a: ['할 일', '참가자', '출석', '소통', '과정'],
  j: ['심사']
};
// 상세 열기: 좁은 화면에서는 창이 뜨고, 중간·넓은 화면에서는 목록 옆 상세 칸에 보인다
const openDetail = selector => async (page, screen) => {
  await page.locator(selector).first().click();
  await page.locator(screen.size === 'compact' ? '.sheet' : 'main#view > .split [aria-current="true"]').waitFor();
};
// 역할마다 돌아볼 화면: [이름, 여는 방법, 종류, 중간·넓은 화면에서 보여야 하는 2분할]
//   종류 'sheet'  = 어느 화면에서나 창
//        'detail' = 좁은 화면은 창, 중간·넓은 화면은 상세 칸
const SCREENS = {
  p: [
    ['홈', async page => tab(page, 'home')],
    ['과정-기본', async page => tab(page, 'sched'), '', 'lec'],
    ['과정-강의 안내', openDetail('main [data-lec]'), 'detail', 'lec'],
    ['과정-심화', async page => { await page.locator('[data-ssub="deep"]').click(); }],
    ['수강증', async page => tab(page, 'att')],
    ['소식', async page => tab(page, 'ai'), '', 'notice'],
    ['소식-공지', openDetail('main [data-notice]'), 'detail', 'notice'],
    ['나', async page => tab(page, 'me')],
    ['알림함 창', async page => { await page.locator('#bellBtn').click(); await page.locator('.sheet').waitFor(); }, 'sheet']
  ],
  a: [
    ['할 일', async page => tab(page, 'dash')],
    ['참가자-승인 대기', async page => tab(page, 'people')],
    ['참가자-명단', async page => { await page.locator('[data-psub="list"]').click(); }, '', 'user'],
    ['참가자-상세', openDetail('#pList [data-user]'), 'detail', 'user'],
    ['출석', async page => tab(page, 'scan')],
    ['소통', async page => tab(page, 'noti'), '', 'q'],
    ['과정-강의', async page => tab(page, 'course')],
    ['과정-심화 선발', async page => { await page.locator('[data-csub="deep"]').click(); }],
    ['과정-심화 운영', async page => { await page.locator('[data-csub="deepops"]').click(); }],
    ['과정-해커톤 심사', async page => { await page.locator('[data-csub="judge"]').click(); }],
    ['과정-운영 설정', async page => { await page.locator('[data-csub="staffs"]').click(); }]
  ],
  j: [['심사', async page => tab(page, 'judge')]]
};

let server, origin;
const browsers = {};

before(async () => {
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    try {
      assert.ok(file.startsWith(root + sep));
      const bytes = await readFile(file);
      response.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Content-Length': bytes.length, 'Cache-Control': 'no-store' });
      response.end(bytes);
    } catch {
      response.statusCode = 404;
      response.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  const runtime = await readFile(resolve(root, 'vendor/runtime.js'), 'utf8').catch(() => '');
  assert.match(runtime, /"mode":"(development|demo)"/, '먼저 PSB_BUILD_MODE=development npm run build:web 으로 시험용 묶음을 만들어야 함');
  for (const engine of engines) {
    assert.ok(['chromium', 'webkit'].includes(engine), `모르는 브라우저: ${engine}`);
    browsers[engine] = engine === 'chromium'
      ? await chromium.launch(process.env.PSB_CHROMIUM ? { executablePath: process.env.PSB_CHROMIUM } : {})
      : await webkit.launch();
  }
});
after(async () => {
  await Promise.all(Object.values(browsers).map(browser => browser.close()));
  server?.close();
});

async function open(engine, { width, height }, query) {
  const context = await browsers[engine].newContext({
    viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 840,
    reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul'
  });
  context.setDefaultTimeout(15_000);
  // 바깥 서버(글꼴 등)에는 나가지 않는다
  await context.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(`${origin}/?${query}&lang=ko`, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200);
  await page.locator('#splash').waitFor({ state: 'hidden' });
  return { context, page, errors };
}
async function openDocument(engine, { width, height }) {
  const context = await browsers[engine].newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 840, reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  context.setDefaultTimeout(15_000);
  await context.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}
// 문서(처리방침·약관)를 잰다
function measureDocument() {
  const doc = document.documentElement, vw = window.innerWidth;
  const box = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right }; };
  const token = name => parseFloat(getComputedStyle(doc).getPropertyValue(name)) || 0;
  const outside = [...document.body.querySelectorAll('*')].filter(el => { const b = el.getBoundingClientRect(); return b.width > 0.5 && b.height > 0.5 && (b.right > vw + 1 || b.left < -1); })
    .map(el => `${el.tagName.toLowerCase()} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`);
  return {
    vw, overflowX: Math.max(doc.scrollWidth, document.body.scrollWidth) - vw, outside,
    text: box(document.getElementById('doc')), tables: [...document.querySelectorAll('table')].map(box),
    readMax: token('--read-max'), gutter: token('--gutter')
  };
}
async function enterDemo(engine, screen, role) {
  const session = await open(engine, screen, 'demo=seed');
  await session.page.locator(`#demoCard [data-demo="${role}"]`).click();
  await session.page.locator('nav.tabs [data-tab]').first().waitFor();
  await session.page.locator('#splash').waitFor({ state: 'detached' });
  return session;
}
async function tab(page, key) {
  await page.locator(`nav.tabs [data-tab="${key}"]`).click();
  await page.locator(`main#view[data-view="${key}"]`).waitFor();
}
async function settle(page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}
async function shoot(page, engine, screen, name) {
  if (!shots) return;
  const dir = resolve(shots, engine, screen.key);
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: resolve(dir, name.replace(/[^\w가-힣-]+/g, '_') + '.png') });
}

// 브라우저 안에서 화면을 잰다 (숫자만 돌려주고 판정은 밖에서 한다)
function measure() {
  const doc = document.documentElement, vw = window.innerWidth, vh = window.innerHeight;
  const q = selector => document.querySelector(selector);
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const shown = el => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const b = el.getBoundingClientRect(); return b.width > 0.5 && b.height > 0.5; };
  const label = el => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : ''} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
  const token = name => parseFloat(getComputedStyle(doc).getPropertyValue(name)) || 0;
  const SCROLL_X = '.table-wrap,.chips.scroll';          // 일부러 가로로 미는 칸
  const DECOR = '.hero,.bar,.ring,.toggle,.sr-only,#reader,.cert,.qr'; // 꾸밈을 잘라 내는 상자 (글자가 잘리는 곳이 아님)
  const main = q('main#view'), auth = q('.auth'), sheet = q('.sheet'), area = sheet || main || auth;
  const outside = [], clipped = [];
  const boxes = [...area.querySelectorAll('.card,.stat'), ...(sheet ? [sheet] : [])];
  for (const card of boxes) {
    if (!shown(card)) continue;
    const c = card.getBoundingClientRect();
    for (const el of card.querySelectorAll('*')) {
      if (!shown(el) || (el.parentElement.closest(SCROLL_X) && card.contains(el.parentElement.closest(SCROLL_X)))) continue;
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
      const b = el.getBoundingClientRect();
      if (b.right > c.right + 1 || b.left < c.left - 1) outside.push(label(el));
    }
  }
  for (const el of area.querySelectorAll('*')) {
    if (!shown(el) || el.matches(DECOR) || el.closest('.sr-only')) continue;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) continue;   // 입력 칸은 긴 값을 칸 안에서 밀어 본다
    const cs = getComputedStyle(el);
    if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) clipped.push(label(el));
  }
  const nav = q('nav.tabs'), top = q('header.top');
  const mainStyle = main ? getComputedStyle(main) : null;
  const buttons = nav ? [...nav.querySelectorAll('button[data-tab]')] : [];
  return {
    vw, vh, size: document.body.dataset.size,
    pageOverflowX: doc.scrollWidth - vw, pageOverflowY: doc.scrollHeight - vh,
    areaOverflowX: area.scrollWidth - area.clientWidth,
    phone: box(q('.phone')), top: box(top), main: box(main), nav: box(nav), auth: box(auth), sheet: box(sheet),
    mark: box(q('.top .mark')), bell: box(q('#bellBtn')),
    mainDisplay: mainStyle && mainStyle.display,
    mainColumns: mainStyle && mainStyle.display === 'grid' ? mainStyle.gridTemplateColumns.split(' ').length : 1,
    mainPadLeft: mainStyle ? parseFloat(mainStyle.paddingLeft) : 0, mainPadRight: mainStyle ? parseFloat(mainStyle.paddingRight) : 0,
    children: main ? [...main.children].filter(shown).map(box) : [],
    authChildren: auth ? [...auth.children].filter(shown).map(box) : [],
    menu: buttons.map(b => ({ name: b.querySelector('span').textContent.trim(), box: box(b), icon: box(b.querySelector('svg')), text: box(b.querySelector('span')), current: b.getAttribute('aria-current') === 'page' })),
    indicator: box(q('nav.tabs .ind')),
    tokens: { rail: token('--rail-w'), menu: token('--menu-w'), contentMax: token('--content-max'), gutter: token('--gutter'), gutterWide: token('--gutter-wide') },
    split: !!q('main#view > .split'),
    outside, clipped
  };
}
// 목록·상세 2분할을 잰다
function measureSplit() {
  const text = el => (el ? el.textContent.trim().replace(/\s+/g, ' ') : '');
  const box = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const split = document.querySelector('main#view > .split'), sheet = document.querySelector('.sheet');
  const base = { hash: location.hash, sheet: sheet ? text(sheet) : null, focus: document.activeElement ? document.activeElement.id || document.activeElement.tagName.toLowerCase() : '' };
  if (!split) return { ...base, split: false };
  const [list, pane] = split.children;
  return {
    ...base, split: true, kind: split.dataset.split, list: box(list), pane: box(pane), view: box(document.querySelector('main#view')),
    paneText: text(document.querySelector('#detailPane')), current: text(split.querySelector('[aria-current="true"]')),
    sticky: getComputedStyle(pane).position
  };
}

const near = (actual, expected, message, tolerance = 1) => assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} (기대 ${expected})`);

// 모든 화면에 공통인 확인: 넘침·잘림·빈 띠
function checkScreen(m, screen, where) {
  assert.equal(m.size, screen.size, `${where}: 화면 단계`);
  assert.ok(m.pageOverflowX <= 0, `${where}: 문서가 가로로 ${m.pageOverflowX}px 넘침`);
  assert.ok(m.pageOverflowY <= 0, `${where}: 문서가 세로로 ${m.pageOverflowY}px 넘침 (앱 틀은 화면 높이에 딱 맞아야 함)`);
  assert.ok(m.areaOverflowX <= 1, `${where}: 본문이 가로로 ${m.areaOverflowX}px 넘침`);
  assert.deepEqual(m.outside, [], `${where}: 카드 밖으로 나간 내용`);
  assert.deepEqual(m.clipped, [], `${where}: 잘린 내용`);
  near(m.phone.x, 0, `${where}: 앱 틀 왼쪽`); near(m.phone.y, 0, `${where}: 앱 틀 위`);
  near(m.phone.w, m.vw, `${where}: 앱 틀 폭`); near(m.phone.h, m.vh, `${where}: 앱 틀 높이 (아래 빈 띠 0)`);
}

// 메뉴가 있는 화면의 틀 확인: 메뉴 모양·끝선·본문 폭
function checkFrame(m, screen, role, where) {
  assert.deepEqual(m.menu.map(item => item.name), MENU[role], `${where}: 메뉴 이름과 순서`);
  assert.equal(m.menu.filter(item => item.current).length, 1, `${where}: 지금 화면 표시는 하나`);
  for (const item of m.menu) {
    assert.ok(item.box.w >= 44 && item.box.h >= 44, `${where}: 메뉴 '${item.name}' 누르는 곳 ${item.box.w}x${item.box.h} (44 이상)`);
    assert.ok(item.box.x >= m.nav.x - 1 && item.box.right <= m.nav.right + 1, `${where}: 메뉴 '${item.name}'가 메뉴 칸 안에 있어야 함`);
  }
  near(m.top.x, 0, `${where}: 머리줄 왼쪽`); near(m.top.w, m.vw, `${where}: 머리줄 폭`); near(m.top.y, 0, `${where}: 머리줄 위`);
  const current = m.menu.find(item => item.current);
  if (screen.size === 'compact') {
    // 하단 메뉴 + 1열 (1.9.0과 같은 자리)
    near(m.nav.x, 12, `${where}: 하단 메뉴 왼쪽`); near(m.nav.w, m.vw - 24, `${where}: 하단 메뉴 폭`);
    near(m.nav.bottom, m.vh - 10, `${where}: 하단 메뉴 아래`);
    assert.ok(m.nav.y >= m.main.bottom - 1, `${where}: 메뉴는 본문 아래`);
    assert.ok(new Set(m.menu.map(item => Math.round(item.box.y))).size === 1, `${where}: 메뉴 단추는 가로 한 줄`);
    for (const item of m.menu) assert.ok(item.text.y >= item.icon.bottom - 1, `${where}: 메뉴 '${item.name}'는 아이콘 아래 이름`);
    assert.equal(m.mainDisplay, 'flex', `${where}: 본문은 1열`);
    assert.equal(m.split, false, `${where}: 좁은 화면에는 2분할이 없어야 함 (목록 → 상세 창)`);
    near(m.main.x, 0, `${where}: 본문 왼쪽`); near(m.main.w, m.vw, `${where}: 본문 폭`);
    near(m.main.y, m.top.bottom, `${where}: 본문은 머리줄 바로 아래`);
    for (const child of m.children) { near(child.x, 16, `${where}: 카드 왼쪽`); near(child.w, m.vw - 32, `${where}: 카드 폭`); }
    near(m.indicator.h, 3, `${where}: 메뉴 표시 줄 높이`); near(m.indicator.x + m.indicator.w / 2, current.box.x + current.box.w / 2, `${where}: 메뉴 표시 줄은 지금 단추 가운데`);
    return;
  }
  // 왼쪽 메뉴
  const wide = screen.size === 'expanded';
  near(m.nav.w, wide ? m.tokens.menu : m.tokens.rail, `${where}: 왼쪽 메뉴 폭`);
  assert.ok(m.nav.right <= m.main.x + 1, `${where}: 메뉴는 본문 왼쪽`);
  assert.ok(m.nav.y >= m.top.bottom - 1, `${where}: 메뉴는 머리줄 아래`);
  assert.ok(m.nav.bottom <= m.vh, `${where}: 메뉴가 화면 안에 있어야 함`);
  assert.ok(new Set(m.menu.map(item => Math.round(item.box.x))).size === 1, `${where}: 메뉴 단추는 세로 한 줄`);
  for (const item of m.menu) {
    if (wide) assert.ok(item.text.x >= item.icon.right && Math.abs((item.text.y + item.text.h / 2) - (item.icon.y + item.icon.h / 2)) <= 3, `${where}: 펼침 메뉴 '${item.name}'는 아이콘 옆에 이름`);
    else assert.ok(item.text.y >= item.icon.bottom - 1, `${where}: 세로 메뉴 '${item.name}'는 아이콘 아래 이름`);
  }
  near(m.indicator.w, 3, `${where}: 메뉴 표시 줄 폭`); near(m.indicator.y + m.indicator.h / 2, current.box.y + current.box.h / 2, `${where}: 메뉴 표시 줄은 지금 단추 옆`);
  // 끝선: 머리줄 심벌 = 메뉴 왼쪽, 머리줄 알림함 = 본문 오른쪽
  const edge = Math.max(wide ? m.tokens.gutterWide : m.tokens.gutter, (m.vw - (m.tokens.menu + 16 + m.tokens.contentMax)) / 2);
  near(m.nav.x, wide ? edge : m.tokens.gutter, `${where}: 메뉴 왼쪽 끝`);
  near(m.mark.x, m.nav.x, `${where}: 머리줄 심벌과 메뉴의 왼쪽 끝선`);
  const bodyRight = m.main.right - m.mainPadRight;
  near(m.bell.right, bodyRight, `${where}: 머리줄 알림함과 본문의 오른쪽 끝선`);
  near(m.vw - bodyRight, wide ? edge : m.tokens.gutter, `${where}: 본문 오른쪽 여백`);
  const bodyWidth = bodyRight - (m.main.x + m.mainPadLeft);
  assert.ok(bodyWidth <= m.tokens.contentMax + 1, `${where}: 본문 폭 ${bodyWidth}px (최대 ${m.tokens.contentMax}px)`);
  if (wide && m.vw >= m.tokens.menu + 16 + m.tokens.contentMax + 2 * m.tokens.gutterWide) near(bodyWidth, m.tokens.contentMax, `${where}: 큰 화면에서 본문은 최대 폭`);
  near(m.main.right, m.vw, `${where}: 본문 밀림 막대는 화면 오른쪽 끝`);
  assert.equal(m.mainDisplay, 'grid', `${where}: 본문은 칸 나눔`);
  assert.ok(m.mainColumns >= 2, `${where}: 본문 2열 이상 (${m.mainColumns}열)`);
  for (const child of m.children) assert.ok(child.x >= m.main.x + m.mainPadLeft - 1 && child.right <= bodyRight + 1, `${where}: 카드가 본문 칸 안에 있어야 함`);
}

// 중간·넓은 화면의 2분할: 왼쪽 목록 | 오른쪽 상세 칸 (창이 아님)
function checkSplit(s, kind, where) {
  assert.ok(s.split, `${where}: 목록·상세 2분할이 있어야 함`);
  assert.equal(s.kind, kind, `${where}: 2분할 종류`);
  assert.equal(s.sheet, null, `${where}: 상세는 창이 아니라 오른쪽 칸에 보여야 함`);
  assert.ok(s.list.right <= s.pane.x + 1, `${where}: 목록은 왼쪽, 상세는 오른쪽`);
  assert.ok(s.list.w >= 200 && s.pane.w >= 200, `${where}: 목록 ${s.list.w}px · 상세 ${s.pane.w}px (각 200px 이상)`);
  near(s.list.y, s.pane.y, `${where}: 목록과 상세의 위쪽 끝선`);
  assert.equal(s.sticky, 'sticky', `${where}: 상세 칸은 목록을 밀어도 화면에 남아야 함`);
  assert.ok(s.pane.h <= s.view.h + 1, `${where}: 상세 칸 ${s.pane.h}px가 본문 높이 ${s.view.h}px보다 크면 안 됨`);
  assert.ok(s.pane.bottom <= s.view.bottom + 1, `${where}: 상세 칸이 처음 자리에서 화면 아래로 넘치면 안 됨 (아래 ${s.pane.bottom} > 본문 아래 ${s.view.bottom})`);
}

function checkSheet(m, screen, where) {
  assert.ok(m.sheet, `${where}: 창이 열려 있어야 함`);
  assert.ok(m.sheet.x >= -1 && m.sheet.right <= m.vw + 1 && m.sheet.y >= -1 && m.sheet.bottom <= m.vh + 1, `${where}: 창이 화면 안에 있어야 함`);
  if (screen.size === 'compact') { near(m.sheet.bottom, m.vh, `${where}: 창은 아래에서 올라옴`); near(m.sheet.w, Math.min(m.vw, 420), `${where}: 창 폭`); }
  else { near(m.sheet.x + m.sheet.w / 2, m.vw / 2, `${where}: 창은 화면 가운데`); assert.ok(m.sheet.y > 0 && m.sheet.bottom < m.vh, `${where}: 창 위아래에 여백`); }
}

for (const engine of engines) {
  for (const screen of sizes) {
    const title = `${engine} ${screen.key} ${screen.label}`;
    const full = PLAN.some(([width, height]) => width === screen.width && height === screen.height) || screen.key === '600x960' || screen.key === '1920x1080';

    test(`${title}: 로그인 화면`, async () => {
      const { context, page, errors } = await open(engine, screen, 'demo=seed');
      try {
        await page.locator('#demoCard').waitFor();
        await settle(page);
        const m = await page.evaluate(measure);
        checkScreen(m, screen, '로그인');
        const card = m.authChildren.find(child => child.h > 200);
        if (screen.size === 'compact') near(card.w, m.vw - 40, '로그인 카드 폭 (좁은 화면은 화면 폭)');
        else { assert.ok(card.w <= 520 + 1, `로그인 카드 폭 ${card.w} (최대 520)`); near(card.x + card.w / 2, m.vw / 2, '로그인 카드는 가운데'); }
        assert.ok(m.authChildren[0].y >= 0, '로그인 화면 맨 위(공식 시그니처)가 잘리지 않아야 함');
        await shoot(page, engine, screen, '로그인');
        // 로그인 화면에서 여는 문서 창: 표가 창 밖으로 나가지 않아야 한다
        for (const [button, name] of [['#pvBtn', '개인정보 처리방침 창'], ['#tmBtn', '이용약관 창'], ['#pmBtn', '접근권한 안내 창']]) {
          await page.locator(button).click();
          await page.locator('.sheet').waitFor();
          await settle(page);
          const sheet = await page.evaluate(measure);
          checkScreen(sheet, screen, name);
          checkSheet(sheet, screen, name);
          await shoot(page, engine, screen, name);
          await page.locator('#sclose').click();
          await page.locator('.sheet').waitFor({ state: 'detached' });
        }
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    });

    test(`${title}: 처리방침·약관 문서`, async () => {
      const { context, page, errors } = await openDocument(engine, screen);
      try {
        for (const file of ['privacy.html', 'terms.html']) {
          const response = await page.goto(`${origin}/${file}`, { waitUntil: 'load' });
          assert.equal(response.status(), 200);
          await page.locator('#doc h1').first().waitFor();
          const d = await page.evaluate(measureDocument);
          assert.ok(d.overflowX <= 0, `${file}: 문서가 가로로 ${d.overflowX}px 넘침`);
          assert.deepEqual(d.outside, [], `${file}: 화면 밖으로 나간 내용`);
          assert.ok(d.text.w <= d.readMax + 1, `${file}: 읽는 폭 ${d.text.w}px (최대 ${d.readMax}px)`);
          near(d.text.x + d.text.w / 2, d.vw / 2, `${file}: 본문은 가운데`);
          assert.ok(d.text.x >= d.gutter - 1, `${file}: 왼쪽 여백 ${d.text.x}px (${d.gutter}px 이상)`);
          for (const table of d.tables) assert.ok(table.w <= d.text.w + 1 && table.x >= d.text.x - 1, `${file}: 표 폭 ${table.w}px 이 본문 폭 ${d.text.w}px 안에 있어야 함`);
          if (shots) { const dir = resolve(shots, engine, screen.key); await mkdir(dir, { recursive: true }); await page.screenshot({ path: resolve(dir, `문서-${file.replace('.html', '')}.png`), fullPage: true }); }
        }
        assert.deepEqual(errors, [], '문서 오류');
      } finally { await context.close(); }
    });

    for (const role of full ? ['p', 'a', 'j'] : ['p']) {
      const roleName = { p: '참가자', a: '운영진', j: '심사위원' }[role];
      test(`${title}: ${roleName} 화면`, async () => {
        const { context, page, errors } = await enterDemo(engine, screen, role);
        try {
          for (const [name, go, kind, split] of full ? SCREENS[role] : SCREENS[role].slice(0, 1)) {
            await go(page, screen);
            await settle(page);
            const where = `${roleName} ${name}`;
            const m = await page.evaluate(measure);
            checkScreen(m, screen, where);
            if (split && screen.size !== 'compact') {
              const s = await page.evaluate(measureSplit);
              checkSplit(s, split, where);
              if (kind === 'detail') assert.ok(s.current && s.paneText, `${where}: 고른 항목이 목록에 표시되고 상세 칸에 내용이 보여야 함`);
            }
            if (kind === 'sheet' || (kind === 'detail' && screen.size === 'compact')) {
              checkSheet(m, screen, where);
              await shoot(page, engine, screen, `${roleName}-${name}`);
              await page.locator('#sclose').click();
              await page.locator('.sheet').waitFor({ state: 'detached' });
              continue;
            }
            checkFrame(m, screen, role, where);
            await shoot(page, engine, screen, `${roleName}-${name}`);
            // 긴 화면은 끝까지 내려도 넘치지 않는지 한 번 더
            const scrolled = await page.evaluate(() => { const view = document.querySelector('main#view'); if (view.scrollHeight <= view.clientHeight + 2) return false; view.scrollTop = view.scrollHeight; return true; });
            if (scrolled) { await settle(page); checkScreen(await page.evaluate(measure), screen, `${where} (끝까지 내림)`); await page.evaluate(() => { document.querySelector('main#view').scrollTop = 0; }); }
          }
          assert.deepEqual(errors, [], '앱 오류');
        } finally { await context.close(); }
      });
    }

    if (!full) continue;
    test(`${title}: 수강 신청 양식 3단계`, async () => {
      const { context, page, errors } = await open(engine, screen, 'demo=1');
      try {
        const reach = async (selector, where) => {
          await page.locator(selector).scrollIntoViewIfNeeded();
          const b = await page.locator(selector).boundingBox();
          assert.ok(b && b.x >= 0 && b.x + b.width <= screen.width + 1 && b.y >= 0 && b.y + b.height <= screen.height + 1, `${where}: '${selector}' 단추가 화면 안에 들어와야 함`);
          assert.ok(b.height >= 44, `${where}: '${selector}' 높이 ${b.height} (44 이상)`);
        };
        const step = async where => { await settle(page); checkScreen(await page.evaluate(measure), screen, where); await shoot(page, engine, screen, where); };
        const signUp = async email => {
          if (!await page.locator('#aPw2').count()) await page.locator('#swBtn').click();   // 로그인 ↔ 회원가입 전환
          await page.locator('#aPw2').waitFor();
          await page.locator('#aEmail').fill(email);
          await page.locator('#aPw').fill('LocalScreenFixture-132');
          await page.locator('#aPw2').fill('LocalScreenFixture-132');
        };
        // 체험 모드에서는 첫 계정이 운영진이 되므로, 운영진 계정을 먼저 만들고 나온 뒤 참가자로 가입한다
        await signUp('operator@example.invalid'); // 예약된 가상 주소(.invalid) dept-check: ignore
        await page.locator('#aBtn').click();
        await page.locator('[data-console-out]').click();
        await page.locator('#cok').click();
        await page.locator('#authForm').waitFor();
        await signUp(`applicant-${screen.key}@example.invalid`);
        await step('회원가입');
        await reach('#aBtn', '회원가입');
        await page.locator('#aBtn').click();
        await page.locator('#oName').waitFor();
        await step('신청 1단계');
        await page.locator('#oName').fill('가상 신청자');
        await page.locator('#oBirth').selectOption({ index: 5 });
        await reach('#oNext', '신청 1단계');
        await page.locator('#oNext').click();
        await page.locator('#oRegion').waitFor();
        await page.locator('#oRegion').selectOption({ index: 1 });
        await page.locator('#oOrgR').selectOption({ index: 1 });
        await page.locator('#oOrgC').waitFor();
        await page.locator('#oOrgC').selectOption({ index: 1 });
        await page.locator('#oType').selectOption('자문위원');
        await page.locator('#oTerm').waitFor();
        await step('신청 2단계');
        await reach('#oNext', '신청 2단계');
        await page.locator('#oNext').click();
        await page.locator('#oAll').waitFor();
        await page.locator('details.legal-d summary').first().click();
        await step('신청 3단계');
        await reach('#oNext', '신청 3단계');
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    });
  }

  // 회전·창 나누기: 단계가 바뀌어도 다시 불러오지 않고, 쓰던 글과 보던 화면이 그대로여야 한다
  test(`${engine}: 회전과 창 크기 변경에도 상태가 남는다`, async () => {
    const start = { width: 820, height: 1180, key: '820x1180', size: 'medium' };
    const { context, page, errors } = await enterDemo(engine, start, 'p');
    try {
      await tab(page, 'ai');
      await page.locator('#helpText').fill('회전해도 남아야 하는 글');
      await page.evaluate(() => { window.__sameDocument = true; });
      const turns = [[1180, 820, 'expanded'], [375, 667, 'compact'], [744, 1133, 'medium'], [1440, 900, 'expanded'], [390, 844, 'compact']];
      for (const [width, height, size] of turns) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction(expected => document.body.dataset.size === expected, size);
        await settle(page);
        const where = `${width}x${height}로 바꾼 뒤`;
        const m = await page.evaluate(measure);
        const screen = { width, height, size };
        checkScreen(m, screen, where);
        checkFrame(m, screen, 'p', where);
        assert.equal(m.menu.find(item => item.current).name, '소식', `${where}: 보던 화면`);
        assert.equal(await page.locator('#helpText').inputValue(), '회전해도 남아야 하는 글', `${where}: 쓰던 글`);
        assert.equal(await page.evaluate(() => window.__sameDocument), true, `${where}: 다시 불러오지 않아야 함`);
      }
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  // 목록·상세 2분할 (계획(안) 4장·6장): 고른 항목이 주소에 남고, 단계가 바뀌면 보던 상세를 이어서 보여 준다
  test(`${engine}: 2분할에서 고른 항목은 주소에 남고 단계가 바뀌어도 이어서 보인다 (참가자)`, async () => {
    const { context, page, errors } = await enterDemo(engine, { width: 1180, height: 820 }, 'p');
    try {
      const resize = async (width, height) => { await page.setViewportSize({ width, height }); await page.waitForFunction(expected => document.body.dataset.size === expected, sizeClass(width)); await settle(page); };
      const second = LECTURES[1].title, today = LECTURES[2].title;   // 시연 시각은 3강 진행일
      await tab(page, 'sched');
      let s = await page.evaluate(measureSplit);
      checkSplit(s, 'lec', '넓은 화면 과정');
      assert.ok(s.paneText.includes(today), '고르기 전에는 오늘 강의가 상세 칸에 보여야 함');
      assert.equal(s.hash, '#sched', '고르기 전 주소');
      await page.locator('main [data-lec="2"]').click();
      await page.waitForFunction(() => location.hash === '#sched/2');
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'lec', '2강을 고른 뒤');
      assert.ok(s.paneText.includes(second) && s.current.includes(second), '고른 강의가 목록 표시와 상세 칸에 보여야 함');
      assert.equal(s.focus, 'detailPane', '고르면 초점이 상세 칸으로 가야 함');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.lec), '2', 'Esc를 누르면 목록의 고른 항목으로 돌아가야 함');

      await resize(390, 844);
      await page.locator('.sheet').waitFor();
      s = await page.evaluate(measureSplit);
      assert.equal(s.split, false, '좁은 화면에는 2분할이 없어야 함');
      assert.ok(s.sheet.includes(second), '좁은 화면에서는 보던 강의가 창으로 이어져야 함');
      assert.equal(s.hash, '#sched/2', '좁은 화면에서도 주소가 그대로여야 함');

      await resize(744, 1133);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'lec', '중간 화면으로 바꾼 뒤');
      assert.ok(s.paneText.includes(second), '중간 화면에서는 보던 강의가 상세 칸으로 이어져야 함');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('main#view[data-view="sched"] #detailPane').waitFor();
      s = await page.evaluate(measureSplit);
      assert.ok(s.paneText.includes(second), '새로 고쳐도 주소에 적힌 강의가 보여야 함');
      assert.equal(s.hash, '#sched/2', '새로 고친 뒤 주소');

      await resize(390, 844);
      await page.locator('#sclose').click();
      await page.locator('.sheet').waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => location.hash), '#sched', '창을 닫으면 주소에서 항목이 빠져야 함');
      await resize(1180, 820);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'lec', '창을 닫고 넓힌 뒤');
      assert.ok(s.paneText.includes(today), '창을 닫은 뒤에는 다시 오늘 강의가 보여야 함');

      // 소식: 공지 목록 | 공지 내용. 누르면 읽음으로 바뀐다.
      await tab(page, 'ai');
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'notice', '넓은 화면 소식');
      assert.equal(s.current, '', '공지는 누르기 전에는 고른 것이 없어야 함 (읽음 처리와 맞물림)');
      const notice = page.locator('main [data-notice]').last();
      const noticeId = await notice.getAttribute('data-notice'), noticeTitle = (await notice.locator('.k').textContent()).trim();
      await notice.click();
      await page.waitForFunction(id => location.hash === '#ai/' + id, noticeId);
      await page.locator(`main [data-notice="${noticeId}"] .unread`).waitFor({ state: 'detached' });
      s = await page.evaluate(measureSplit);
      assert.ok(s.paneText.includes(noticeTitle) && s.current.includes(noticeTitle), '고른 공지가 상세 칸에 보여야 함');
      await resize(375, 667);
      await page.locator('.sheet').waitFor();
      assert.ok((await page.evaluate(measureSplit)).sheet.includes(noticeTitle), '좁은 화면에서는 보던 공지가 창으로 이어져야 함');
      await resize(820, 1180);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'notice', '다시 중간 화면');
      assert.ok(s.paneText.includes(noticeTitle), '중간 화면에서는 보던 공지가 상세 칸으로 이어져야 함');
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  test(`${engine}: 2분할에서 고른 항목은 주소에 남고 단계가 바뀌어도 이어서 보인다 (운영진)`, async () => {
    const { context, page, errors } = await enterDemo(engine, { width: 1180, height: 820 }, 'a');
    try {
      const resize = async (width, height) => { await page.setViewportSize({ width, height }); await page.waitForFunction(expected => document.body.dataset.size === expected, sizeClass(width)); await settle(page); };
      await tab(page, 'people');
      await page.locator('[data-psub="list"]').click();
      let s = await page.evaluate(measureSplit);
      checkSplit(s, 'user', '넓은 화면 참가자');
      assert.equal(s.current, '', '참가자는 누르기 전에는 상세를 보여 주지 않아야 함');
      // 넓은 화면은 표: 머리글과 이름 열이 고정되고, 머리글을 누르면 정렬된다
      const table = await page.evaluate(() => {
        const wrap = document.querySelector('.sticky-table'), head = wrap.querySelector('thead th'), name = wrap.querySelector('tbody th');
        return { rows: wrap.querySelectorAll('tbody tr').length, head: getComputedStyle(head).position, name: getComputedStyle(name).position, scrollsY: wrap.scrollHeight > wrap.clientHeight, bottom: wrap.getBoundingClientRect().bottom, viewBottom: document.querySelector('main#view').getBoundingClientRect().bottom };
      });
      assert.ok(table.rows > 10, '참가자 표의 줄');
      assert.equal(table.head, 'sticky', '표 머리글 고정'); assert.equal(table.name, 'sticky', '표 이름 열 고정');
      assert.ok(table.scrollsY && table.bottom <= table.viewBottom + 1, '표는 화면 높이 안에서 밀려야 함 (머리글이 늘 보임)');
      const column = () => page.locator('tbody#pList tr td:last-child').evaluateAll(cells => cells.map(cell => parseInt(cell.textContent, 10)));
      const names = () => page.locator('tbody#pList [data-user]').evaluateAll(cells => cells.map(cell => cell.textContent.trim()));
      const byName = await names();
      assert.deepEqual(byName, [...byName].sort((a, b) => a.localeCompare(b, 'ko')), '기본은 이름순');
      await page.locator('[data-sort="att"]').click();
      let values = await column();
      assert.deepEqual(values, [...values].sort((a, b) => a - b), '출석 오름차순');
      assert.equal(await page.locator('th[aria-sort="ascending"]').count(), 1, '정렬 방향 표시');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.sort), 'att', '정렬한 뒤에도 초점은 머리글 단추에');
      await page.locator('[data-sort="att"]').click();
      values = await column();
      assert.deepEqual(values, [...values].sort((a, b) => b - a), '출석 내림차순');
      await page.locator('[data-sort="att"]').click();
      assert.deepEqual(await names(), byName, '세 번째에는 이름순으로 돌아옴');

      const row = page.locator('tbody#pList tr').nth(2);
      const uid = await row.locator('[data-user]').getAttribute('data-user'), name = (await row.locator('[data-user]').textContent()).trim();
      await row.locator('td').nth(1).click();   // 줄 어디를 눌러도 고른다
      await page.waitForFunction(id => location.hash === '#people:list/' + id, uid);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'user', '참가자를 고른 뒤');
      assert.ok(s.paneText.includes(name) && s.current.includes(name), '고른 참가자가 상세 칸에 보여야 함');
      // 상세 칸에서도 수동 출결이 된다
      const last = page.locator('#detailPane [data-man="5"]');
      assert.equal(await last.getAttribute('aria-pressed'), 'false');
      await last.click();
      await page.locator('#detailPane [data-man="5"][aria-pressed="true"]').waitFor();
      await page.locator('#detailPane [data-man="5"][aria-pressed="true"]').click();
      await page.locator('#detailPane [data-man="5"][aria-pressed="false"]').waitFor();

      await resize(390, 844);
      await page.locator('.sheet').waitFor();
      s = await page.evaluate(measureSplit);
      assert.equal(s.split, false, '좁은 화면에는 2분할이 없어야 함');
      assert.ok(s.sheet.includes(name), '좁은 화면에서는 보던 참가자가 창으로 이어져야 함');
      await resize(744, 1133);
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'user', '중간 화면 참가자');
      assert.ok(s.paneText.includes(name) && s.current.includes(name), '중간 화면에서는 보던 참가자가 상세 칸으로 이어져야 함');
      assert.equal(await page.locator('.sticky-table').count(), 0, '중간 화면은 표가 아니라 카드 목록');

      // 소통: 답변을 쓰다가 단계가 바뀌어도 쓰던 글이 남는다
      await resize(1180, 820);
      await tab(page, 'noti');
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'q', '넓은 화면 소통');
      assert.ok(s.current && s.paneText.includes('답변'), '고르지 않아도 맨 위 문의가 상세 칸에 보여야 함');
      await page.locator('#detailPane textarea').fill('단계가 바뀌어도 남는 답변');
      await resize(390, 844);
      assert.equal(await page.locator('main article textarea').first().inputValue(), '단계가 바뀌어도 남는 답변', '좁은 화면에서 쓰던 답변');
      assert.equal(await page.evaluate(() => document.activeElement.tagName), 'TEXTAREA', '쓰던 칸에 초점이 남아야 함');
      await resize(820, 1180);
      assert.equal(await page.locator('#detailPane textarea').inputValue(), '단계가 바뀌어도 남는 답변', '중간 화면에서 쓰던 답변');
      await page.locator('[data-help-filter="answered"]').click();
      s = await page.evaluate(measureSplit);
      checkSplit(s, 'q', '답변 완료 목록');
      assert.ok(s.paneText.includes('운영진 답변'), '답변 완료 문의는 답변과 함께 보여야 함');
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  // 알림 (계획(안) 5장): 알림함의 알림 유형 전부가 3개 화면 단계에서 해당 항목으로 열린다
  test(`${engine}: 알림은 화면 단계마다 맞는 자리로 열린다`, async () => {
    for (const [width, height] of [[390, 844], [744, 1133], [1180, 820]]) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const { context, page, errors } = await enterDemo(engine, screen, 'p');
      try {
        // 시연 자료에 없는 알림 유형(문의 답변, 심화 결과)을 이 브라우저의 시연 저장소에 더한 뒤 다시 연다
        await page.evaluate(() => {
          const key = 'psb_demo_seed_v1', data = JSON.parse(localStorage.getItem(key)), me = data.me.uid, now = Date.now();
          data.questions.push({ id: 'screen_q1', uid: me, text: '화면 시험용 문의', status: 'answered', answer: '화면 시험용 답변', answeredBy: 'demo_admin', at: now - 7_200_000, answeredAt: now - 3_600_000 });
          data.deepApps[me] = { uid: me, essay: '화면 시험용 지원서', theme: '기타', arrival: '아직 모름', status: 'selected', at: now - 86_400_000, decidedAt: now - 1_800_000 };
          localStorage.setItem(key, JSON.stringify(data));
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('nav.tabs [data-tab]').first().waitFor();
        const bell = async type => {
          await page.locator('#bellBtn').click();
          const item = page.locator('#sbg [data-inbox-index]').filter({ hasText: new RegExp(`^${type} ·`) }).first();
          await item.waitFor();
          return item;
        };
        const where = `${screen.key} 알림`;

        // ① 공지: 좁은 화면은 상세 창, 중간·넓은 화면은 알림함의 오른쪽 칸
        let item = await bell('공지');
        const title = (await item.locator('strong').textContent()).trim();
        await item.click();
        if (screen.size === 'compact') {
          await page.locator('#sbg [data-inbox-index]').first().waitFor({ state: 'detached' });
          assert.ok((await page.locator('.sheet').textContent()).includes(title), `${where}: 공지는 상세 창으로 열려야 함`);
        } else {
          await page.locator('#inboxPane h2').waitFor();
          assert.ok((await page.locator('#inboxPane').textContent()).includes(title), `${where}: 공지는 알림함 오른쪽 칸에 열려야 함`);
          const shown = await page.evaluate(() => { const list = document.querySelector('.inbox-list').getBoundingClientRect(), pane = document.querySelector('#inboxPane').getBoundingClientRect(), current = document.querySelector('#sbg [aria-current="true"]'); return { side: list.right <= pane.left + 1, current: current ? current.textContent : '', focus: document.activeElement.id }; });
          assert.ok(shown.side, `${where}: 알림함은 왼쪽 목록 | 오른쪽 내용`);
          assert.ok(shown.current.includes(title) && !shown.current.includes('읽지 않음'), `${where}: 연 공지는 목록에 표시되고 읽음으로 바뀌어야 함`);
          assert.equal(shown.focus, 'inboxPane', `${where}: 초점은 내용 칸으로`);
        }
        checkScreen(await page.evaluate(measure), screen, `${where} 공지`);
        await page.locator('#sclose').click();
        await page.locator('.sheet').waitFor({ state: 'detached' });

        // ② 출석: 수강증 화면
        item = await bell('출석');
        await item.click();
        await page.locator('main#view[data-view="att"]').waitFor();
        assert.equal(await page.locator('.sheet').count(), 0, `${where}: 출석 알림을 열면 알림함은 닫혀야 함`);

        // ③ 문의 답변: 소식 화면의 그 문의
        item = await bell('문의 답변');
        await item.click();
        await page.locator('main#view[data-view="ai"] #reply-screen_q1').waitFor();
        const reply = await page.evaluate(() => { const el = document.getElementById('reply-screen_q1'), b = el.getBoundingClientRect(); return { focus: document.activeElement === el, visible: b.top >= 0 && b.top < window.innerHeight }; });
        assert.ok(reply.focus && reply.visible, `${where}: 문의 답변 알림은 그 문의로 가야 함`);

        // ④ 심화 결과: 과정 화면의 심화과정
        item = await bell('심화');
        await item.click();
        await page.locator('main#view[data-view="sched"] [data-ssub="deep"][aria-pressed="true"]').waitFor();

        // ⑤ 홈의 새 소식에서 눌러도 같은 자리로 간다
        await tab(page, 'home');
        await page.locator('[data-home-inbox]').filter({ hasText: '화면 시험용 문의' }).click();
        await page.locator('main#view[data-view="ai"] #reply-screen_q1').waitFor();
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });

  // 최소 지원 환경(Android 7.0, Chrome 69 WebView)에는 globalThis가 없다. 그 이름 없이도 앱이 시작되어야 한다.
  // (실제 기기 확인은 Actions의 Android 7.0 에뮬레이터 검사가 하고, 여기서는 같은 실수를 먼저 잡는다)
  if (engine === 'chromium') test(`${engine}: globalThis가 없는 오래된 WebView에서도 앱이 시작된다`, async () => {
    const context = await browsers[engine].newContext({ viewport: { width: 360, height: 640 }, reducedMotion: 'reduce', locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    context.setDefaultTimeout(15_000);
    await context.route('**/*', route => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()));
    await context.addInitScript(() => { delete window.globalThis; });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${origin}/?demo=1&lang=ko`, { waitUntil: 'domcontentloaded' });
      await page.locator('#authForm').waitFor();
      await page.locator('.auth img.signature').waitFor();
      assert.deepEqual(errors, [], '앱 오류');
    } finally { await context.close(); }
  });

  // 화면이 낮은 가로 휴대폰: 왼쪽 메뉴가 화면보다 길면 메뉴 안에서 밀어 모든 단추에 닿을 수 있어야 한다
  test(`${engine}: 가로로 돌린 휴대폰에서도 모든 메뉴에 닿는다`, async () => {
    for (const [width, height] of [[667, 375], [844, 390]]) {
      const screen = { width, height, key: `${width}x${height}`, size: sizeClass(width) };
      const { context, page, errors } = await enterDemo(engine, screen, 'a');
      try {
        for (const key of ['dash', 'people', 'scan', 'noti', 'course']) {
          const button = page.locator(`nav.tabs [data-tab="${key}"]`);
          await button.scrollIntoViewIfNeeded();
          const b = await button.boundingBox();
          assert.ok(b.y >= 0 && b.y + b.height <= height + 1, `${screen.key}: 메뉴 '${key}'가 화면 안에 들어와야 함`);
          await button.click();
          await page.locator(`main#view[data-view="${key}"]`).waitFor();
        }
        await settle(page);
        checkScreen(await page.evaluate(measure), screen, `${screen.key} 운영진 과정`);
        assert.deepEqual(errors, [], '앱 오류');
      } finally { await context.close(); }
    }
  });
}
