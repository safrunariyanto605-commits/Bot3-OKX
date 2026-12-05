// run-bot3.js - Jalanin BOT 3 OKX 24 jam di VPS, tanpa HP / laptop
// Taruh di ~/bot3/run-bot3.js, jalanin pakai pm2
// Bot 3 tetap baca API dari nv.js di VPS ATAU dari localStorage yang di-inject dari ENV
// ENV: BOT3_API_KEY, BOT3_API_SECRET, BOT3_PASSPHRASE (opsional, kalau nv.js sudah keisi, tidak perlu ENV)

const puppeteer = require('puppeteer');

const URL = process.env.BOT3_URL || 'http://127.0.0.1:8002/';

async function main() {
  console.log('[BOT3] start headless', URL);
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage();
  page.on('console', msg => {
    const t = msg.text();
    if (t.includes('LIVE') || t.includes('OPEN') || t.includes('ERROR') || t.includes('WARN')) console.log('[PAGE]', t.slice(0, 300));
  });

  // Inject API dari ENV atau dari nv.js di VPS (kalau ENV kosong, baca nv.js)
  // nv.js di VPS isinya window.BOT_NV = { apiKey, apiSecret, passphrase }
  const fs = require('fs');
  let nvCreds = { apiKey: '', apiSecret: '', passphrase: '' };
  try {
    const nvTxt = fs.readFileSync(__dirname + '/nv.js', 'utf-8');
    const mK = nvTxt.match(/apiKey\s*:\s*['\"]([^'\"]+)['\"]/);
    const mS = nvTxt.match(/apiSecret\s*:\s*['\"]([^'\"]+)['\"]/);
    const mP = nvTxt.match(/passphrase\s*:\s*['\"]([^'\"]+)['\"]/);
    if (mK) nvCreds.apiKey = mK[1];
    if (mS) nvCreds.apiSecret = mS[1];
    if (mP) nvCreds.passphrase = mP[1];
    if (nvCreds.apiKey) console.log('[BOT3] creds ketemu di nv.js');
  } catch(e) { console.log('[BOT3] nv.js belum ada / belum keisi, pakai ENV'); }
  const apiKey = process.env.BOT3_API_KEY || nvCreds.apiKey || '';
  const apiSecret = process.env.BOT3_API_SECRET || nvCreds.apiSecret || '';
  const passphrase = process.env.BOT3_PASSPHRASE || nvCreds.passphrase || '';
  if (apiKey && apiSecret && passphrase) {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(()=>{});
    await page.evaluate((k,s,p) => {
      try { localStorage.setItem('BOT3_OKX_CREDS', JSON.stringify({ apiKey: k, apiSecret: s, passphrase: p })); } catch(e) {}
    }, apiKey, apiSecret, passphrase);
    console.log('[BOT3] creds dari ENV di-inject ke localStorage');
  }

  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
  console.log('[BOT3] dashboard kebuka');

  // Tunggu 5 detik biar otak ke-load
  await new Promise(r => setTimeout(r, 5000));

  // Auto START + LIVE ARMED ON kalau masih OFF
  for (let i = 0; i < 5; i++) {
    const st = await page.evaluate(() => {
      const status = document.getElementById('botStatus')?.textContent || '';
      const armed = document.getElementById('armedBadge')?.textContent || '';
      const cred = document.getElementById('credStatus')?.textContent || '';
      return { status, armed, cred };
    });
    console.log('[BOT3] cek', st);
    if (st.status.toUpperCase().includes('STOPPED')) {
      await page.click('#startStopBtn').catch(()=>{});
      console.log('[BOT3] klik START');
    }
    if (st.armed.toUpperCase().includes('OFF')) {
      await page.click('#swArmed').catch(()=>{});
      console.log('[BOT3] klik LIVE ARMED ON');
    }
    // Simpan setting kalau ada tombol Simpan yang muncul (unsaved)
    await new Promise(r => setTimeout(r, 3000));
    const st2 = await page.evaluate(() => {
      return {
        status: document.getElementById('botStatus')?.textContent || '',
        armed: document.getElementById('armedBadge')?.textContent || ''
      };
    });
    if (st2.status.toUpperCase().includes('RUNNING') && st2.armed.toUpperCase().includes('ON')) {
      console.log('[BOT3] RUNNING + ARMED ON, jalan 24 jam di VPS');
      break;
    }
  }

  // Set leverage ke 20x kalau masih bukan 20x (patokan Bot 3 = 1-20x, aktif 20x)
  try {
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('[data-lev]'));
      const b20 = btns.find(b => (b.dataset.lev || b.textContent.trim()) === '20' || b.textContent.trim() === '20x');
      if (b20) b20.click();
    });
    await new Promise(r => setTimeout(r, 1500));
    // Kalau tombol Simpan muncul bintang, klik Simpan
    await page.evaluate(() => {
      const b = document.getElementById('saveSetting');
      if (b && b.textContent.includes('*')) b.click();
    });
    console.log('[BOT3] leverage dicek, usahain 20x');
  } catch(e) { console.log('[BOT3] set leverage skip', e.message); }

  // Keep alive: log tiap 5 menit, reload kalau page error
  setInterval(async () => {
    try {
      const st = await page.evaluate(() => ({
        status: document.getElementById('botStatus')?.textContent || '',
        armed: document.getElementById('armedBadge')?.textContent || '',
        price: document.getElementById('priceEl')?.textContent || document.querySelector('[id*="price"]')?.textContent || ''
      }));
      console.log('[BOT3] alive', new Date().toISOString(), st);
      if (st.status.toUpperCase().includes('STOPPED')) {
        await page.click('#startStopBtn').catch(()=>{});
        console.log('[BOT3] auto START lagi');
      }
    } catch (e) {
      console.log('[BOT3] page error, reload', e.message);
      await page.reload({ waitUntil: 'networkidle0' }).catch(()=>{});
    }
  }, 5 * 60 * 1000);

  // Jangan exit, biar pm2 yang jagain
}

main().catch(e => {
  console.error('[BOT3] fatal', e);
  process.exit(1);
});
