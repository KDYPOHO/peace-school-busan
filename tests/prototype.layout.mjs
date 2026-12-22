// 눌러 보는 시제품(tools/prototype) 시험: 장면마다 열리는지, 오류가 없는지, 휴대폰과 PC 크기에서 넘치거나 겹치지 않는지,
// 서버 주소로 아무것도 보내지 않는지 확인함. 시제품은 앱 소스를 그대로 쓰므로 사회적 대화 화면 자체의 시험도 됨.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { buildPrototype } from '../tools/prototype/build.mjs';

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png' };
async function serve(root) {
  const server = createServer(async (req, res) => {
    const file = resolve(root, '.' + new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html'));
    try {
      assert.ok(file.startsWith(root + sep));
      const bytes = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
      res.end(bytes);
    } catch { res.statusCode = 404; res.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, url: `http://127.0.0.1:${server.address().port}/index.html` };
}

// 글자가 있는 요소들의 위치. 서로 겹치거나, 칸보다 길어 잘리거나, 화면 밖으로 나가면 알려 줌
function inspect() {
  const wide = document.documentElement.clientWidth, area = document.querySelector('.sheet') || document.querySelector('main');
  const shown = el => { for (let p = el; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden') return false; const d = p.parentElement?.closest('details:not([open])'); if (d && !(p.closest('summary') && p.closest('summary').parentElement === d)) return false; } return !el.closest('.sr-only'); };
  const items = [...area.querySelectorAll('*')].filter(el => (/^(TEXTAREA|INPUT|SELECT)$/.test(el.tagName) || [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) && shown(el)).map(el => {
    const range = document.createRange(); range.selectNodeContents(el);
    const box = /^(TEXTAREA|INPUT|SELECT|BUTTON)$/.test(el.tagName) ? el.getBoundingClientRect() : range.getBoundingClientRect(), s = getComputedStyle(el);
    // 줄 높이가 글자보다 낮은 큰 숫자는 글자 상자가 줄 밖으로 나오므로 세로는 요소의 칸까지만 봄
    const own = el.getBoundingClientRect(), top = s.display === 'inline' ? box.top : Math.max(box.top, own.top), bottom = s.display === 'inline' ? box.bottom : Math.min(box.bottom, own.bottom);
    return { el, x: Math.round(box.left), y: Math.round(top), w: Math.round(box.width), h: Math.round(bottom - top), size: parseFloat(s.fontSize), text: (el.value || el.textContent).trim().replace(/\s+/g, ' ').slice(0, 26), cut: el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && s.display !== 'inline' && s.overflowX !== 'visible' };
  }).filter(i => i.w && i.h);
  const overlap = [];
  items.forEach((a, i) => items.slice(i + 1).forEach(b => {
    if (a.el.contains(b.el) || b.el.contains(a.el)) return;
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (w > 2 && h > 4) overlap.push(`${a.text} × ${b.text}`);
  }));
  return {
    doc: document.documentElement.scrollWidth, wide, overlap, cut: items.filter(i => i.cut).map(i => i.text),
    out: items.filter(i => i.x < 0 || i.x + i.w > wide + 1).map(i => i.text), small: items.filter(i => i.size < 11).map(i => `${i.text} ${i.size}`)
  };
}

const wanted = (process.env.PSB_LAYOUT_BROWSERS || 'chromium,webkit').split(',');
for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]].filter(([n]) => wanted.includes(n))) {
  test(`${name}: 시제품의 네 화면이 휴대폰과 PC 크기에서 열리고 눌림`, async () => {
    const out = await mkdtemp(join(tmpdir(), 'psb-proto-'));
    await buildPrototype(out);
    const { server, url } = await serve(out), browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors = [], hosts = new Set(), problems = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', r => { const h = new URL(r.url()).hostname; if (/^https?:/.test(r.url())) hosts.add(h); });
      const qr = await readFile(resolve('node_modules/qrcode-generator/qrcode.js'), 'utf8');
      await page.route('https://cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: `${qr}\nexport default qrcode;` }));
      await page.goto(url);
      const press = label => page.locator('.side').getByRole('button', { name: label, exact: true }).click();
      const app = async selector => { const f = await (await page.locator('#scr iframe').elementHandle()).contentFrame(); await f.locator(selector).first().waitFor(); await f.locator('#splash').waitFor({ state: 'detached' }); await f.evaluate(() => document.fonts.ready); await page.waitForTimeout(400); return f; };
      const look = async (f, where) => {
        const m = await f.evaluate(inspect);
        if (m.doc > m.wide) problems.push(`${where}: 가로로 넘침 ${m.doc} > ${m.wide}`);
        for (const [what, list] of [['겹침', m.overlap], ['잘림', m.cut], ['화면 밖', m.out], ['너무 작은 글자', m.small]]) if (list.length) problems.push(`${where}: ${what} ${list.join(' / ')}`);
      };
      for (const [size, dark] of [['휴대폰', false], ['PC', false], ['휴대폰', true]]) {
        await page.emulateMedia({ colorScheme: dark ? 'dark' : 'light' });
        const at = `${size}${dark ? ' 어두운 화면' : ''}`;
        const open = async (scene, option, selector) => { await press(scene); await press(size); if (option) await press(option); return app(selector); };

        // 1. 지금 할 일: 입장 → 투표 → 토론 → 결과
        let f = await open('지금 할 일', '입장', '.dlg-now[data-now="checkin"]');
        await look(f, `${at} 입장`);
        await f.locator('#ciCode').fill('2715'); await f.locator('#ciBtn').click();
        await f.locator('.dlg-now:not([data-now="checkin"])').waitFor();
        f = await open('지금 할 일', '투표', '.dlg-now[data-now="vote"]');
        await look(f, `${at} 투표`);
        for (let i = 0; i < 3; i++) { await f.locator('[data-vote]:not(:checked)').first().click(); await f.waitForFunction(n => document.querySelectorAll('[data-vote]:checked').length === n, i + 1); }
        await f.locator('#voteBtn').click();
        await f.locator('.dlg-now:not([data-now="vote"])').waitFor();
        f = await open('지금 할 일', '토론', '.dlg-now .dlg-timer');
        await look(f, `${at} 토론`);
        await f.locator('[data-fold="program"] > summary').click();
        await look(f, `${at} 토론(시간표 펼침)`);
        f = await open('지금 할 일', '결과', '.dlg-now[data-now="result"]');
        await look(f, `${at} 결과 안내`);

        // 2. 서기 메모: 세 칸에 적으면 단추를 누르지 않아도 저장되고, 5분 아래에서 색이 바뀜
        f = await open('서기 메모 세 칸', '18분 남음', '.dlg-note');
        await look(f, `${at} 메모`);
        assert.equal(await f.locator('.dlg-note [data-note]').count(), 3);
        assert.equal(await f.locator('.dlg-timer.hot').count(), 0, `${at}: 18분 남았을 때는 평소 색`);
        await f.locator('#note_agree').fill('쉬운 사례와 함께 알리자는 점');
        await f.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('psb_demo_seed_v1')).dlg.notes).some(n => /○ 함께 동의한 점\n쉬운 사례와 함께 알리자는 점/.test(n.text)), null, { timeout: 8000 });
        await f.locator('[data-fold="slips"] > summary').click();
        await look(f, `${at} 메모(쪽지 펼침)`);
        f = await open('서기 메모 세 칸', '4분 남음', '.dlg-timer.hot');
        await look(f, `${at} 메모 4분`);

        // 3. 대형 화면: 남은 시간, 테이블별 주제, 다음 순서
        f = await open('대형 화면', '18분 남음', '#bigBody .big-clock');
        assert.equal(await f.locator('.big-clock.hot').count(), 0);
        assert.ok(await f.locator('.big-tables > li').count() >= 6);
        await f.locator('.big-next').waitFor();
        await look(f, `${at} 대형 화면`);
        f = await open('대형 화면', '4분 남음', '.big-clock.hot');
        await look(f, `${at} 대형 화면 4분`);

        // 4. 결과: 동의한 점과 다른 의견이 나란히, 세 가지로 나눠 봄
        for (const [option, view] of [['전체', 'all'], ['주제별', 'topic'], ['내 테이블', 'mine']]) {
          f = await open('결과 한눈에', option, `[data-dlg-view="${view}"][aria-pressed="true"]`);
          assert.ok(await f.locator('.res-two').count() >= 1, `${at} 결과 ${option}: 나란히 놓인 칸`);
          await look(f, `${at} 결과 ${option}`);
        }
      }
      // 실제 휴대폰으로 열었을 때도 시제품 틀이 화면을 넘지 않음
      await page.setViewportSize({ width: 360, height: 740 });
      await page.waitForTimeout(300);
      const frame = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, dev: Math.round(document.querySelector('#dev').getBoundingClientRect().right) }));
      if (frame.doc > 360 || frame.dev > 360) problems.push(`시제품 틀: 휴대폰에서 가로로 넘침 ${JSON.stringify(frame)}`);
      assert.deepEqual(errors, [], '시제품 오류');
      assert.deepEqual(problems, [], '글자 배치 문제');
      const allowed = ['127.0.0.1', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
      assert.deepEqual([...hosts].filter(h => !allowed.includes(h)), [], '시제품이 다른 곳으로 요청을 보냄');
    } finally { await browser.close(); server.close(); await rm(out, { recursive: true, force: true }); }
  });
}
