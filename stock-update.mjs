// 코인 대시보드 - 주식 데이터 자동 갱신 (GitHub Actions, 장중 10분마다)
// 1) 관심종목(비밀값 STOCK_LIST) 네이버 일봉 → stock.enc.json
// 2) 코스피·코스닥 전 종목 현재가(검색용) → prices.enc.json
// 둘 다 대시보드(비밀번호로 열린 화면) 안의 개인키로만 풀 수 있음
import { UA, sleep, kst, saveEnc, allStocks, syncRepo } from './enc-lib.mjs';

const list = (process.env.STOCK_LIST || '').split(/\r?\n/).map(s => s.trim())
  .filter(s => s && !s.startsWith(';')).map(s => s.match(/^(\d{6})\s*(.*)$/)).filter(Boolean)
  .map(m => ({ code: m[1], name: m[2].trim() || m[1] }));

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { headers: { ...UA, Referer: 'https://finance.naver.com/' } });
      const t = Buffer.from(await r.arrayBuffer()).toString('latin1'); if (r.ok && t.length > 200) return t; console.error('응답 이상', r.status, url);
    } catch (e) { console.error('받기 실패', url, e.message); }
    await sleep(2000);
  }
  return '';
}

const t = kst();
const items = [];
for (const { code, name } of list) {
  const x = await get(`https://fchart.stock.naver.com/sise.nhn?symbol=${code}&timeframe=day&count=600&requestType=0`);
  const rows = [...x.matchAll(/data="([^"]+)"/g)].map(m => m[1]).join(';');
  if (rows) items.push({ code, name, candles: rows + ';', fn: '' }); else console.error('데이터 없음', code);
  await sleep(500);
}
if (items.length) await saveEnc('stock.enc.json', { list: items }, t); else console.error('관심종목 받기 실패');

try { const p = await allStocks(); if (Object.keys(p).length > 1000) await saveEnc('prices.enc.json', { p }, t, true); else console.error('전 종목 시세 이상'); }
catch (e) { console.error('전 종목 시세 실패', e.message); }
// 작업 파일(stock.yml)은 stock.enc.json 만 git add 하므로 시세 파일은 여기서 추가
await syncRepo();
try { (await import('child_process')).execSync('git add prices.enc.json', { stdio: 'ignore' }); } catch {}
