// Tells Bing and other IndexNow engines about every sitemap URL. Run AFTER deploying: node scripts/indexnow.mjs
const SITE = 'https://globalmindsacademy.space';
const KEY = '5f5f3889c41c70e00f8d581944b29624';
const xml = await (await fetch(SITE + '/sitemap.xml')).text();
const urlList = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]).filter((u) => u.startsWith(SITE));
if (!urlList.length) throw new Error('No ' + SITE + ' URLs in the sitemap. Deploy the new build first.');
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: SITE + '/' + KEY + '.txt', urlList }),
});
console.log(urlList.length, 'URLs submitted. Response:', res.status);
