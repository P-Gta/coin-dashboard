// 코인 대시보드 - 코인별 뉴스 모으기 (30분마다, GitHub Actions)
// 구글 뉴스(한국어) 검색 + 업비트 공지 → 낱말로 호재/악재/중립 분류 → news.enc.json (암호화)
import { saveEnc, kst, sleep, syncRepo } from './enc-lib.mjs';
const COINS = {
  PENGU: ['펏지펭귄', '펏지 펭귄', 'PENGU', '퍼지펭귄'], BTC: ['비트코인'], ETH: ['이더리움'], XRP: ['리플', 'XRP'],
  SOL: ['솔라나'], DOGE: ['도지코인'], ALGO: ['알고랜드'], ADA: ['에이다', '카르다노'], _MKT: ['가상자산 시장', '코인 시황'] };
const GOOD = ['급등', '상승', '반등', '돌파', '신고가', '최고가', '상장', '승인', '파트너십', '제휴', '협력', '유입', '매집', '순매수', '호재', '강세', '랠리', '채택', '출시', '업그레이드', '에어드랍', '에어드롭', '소각', '바이백', 'ETF 승인', '현물 ETF', '기관 매수', '고래 매수', '회복', '사상 최고', '불장', '수혜', '훈풍', '확대', '지지'];
const BAD = ['급락', '하락', '폭락', '약세', '하회', '이탈', '붕괴', '해킹', '탈취', '유출', '상장폐지', '상폐', '유의 종목', '유의종목', '투자유의', '거래 중단', '거래중단', '소송', '기소', '제재', '규제', '조사', '압수', '매도', '순매도', '청산', '언락', '락업 해제', '물량', '악재', '경고', '우려', '공포', '손실', '파산', '사기', '중단', '지연', '하향', '부진', '충격', '덤핑'];
const clean = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim();
function judge(title) { let g = 0, b = 0; const hit = [];
  for (const w of GOOD) if (title.includes(w)) { g++; hit.push('+' + w); }
  for (const w of BAD) if (title.includes(w)) { b++; hit.push('-' + w); }
  return { s: g > b ? 1 : b > g ? -1 : 0, w: hit.slice(0, 4) }; }
async function gnews(q) {
  const u = `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:3d')}&hl=ko&gl=KR&ceid=KR:ko`;
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0' } }); if (r.ok) { const t = await r.text();
        return [...t.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => { const x = m[1], g = k => clean((x.match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`)) || [])[1] || '');
          let ti = g('title'); const src = g('source'); if (src && ti.endsWith(' - ' + src)) ti = ti.slice(0, -(src.length + 3));
          return { ti, u: g('link'), src, t: Date.parse(g('pubDate')) || 0 }; }); }
      console.error('구글 뉴스', r.status, q); } catch (e) { console.error('구글 뉴스 실패', q, e.message); }
    await sleep(2000 * (i + 1)); }
  return []; }
async function upbitNotices() {
  try { const r = await fetch('https://api-manager.upbit.com/api/v1/announcements?os=web&page=1&per_page=40&category=all', { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } });
    if (!r.ok) { console.error('업비트 공지', r.status); return []; } const j = await r.json(); const L = (j.data && (j.data.notices || j.data.list)) || [];
    return L.map(n => ({ ti: n.title, u: `https://upbit.com/service_center/notice?id=${n.id}`, src: '업비트 공지', t: Date.parse(n.listed_at || n.first_listed_at || n.created_at) || 0 })); }
  catch (e) { console.error('업비트 공지 실패', e.message); return []; } }
const now = Date.now(), news = {}, notices = await upbitNotices();
for (const [sym, names] of Object.entries(COINS)) {
  const q = names.map(n => n.includes(' ') ? `"${n}"` : n).join(' OR ');
  let items = await gnews(q);
  if (sym !== '_MKT') items = items.concat(notices.filter(n => n.ti.includes(sym) || names.some(nm => n.ti.includes(nm))));
  const seen = new Set(), out = [];
  for (const it of items.sort((a, b) => b.t - a.t)) { const key = it.ti.replace(/\s+/g, '').slice(0, 40);
    if (!it.ti || seen.has(key) || now - it.t > 4 * 86400000) continue; seen.add(key);
    const j = judge(it.ti); if (it.src === '업비트 공지' && /유의|종료|중단|상장폐지/.test(it.ti)) j.s = -1; else if (it.src === '업비트 공지' && /신규|상장|에어드랍|지원/.test(it.ti)) j.s = Math.max(j.s, 1);
    out.push({ ti: it.ti, u: it.u, src: it.src, t: it.t, s: j.s, w: j.w }); if (out.length >= 30) break; }
  news[sym] = out; console.log(sym, out.length, '건 (호재', out.filter(x => x.s > 0).length, '/ 악재', out.filter(x => x.s < 0).length, ')');
  await sleep(1500); }
if (!Object.values(news).some(a => a.length)) { console.error('뉴스를 하나도 못 받음'); process.exit(1); }
await syncRepo();
await saveEnc('news.enc.json', { news }, kst(), true);
