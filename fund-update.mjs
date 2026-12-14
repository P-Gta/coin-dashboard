// 코인 대시보드 - 전 종목 연간 재무 갱신 (하루 1번, GitHub Actions)
// 1) 네이버 증권 기업실적분석(FnGuide 제공) 연간: 실적 3년 + 증권사 예상 1년 (전 종목)
// 2) 증권사 예상치가 있는 종목은 네이버 종목분석(wisereport, FnGuide 데이터) 연간으로 교체: 실적 5년 + 예상 3년
import { getJson, saveEnc, allStocks, kst, sleep, syncRepo, UA } from './enc-lib.mjs';
const ROWS = { '매출액': 'rev', '영업이익': 'op', '당기순이익': 'ni', '영업이익률': 'opm', 'ROE': 'roe', '부채비율': 'debt', 'EPS': 'eps', 'PER': 'per', 'BPS': 'bps', 'PBR': 'pbr', '주당배당금': 'div' };
const WR = { '매출액': 'rev', '영업이익(발표기준)': 'op', '영업이익': 'op0', '당기순이익(지배)': 'ni', '당기순이익': 'ni0', '영업이익률': 'opm', 'ROE(%)': 'roe', '부채비율': 'debt',
  'EPS(원)': 'eps', 'PER(배)': 'per', 'BPS(원)': 'bps', 'PBR(배)': 'pbr', '현금DPS(원)': 'div' };
const list = await allStocks();
const codes = Object.keys(list);
console.log('종목 수', codes.length);
if (codes.length < 1000) { console.error('종목 목록 이상'); process.exit(1); }
const fin = {}; let ok = 0, wok = 0, wtry = 0, i = 0;
const WU = { 'User-Agent': UA['User-Agent'] };
const num = s => { s = String(s).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '').replace(/,/g, '').trim(); const n = s === '' || s === 'N/A' ? NaN : +s; return isFinite(n) ? n : null; };
async function getText(url, headers, tries = 2) {
  for (let t = 0; t < tries; t++) {
    try { const r = await fetch(url, { headers }); if (r.ok) return await r.text(); if (r.status === 404) return null; } catch (e) {}
    await sleep(1500 * (t + 1));
  }
  return null;
}
// wisereport 주요재무정보(연간, 연결 우선) → { k, e, d } 또는 null
async function wise(c) {
  const u = `https://navercomp.wisereport.co.kr/v2/company/c1010001.aspx?cmp_cd=${c}`;
  const h = await getText(u, WU); if (!h) return null;
  const enc = (h.match(/encparam\s*:\s*'([^']+)'/) || [])[1], id = (h.match(/\bid\s*:\s*'([^']+)'/) || [])[1]; if (!enc) return null;
  const t = await getText(`https://navercomp.wisereport.co.kr/v2/company/ajax/cF1001.aspx?cmp_cd=${c}&fin_typ=0&freq_typ=Y&encparam=${enc}&id=${id || ''}`, { ...WU, Referer: u });
  if (!t) return null;
  // 연도 머리글: 2025/12 또는 2026/12(E)
  const ths = [...t.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(m => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const yrs = ths.filter(s => /^\d{4}\/\d{2}(\(E\))?/.test(s)).map(s => [s.slice(0, 4), /\(E\)/.test(s) ? 1 : 0]);
  if (yrs.length < 3) return null;
  const d = {};
  for (const m of t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const th = (m[1].match(/<th[^>]*>([\s\S]*?)<\/th>/) || [])[1]; if (!th) continue;
    const name = th.replace(/<[^>]+>/g, '').replace(/\s+/g, '').trim(); const key = WR[name]; if (!key) continue;
    const tds = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => num(x[1]));
    if (tds.length >= yrs.length) d[key] = tds.slice(0, yrs.length);
  }
  if (!d.op && d.op0) d.op = d.op0; else if (d.op && d.op0) d.op = d.op.map((v, j) => v ?? d.op0[j]);
  if (!d.ni && d.ni0) d.ni = d.ni0;
  delete d.op0; delete d.ni0;
  if (!d.rev || !d.eps) return null;
  return { k: yrs.map(y => y[0]), e: yrs.map(y => y[1]), d, s: 'w' };
}
async function worker() {
  while (i < codes.length) { const c = codes[i++];
    const j = await getJson(`https://m.stock.naver.com/api/stock/${c}/finance/annual`, 2);
    const f = j && j.financeInfo; if (!f || !f.trTitleList || !f.trTitleList.length) { await sleep(120); continue; }
    const keys = f.trTitleList.map(x => x.key), est = f.trTitleList.map(x => x.isConsensus === 'Y' ? 1 : 0);
    const d = {};
    for (const r of f.rowList || []) { const id = ROWS[r.title]; if (!id) continue;
      d[id] = keys.map(k => { const v = r.columns && r.columns[k] && r.columns[k].value; const n = v == null ? NaN : +String(v).replace(/,/g, ''); return isFinite(n) ? n : null; }); }
    fin[c] = { k: keys.map(k => k.slice(0, 4)), e: est, d }; ok++;
    await sleep(120);
    if (est.some(x => x)) { wtry++;
      try { const w = await wise(c); if (w && w.e.some(x => x)) { fin[c] = w; wok++; } } catch (e) { console.error('wise 실패', c, e.message); }
      await sleep(150); }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log('재무 받은 종목', ok, '/ 예상 3년(wisereport)', wok, '/', wtry);
if (ok < codes.length * 0.5) { console.error('받은 종목이 너무 적음'); process.exit(1); }
await saveEnc('fund.enc.json', { fin }, kst(), true);
await syncRepo();
