import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

interface Candidate {
  sourcePath: string;
  width: number;
  height: number;
  fingerprint: string;
  status?: 'approve' | 'exclude';
  reason?: string;
  similarTo?: string;
  duplicateOf?: string;
}

// Horizontal difference hash. Similarity is advisory: even a recolor can be a separate artwork.
function differenceHash(pixels: Buffer): bigint {
  let bits = 0n;
  for (let i = 0; i < 72; i++) {
    if (i % 9 !== 8) bits = (bits << 1n) | BigInt(pixels[i]! > pixels[i + 1]!);
  }
  return bits;
}

function similar(a: bigint, b: bigint) {
  let bits = a ^ b;
  for (let i = 0; bits && i < 5; i++) bits &= bits - 1n;
  return !bits;
}

export async function writeArtworkReview(data: string, raw: string, reports: string, sharpModule?: string) {
  const manifest = path.join(data, 'artworks-review.json');
  if (!fs.existsSync(manifest)) return;
  const {review, decisions} = JSON.parse(fs.readFileSync(manifest, 'utf8')) as {
    review: Candidate[]; decisions: Record<string, unknown>;
  };
  const gallery = JSON.parse(fs.readFileSync(path.join(data, 'artworks.json'), 'utf8')).items as Candidate[];
  const requireRuntime = createRequire(__filename);
  const sharp = requireRuntime(sharpModule || requireRuntime.resolve('sharp', {paths: [path.resolve('apps/web')]}));
  const hashes = new Map<bigint, string>();
  const cards = [];
  const candidates = new Set(review.map(item => item.sourcePath));
  const root = path.resolve(raw, 'Hotta/Content') + path.sep;
  for (const item of [...gallery.filter(row => !candidates.has(row.sourcePath)), ...review]) {
    const file = path.resolve(raw, item.sourcePath + '.png');
    const candidate = candidates.has(item.sourcePath);
    if (!file.startsWith(root) || !fs.existsSync(file)) continue;
    if (!candidate && (!review.length || item.width < 1280 || item.height < 600)) continue;
    try {
      const thumb = await sharp(file).resize(384, 240, {fit: 'inside'}).webp({quality: 78}).toBuffer();
      const pixels = await sharp(thumb).flatten({background:'#202020'}).resize(9, 8, {fit: 'fill'}).greyscale().raw().toBuffer();
      const hash = differenceHash(pixels);
      if (candidate) {
        const match = [...hashes].find(([other]) => similar(hash, other))?.[1];
        cards.push({...item, match, preview: thumb.toString('base64')});
      }
      if (!hashes.has(hash)) hashes.set(hash, item.sourcePath);
    } catch (error) {
      console.warn('Artwork preview unavailable', item.sourcePath, error);
      if (candidate) cards.push({...item, preview: null});
    }
  }
  const payload = JSON.stringify({cards, decisions}).replace(/</g, '\\u003c');
  fs.writeFileSync(path.join(reports, 'artwork-review.html'), `<!doctype html>
<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Отбор фонов</title>
<style>
body{background:#0e1117;color:#eee;font:14px system-ui;margin:20px}
header{position:sticky;top:0;background:#0e1117;padding:12px 0;border-bottom:1px solid #394253}
button,select{font:inherit;background:#252e3c;color:white;border:1px solid #485769;border-radius:5px;padding:6px;cursor:pointer}
button{background:#155675;margin:0 10px}main{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(315px,100%),1fr));margin-top:15px}
article{padding:10px;background:#191e28;border-radius:8px;overflow-wrap:anywhere}
img{width:100%;aspect-ratio:16/9;object-fit:contain;background:#090c11}
small{color:#edbc68;display:block}p{margin:8px 0}code{color:#bed2e8}
</style>
<header><b>Фоны событий</b> <select id="filter" aria-label="Фильтр"><option value="pending">На проверку</option><option value="all">Все</option><option value="approve">Добавлены</option><option value="exclude">Исключены</option></select>
<button id="save">Сохранить решения</button><span id="count"></span>
<p>Поместите скачанный файл artwork-decisions.json в папку work экспортёра до следующего запуска обработки.</p></header>
<main></main><script>
const {cards, decisions} = ${payload};
const filter = document.querySelector('#filter'), main = document.querySelector('main');
function refresh(){
 let visible=0;
 for (const card of main.children) {
   card.hidden = filter.value !== 'all' && card.querySelector('select').value !== filter.value;
   if (!card.hidden) visible++;
 }
 document.querySelector('#count').textContent=visible+' / '+cards.length;
}
for(const item of cards){
 const card=document.createElement('article'), key=item.sourcePath.toLowerCase();
 const image=new Image(); image.loading='lazy'; image.alt='Превью недоступно';
 if(item.preview) image.src='data:image/webp;base64,'+item.preview;
 const name=document.createElement('code'); name.textContent=item.sourcePath.split('/UI/').pop();
 const line=document.createElement('p'); line.textContent=item.width+' × '+item.height+'  ';
 const choice=document.createElement('select'); choice.setAttribute('aria-label',name.textContent);
 choice.add(new Option('На проверку','pending')); choice.add(new Option('Добавить','approve')); choice.add(new Option('Исключить','exclude'));
 choice.value=item.status || 'pending';
 choice.onchange=()=>{
   if(choice.value==='pending') delete decisions[key];
   else decisions[key]={status:choice.value,fingerprint:item.fingerprint};
   refresh();
 };
 line.append(choice); card.append(image,line,name);
 const match=item.duplicateOf||item.similarTo||item.match;
    if(match){const note=document.createElement('small');note.textContent='Похож на '+match.split('/UI/').pop();card.append(note)}
    if(item.reason){const detail=document.createElement('small');detail.textContent=item.reason;card.append(detail)}
 main.append(card);
}
filter.onchange=refresh;refresh();
document.querySelector('#save').onclick=()=>{
 const link=document.createElement('a');link.download='artwork-decisions.json';
 link.href=URL.createObjectURL(new Blob([JSON.stringify(decisions,null,2)],{type:'application/json'}));
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
};
</script></html>`);
}
