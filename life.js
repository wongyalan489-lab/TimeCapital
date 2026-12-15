// Private links, topic settings and selected briefs live in the normal JSON backup.
// Feed responses never go into it. Each device caches only compact, sanitized cards.
const Life=(()=>{
'use strict';
const $=id=>document.getElementById(id), all=k=>S.settings?.[k]||[], item=(k,key)=>all(k).find(x=>x.id===key);
const text=(s,n)=>typeof s==='string'&&s.length<=n, name=(s,n)=>text(s,n)&&!!s.trim();
const uniq=xs=>Array.isArray(xs)&&new Set(xs).size===xs.length;
const fold=s=>s.normalize('NFKC').toLowerCase().trim();
const http=s=>{try{if(!name(s,2048)||/[\s\\\u0000-\u001f]/.test(s)||!/^https?:\/\//i.test(s))return '';const u=new URL(s);return !u.username&&!u.password&&u.href.length<=2048?u.href:''}catch{return ''}};
const storeURL=(p,s)=>{if(!http(s))return false;let u=new URL(s);return u.protocol==='https:'&&u.hostname===(p==='Steam'?'store.steampowered.com':'store.epicgames.com')};
function valid(s={}){
 if(s!==null&&s!==undefined&&(typeof s!=='object'||Array.isArray(s)))return false;
 const list=(k,f)=>s?.[k]===undefined||Array.isArray(s[k])&&uniq(s[k].map(x=>x?.id))&&s[k].every(x=>x&&safeId(x.id)&&f(x));
 return list('tcTags',x=>name(x.name,32))&&list('tcLinks',x=>name(x.name,100)&&!!http(x.url)&&text(x.note,280)&&uniq(x.tags)&&x.tags.every(safeId)&&typeof x.pin==='boolean')&&
 list('tcTopics',x=>name(x.name,40)&&name(x.query,100)&&typeof x.enabled==='boolean')&&
 list('tcBriefs',x=>['Steam','Epic'].includes(x.platform)&&storeURL(x.platform,x.url)&&name(x.title,140)&&text(x.summary,500)&&Number.isFinite(x.end)&&Number.isFinite(x.at)&&(!x.video||!!http(x.video))&&text(x.clip,60))&&
 list('tcDigest',x=>Number.isFinite(x.at)&&Array.isArray(x.cards)&&x.cards.length<=10&&x.cards.every(goodCard));
}
function commit(delta){
 let next={...S.settings,...delta};
 if(!valid(next)){toast('格式不正确，请检查名称和链接');return false}
 S.settings=next;save();return true;
}
const svg=(path)=>`<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7">${path}</svg>`;
const editIcon=svg('<path d="m4 16-1 5 5-1L21 7l-4-4Z M14 6l4 4"/>'), arrow=svg('<path d="M6 18 18 6M7 6h11v11"/>');
const open=(url,html,cls='')=>http(url)?`<a class="${cls}" href="${esc(http(url))}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${html}</a>`:'';
let filter='',query='',topic='',unread=false,modal=null,returnTo=null;
function close(){if(!modal)return;modal.remove();modal=null;returnTo?.focus();returnTo=null}
function form(title,html,submit,remove,button='保存'){
 close();returnTo=document.activeElement;modal=document.createElement('div');modal.className='life shade';
 modal.innerHTML=`<form role="dialog" aria-modal="true" aria-label="${esc(title)}" class="panel"><div class="row spread"><h2>${esc(title)}</h2><button type="button" data-close aria-label="关闭">×</button></div>${html}<div class="error" role="alert"></div><div class="row">${remove?'<button type="button" class="danger" data-delete>删除</button>':''}<span style="flex:1"></span><button type="button" data-close>取消</button><button class="primary">${button}</button></div></form>`;
 document.body.appendChild(modal);
 modal.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
 const del=modal.querySelector('[data-delete]');if(del)del.onclick=()=>{if(remove()){close();render()}};
 const f=modal.querySelector('form');
 f.onkeydown=e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Escape'){e.preventDefault();close()}if(e.key==='Tab'){let xs=f.querySelectorAll('button,input,textarea,select');if(e.shiftKey&&e.target===xs[0]){e.preventDefault();xs[xs.length-1].focus()}else if(!e.shiftKey&&e.target===xs[xs.length-1]){e.preventDefault();xs[0].focus()}}};
 f.onsubmit=e=>{e.preventDefault();try{let err=submit(new FormData(f));if(err){f.querySelector('.error').textContent=err;return}close();render()}catch(ex){f.querySelector('.error').textContent=ex.message}};
 f.querySelector('input:not([type=checkbox]),textarea')?.focus();
}
const input=(caption,key,value,max,hint='',required=false)=>`<label>${caption}<input name="${key}" value="${esc(value)}" placeholder="${esc(hint)}" maxlength="${max}" ${required?'required':''} autocomplete="off"></label>`;
const changed=(k,x)=>x&&!TCCloudMerge.eq(x,item(k,x.id));
const replace=(k,x)=>[x,...all(k).filter(y=>y.id!==x.id)];
const without=(k,key)=>all(k).filter(y=>y.id!==key);
const stale='另一端已更新，请关闭后重新编辑';
const chk=(key,on,label,value='1')=>`<label class="lc"><input type="checkbox" name="${key}" value="${value}" ${on?'checked':''}>${esc(label)}</label>`;
function editTag(key){
 const x=item('tcTags',key);
 form(x?'编辑标签':'新建标签',input('标签名','label',x?.name,32,'如 生活、游戏、工作',true),d=>{
  let label=d.get('label').trim();if(!label)return '请输入标签名';if(changed('tcTags',x))return stale;
  if(all('tcTags').some(t=>t.id!==key&&fold(t.name)===fold(label)))return '已有这个标签';
  let t={id:key||id(),name:label};commit({tcTags:replace('tcTags',t)});filter=t.id;query='';
 },x&&(()=>{if(changed('tcTags',x))return toast(stale);if(!confirm('删除这个标签？其中的网址全部保留。'))return false;
  filter='';return commit({tcTags:without('tcTags',key),tcLinks:all('tcLinks').map(y=>({...y,tags:y.tags.filter(k=>k!==key)}))})}));
}
function editLink(key){
 const x=item('tcLinks',key),tags=all('tcTags');
 form(x?'编辑网址':'添加网址',input('网址','url',x?.url,2048,'粘贴链接，或输入 example.com',true)+input('名称','label',x?.name,100,'留空使用网站域名')+input('备注','note',x?.note,280,'也可以用备注搜索')+
 (tags.length?'<div class="row">'+tags.map(t=>chk('tags',x?x.tags.includes(t.id):filter===t.id,t.name,t.id)).join('')+'</div>':'')+
 input('新标签','newtags','',120,'多个用逗号分隔')+chk('pin',x?.pin,'置顶'),d=>{
  if(changed('tcLinks',x))return stale;
  let raw=d.get('url').trim();let url=http(/^[a-z][\w+.-]*:/i.test(raw)&&!/^([^/:]+):\d+(\/|$)/.test(raw)?raw:'https://'+raw);
  if(!url)return '仅接受有效的 http 或 https 网址，不能包含登录凭据';
  let name=d.get('label').trim()||new URL(url).hostname.slice(0,100);
  if(all('tcLinks').some(y=>y.id!==key&&http(y.url)===url))return '此网址已经保存，可直接编辑它的标签';
  let tags=all('tcTags').slice(),ids=d.getAll('tags');if(ids.some(k=>!item('tcTags',k)))return stale;
  for(let part of d.get('newtags').split(/[,，、]/)){let label=part.trim();if(!label)continue;if(label.length>32)return '单个标签限 32 字';let t=tags.find(t=>fold(t.name)===fold(label));if(!t){t={id:id(),name:label};tags.push(t)}ids.push(t.id)}
  let link={id:key||id(),url,name,note:d.get('note').trim(),pin:d.has('pin'),tags:[...new Set(ids)],at:Date.now()};
  if(!commit({tcTags:tags,tcLinks:replace('tcLinks',link)}))return '请检查输入';
  if(!key){query='';if(!ids.includes(filter))filter=''}
 },x&&(()=>{if(changed('tcLinks',x))return toast(stale);return confirm('删除「'+x.name+'」？')&&commit({tcLinks:without('tcLinks',key)})}));
}
function chip(label,key,active,fn,count){
 return `<button class="chip ${key===active?'on':''}" aria-pressed="${key===active}" onclick="Life.${fn}('${key}')">${esc(label)}${count===undefined?'':` <small>${count}</small>`}</button>`
}
function results(){
 let terms=fold(query).split(/\s+/),tags=new Map(all('tcTags').map(t=>[t.id,t.name]));
 let list=all('tcLinks').filter(x=>(!filter||(filter==='~'?x.tags.every(k=>!tags.has(k)):x.tags.includes(filter)))&&terms.every(q=>fold([x.name,x.url,x.note,...x.tags.map(k=>tags.get(k))].join(' ')).includes(q))).sort((a,b)=>Number(b.pin)-Number(a.pin)||b.at-a.at);
 return list.length?'<div class="sites">'+list.map(x=>{
 let host=new URL(x.url).hostname.replace(/^www\./,'');
 return `<article class="site panel">${open(x.url,`<span class="monogram">${esc(Array.from(x.name)[0].toUpperCase())}</span><div class="siteText"><strong>${x.pin?'<span class="gold">★ </span>':''}${esc(x.name)}</strong><small>${esc(host)}</small></div>`,'siteMain')}<button aria-label="编辑网址" onclick="Life.editLink('${x.id}')">${editIcon}</button>${x.note?'<div class="siteNote">'+esc(x.note)+'</div>':''}<div class="row">${x.tags.filter(k=>tags.has(k)).map(k=>`<button class="tag" onclick="Life.tag('${k}')"># ${esc(tags.get(k))}</button>`).join('')}</div></article>`;
 }).join('')+'</div>':`<section class="panel empty"><h2>${query?'没有匹配的网址':'把常用网站放在这里'}</h2><p class="muted">${query?'试试更短的关键词，或清除筛选。':'添加网址时可以一起建标签，同一网址可以放进多个标签。'}</p>${query?'<button onclick="Life.tag(\'\')">清除筛选</button>':'<button class="primary" onclick="Life.editLink()">添加网址</button>'}</section>`;
}
function links(){
 let tags=all('tcTags'),xs=all('tcLinks');if(filter!=='~'&&!item('tcTags',filter))filter='';
 let un=xs.filter(x=>!x.tags.some(k=>item('tcTags',k))).length;
 return `<section class="life"><div class="row spread lifetop"><h2>网址导航</h2><div class="row"><button onclick="Life.editTag()">＋ 标签</button><button class="primary" onclick="Life.editLink()">＋ 添加网址</button></div></div>
 <input type="search" value="${esc(query)}" placeholder="搜索网站、标签、网址或备注" id="linkSearch" aria-label="搜索网址" oninput="Life.search(this.value)" onkeydown="if(event.key==='Enter'&&!event.isComposing&&event.keyCode!==229)document.querySelector('.siteMain')?.click()">
 <div class="row filters">${chip('全部','',filter,'tag',xs.length)}${tags.map(t=>chip(t.name,t.id,filter,'tag',xs.filter(x=>x.tags.includes(t.id)).length)).join('')}${un?chip('未分类','~',filter,'tag',un):''}${item('tcTags',filter)?'<button class="tag" onclick="Life.editTag(\''+filter+'\')">编辑标签</button>':''}</div>
 <div id="siteGrid">${results()}</div></section>`
}
function tag(k){filter=k;query='';render()}
function search(q){query=q;$('siteGrid').innerHTML=results()}

// Only public, fixed endpoints. A topic sends its search words, never an app snapshot.
const feeds={
 epic:{label:'Epic 限免',url:'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=zh-CN&country=CN&allowCountries=CN',home:'https://store.epicgames.com/zh-CN/free-games'},
 free:{label:'Steam 赠送',url:'https://www.gamerpower.com/api/giveaways?platform=steam&type=game',home:'https://www.gamerpower.com/giveaways/steam'},
 sale:{label:'Steam 特惠',url:'https://store.steampowered.com/api/featuredcategories/?cc=cn&l=schinese',home:'https://store.steampowered.com/search/?specials=1&l=schinese'}
};
const hour=3600000,localKey='tc.life.3',pending=new Map();
let cache={},seen={},prefs={},running=false,lastTry=0,errors=[],cacheFailed=false;
function getCache(){
 try{
  let x=JSON.parse(localStorage.getItem(localKey)||'{}');
  cache=Object.fromEntries(Object.entries(x.cache||{}).filter(([key,v])=>safeId(key)&&v&&v.id===key&&Number.isFinite(v.at)&&Array.isArray(v.cards)&&v.cards.every(goodCard)));
  seen=Object.fromEntries(Object.entries(x.seen||{}).filter(([key,at])=>Number.isFinite(at)));
  prefs={auto:x.prefs?.auto!==false}
 }catch{cache={};seen={};prefs={};cacheFailed=true}
}
function putCache(){
 seen=Object.fromEntries(Object.entries(seen).sort((a,b)=>b[1]-a[1]).slice(0,350));
 try{
  let used=0,compact={};
  for(let row of Object.values(cache).sort((a,b)=>b.at-a.at)){
   let size=JSON.stringify(row).length;
   if(used+size>56000)continue;
   compact[row.id]=row;used+=size
  }
  localStorage.setItem(localKey,JSON.stringify({cache:compact,seen,prefs}));cacheFailed=false
 }catch{cacheFailed=true}

}
function sources(){
 return [...Object.entries(feeds).map(([id,x])=>({id,...x})),...all('tcTopics').filter(t=>t.enabled).map(t=>{
 let home='https://www.bing.com/news/search?q='+encodeURIComponent(t.query)+'&mkt=zh-CN';
 return {id:t.id,label:t.name,home,url:home+'&format=rss',query:t.query}
 })]
}
function goodCard(x){return x&&name(x.title,170)&&text(x.summary,500)&&!!http(x.url)&&Number.isFinite(x.end)&&Number.isFinite(x.at)}
function parseFeed(src,body,now=Date.now()){
 const key=src.id,out=[];
 const add=(title,summary,url,end=0,at=now)=>{
  let card={title:String(title||'').trim().slice(0,170),summary,url:http(url),end,at};
  if(goodCard(card)&&(!end||end>now)&&!out.some(y=>y.url===card.url&&y.title===card.title))out.push(card)
 };
 if(key==='epic'){
  const list=JSON.parse(body)?.data?.Catalog?.searchStore?.elements;if(!Array.isArray(list))throw Error('响应异常');
  for(let g of list){
   if(g.offerType!=='BASE_GAME'||g.price?.totalPrice?.discountPrice!==0||!(g.price?.totalPrice?.originalPrice>0))continue;
   for(let group of g.promotions?.promotionalOffers||[])for(let offer of group.promotionalOffers||[]){
    let start=Date.parse(offer.startDate),end=Date.parse(offer.endDate);
    if(offer.discountSetting?.discountPercentage!==0||!(start<=now&&now<end))continue;
    let slug=g.offerMappings?.[0]?.pageSlug||g.catalogNs?.mappings?.[0]?.pageSlug||g.productSlug||'';
    add(g.title,'限时免费 · 领取前请核对账号地区',/^[a-z\d_-]+$/i.test(slug)?'https://store.epicgames.com/zh-CN/p/'+slug:src.home,end,start)
   }
  }
 }else if(key==='sale'){
  let list=JSON.parse(body)?.specials?.items;if(!Array.isArray(list))throw Error('响应异常');
  for(let g of list.sort((a,b)=>b.discount_percent-a.discount_percent)){
   if(g.type!==0||!Number.isSafeInteger(g.id)||!(g.discount_percent>=50&&g.discount_percent<=100))continue;
   let price=g.currency==='CNY'&&g.final_price>0?' · ¥'+(g.final_price/100).toFixed(2):'';
   add(g.name,'精选特惠 · 降价 '+g.discount_percent+'%'+price,'https://store.steampowered.com/app/'+g.id+'/',Number(g.discount_expiration||0)*1000)
  }
 }else if(key==='free'){
  let list=JSON.parse(body);if(list?.status===0||list?.status===201)return [];if(!Array.isArray(list))throw Error('响应异常');
  for(let g of list){
   if(g.status!=='Active'||g.type!=='Game'||!(/\bSteam\b/i.test(g.platforms))||/trial|weekend|demo|beta|\bDLC\b/i.test(g.title))continue;
   let u=http(g.gamerpower_url);if(!u||!['gamerpower.com','www.gamerpower.com'].includes(new URL(u).hostname))continue;
   add(String(g.title).replace(/\s*(\(Steam\))?\s*(Key )?Giveaway$/i,''),'赠送线索 · 可能限区或限量，请到来源核实',u)
  }
 }else{
  if(/<!DOCTYPE|<!ENTITY/i.test(body))throw Error('格式异常');
  const xml=new DOMParser().parseFromString(body,'application/xml');
  if(!xml.querySelector('rss channel')||xml.querySelector('parsererror'))throw Error('响应异常');
  for(let e of xml.querySelectorAll('item')){
   let v=k=>e.getElementsByTagName(k)[0]?.textContent?.trim()||'';
   let url=http(v('link'));if(!url)continue;
   let u=new URL(url);if(/(^|\.)bing\.com$/.test(u.hostname))url=http(u.searchParams.get('url'))||url;
   let at=Date.parse(v('pubDate'))||now;if(at<now-7*24*hour)continue;
   add(v('title'),new URL(url).hostname,url,0,at)
  }
 }
 return out.slice(0,src.query?4:8)
}
window.tcLifeReply=(key,code,body)=>{let entry=pending.get(key);if(entry){pending.delete(key);clearTimeout(entry.timer);if(code===200||code===201)entry.resolve(code===201?'[]':body);else entry.reject(Error('网络异常'))}};
async function request(src){
 if(isNative)return new Promise((resolve,reject)=>{
  let key=id(),timer=setTimeout(()=>{pending.delete(key);reject(Error('超时'))},16500);
  pending.set(key,{resolve,reject,timer});native('lifeFeed',{key,url:src.url})
 });
 const ctl=new AbortController(),tid=setTimeout(()=>ctl.abort(),12000);
 try{
  let r=await fetch(src.url,{credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal,cache:'no-store',redirect:'error'});
  if(r.status===201)return '[]';if(!r.ok||+r.headers.get('content-length')>3000000)throw Error('来源不可用');
  let body=await r.text();if(body.length>3000000)throw Error('过长');return body
 }finally{clearTimeout(tid)}
}
// Non-sensitive, fixed-size local read markers. The source URL itself may be long.
const sig=x=>{
 let a=2166136261,b=5381;
 for(let c of [x.url,x.title,x.end,x.summary].join('|')){let v=c.codePointAt(0);a=Math.imul(a^v,16777619);b=(Math.imul(b,33)^v)>>>0}
 return (a>>>0).toString(16)+'-'+b.toString(16)
};
function stamp(s){let a=cache[s.id],b=item('tcDigest',s.id);if(a?.query!==(s.query||''))a=null;if(b?.query!==(s.query||''))b=null;return (a?.at||0)>=(b?.at||0)?a:b}
function cards(){
 let now=Date.now(),rows=[];
 for(let x of all('tcBriefs'))if(!x.end||x.end>now)rows.push({...x,src:'brief',label:x.platform+' · 简报'});
 for(let s of sources()){
  let pack=stamp(s);if(!pack||!Array.isArray(pack.cards)||pack.at<now-48*hour)continue;
  for(let x of pack.cards)if(goodCard(x)&&(!x.end||x.end>now)&&!rows.some(r=>r.url===x.url&&r.title===x.title))rows.push({...x,src:s.id,label:s.label,checked:pack.at})
 }
 return rows.sort((a,b)=>(a.end||Infinity)-(b.end||Infinity)||b.at-a.at);
}
function badge(){
 let n=cards().filter(x=>!seen[sig(x)]).length,b=$('newsBadge');if(b){b.textContent=n||'';b.hidden=!n}
}
function redraw(){
 badge();if(tab==='时事资讯'&&!modal)render()
}
async function refresh(manual=false){
 if(!ready||running||(!manual&&prefs.auto===false))return;
 let now=Date.now();if(!manual&&(document.hidden||now-lastTry<30*60000))return;
 if(manual&&now-lastTry<15000)return toast('刚刚已检查，稍后可重试');
 let list=sources().filter(s=>manual||!stamp(s)||now-stamp(s).at>=4*hour);
 if(!list.length)return;
 let previous=new Set(cards().map(sig));running=true;lastTry=now;errors=[];redraw();
 // Serialize batches so many custom topics cannot cause an unbounded burst.
 try{
  let results=[];
  async function worker(){
   while(list.length){
    let src=list.shift();
    try{
     let body=await request(src),at=Date.now(),entries=parseFeed(src,body,at);
     if(!sources().some(s=>s.url===src.url&&s.id===src.id))continue;
     let old=stamp(src);
     for(let x of entries){let before=old?.cards?.find(y=>sig(y)===sig(x));if(before)x.at=before.at}
     let row={id:src.id,at,query:src.query||'',cards:entries};cache[src.id]=row;
     if(entries.length||old?.cards?.length)results.push(row)
    }catch{errors.push({name:src.label,id:src.id})}
   }
  }
  await Promise.all([worker(),worker(),worker()]);
  let active=new Set(sources().map(s=>s.id));
  cache=Object.fromEntries(Object.entries(cache).filter(([k])=>active.has(k)));
  putCache();
  // Only a bounded handoff to the phone, never store HTML, RSS, images or video in time records.
  if(isNative&&cloudMeta().enabled&&results.length&&!storageFault){
   let next=all('tcDigest').filter(x=>active.has(x.id));
   for(let row of results){
    let old=item('tcDigest',row.id);
    if(!sources().some(x=>x.id===row.id&&(x.query||'')===row.query)||old&&old.at>row.at)continue;
    if(old&&old.query===row.query&&TCCloudMerge.eq(old.cards,row.cards)&&now-old.at<12*hour)continue;
    next=[...next.filter(x=>x.id!==row.id),row];
   }
   next=next.sort((a,b)=>b.at-a.at);let size=0;
   next=next.filter(x=>{let bytes=new TextEncoder().encode(JSON.stringify(x)).length;if(size+bytes>24576)return false;size+=bytes;return true});
   if(!TCCloudMerge.eq(next,all('tcDigest')))commit({tcDigest:next});
  }
  let added=cards().filter(x=>!seen[sig(x)]&&!previous.has(sig(x)));
  if(added.length)toast('时事资讯 · '+added.length+' 条新内容，含「'+added[0].title+'」');
  else if(manual&&!errors.length)toast('已检查，没有新内容');
 }finally{running=false;redraw()}
}
function editTopic(key){
 const x=item('tcTopics',key);
 form(x?'编辑专题':'关注专题',input('专题名','label',x?.name,40,'如 北京周末',true)+input('关键词','words',x?.query,100,'如 北京 周末 展览（留空沿用专题名）')+chk('enabled',x?.enabled??true,'启用此专题')+'<small>更新时只将该专题的关键词发送至 Bing 资讯。请勿填写隐私信息。浏览器无法直连时，可点专题中的「查看来源」。</small>',d=>{
  if(changed('tcTopics',x))return stale;
  let label=d.get('label').trim(),words=d.get('words').trim()||label;
  if(!label)return '请输入专题名';
  if(all('tcTopics').some(t=>t.id!==key&&fold(t.name)===fold(label)))return '已有同名专题';
  let t={id:key||id(),name:label,query:words,enabled:d.has('enabled')};
  commit({tcTopics:replace('tcTopics',t),tcDigest:without('tcDigest',t.id)});topic=t.id;unread=false;lastTry=0;
  if(t.enabled)setTimeout(()=>refresh(),1)
 },x&&(()=>{if(changed('tcTopics',x))return toast(stale);if(!confirm('取消关注「'+x.name+'」？'))return false;
  delete cache[key];putCache();topic='';return commit({tcTopics:without('tcTopics',key),tcDigest:without('tcDigest',key)})
 }));
}
function briefs(){
 form('导入简报','<small>粘贴 ChatGPT 提醒末尾的 JSON 数组。仅接受 Steam 和 Epic 官方商店链接。保留最近 30 条简报，随备份和同步保存。</small><textarea required name="json" rows="8" maxlength="50000" aria-label="简报 JSON" placeholder="在这里粘贴 JSON 数组"></textarea>',d=>{
  let rows;try{rows=JSON.parse(d.get('json').trim().replace(/^`{3}(json)?/i,'').replace(/`{3}$/,''))}catch{return '请只复制完整的 JSON 数组，包括两侧方括号。'}
  if(!Array.isArray(rows)||!rows.length||rows.length>30)return '每次请导入 1–30 条';
  let next=all('tcBriefs').slice(),i=0;
  for(let x of rows){
   ++i;if(!x||!['Steam','Epic'].includes(x.platform)||!storeURL(x.platform,x.url)||!name(x.title,140)||!text(x.summary||'',500))return '第 '+i+' 条的平台、标题、简介或商店链接无效';
   let end=x.end?Date.parse(x.end):0;
   if(!Number.isFinite(end)||x.end&&(!/(Z|[+-]\d\d:\d\d)$/.test(x.end)||end<=Date.now()))return '第 '+i+' 条已过期或截止日期缺少时区';
   if(x.video&&(!http(x.video)||!/^https:\/\//i.test(x.video))||!text(x.clip||'',60))return '第 '+i+' 条视频链接或时间段无效';
   let old=next.find(y=>y.url===x.url&&y.title===x.title);
   let entry={id:old?.id||id(),title:x.title,platform:x.platform,summary:x.summary||'',url:x.url,end,video:x.video||'',clip:x.clip||'',at:Date.now()};
   next=[entry,...next.filter(y=>y.id!==entry.id)];
  }
  if(!commit({tcBriefs:next.slice(0,30)}))return '请检查简报格式';
  topic='brief';unread=false;
 },null,'导入')
}
function choose(k){topic=k;unread=false;render()}
function readAll(){
 for(let x of cards())if(!topic||x.src===topic)seen[sig(x)]=Date.now();
 putCache();redraw()
}
function auto(){
 prefs.auto=prefs.auto===false;putCache();redraw();
 if(prefs.auto){lastTry=0;refresh()}
}
function removeBrief(k){if(confirm('移除这条简报？')){commit({tcBriefs:without('tcBriefs',k)});redraw()}}
const date=n=>!Number.isFinite(new Date(n).getTime())?'未知':new Date(n).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
function card(x,i){
 let game=!!feeds[x.src]||x.src==='brief',word=encodeURIComponent(x.title+' 实机玩法 无解说'),video=http(x.video);
 return `<article class="panel story" data-story="${i}">
 <div class="row spread"><small>${seen[sig(x)]?'':'<i class="fresh"></i>'}${esc(x.label)}${x.checked?' · '+date(x.checked)+' 更新':''}</small>${x.end?'<span class="'+(x.end-Date.now()<24*hour?'gold':'muted')+'">'+date(x.end)+' 截止</span>':''}</div>
 <h3>${open(x.url,esc(x.title)+' '+arrow)}</h3>
 <div class="muted">${esc(x.summary)}${!game?' · '+date(x.at):''}</div>
 <div class="row actions">${open(x.url,x.src==='free'||!game?'查看来源':'前往商店','direct')}
 ${video?open(video,'实机原片 '+esc(x.clip)+' ↗','direct'):''}
 ${game?`<details><summary>搜实机玩法</summary><div class="row">${open('https://search.bilibili.com/all?keyword='+word,'B 站')}${open('https://www.xiaohongshu.com/search_result?keyword='+word,'小红书')}${open('https://www.douyin.com/search/'+word,'抖音')}</div></details>`:''}
 ${x.src==='brief'?'<button class="tag" onclick="Life.removeBrief(\''+x.id+'\')">移除</button>':''}
 </div></article>`
}
let displayed=[];
function news(){
 let list=sources(),allRows=cards(),custom=item('tcTopics',topic);
 if(!custom&&topic!=='brief'&&!list.some(s=>s.id===topic))topic='';
 let src=list.find(s=>s.id===topic),group=allRows.filter(x=>!topic||x.src===topic),n=group.filter(x=>!seen[sig(x)]).length;
 displayed=group.filter(x=>!unread||!seen[sig(x)]);
 let failed=errors.filter(x=>!topic||x.id===topic).map(x=>x.name);
 let last=Math.max(0,...list.filter(s=>!topic||topic===s.id).map(s=>stamp(s)?.at||0));
 return `<section class="life"><div class="row spread lifetop"><h2>时事资讯</h2><div class="row"><button onclick="Life.briefs()">导入简报</button><button onclick="Life.editTopic()">＋ 专题</button><button class="primary" ${running?'disabled':''} onclick="Life.refresh(true)">${running?'更新中…':'刷新'}</button></div></div>
 <div class="row filters">${chip('全部','',topic,'choose')}${chip('我的简报','brief',topic,'choose')}${Object.entries(feeds).map(([key,s])=>chip(s.label,key,topic,'choose')).join('')}${all('tcTopics').map(s=>chip(s.name+(s.enabled?'':' · 暂停'),s.id,topic,'choose')).join('')}${custom?'<button class="tag" onclick="Life.editTopic(\''+custom.id+'\')">编辑专题</button>':''}</div>
 <div class="panel sourcebar"><div class="row spread"><div class="row">${src?open(src.home,'查看来源 ↗'):topic==='brief'?'<b>ChatGPT 简报</b>':open(feeds.epic.home,'Epic 免费游戏 ↗')+open(feeds.sale.home,'Steam 特惠 ↗')+open('https://store.epicgames.com/zh-CN/browse?priceTier=tierDiscouted','Epic 特惠 ↗')}
 ${custom?'<small>'+esc(custom.query)+'</small>':''}</div>
 <button class="tag" onclick="Life.auto()">本机自动更新 · ${prefs.auto===false?'关':'开'}</button></div>
 <small>${topic==='brief'?'将提醒末尾的 JSON 复制到「导入简报」。视频有可核实的原链接时才显示。':(last?'最近更新 '+date(last):'尚未获取此处内容')+' · 北京时间 · 商店价格和领取条件以账号所在地区为准。'}</small>
 ${!running&&failed.length&&topic!=='brief'?'<div class="gold">未能直连 '+esc(failed.join('、'))+'。保留近期结果，可打开来源'+(isNative?'。':'或同步 Mac 的摘要。')+'</div>':''}
 ${cacheFailed?'<div class="gold">本机资讯缓存未写入，请检查存储空间。</div>':''}</div>
 <div class="row spread lifetop"><div class="row"><button class="chip ${unread?'on':''}" aria-pressed="${unread}" onclick="Life.toggle()">只看未读 · ${n}</button><small>${displayed.length} 条</small></div><button class="tag" onclick="Life.readAll()">本栏全部已读</button></div>
 <div class="stories">${displayed.map(card).join('')}</div>
 ${displayed.length?'':`<div class="panel empty"><h2>${running?'正在检查公开来源…':unread?'本栏没有未读内容':topic==='brief'?'还没有有效简报':custom&&!custom.enabled?'该专题已暂停':'暂无可显示的资讯'}</h2><small>${topic==='brief'?'已过期的活动自动隐藏。':'可直接打开上方来源，或稍后刷新。'}</small></div>`}
 <small>自动更新在打开时仓期间执行，间隔约 4 小时。Steam 赠送线索来自 ${open('https://www.gamerpower.com/','GamerPower.com')}，实机搜索结果未经筛选。</small></section>`
}
document.addEventListener('click',e=>{
 let a=e.target.closest?.('.life a');if(!a)return;
 let url=http(a.getAttribute('href'));if(!url){e.preventDefault();return}
 let row=a.closest('[data-story]'),x=row&&displayed[+row.dataset.story];
 if(isNative){e.preventDefault();native('lifeOpen',{url})}
 if(x){seen[sig(x)]=Date.now();putCache();setTimeout(redraw,0)}
});
function boot(){
 getCache();badge();
 setTimeout(()=>refresh(),1000);
 setInterval(()=>{if(ready&&!document.hidden){refresh();if(tab==='时事资讯'&&!modal&&!document.querySelector('.life details[open]'))redraw();else badge()}},60000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 window.addEventListener('online',()=>{lastTry=0;refresh()})
}
function afterLogin(){
 if(isNative&&prefs.auto!==false&&all('tcDigest').length===0&&!running){lastTry=0;refresh(true)}
}
return {afterLogin,links,news,editTag,editLink,tag,search,editTopic,briefs,removeBrief,readAll,choose,auto,toggle:()=>{unread=!unread;render()},refresh,valid,badge,boot,close,parseFeed};
})();
