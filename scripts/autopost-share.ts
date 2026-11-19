// Run with Bun from the site repository to export the seven static link previews.
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { landingMessages } from '../src/app/autopost/landing-content';
import { marketLocales, marketLang, productDescriptor, productName } from '../src/app/autopost/market-locales';

const safe = (value: string) => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const asset = async (name: string,type: string) => 'data:image/'+type+';base64,'+(await readFile('public/autopost/'+name)).toString('base64');
const icon=await asset('icon.png','png'), cover=await asset('previews/kitchen-2.jpg','jpeg');
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage({viewport:{width:1200,height:630},deviceScaleFactor:1});
  await mkdir('public/autopost/share',{recursive:true});
  for(const locale of marketLocales){
    const labels=await landingMessages(locale), lang=marketLang(locale);
    const day=new Intl.DateTimeFormat(lang,{weekday:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,10,16)));
    await page.setContent(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>
      *{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden}
      body{font-family:-apple-system,"Helvetica Neue",Arial,sans-serif;background:#f2f3fc;color:#17223a;-webkit-font-smoothing:antialiased}
      main{height:100%;padding:50px 54px;display:grid;grid-template-columns:1.18fr .82fr;align-items:center;gap:34px}
      article{align-self:stretch;display:flex;min-width:0;flex-direction:column}.brand{display:flex;align-items:center;gap:15px;font-size:34px;font-weight:750;letter-spacing:-1.2px}
      .brand img{width:58px;height:58px;border-radius:16px}.descriptor{margin:3px 0 0;color:#54647e;font-size:18px;font-weight:550;letter-spacing:0}
      h1{margin:auto 0 24px;max-width:635px;font-size:64px;line-height:1.04;letter-spacing:-3px;text-wrap:balance;overflow-wrap:break-word}
      .site{font-size:22px;color:#3056c8;font-weight:650;margin:12px 0 16px}.card{margin:0;background:white;border:1px solid #d3dcec;border-radius:24px;overflow:hidden;box-shadow:0 8px 22px #29365412}
      .photo{height:298px;width:100%;object-fit:cover;display:block}.info{padding:23px 28px 25px}.when{display:flex;justify-content:space-between;gap:12px;color:#44516b;font-size:20px;text-transform:capitalize}
      .name{font-size:34px;line-height:1.08;letter-spacing:-1px;font-weight:700;margin:10px 0}.sample{font-size:19px;color:#586782}
    </style><main><article><div class="brand"><img src="${icon}" alt=""><div>${safe(productName(locale))}${locale === 'ru' ? '' : '<p class="descriptor">'+safe(productDescriptor[locale])+'</p>'}</div></div>
    <h1>${safe(labels.hero)}</h1><p class="site">tubeforge.co</p></article><figure class="card"><img class="photo" src="${cover}" alt="">
    <figcaption class="info"><div class="when"><span>${safe(day)}</span><span>09:30</span></div><p class="name">${safe(labels['preview.kitchen-2'])}</p><span class="sample">${safe(labels['preview.demo'])}</span></figcaption></figure></main></html>`);
    await page.locator('.photo').evaluate(async (img: HTMLImageElement) => img.decode());
    const fits=await page.evaluate(()=>Array.from(document.querySelectorAll('h1,.brand,.name,.card,.site')).every(el=>{
      const box=el.getBoundingClientRect();return box.left>=0&&box.right<=1200&&box.top>=0&&box.bottom<=630&&el.scrollWidth<=el.clientWidth+1;
    }));
    if(!fits)throw new Error('Overflow in '+locale);
    await page.screenshot({path:'public/autopost/share/'+locale+'.jpg',type:'jpeg',quality:90});
  }
} finally {await browser.close()}
