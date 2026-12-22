const styles = ['Extralight','Light','Regular','Medium','Semibold','Bold','Extrabold','Black'];
const weights = [100,150,240,360,510,680,850,1000];
const applyVariant=(el,weight,style)=>{
 el.style.setProperty('--font-weight', weight);
 el.style.setProperty('--font-style', style);
 el.style.fontWeight=weight;
 el.style.fontStyle=style;
 el.style.fontVariationSettings='"wght" '+weight;
};
function keyClick(el, callback){
 el.tabIndex=0;
 el.addEventListener('click',callback);
 el.addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' '){event.preventDefault();callback();}
 });
}
const specimen=document.querySelector('.product-styles__preview-text');
const list=[...document.querySelectorAll('.product-styles__list .product-styles__item')];
for(const item of list){
 item.setAttribute('role','option');
 item.setAttribute('aria-selected','false');
 const select=()=>{
  for(const other of list)other.setAttribute('aria-selected',String(other===item));
  applyVariant(specimen,item.dataset.fontWeight,item.dataset.fontStyle);
 };
 keyClick(item,select);
 item.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')select();});
}
if(list.length){list[0].parentElement.setAttribute('role','listbox');list.find(el=>el.dataset.fontWeight==='850'&&el.dataset.fontStyle==='normal')?.setAttribute('aria-selected','true');}
for(const sampler of document.querySelectorAll('.product-sampler.p-card')){
 const text=sampler.querySelector('.product-sampler__rendered-text');
 if(!text)continue;
 text.setAttribute('role','textbox');
 text.setAttribute('aria-label','Type specimen');
 text.setAttribute('aria-multiline','true');
 text.setAttribute('contenteditable','plaintext-only');
 const picker=sampler.querySelector('select');
 picker?.addEventListener('change',()=>{
  const [weight,style]=picker.value.split(',');
  applyVariant(text,weight,style);
 });
 for(const [name,apply] of Object.entries({
  textSize:value=>text.style.fontSize=value+'px',
  textLeading:value=>text.style.lineHeight=Math.max(.1,value/10),
  textSpacing:value=>text.style.letterSpacing=value/1000+'em'
 })){
  const inputs=[...sampler.querySelectorAll('[data-sampler-control="'+name+'"]')];
  const slider=inputs.find(input=>input.type==='range');
  if(!slider)continue;
  const initial=name==='textSize'?Math.round(parseFloat(getComputedStyle(text).fontSize)):name==='textLeading'?Math.round((parseFloat(text.style.lineHeight)||1)*10):0;
  for(const input of inputs){
   input.value=initial;
   input.setAttribute('aria-label',({textSize:'Size',textLeading:'Leading',textSpacing:'Spacing'})[name]);
   input.addEventListener(input.type==='range'?'input':'change',()=>{
    if(input.value.trim()===''||!Number.isFinite(Number(input.value))){input.value=slider.value;return;}
    const value=Math.min(Number(slider.max),Math.max(Number(slider.min),Number(input.value)));
    for(const other of inputs)other.value=value;
    apply(value);
   });
  }
 }
 const tags=['dlig','dlig','ss01','ss01','liga','smcp','case','onum'];
 const buttons=[...sampler.querySelectorAll('button.badge')].slice(0,tags.length);
 buttons.forEach((button,i)=>{
  button.setAttribute('aria-pressed',String(tags[i]==='liga'));
  button.addEventListener('click',()=>{
   const enabled=button.getAttribute('aria-pressed')!=='true';
   buttons.forEach((peer,j)=>{
    if(tags[j]!==tags[i])return;
    peer.setAttribute('aria-pressed',String(enabled));
    peer.classList.toggle('badge--white',enabled);peer.classList.toggle('badge--gray',!enabled);
   });
   text.style.fontFeatureSettings=[...new Map(buttons.map((b,j)=>[tags[j],Number(b.getAttribute('aria-pressed')==='true')]))].map(([tag,val])=>'"'+tag+'" '+val).join(', ');
  });
 });
}
const variable=document.querySelector('.product-variable-tester__container');
if(variable){
 const slider=variable.querySelector('input[type=range]'), text=variable.querySelector('.product-variable-tester__text'), button=variable.querySelector('button');
 const number=slider?.parentElement.querySelector('span');
 const show=value=>{slider.value=value;text.style.fontVariationSettings='"wght" '+value;if(number)number.textContent=value;};
 let frame=0, start=0;
 const animate=time=>{if(!start)start=time;show(Math.round(550-450*Math.cos((time-start)/640)));frame=requestAnimationFrame(animate);};
 const stop=()=>{cancelAnimationFrame(frame);frame=0;start=0;button?.setAttribute('aria-pressed','false');button?.setAttribute('aria-label','Play weight animation');if(button?.children.length===2){button.children[0].style.display='';button.children[1].style.display='none';}};
 if(slider && text){show(1000);stop();slider.addEventListener('input',()=>{stop();show(slider.value);});button?.addEventListener('click',()=>{if(frame){stop();return;}button.setAttribute('aria-pressed','true');button.setAttribute('aria-label','Pause weight animation');if(button.children.length===2){button.children[0].style.display='none';button.children[1].style.display='';}frame=requestAnimationFrame(animate);});}
}
const glyphs=document.querySelector('#glyphs');
if(glyphs){
 const figure=glyphs.querySelector('.product-glyphs__glyph-figure'), code=glyphs.querySelector('.product-glyphs__glyph-unicode'), picker=glyphs.querySelector('.product-glyphs__variantsSelect select');
 const display=document.createElement('div'), glyph=document.createElement('span');
 display.className='xfvn-glyph-render';display.append(glyph);figure.replaceChildren(display);glyph.textContent='A';
 if(picker){picker.value='Medium';picker.addEventListener('change',()=>{const value=picker.value;const index=styles.indexOf(value.replace(/ Italic$/,''));const slant=value.includes('Italic')?'italic':'normal';const weight=index<0?240:weights[index];applyVariant(glyph,weight,slant);glyphs.querySelectorAll('.product-glyphs__picker-list').forEach(el=>applyVariant(el,weight,slant));});}
 applyVariant(glyph,360,'normal');
 const items=[...glyphs.querySelectorAll('.product-glyphs__picker-item')];
 let active=items.find(item=>item.classList.contains('product-glyphs__picker-item--selected'));
 for(const item of items){
  const select=()=>{
   const character=item.textContent.trim();if(!character)return;
   active?.classList.remove('product-glyphs__picker-item--selected');active=item;
   item.classList.add('product-glyphs__picker-item--selected');
   glyph.textContent=character;
   code.textContent=[...character].map(ch=>'U+'+ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')).join(' ');
  };
  keyClick(item,select);item.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')select();});
 }
 const more=glyphs.querySelector('.product-glyphs__left-col button');
 const secondary=glyphs.querySelector('.product-glyphs__meta-group--secondary');
 if(more&&secondary){more.setAttribute('aria-expanded','false');more.addEventListener('click',()=>{const expanded=more.getAttribute('aria-expanded')!=='true';more.setAttribute('aria-expanded',String(expanded));secondary.hidden=!expanded;secondary.style.display=expanded?'':'none';more.textContent=expanded?'Show fewer glyphs':'See all glyphs';});}
}
const menus=[...document.querySelectorAll('.header__nav_burger')];
if(menus.length){
 const dialog=document.createElement('dialog');
 dialog.setAttribute('aria-label','Navigation');
 const close=document.createElement('button');close.type='button';close.textContent='Close';close.className='button button--secondary-outline';
 dialog.append(close,...[...document.querySelectorAll('.header__primary-nav a')].map(a=>{const row=document.createElement('p');row.append(a.cloneNode(true));return row;}));
 document.body.append(dialog);
 for(const menu of menus)menu.addEventListener('click',()=>{dialog.showModal();menu.setAttribute('aria-expanded','true');});
 close.addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>menus.forEach(menu=>menu.setAttribute('aria-expanded','false')));
}

for(const button of document.querySelectorAll('header button')) {
 const label=button.textContent.trim();
 if(label==='Try for Free')button.addEventListener('click',()=>location.href='https://pangrampangram.com/products/migra');
 if(label==='Buy Now')button.addEventListener('click',()=>document.querySelector('#buy')?.scrollIntoView({behavior:'smooth'}));
}
