// 화면 단계 판정: 화면 폭에 따라 좁은 화면(compact)·중간 화면(medium)·넓은 화면(expanded)으로 나눈다.
// 분기점은 css/layout.css의 미디어쿼리와 같은 숫자여야 한다 (tests/layout.test.mjs가 대조한다).
export const BREAKPOINTS = Object.freeze({ medium: 600, expanded: 840 });
// 넓은 화면에서 본문이 넓어지는 최대 폭(px). css/ui.css의 --content-max와 같다.
export const CONTENT_MAX = 1200;
export const SIZES = Object.freeze(["compact", "medium", "expanded"]);

// 600px 미만: 하단 메뉴·1열 / 600~839px: 왼쪽 세로 메뉴·2열 / 840px 이상: 왼쪽 펼침 메뉴·목록과 상세 나란히
export function sizeClass(width) {
  const w = Number(width);
  if (!(w >= BREAKPOINTS.medium)) return "compact";
  return w >= BREAKPOINTS.expanded ? "expanded" : "medium";
}

// 화면 단계를 <html data-size="...">에 적어 두고, 단계가 바뀔 때마다 알려 준다 (시험·스크립트가 이 값을 본다).
// 판정은 CSS와 똑같이 미디어쿼리로 한다(회전·창 나누기·확대에도 CSS와 어긋나지 않게).
// 돌려주는 함수를 부르면 지금 단계를 알 수 있다.
// 기본값은 window: globalThis는 Chrome 71부터 있는 이름이라 최소 지원 환경(Android 7.0의 Chrome 69 WebView)에서는
// 오류가 나 앱이 시작되지 않는다.
export function watchSize(onChange, win = window) {
  const doc = win.document;
  const medium = win.matchMedia(`(min-width:${BREAKPOINTS.medium}px)`);
  const expanded = win.matchMedia(`(min-width:${BREAKPOINTS.expanded}px)`);
  let current = null;
  const read = () => (expanded.matches ? "expanded" : medium.matches ? "medium" : "compact");
  const apply = () => {
    const next = read();
    if (next === current) return;
    const previous = current;
    current = next;
    if (doc && doc.documentElement) doc.documentElement.dataset.size = next;
    if (previous !== null && onChange) onChange(next, previous);
  };
  for (const query of [medium, expanded]) {
    if (query.addEventListener) query.addEventListener("change", apply);
    else if (query.addListener) query.addListener(apply);
  }
  apply();
  // 물을 때마다 다시 확인한다 (resize 처리가 미디어쿼리 변경 알림보다 먼저 올 수 있다)
  return () => { apply(); return current; };
}
