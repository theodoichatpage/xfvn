const $ = id => document.getElementById(id);
const languages = {
 'Tiếng Việt': 'Đường về quê hương, qua những mùa hoa. Ấm áp ngày xuân ở Huế.',
 English: 'The quick brown fox jumps over the lazy dog.',
 Français: 'Ça coûte déjà très cher. Cœur, Noël, naïve, à bientôt.',
 Deutsch: 'Füße, Größe, Äpfel, Öl und süße Grüße.',
 Español: '¡Qué alegría! ¿Dónde está el pingüino? Mañana.',
 Português: 'Órgão, ação, maçã, útil, frequência, avô.',
 Polski: 'Pchnąć w tę łódź jeża lub ośm skrzyń fig.',
 Čeština: 'Příliš žluťoučký kůň úpěl ďábelské ódy.',
 Română: 'Înștiințare: Încă o șansă, fără îndoială.',
 Türkçe: 'Pijamalı hasta yağız şoföre çabucak güvendi. İyi günler.',
 Ελληνικά: 'Καλημέρα, πώς είστε;',
 Українська: 'Швидка руда лисиця стрибає через паркан.',
};
const featureTests = [
 ['liga','Ligature chuẩn','fi ff ffi fl ffl'],['dlig','Ligature tùy chọn','THE WWW fj ft tt'],
 ['salt','Chữ thay thế','J g y'],['ss01','Bộ chữ thay thế 01','A G J Q a g y'],
 ['smcp','Chữ hoa nhỏ','Xưởng Chữ'],['case','Dấu câu chữ hoa','{[(OH–@11:11!)]}'],
 ['onum','Số kiểu cổ','0123456789'],['tnum','Số đồng độ rộng','1111 8888 0246'],
 ['frac','Phân số','1/2 3/4 7/10'],['kern','Kerning','AVATAR Vì Kỳ Tù'],
];
const baseline = [...new Set([...Array.from({length:95},(_,i)=>String.fromCodePoint(32+i)),...Object.values(languages).join('')])].filter(ch=>ch.trim());
const defaults=[{name:'Regular',family:'Georgia',weight:400,italic:false},{name:'Italic',family:'Georgia',weight:400,italic:true},{name:'Bold',family:'Georgia',weight:700,italic:false},{name:'Bold Italic',family:'Georgia',weight:700,italic:true}];
let styles=defaults, selected=defaults[0], selectedGlyph='Đ', limit=120, epoch=0, fontGroup='';

function readFont(buffer) {
 const d=new DataView(buffer), u16=p=>d.getUint16(p), u32=p=>d.getUint32(p);
 const tag=p=>String.fromCharCode(...new Uint8Array(buffer,p,4));
 if (!['OTTO','true',String.fromCharCode(0,1,0,0)].includes(tag(0))) return null;
 const tables=new Map();
 for(let i=0;i<u16(4);i++){const p=12+i*16, start=u32(p+8), length=u32(p+12); if(start+length>buffer.byteLength)throw Error('Bảng font bị cắt.'); tables.set(tag(p),start);}
 const features=new Set();
 for(const label of ['GSUB','GPOS']){const h=tables.get(label);if(h==null)continue;const p=h+u16(h+6);for(let i=0;i<u16(p);i++)features.add(tag(p+2+i*6));}
 if(tables.has('kern'))features.add('kern');
 const axes=[], fvar=tables.get('fvar');
 if(fvar!=null){const start=fvar+u16(fvar+4), fixed=p=>d.getInt32(p)/65536;for(let i=0;i<u16(fvar+8);i++){const p=start+i*u16(fvar+10);axes.push({tag:tag(p),min:fixed(p+4),value:fixed(p+8),max:fixed(p+12)});}}
 const cmap=tables.get('cmap'), codes=new Set(), unicode=new Set();
 if(cmap!=null)for(let i=0;i<u16(cmap+2);i++){
  const entry=cmap+4+i*8, platform=u16(entry), enc=u16(entry+2);
  if(platform===0 || (platform===3 && (enc===1 || enc===10)))unicode.add(cmap+u32(entry+4));
 }
 for(const p of unicode){
  if(u16(p)===12)for(let i=0;i<u32(p+12);i++){
   const q=p+16+i*12,start=u32(q),end=Math.min(u32(q+4),0x10ffff), glyph=u32(q+8);
   for(let c=start;c<=end;c++)if(glyph || c>start)codes.add(c);
  }
  if(u16(p)===4){
   const n=u16(p+6)/2, end=p+14, start=end+n*2+2, delta=start+n*2, range=delta+n*2;
   for(let i=0;i<n;i++)for(let c=u16(start+i*2);c<=u16(end+i*2)&&c<65535;c++){
    const slot=range+i*2, jump=u16(slot), shift=d.getInt16(delta+i*2);
    const value=jump?u16(slot+jump+2*(c-u16(start+i*2))):c;
    if((!jump||value) && ((value+shift)&65535))codes.add(c);
   }
  }
 }
 const name=tables.get('name');const names=new Map();
 if(name!=null){const base=name+u16(name+4);for(let i=0;i<u16(name+2);i++){const p=name+6+i*12,id=u16(p+6);if(u16(p)!==3||![1,2,16,17].includes(id))continue;if(names.has(id)&&u16(p+4)!==0x409)continue;const bytes=new Uint8Array(buffer,base+u16(p+10),u16(p+8));names.set(id,new TextDecoder('utf-16be').decode(bytes));}}
 return {features,axes,codes,name:names.get(16)||names.get(1),style:names.get(17)||names.get(2)};
}
function element(tag,text,cls){const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node;}
function formatCode(ch){return 'U+'+ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0');}
function samples(){for(const node of document.querySelectorAll('.sample')){
 node.style.fontWeight=selected.weight;
 node.style.fontStyle=selected.italic?'italic':'normal';
}}
function updateSpecimen(){
 const s=$('specimen'),size=$('size').value,leading=$('leading').value,tracking=$('tracking').value;
 s.style.fontSize=size+'px';s.style.lineHeight=leading;s.style.letterSpacing=tracking+'em';s.style.textAlign=$('align').value;
 $('size-out').value=size+' px';$('leading-out').value=leading;$('tracking-out').value=tracking+' em';
}
function renderAxes(){
 const panel=$('axes');panel.replaceChildren();panel.hidden=!selected.meta?.axes.length;
 const spec=$('specimen');spec.style.fontVariationSettings='normal';
 if(panel.hidden)return;
 const values=new Map();
 for(const axis of selected.meta.axes){
  const label=element('label',axis.tag+' '), output=element('output',axis.value), input=element('input');
  input.type='range';input.min=axis.min;input.max=axis.max;input.step=(axis.max-axis.min)/1000||1;input.value=axis.value;
  values.set(axis.tag,input.value);
  input.addEventListener('input',()=>{values.set(axis.tag,input.value);output.value=Number(input.value).toFixed(1);spec.style.fontVariationSettings=[...values].map(([key,val])=>'"'+key+'" '+val).join(', ');});
  label.append(output,input);panel.append(label);
 }
}
function selectStyle(i){
 selected=styles[i];$('style').value=i;
 document.documentElement.style.setProperty('--face','"'+selected.family+'", Georgia, serif');
 $('font-name').textContent=fontGroup||'Chữ mẫu hệ thống';
 [...$('styles').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
 limit=120;renderAxes();renderGlyphs();renderFeatures();renderLanguage();samples();
}
function renderStyles(){const menu=$('style'), buttons=$('styles');menu.replaceChildren();buttons.replaceChildren();
 styles.forEach((style,index)=>{menu.add(new Option(style.name,index));const b=element('button',style.name);b.type='button';b.addEventListener('click',()=>selectStyle(index));buttons.append(b);});selectStyle(0);}
function renderGlyphs(){
 const grid=$('glyph-grid'),q=$('glyph-search').value.trim();
 let chars=selected.meta?[...selected.meta.codes].sort((a,b)=>a-b).map(c=>String.fromCodePoint(c)).filter(ch=>!/[\p{Cc}\p{Cf}\p{Z}]/u.test(ch)):baseline;
 if(q)chars=chars.filter(ch=>ch===q || formatCode(ch).startsWith(q.toUpperCase()));
 if(chars.length&&!chars.includes(selectedGlyph))selectedGlyph=chars[0];
 grid.replaceChildren();
 for(const ch of chars.slice(0,limit)){const b=element('button',ch,'sample');b.type='button';b.setAttribute('aria-label',ch+' '+formatCode(ch));b.setAttribute('aria-pressed',String(ch===selectedGlyph));
 b.addEventListener('click',()=>{selectedGlyph=ch;$('large-glyph').textContent=ch;$('glyph-code').textContent=formatCode(ch);for(const cell of grid.children)cell.setAttribute('aria-pressed',String(cell===b));});grid.append(b);}
 $('large-glyph').textContent=chars.length?selectedGlyph:'—';$('glyph-code').textContent=chars.length?formatCode(selectedGlyph):'';
 $('use-glyph').disabled=!chars.length;$('more').hidden=chars.length<=limit;$('glyph-count').textContent=chars.length?(selected.meta?'':'Bộ ký tự minh họa · ')+Math.min(limit,chars.length)+' / '+chars.length+' ký tự':'Không tìm thấy ký tự.';
 samples();
}
function renderFeatures(){
 const grid=$('feature-grid');grid.replaceChildren();
 const confirmed=selected.meta?.features;
 $('feature-status').textContent=confirmed?'Đọc từ bảng GSUB/GPOS và kern của kiểu đang chọn.':'Chế độ minh họa. Mở TTF hoặc OTF để xác minh tag.';
 for(const [tag,name,text] of featureTests){
  const card=element('article',null,'feature'),title=element('h3',name+' · '+tag),example=element('div',text,'sample'),button=element('button','Bật '+tag);
  button.type='button';button.disabled=!!confirmed&&!confirmed.has(tag);button.setAttribute('aria-pressed','false');
  example.style.fontFeatureSettings='"'+tag+'" 0';
  if(button.disabled)button.textContent='Không có '+tag;
  button.addEventListener('click',()=>{const active=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(active));button.textContent=(active?'Tắt ':'Bật ')+tag;example.style.fontFeatureSettings='"'+tag+'" '+Number(active);});
  card.append(title,example,button);grid.append(card);
 }
 if(confirmed){const extra=[...confirmed].filter(tag=>!featureTests.some(test=>test[0]===tag));if(extra.length)grid.append(element('p','Tag khác: '+extra.join(', '),'feature'));}
}
function renderLanguage(){
 const phrase=languages[$('language').value];$('language-sample').textContent=phrase;
 const missing=selected.meta?[...new Set([...phrase.normalize('NFC')])].filter(ch=>ch.trim()&&!selected.meta.codes.has(ch)):null;
 $('language-report').textContent=missing?(missing.length?'Ký tự mẫu thiếu trong cmap: '+missing.join(' '):'Đủ ký tự trong câu mẫu. Hỗ trợ ngôn ngữ cần kiểm bộ chữ đầy đủ.'):'Câu mẫu để thử hiển thị.';
}
$('upload').addEventListener('change',async event=>{
 const files=[...event.target.files], run=++epoch;if(!files.length)return;
 $('font-status').textContent='Đang đọc file…';
 const loaded=[],failed=[];
 for(const [index,file] of files.entries())try{
  const data=await file.arrayBuffer(),family='XFVNLocal'+run+'_'+index;
  let meta;try{meta=readFont(data);}catch{meta=null;}
  const face=new FontFace(family,data);await face.load();document.fonts.add(face);
  loaded.push({name:meta?.style||file.name,family,meta,weight:400,italic:false,face});
 }catch{failed.push(file.name);}
 if(run!==epoch){loaded.forEach(style=>document.fonts.delete(style.face));return;}
 if(loaded.length){styles.forEach(style=>{if(style.face)document.fonts.delete(style.face);});styles=loaded;fontGroup=styles[0].meta?.name||files[0].name;renderStyles();}
 $('font-status').textContent=(loaded.length?'Đã mở '+loaded.length+' kiểu trên máy. ':'')+(failed.length?'Không mở được: '+failed.join(', '):'');
});
$('style').addEventListener('change',event=>selectStyle(Number(event.target.value)));
for(const id of ['size','leading','tracking','align'])$(id).addEventListener('input',updateSpecimen);
$('glyph-search').addEventListener('input',()=>{limit=120;renderGlyphs();});
$('more').addEventListener('click',()=>{limit+=120;renderGlyphs();});
$('use-glyph').addEventListener('click',()=>{$('specimen').value+=' '+selectedGlyph;$('specimen').focus();});
$('language').replaceChildren(...Object.keys(languages).map(name=>new Option(name,name)));
$('language').addEventListener('change',renderLanguage);
$('invert').addEventListener('click',()=>{const toggled=$('specimen').classList.toggle('dark');$('invert').setAttribute('aria-pressed',String(toggled));});
$('reset').addEventListener('click',()=>{for(const [id,value] of Object.entries({size:92,leading:1.05,tracking:0,align:'start'}))$(id).value=value;$('specimen').value=$('specimen').defaultValue;$('specimen').classList.remove('dark');$('invert').setAttribute('aria-pressed','false');selectStyle(0);updateSpecimen();});
renderStyles();updateSpecimen();