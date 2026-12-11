// 코인 대시보드 - 주식 데이터 자동 갱신 (GitHub Actions에서 실행)
// 관심종목(저장소 비밀값 STOCK_LIST)의 네이버 일봉을 받아 암호화해서 stock.enc.json 으로 저장
// 대시보드(비밀번호로 열린 화면) 안에 있는 개인키로만 풀 수 있음
import fs from 'fs';
const { subtle } = globalThis.crypto;
const PUB = {"key_ops":["encrypt"],"ext":true,"alg":"RSA-OAEP-256","kty":"RSA","n":"5HQHnlE41P3VbeELByazaT1GeLYwifhqazjvrHXns-nGrdwIneUUzRFYKb5lxW86p3N2UQbwo6EK1dV0iMk78lUJrm3b0KT02esRDvxLWsYSYgzRNuW9SOX-tReyTTVzBPjpgMmyNvSj00V2E8oINVkyYmMkzyKMZZHlKcsSTO1Fgr2bUPlyviQhkD1E7r9S4eitng_nS-46PH3WgF6ZSUf6JizS5fwYuHUBvGqi2eah5SlPog8xBONQMseXXBBEcSNiPD318hiGfEl65mqu7guTwwD_LD-ODAL5v03fpLkG5GEZNiv8JtAGPf6SQyEbUtfA6eQmfzcYt0_ZMHAgKQ","e":"AQAB"};
const OUT = 'stock.enc.json';

const list = (process.env.STOCK_LIST || '').split(/\r?\n/).map(s => s.trim())
  .filter(s => s && !s.startsWith(';')).map(s => s.match(/^(\d{6})\s*(.*)$/)).filter(Boolean)
  .map(m => ({ code: m[1], name: m[2].trim() || m[1] }));
if (!list.length) { console.error('STOCK_LIST 비어 있음'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Referer': 'https://finance.naver.com/' } });
      const t = Buffer.from(await r.arrayBuffer()).toString('latin1'); if (r.ok && t.length > 200) return t; console.error('응답 이상', r.status, url);
    } catch (e) { console.error('받기 실패', url, e.message); }
    await sleep(2000);
  }
  return '';
}

const items = [];
for (const { code, name } of list) {
  const t = await get(`https://fchart.stock.naver.com/sise.nhn?symbol=${code}&timeframe=day&count=600&requestType=0`);
  const rows = [...t.matchAll(/data="([^"]+)"/g)].map(m => m[1]).join(';');
  if (rows) items.push({ code, name, candles: rows + ';', fn: '' }); else console.error('데이터 없음', code);
  await sleep(500);
}
if (!items.length) { console.error('모든 종목 받기 실패'); process.exit(1); }

const body = JSON.stringify(items);
const h = Buffer.from(await subtle.digest('SHA-256', new TextEncoder().encode(body))).toString('hex').slice(0, 16);
try { if (JSON.parse(fs.readFileSync(OUT, 'utf8')).h === h) { console.log('변경 없음'); process.exit(0); } } catch {}

const kst = new Date(Date.now() + 9 * 3600000).toISOString().replace('T', ' ').slice(0, 16);
const plain = new TextEncoder().encode(JSON.stringify({ t: kst, list: items }));
const aes = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, aes, plain);
const pub = await subtle.importKey('jwk', PUB, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
const k = await subtle.encrypt({ name: 'RSA-OAEP' }, pub, await subtle.exportKey('raw', aes));
const b = x => Buffer.from(x).toString('base64');
fs.writeFileSync(OUT, JSON.stringify({ h, k: b(k), iv: b(iv), ct: b(ct) }));
console.log('저장', kst, items.map(x => x.code).join(','));
