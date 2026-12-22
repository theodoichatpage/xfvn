const targets = [
 ['styles','Kiểu chữ','Styles'],['sampler','Thử chữ','Sampler'],
 ['variable','Độ đậm biến thiên','Variable'],['glyphs','Bảng ký tự','Glyphs Set'],
 ['features','Tính năng OpenType','Features'],['infos','Thông tin font','Infos'],
 ['downloads','Tải font Migra','Downloads'],['inuse','Ứng dụng thực tế','Font in use'],
 ['pairings','Phối font','Pairings'],
].filter(([id])=>document.getElementById(id));
const search = document.createElement('dialog');
search.className='xfvn-dialog';
search.setAttribute('aria-labelledby','xfvn-search-title');
search.innerHTML='<form method="dialog"><button class="button button--secondary-outline" aria-label="Đóng">Đóng</button></form><h2 id="xfvn-search-title">Tìm trên XFVN</h2><label for="xfvn-search-query">Tên mục hoặc tính năng</label><input id="xfvn-search-query" type="search" autocomplete="off"><ul></ul>';
document.body.append(search);
const query=search.querySelector('input'),results=search.querySelector('ul');
const normalize=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d');
function showResults(){
 const phrase=normalize(query.value.trim());
 results.replaceChildren();
 for(const [id,title,english] of targets){
  if(phrase&&!normalize(title+' '+english).includes(phrase))continue;
  const li=document.createElement('li'),link=document.createElement('a');
  link.href='#'+id;link.textContent=title;link.addEventListener('click',()=>search.close());li.append(link);results.append(li);
 }
 if(!results.children.length){const empty=document.createElement('li');empty.textContent='Không tìm thấy mục phù hợp.';results.append(empty);}
}
query.addEventListener('input',showResults);
for(const link of document.querySelectorAll('[data-site-search]'))link.addEventListener('click',event=>{event.preventDefault();query.value='';showResults();search.showModal();query.focus();});
for(const button of document.querySelectorAll('header button')){
 const label=button.textContent.trim();
 const target=label==='Thử chữ'?'sampler':label==='Tải font'?'downloads':null;
 if(target)button.addEventListener('click',()=>{location.hash=target;});
}
const cardViewer=document.createElement('dialog');cardViewer.className='xfvn-dialog xfvn-card-dialog';cardViewer.setAttribute('aria-labelledby','xfvn-card-title');
cardViewer.innerHTML='<form method="dialog"><button class="button button--secondary-outline">Đóng</button></form><h2 id="xfvn-card-title"></h2><div class="xfvn-card-body"></div>';
document.body.append(cardViewer);
for(const card of document.querySelectorAll('[data-xfvn-card]'))card.addEventListener('click',event=>{
 event.preventDefault();
 cardViewer.querySelector('h2').textContent=card.dataset.xfvnFamily||card.querySelector('h3,h4,h5')?.textContent.trim()||'Ứng dụng Migra';
 const body=cardViewer.querySelector('.xfvn-card-body');body.replaceChildren();
 if(card.dataset.xfvnFile){
  const name=card.querySelector('[data-font-family]')?.style.getPropertyValue('--rendered-font-family')||'migra';
  const specimen=document.createElement('div');specimen.className='xfvn-pairing-specimen';specimen.style.fontFamily=name;
  specimen.contentEditable='plaintext-only';specimen.setAttribute('aria-label','Văn bản thử phối font');specimen.textContent='Aa Bb Cc · 0123456789';
  body.append(specimen);
 }else{
  const photo=card.querySelector('img');
  if(photo){const expanded=photo.cloneNode(false);expanded.removeAttribute('width');expanded.removeAttribute('height');expanded.loading='eager';body.append(expanded);}
 }
 cardViewer.showModal();
});
