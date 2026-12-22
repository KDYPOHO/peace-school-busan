// 사회적 대화 화면을 눌러 보는 시제품을 만듦 (서버 없이 가상 자료로만 움직임)
//   node tools/prototype/build.mjs <내보낼 폴더>
// 앱 소스(www)를 그대로 쓰고, 시작 파일만 장면을 고르는 scene.js로 바꿈.
// 실제 앱에 적힌 담당자 이름과 연락처, 서명 그림은 시제품에 넣지 않음.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)), www = resolve(here, '../../www');
export const QR_URL = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm';

export async function buildPrototype(out) {
  const app = join(out, 'app');
  await mkdir(join(app, 'vendor'), { recursive: true });
  await mkdir(join(app, 'img'), { recursive: true });
  for (const dir of ['js', 'css']) await cp(join(www, dir), join(app, dir), { recursive: true });
  for (const img of ['symbol.png', 'icon-192.png']) await cp(join(www, 'img', img), join(app, 'img', img));
  await writeFile(join(app, 'vendor/runtime.js'), 'export default {"mode":"demo"};\n');
  await cp(join(here, 'index.html'), join(out, 'index.html'));
  await cp(join(here, 'scene.js'), join(app, 'scene.js'));

  const configPath = join(app, 'js/config.js'), config = await readFile(configPath, 'utf8');
  const at = config.indexOf('export const PRIVACY_OFFICER');
  if (at < 0) throw new Error('config.js에서 PRIVACY_OFFICER를 찾지 못함');
  await writeFile(configPath, config.slice(0, at) + config.slice(at).replace(/name: "[^"]*"/, 'name: "(시제품)"').replace(/email: "[^"]*"/, 'email: ""'));

  let html = await readFile(join(www, 'index.html'), 'utf8');
  const from = html.indexOf('<script type="module" src="vendor/app.js">'), to = html.indexOf('</body>');
  if (from < 0 || to < 0) throw new Error('index.html의 시작 부분이 바뀜');
  html = `${html.slice(0, from)}<script type="importmap">{"imports":{"qrcode-generator":"${QR_URL}"}}</script>\n<script type="module" src="scene.js"></script>\n${html.slice(to)}`
    .replace('<link rel="manifest" href="manifest.webmanifest">\n', '')
    .replace(',viewport-fit=cover', '')
    .replace('<title>한반도 평화학교</title>', '<title>평화학교 시제품 화면</title>\n<meta name="claude:search" content="한반도 평화학교 앱의 사회적 대화 화면을 가상 자료로 눌러 보는 시제품 화면. 자문위원, 서기, 진행자, 운영진 화면이 들어 있음.">');
  await writeFile(join(app, 'index.html'), html);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('내보낼 폴더를 적어 주세요');
  await buildPrototype(resolve(process.argv[2]));
}
