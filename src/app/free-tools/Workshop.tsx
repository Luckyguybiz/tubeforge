'use client';
import { useState,useEffect,useRef } from 'react';
import { ArrowUpRight,ImageIcon,Clapperboard,Type,ChartNoAxesCombined,FileText,Clock,ScanLine } from 'lucide-react';
import { useLocaleStore, type Locale } from '@/stores/useLocaleStore';
const options=['thumbnail','title','script','income','trioma'] as const;
const icons=[ImageIcon,Type,FileText,ChartNoAxesCombined,Clapperboard];
type Tool=typeof options[number];
const field="w-full rounded-lg border border-[#cacdcf] bg-white px-4 py-3 text-base text-[#202427] focus:outline-2 focus:outline-offset-2 focus:outline-[#2a5bff]";
const action="inline-flex items-center gap-2 rounded-lg bg-[#12151b] px-5 py-3 text-base font-semibold text-white hover:bg-[#2346c7]";
export function Workshop(){
 const {t,locale,setLocale}=useLocaleStore();
 const [tool,choose]=useState<Tool>('thumbnail');
 const [title,edit]=useState('');
 const [file,pick]=useState<File|null>(null);
 const [message,warn]=useState('');
 const [script,write]=useState('');
 const [speed,pace]=useState(130);
 const [views,count]=useState(100000);
 const [rpm,rate]=useState(2);
 const [dimensions,measure]=useState('');
 const canvas=useRef<HTMLCanvasElement>(null);
 const wordCount=script.trim().split(/\s+/).filter(Boolean).length;
 const length=Array.from(title).length;
 const seconds=Math.ceil(wordCount*60/speed);
 useEffect(()=>{
   const current=new URL(location.href);
   if(current.searchParams.get("lang")==="ru"){
     setLocale("ru");
     current.searchParams.delete("lang");
     history.replaceState(history.state,"",current.href);
   }
   function select(){const key=location.hash.slice(1);choose(options.find(item=>item===key)??'thumbnail')}
   select();window.addEventListener('hashchange',select);
   return ()=>window.removeEventListener('hashchange',select);
 },[setLocale]);
 useEffect(()=>{
   if(!file || !canvas.current)return;
   const dest=canvas.current;
   const img=new Image();
   const url=URL.createObjectURL(file);
   let active=true;
   img.onload=()=>{
    if(!active)return;
    const w=img.naturalWidth,h=img.naturalHeight,ratio=Math.min(w/640,h/360);
    dest.getContext("2d")?.drawImage(img,(w-640*ratio)/2,(h-360*ratio)/2,640*ratio,360*ratio,0,0,640,360);
    measure(w+" × "+h+" px");warn("");
   };
   img.onerror=()=>{if(active){warn('badImage');pick(null);measure("")}};
   img.src=url;
   return ()=>{active=false;URL.revokeObjectURL(url)};
 },[file,tool]);
 const w=(key:string)=>t('workshop.'+key);
 const n=(v:number)=>v.toLocaleString(locale,{maximumFractionDigits:2});
 return <main className="min-h-screen bg-[#f7f8fa] text-[#16191f] [color-scheme:light]">
  <header className="sticky top-0 z-30 border-b border-[#e1e4e9] bg-white">
   <nav className="mx-auto flex max-w-[1210px] flex-wrap items-center justify-between gap-3 px-5 py-3">
    <a className="text-xl font-bold tracking-tight" href="/">TubeForge</a>
    <div className="flex items-center gap-2 text-sm font-medium">
     <a href="https://academy.tubeforge.co/#signup" className="rounded-lg bg-[#f4c45f] px-3 py-2.5 text-center font-semibold text-[#171716]">{w("course")}</a>
     <a className="hidden sm:inline-flex" href="/autopost">Auto Post</a>
     <select aria-label={t('publishing.language')} className="min-h-10 rounded-md border border-[#dde1e6] px-2" value={locale} onChange={e=>setLocale(e.target.value as Locale)}>
      <option value="ru">RU</option><option value="en">EN</option><option value="es">ES</option><option value="kk">ҚАЗ</option>
     </select>
    </div>
   </nav>
  </header>
  <div className="mx-auto max-w-[1210px] px-5 pt-9 pb-16 md:pt-14">
   <h1 className="max-w-[22ch] text-4xl font-semibold tracking-[-.04em] text-balance md:text-6xl">{t('academy.tools')}</h1>
   <p className="mt-4 max-w-2xl text-lg text-[#555d6d]">{w("intro")}</p>
   <div className="mt-8 grid items-start gap-6 lg:grid-cols-[275px_minmax(0,1fr)] lg:gap-10">
    <nav aria-label={t('academy.tools')} className="flex flex-wrap gap-1 lg:grid">{options.map((key,i)=>{
     const Icon=icons[i];return <a key={key} href={"#"+key} aria-current={tool===key?'page':undefined} className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2.5 text-[15px] font-medium hover:bg-[#e6e9ef] aria-[current]:bg-[#14181e] aria-[current]:text-white lg:gap-4 lg:text-base"><Icon className="size-5 shrink-0" aria-hidden/>{w(key)}</a>})}</nav>
    <section className="min-w-0 rounded-2xl border border-[#dfe2e7] bg-white p-5 md:p-9">
     <h2 className="mb-5 text-2xl font-semibold tracking-tight md:text-3xl">{w(tool)}</h2>
     {tool==='thumbnail'&&<div className="grid gap-6 md:grid-cols-2">
       <div><p>{w('local')}</p>
       <label className="mt-5 block cursor-pointer rounded-lg border border-dashed border-[#acb4c3] px-4 py-5 font-semibold hover:bg-[#f5f7fc] focus-within:ring-2">
         <ScanLine className="mb-3 size-6" aria-hidden/>{w('file')}
         <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e=>{
           const item=e.target.files?.[0];if(!item)return;
           if(!['image/jpeg','image/webp','image/png'].includes(item.type)||item.size>12582912){warn('badImage');return}
           pick(item);warn('');
         }}/>
       </label>
       <small className="mt-2 block text-[#545d6a]">JPG, PNG, WebP · 12 MB</small>
       {message&&<p role="alert">{w(message)}</p>}
       <p aria-live="polite" className="mt-3">{dimensions}</p>
       </div>
       <div className="max-w-[360px]"><div className="relative aspect-video overflow-hidden rounded-xl bg-[#1a1f2c] text-white">
        <canvas aria-label={w("thumbnail")} ref={canvas} width="640" height="360" className="w-full"/>
        {!file&&<div className="absolute inset-0 grid place-items-center"><ImageIcon className="size-12" aria-hidden/></div>}
        <span className="absolute right-2 bottom-2 rounded bg-black/80 px-2 py-0.5 text-sm">8:24</span>
       </div><div className="mt-3 line-clamp-2 text-lg font-semibold [overflow-wrap:anywhere]">{title||w("placeholder")}</div>
       <input className={field+" mt-3"} aria-label={w('title')} value={title} onChange={e=>edit(e.target.value)} placeholder={w('title')}/></div>
     </div>}
     {tool==='title'&&<div className="space-y-5">
       <textarea className={field} aria-label={w('title')} rows={3} value={title} onChange={e=>edit(e.target.value)} placeholder={w("placeholder")}/>
       <div className="h-2 overflow-hidden rounded bg-[#eceef1]"><progress className="block h-2 w-full accent-[#204ef0]" max={100} value={Math.min(length,100)} aria-label={w("title")}/></div>
       <p aria-live="polite">{n(length)} / 100 · {length>100?w('long'):w('chars')}</p>
       <a className={action} href="#thumbnail">{w('together')}</a>
     </div>}
     {tool==='script'&&<div className="space-y-5">
       <textarea className={field} aria-label={w('script')} rows={6} value={script} onChange={e=>write(e.target.value)} placeholder={w('scriptText')}/>
       <label className="block">{w('speed')} · {speed}<input type="range" min="90" max="200" value={speed} onChange={e=>pace(+e.target.value)} className="mt-2 block w-full accent-[#204ef0]"/></label>
       <output className="flex items-center gap-3 text-3xl font-semibold tabular-nums"><Clock/>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</output>
       <p>{w("words")}: {n(wordCount)}</p>
       {script.trim()&&<a href={"data:text/plain;charset=utf-8,"+encodeURIComponent(script)} download="script.txt" className={action}>{w("save")}</a>}
     </div>}
     {tool==='income'&&<div className="grid gap-7">
       <p>{w('sample')}</p>
       <label>{w('views')} · {n(views)}<input type="range" min="0" max="1000000" step="1000" value={views} onChange={e=>count(+e.target.value)} className="mt-2 block w-full accent-[#204ef0]"/></label>
       <label>RPM · {n(rpm)} $<input type="range" min="0" max="15" step=".1" value={rpm} onChange={e=>rate(+e.target.value)} className="mt-2 block w-full accent-[#204ef0]"/></label>
       <output className="text-4xl font-bold tabular-nums">{n(views*rpm/1000)} $</output><p>{n(views)} ÷ 1 000 × {n(rpm)} $</p>
     </div>}
     {tool==='trioma'&&<div className="max-w-xl space-y-6"><p className="text-lg">{w("triomaText")}</p><a className={action} href="https://app.trioma.ai/invite/HXPfOe" rel="noopener noreferrer sponsored" target="_blank">{w("open")} Trioma <ArrowUpRight size={18}/></a><p className="text-sm text-[#515b68]">{w("ref")}</p></div>}
    </section>
   </div>
   <section className="mt-12 border-t border-[#d8dce2] pt-8">
    <h2 className="text-2xl font-semibold tracking-tight">{w('more')}</h2>
    <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
    {['character-counter','shorts-dimensions','thumbnail-checker'].map(id=><a key={id} href={"/free-tools/"+id} className="inline-flex items-center gap-2 py-1 font-medium hover:text-[#204ef0]">{w(id)}<ArrowUpRight size={17}/></a>)}
    </div>
    <a className="mt-5 inline-flex items-center gap-2 rounded-lg border border-[#bec5cd] px-4 py-3 font-semibold" href="https://academy.tubeforge.co/#niches">{w("examples")}<ArrowUpRight size={17}/></a>
    <p className="mt-5 text-[#596273]">{w('soon')}</p>
    <a className="mt-7 inline-flex items-center gap-2 rounded-lg bg-[#f4c45f] px-5 py-3 font-semibold" href="https://academy.tubeforge.co/#signup">{w('course')}<ArrowUpRight size={18}/></a>
   </section>
  </div>
 </main>
}
