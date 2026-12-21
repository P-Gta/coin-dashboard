// 코인 대시보드 - 유튜브 '불장단타왕'(@DantaRang) 새 영상 모으기 (GitHub Actions, 1시간마다)
// 채널 RSS → 최근 영상 → 자동자막(있으면)에서 코인·이평선·지지/저항·롱/숏 말이 나온 부분을 뽑아 → youtube.enc.json (암호화)
import { saveEnc, kst, sleep, syncRepo } from './enc-lib.mjs';
const CH = 'UChg--BAfHDoNYjg98Z5QY0A', N = 8;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const COIN = { BTC: ['비트', 'BTC'], ETH: ['이더', 'ETH'], PENGU: ['펭귄', '펏지', '퍼지', 'PENGU'], XRP: ['리플', 'XRP'], SOL: ['솔라나', '솔라'], DOGE: ['도지'], ADA: ['에이다'], ALT: ['알트'], NAS: ['나스닥', '나스'], STK: ['코스피', '삼성', '하이닉스'] };
const UP = ['롱', '상승', '반등', '매수', '돌파', '올라', '오를', '골든', '불장', '정배열', '지지받', '저점', '살 자리', '사도'];
const DN = ['숏', '하락', '이탈', '매도', '깨지', '깨면', '깨졌', '내려', '떨어', '데드', '역배열', '조정', '고점', '팔', '손절'];
const TECH = ['200선', '400선', '100선', '50선', '20선', '이평', '이동평균', '거래량', '매물대', '지지', '저항', '추세', 'RSI', '볼린저', '도미넌스', '손절', '익절', '목표', '진입', '타점', '평균', '터닝', '박스', '4시간', '일봉', '주봉', '1시간', '15분'];
const NUM = /\d[\d,.]*\s*(만|천|억|달러|불|k|K|%|선)/;
const dec = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const tag = (x, k) => dec((x.match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) || [])[1] || '').trim();
async function get(u, o = {}, tries = 3) { for (let i = 0; i < tries; i++) { try { const r = await fetch(u, o); if (r.ok) return r; console.error(r.status, u.slice(0, 90)); if (r.status === 404) return null; } catch (e) { console.error('실패', u.slice(0, 90), e.message); } await sleep(2000 * (i + 1)); } return null; }
async function feed() { const r = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${CH}`, { headers: { 'User-Agent': UA } }); if (!r) return [];
  const t = await r.text(); return [...t.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => ({ id: tag(m[1], 'yt:videoId'), ti: tag(m[1], 'title'), t: Date.parse(tag(m[1], 'published')) || 0, de: tag(m[1], 'media:description') })); }
// 자막 주소: 안드로이드 앱 방식(player API) → 안 되면 영상 페이지에서
async function tracks(id) {
  for (const cl of [{ clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30 }, { clientName: 'IOS', clientVersion: '20.10.4', deviceModel: 'iPhone16,2' }]) {
    try { const r = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': cl.clientName === 'IOS' ? 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3 like Mac OS X)' : 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip' },
        body: JSON.stringify({ context: { client: { ...cl, hl: 'ko', gl: 'KR' } }, videoId: id }) });
      if (r.ok) { const j = await r.json(), L = j?.captions?.playerCaptionsTracklistRenderer?.captionTracks || []; if (L.length) return { L, live: !!j?.videoDetails?.isLiveContent, len: +j?.videoDetails?.lengthSeconds || 0 }; } } catch (e) { console.error('player', cl.clientName, e.message); } }
  try { const r = await fetch(`https://www.youtube.com/watch?v=${id}&hl=ko`, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko', Cookie: 'CONSENT=YES+1' } }); const h = await r.text();
    const m = h.match(/"captionTracks":(\[.*?\])/); if (m) return { L: JSON.parse(m[1]), live: /"isLiveContent":true/.test(h), len: +(h.match(/"lengthSeconds":"(\d+)"/) || [])[1] || 0 }; } catch (e) { console.error('watch', e.message); }
  return null; }
async function caption(id) { const tr = await tracks(id); if (!tr) return null;
  const t = tr.L.find(x => x.languageCode === 'ko' && x.kind !== 'asr') || tr.L.find(x => x.languageCode === 'ko') || tr.L[0];
  const r = await get(t.baseUrl.replace(/&fmt=[^&]*/, '') + '&fmt=json3', { headers: { 'User-Agent': UA } }, 2); if (!r) return null;
  let j; try { j = JSON.parse(await r.text()); } catch { return null; }
  const ev = (j.events || []).filter(e => e.segs).map(e => ({ s: Math.round((e.tStartMs || 0) / 1000), x: e.segs.map(g => g.utf8 || '').join('').replace(/\s+/g, ' ').trim() })).filter(e => e.x);
  return { ev, live: tr.live, len: tr.len }; }
// 자막을 15초 남짓 덩어리로 묶고 점수: 코인 이름 + 기술 용어 + 숫자 + 방향 낱말
function points(ev) { const W = []; let cur = null;
  for (const e of ev) { if (!cur || e.s - cur.s > 15 || cur.x.length > 110) { cur && W.push(cur); cur = { s: e.s, x: e.x }; } else cur.x += ' ' + e.x; } cur && W.push(cur);
  const st = {}; const out = [];
  for (const w of W) { const c = Object.keys(COIN).filter(k => COIN[k].some(n => w.x.includes(n)));
    const u = UP.filter(n => w.x.includes(n)).length, d = DN.filter(n => w.x.includes(n)).length, te = TECH.filter(n => w.x.includes(n)).length, nu = NUM.test(w.x) ? 1 : 0;
    for (const k of c) { st[k] = st[k] || [0, 0]; st[k][0] += u; st[k][1] += d; }
    const sc = c.length * 2 + te + nu * 1.5 + (u || d ? 1 : 0); if (c.length && sc >= 4.5) out.push({ s: w.s, x: w.x.slice(0, 90), c, d: u > d ? 1 : d > u ? -1 : 0, sc }); }
  // 영상 하나에 핵심 12곳까지 (점수 높은 순으로 고른 뒤 시간 순)
  const top = out.sort((a, b) => b.sc - a.sc).slice(0, 12).sort((a, b) => a.s - b.s).map(({ sc, ...r }) => r);
  return { top, st }; }
const vids = (await feed()).slice(0, N); if (!vids.length) { console.error('채널 영상 목록을 못 받음'); process.exit(1); }
const out = [];
for (const v of vids) { let cap = null; try { cap = await caption(v.id); } catch (e) { console.error('자막', v.id, e.message); }
  const p = cap ? points(cap.ev) : { top: [], st: {} };
  out.push({ id: v.id, ti: v.ti, t: v.t, de: v.de.split('\n').filter(l => l.trim() && !/http|bit\.ly|카페|공유방|혜택|구독|문의/.test(l)).slice(0, 3).join(' ').slice(0, 160), cap: !!cap, live: cap?.live || false, len: cap?.len || 0, pts: p.top, st: p.st });
  console.log(v.ti, cap ? `자막 ${cap.ev.length}줄 → 핵심 ${p.top.length}곳` : '자막 없음'); await sleep(1500); }
await syncRepo();
await saveEnc('youtube.enc.json', { ch: '불장단타왕', url: 'https://www.youtube.com/@DantaRang', vids: out }, kst(), true);
