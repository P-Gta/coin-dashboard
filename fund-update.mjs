// 코인 대시보드 - 전 종목 연간 재무 갱신 (하루 1번, GitHub Actions)
// 네이버 증권 기업실적분석(FnGuide 제공) 연간: 실적 3년 + 증권사 예상 1년
import { getJson, saveEnc, allStocks, kst, sleep, syncRepo } from './enc-lib.mjs';
const ROWS = { '매출액': 'rev', '영업이익': 'op', '당기순이익': 'ni', '영업이익률': 'opm', 'ROE': 'roe', '부채비율': 'debt', 'EPS': 'eps', 'PER': 'per', 'BPS': 'bps', 'PBR': 'pbr', '주당배당금': 'div' };
const list = await allStocks();
const codes = Object.keys(list);
console.log('종목 수', codes.length);
if (codes.length < 1000) { console.error('종목 목록 이상'); process.exit(1); }
const fin = {}; let ok = 0, i = 0;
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
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log('재무 받은 종목', ok);
if (ok < codes.length * 0.5) { console.error('받은 종목이 너무 적음'); process.exit(1); }
await saveEnc('fund.enc.json', { fin }, kst(), true);
await syncRepo();
