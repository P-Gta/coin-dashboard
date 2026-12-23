// 텔레그램 급변 알림 — GitHub Actions(alert.yml)가 30분마다 실행
// 필요한 저장소 Secrets: TELEGRAM_TOKEN(봇 토큰), TELEGRAM_CHAT(내 채팅 ID) — 없으면 아무것도 보내지 않고 끝남
// 감시 코인: 저장소 Variables의 ALERT_COINS (기본 BTC,ETH,PENGU)
// 같은 종류 알림은 6시간에 한 번만 (상태는 alert-state.json, actions/cache로 이어 씀)
import fs from 'fs';
const TOKEN = process.env.TELEGRAM_TOKEN, CHAT = process.env.TELEGRAM_CHAT;
const COINS = (process.env.ALERT_COINS || 'BTC,ETH,PENGU').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
const NAMES = { BTC: '비트코인', ETH: '이더리움', PENGU: '펏지펭귄', XRP: '리플', SOL: '솔라나', DOGE: '도지코인' };
const SF = 'alert-state.json', state = fs.existsSync(SF) ? JSON.parse(fs.readFileSync(SF, 'utf8')) : {};
const now = Date.now(), GAP = 6 * 3600e3, msgs = [];
const won = v => v >= 1000 ? Math.round(v).toLocaleString('ko-KR') + '원' : (+v.toPrecision(4)).toLocaleString('ko-KR') + '원';
const pct = v => (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function J(u) { for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: { accept: 'application/json' } }); if (r.status === 429) { await sleep(1500 * (i + 1)); continue; } if (!r.ok) throw new Error(r.status + ' ' + u); return await r.json(); } catch (e) { if (i === 3) throw e; await sleep(1000); } } }
function push(key, text) { if (state[key] && now - state[key] < GAP) return; state[key] = now; msgs.push(text); }
async function candles(c) { // 업비트 → 실패하면 빗썸
  for (const base of ['https://api.upbit.com/v1', 'https://api.bithumb.com/v1']) {
    try { const j = await J(`${base}/candles/minutes/60?market=KRW-${c}&count=60`); if (Array.isArray(j) && j.length >= 30) return j.reverse(); } catch {} }
  return null; }
for (const c of COINS) {
  const k = await candles(c); if (!k) { console.log('skip', c); continue; }
  const n = k.length, p = k[n - 1].trade_price, prev = k.slice(n - 25, n - 1);              // 직전 24시간(완성 봉)
  const atr = prev.reduce((a, x) => a + (x.high_price - x.low_price) / x.trade_price, 0) / prev.length;
  const hi = Math.max(...k.slice(n - 25).map(x => x.high_price)), lo = Math.min(...k.slice(n - 25).map(x => x.low_price));
  const fromHi = p / hi - 1, fromLo = p / lo - 1, bad = 4.3 * atr, nm = `${NAMES[c] || c}(${c})`;
  console.log(c, p, 'atr', atr.toFixed(4), 'fromHi', fromHi.toFixed(4), 'fromLo', fromLo.toFixed(4));
  if (-fromHi >= bad) push(c + ':dn', `🔻 ${nm} ${won(p)}\n24시간 고점(${won(hi)}) 대비 ${pct(fromHi)} — 평소 '나쁠 때' 범위(-${(bad * 100).toFixed(1)}%)를 넘은 급락이에요.`);
  if (fromLo >= bad) push(c + ':up', `🔺 ${nm} ${won(p)}\n24시간 저점(${won(lo)}) 대비 ${pct(fromLo)} — 평소 범위(+${(bad * 100).toFixed(1)}%)를 넘은 급등이에요. 과열 추격은 과거 데이터상 불리했어요.`);
  const h1 = p / k[n - 2].trade_price - 1;
  if (Math.abs(h1) >= 2.2 * atr * 1.8 && Math.abs(h1) >= 0.02) push(c + ':h1', `${h1 > 0 ? '⚡' : '⚠️'} ${nm} ${won(p)}\n최근 1시간 ${pct(h1)} — 평소 1시간 움직임의 몇 배예요.`);
  await sleep(400);
}
// 김치 프리미엄(테더 기준): 업비트 BTC ÷ (OKX BTC-USDT × 업비트 USDT)
try { const [ub, ut, ok] = await Promise.all([J('https://api.upbit.com/v1/ticker?markets=KRW-BTC'), J('https://api.upbit.com/v1/ticker?markets=KRW-USDT'), J('https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT')]);
  const kp = ub[0].trade_price / (+ok.data[0].last * ut[0].trade_price) - 1; console.log('kimchi', kp.toFixed(4));
  if (kp >= 0.05) push('kp:hi', `🇰🇷 김치 프리미엄 ${pct(kp)} (테더 기준) — 국내 과열 신호예요.`);
  if (kp <= -0.02) push('kp:lo', `🇰🇷 역프리미엄 ${pct(kp)} (테더 기준) — 국내 매도세가 강해요.`);
} catch (e) { console.log('kimchi fail', e.message); }
// 비트코인 펀딩비 (OKX 무기한)
try { const f = await J('https://www.okx.com/api/v5/public/funding-rate?instId=BTC-USDT-SWAP'), fr = +f.data[0].fundingRate; console.log('funding', fr);
  if (fr >= 0.0005) push('fr:hi', `📈 비트코인 펀딩비 ${(fr * 100).toFixed(3)}% — 롱 과열, 롱 청산성 급락 주의.`);
  if (fr <= -0.0003) push('fr:lo', `📉 비트코인 펀딩비 ${(fr * 100).toFixed(3)}% — 숏 쏠림, 급반등(숏 스퀴즈) 가능성.`);
} catch (e) { console.log('funding fail', e.message); }
fs.writeFileSync(SF, JSON.stringify(state));
if (!msgs.length) { console.log('알림 없음'); process.exit(0); }
if (!TOKEN || !CHAT) { console.log('TELEGRAM_TOKEN/TELEGRAM_CHAT 미설정 — 보낼 내용:\n' + msgs.join('\n\n')); process.exit(0); }
const t = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ chat_id: CHAT, text: `코인 알림 · ${t}\n\n` + msgs.join('\n\n') + '\n\n(참고용 — 매매 판단은 직접)', disable_web_page_preview: true }) });
console.log('telegram', r.status); if (!r.ok) process.exit(1);
