// 암호화 저장 도우미: 공개키로 암호화 → 대시보드 안의 개인키로만 풀림
import fs from 'fs';
import zlib from 'zlib';
const { subtle } = globalThis.crypto;
let PUB = {"key_ops":["encrypt"],"ext":true,"alg":"RSA-OAEP-256","kty":"RSA","n":"5HQHnlE41P3VbeELByazaT1GeLYwifhqazjvrHXns-nGrdwIneUUzRFYKb5lxW86p3N2UQbwo6EK1dV0iMk78lUJrm3b0KT02esRDvxLWsYSYgzRNuW9SOX-tReyTTVzBPjpgMmyNvSj00V2E8oINVkyYmMkzyKMZZHlKcsSTO1Fgr2bUPlyviQhkD1E7r9S4eitng_nS-46PH3WgF6ZSUf6JizS5fwYuHUBvGqi2eah5SlPog8xBONQMseXXBBEcSNiPD318hiGfEl65mqu7guTwwD_LD-ODAL5v03fpLkG5GEZNiv8JtAGPf6SQyEbUtfA6eQmfzcYt0_ZMHAgKQ","e":"AQAB"};
// 관리자가 열쇠를 바꾸면 pub.json 이 새 공개키로 바뀜 → 그걸 우선 사용 (kid 가 바뀌면 내용이 같아도 다시 암호화)
let KID = 'k0';
try { const j = JSON.parse(fs.readFileSync('pub.json', 'utf8')); if (j && j.jwk && j.jwk.n) { PUB = j.jwk; KID = j.kid || 'k1'; } } catch {}
export const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Referer': 'https://m.stock.naver.com/' };
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const kst = () => new Date(Date.now() + 9 * 3600000).toISOString().replace('T', ' ').slice(0, 16);
export async function getJson(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { headers: UA }); if (r.ok) return await r.json(); if (r.status === 404) return null; console.error('응답', r.status, url); }
    catch (e) { console.error('실패', url, e.message); }
    await sleep(1500 * (i + 1));
  }
  return null;
}
// data: 내용(시간 t 제외) → 바뀐 게 없으면 저장 안 함
export async function saveEnc(out, data, t, gzip = false) {
  const body = JSON.stringify(data);
  const h = Buffer.from(await subtle.digest('SHA-256', new TextEncoder().encode(KID + '\n' + body))).toString('hex').slice(0, 16);
  try { if (JSON.parse(fs.readFileSync(out, 'utf8')).h === h) { console.log(out, '변경 없음'); return false; } } catch {}
  let plain = Buffer.from(JSON.stringify({ t, ...data }));
  if (gzip) plain = zlib.gzipSync(plain, { level: 9 });
  const aes = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, aes, plain);
  const pub = await subtle.importKey('jwk', { kty: PUB.kty, n: PUB.n, e: PUB.e, alg: 'RSA-OAEP-256', ext: true }, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const k = await subtle.encrypt({ name: 'RSA-OAEP' }, pub, await subtle.exportKey('raw', aes));
  const b = x => Buffer.from(x).toString('base64');
  fs.writeFileSync(out, JSON.stringify({ h, z: gzip ? 1 : 0, k: b(k), iv: b(iv), ct: b(ct) }));
  console.log(out, '저장', t, Math.round(plain.length / 1024) + 'KB');
  return true;
}
// 코스피·코스닥 전 종목 (이름·현재가·등락률·시총)
export async function allStocks() {
  const out = {};
  for (const mk of ['KOSPI', 'KOSDAQ']) {
    for (let p = 1; p < 60; p++) {
      const j = await getJson(`https://m.stock.naver.com/api/stocks/marketValue/${mk}?page=${p}&pageSize=100`);
      const L = j && j.stocks || []; if (!L.length) break;
      for (const s of L) { if (s.stockEndType !== 'stock') continue;
        const n = v => +String(v || '').replace(/,/g, '') || 0;
        out[s.itemCode] = [s.stockName, mk === 'KOSPI' ? 'K' : 'Q', n(s.closePrice), +s.fluctuationsRatio || 0, n(s.marketValue)]; }
      await sleep(150);
    }
  }
  return out;
}
// 다른 작업이 먼저 올린 커밋이 있으면 받아 와서(push 충돌 방지) — 작업 파일이 끝나면 commit·push 함
export async function syncRepo() {
  try { (await import('child_process')).execSync('git -c user.name=bot -c user.email=bot@users.noreply.github.com pull --rebase --autostash -q', { stdio: 'inherit' }); } catch (e) { console.error('git pull 실패', e.message); }
}
