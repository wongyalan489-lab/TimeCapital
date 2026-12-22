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
 return (s?.tcNav===undefined||(uniq(s.tcNav)&&s.tcNav.every(t=>typeof t==='string')))&&
 list('tcSets',x=>name(x.name,48)&&text(x.icon,12)&&typeof x.work==='boolean'&&Number.isFinite(x.created)&&uniq(x.urls)&&x.urls.length&&x.urls.every(u=>!!http(u))&&x.urls.includes(x.active))&&
 list('tcTags',x=>name(x.name,32))&&list('tcLinks',x=>name(x.name,100)&&(!x.logo||!!http(x.logo))&&!!http(x.url)&&text(x.note,280)&&uniq(x.tags)&&x.tags.every(safeId)&&typeof x.pin==='boolean')&&
 list('tcTopics',x=>name(x.name,40)&&name(x.query,100)&&typeof x.enabled==='boolean')&&
 (s?.tcBriefDeletes===undefined||(Array.isArray(s.tcBriefDeletes)&&uniq(s.tcBriefDeletes.map(x=>x?.key))&&s.tcBriefDeletes.every(x=>x&&name(x.key,8192)&&Number.isSafeInteger(x.gen)&&x.gen>0)))&&
 list('tcBriefs',x=>(x.gen===undefined||Number.isSafeInteger(x.gen)&&x.gen>=0)&&(x.readAt===undefined||Number.isFinite(x.readAt))&&['Steam','Epic'].includes(x.platform)&&storeURL(x.platform,x.url)&&name(x.title,140)&&text(x.summary,500)&&Number.isFinite(x.end)&&Number.isFinite(x.at)&&(!x.video||!!http(x.video))&&text(x.clip,60))&&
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
let filter='',query='',topic='brief',unread=false,modal=null,returnTo=null;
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
 input('自选 Logo 地址','logo',x?.logo,2048,'可选，留空自动匹配，支持 HTTPS 图片')+input('新标签','newtags','',120,'多个用逗号分隔')+chk('pin',x?.pin,'置顶'),d=>{
  if(changed('tcLinks',x))return stale;
  let raw=d.get('url').trim();let url=http(/^[a-z][\w+.-]*:/i.test(raw)&&!/^([^/:]+):\d+(\/|$)/.test(raw)?raw:'https://'+raw);
  if(!url)return '仅接受有效的 http 或 https 网址，不能包含登录凭据';
  let name=d.get('label').trim()||new URL(url).hostname.slice(0,100);
  if(all('tcLinks').some(y=>y.id!==key&&http(y.url)===url))return '此网址已经保存，可直接编辑它的标签';
  let tags=all('tcTags').slice(),ids=d.getAll('tags');if(ids.some(k=>!item('tcTags',k)))return stale;
  for(let part of d.get('newtags').split(/[,，、]/)){let label=part.trim();if(!label)continue;if(label.length>32)return '单个标签限 32 字';let t=tags.find(t=>fold(t.name)===fold(label));if(!t){t={id:id(),name:label};tags.push(t)}ids.push(t.id)}
  let logo=(d.get('logo')||'').trim();if(logo&&(!http(logo)||!logo.startsWith('https://')))return '请使用 HTTPS 图片地址';
  remembered.delete(key);let link={id:key||id(),url,name,logo,note:d.get('note').trim(),pin:d.has('pin'),tags:[...new Set(ids)],at:Date.now()};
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
 return `<article class="site panel">${open(x.url,`${logo(x)}<div class="siteText"><strong>${x.pin?'<span class="gold">★ </span>':''}${esc(x.name)}</strong><small>${esc(host)}</small></div>`,'siteMain')}<button aria-label="编辑网址" onclick="Life.editLink('${x.id}')">${editIcon}</button>${x.note?'<div class="siteNote">'+esc(x.note)+'</div>':''}<div class="row">${x.tags.filter(k=>tags.has(k)).map(k=>`<button class="tag" onclick="Life.tag('${k}')"># ${esc(tags.get(k))}</button>`).join('')}</div></article>`;
 }).join('')+'</div>':`<section class="panel empty"><h2>${query?'没有匹配的网址':'把常用网站放在这里'}</h2><p class="muted">${query?'试试更短的关键词，或清除筛选。':'添加网址时可以一起建标签，同一网址可以放进多个标签。'}</p>${query?'<button onclick="Life.tag(\'\')">清除筛选</button>':'<button class="primary" onclick="Life.editLink()">添加网址</button>'}</section>`;
}
function links(){
 let tags=all('tcTags'),xs=all('tcLinks');if(filter!=='~'&&!item('tcTags',filter))filter='';
 let un=xs.filter(x=>!x.tags.some(k=>item('tcTags',k))).length;
 return `<section class="life"><div class="row spread lifetop"><h2>网址导航</h2><div class="row"><button onclick="Life.editTag()">＋ 标签</button><button class="primary" onclick="Life.editLink()">＋ 添加网址</button></div></div>
 ${collectionBar()}<input type="search" value="${esc(query)}" placeholder="搜索网站、标签、网址或备注" id="linkSearch" aria-label="搜索网址" oninput="Life.search(this.value)" onkeydown="if(event.key==='Enter'&&!event.isComposing&&event.keyCode!==229)document.querySelector('.siteMain')?.click()">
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
 return [...Object.entries(feeds).filter(([k])=>enabled(k)).map(([id,x])=>({id,...x})),...all('tcTopics').filter(t=>t.enabled).map(t=>{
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
 for(let c of [identity(x),x.src==='brief'?'brief':'feed',x.end,x.summary].join('|')){let v=c.codePointAt(0);a=Math.imul(a^v,16777619);b=(Math.imul(b,33)^v)>>>0}
 return (a>>>0).toString(16)+'-'+b.toString(16)
};
function stamp(s){let a=cache[s.id],b=item('tcDigest',s.id);if(a?.query!==(s.query||''))a=null;if(b?.query!==(s.query||''))b=null;return (a?.at||0)>=(b?.at||0)?a:b}
function cards(){return collect()}
function badge(){
 let n=cards().filter(x=>followed(x)&&!isRead(x)).length,b=$('newsBadge');if(b){b.textContent=n||'';b.hidden=!n}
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
     let body=await request(src),at=Date.now(),entries=parseFeed(src,body,at);if(src.id==='sale')await localize(entries);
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
  let added=cards().filter(x=>followed(x)&&!isRead(x)&&!previous.has(sig(x)));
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
 form('导入简报','<small>粘贴 ChatGPT 提醒末尾的 JSON 数组。仅接受 Steam 和 Epic 官方商店链接。保留最近 30 条。各端登录同一同步账号后，只需导入一次。已读和移除操作也会同步。</small><textarea required name="json" rows="8" maxlength="50000" aria-label="简报 JSON" placeholder="在这里粘贴 JSON 数组"></textarea>',d=>{
  let rows;try{rows=JSON.parse(d.get('json').trim().replace(/^`{3}(json)?/i,'').replace(/`{3}$/,''))}catch{return '请只复制完整的 JSON 数组，包括两侧方括号。'}
  if(!Array.isArray(rows)||!rows.length||rows.length>30)return '每次请导入 1–30 条';
  let compact={};TCCloudMerge.mergeBriefs({},S.settings||{},{},compact);
  let next=compact.tcBriefs,i=0;
  for(let x of rows){
   ++i;if(!x||!['Steam','Epic'].includes(x.platform)||!storeURL(x.platform,x.url)||!name(x.title,140)||!text(x.summary||'',500))return '第 '+i+' 条的平台、标题、简介或商店链接无效';
   let end=x.end?Date.parse(x.end):0;
   if(!Number.isFinite(end)||x.end&&(!/(Z|[+-]\d\d:\d\d)$/.test(x.end)||end<=Date.now()))return '第 '+i+' 条已过期或截止日期缺少时区';
   if(x.video&&(!http(x.video)||!/^https:\/\//i.test(x.video))||!text(x.clip||'',60))return '第 '+i+' 条视频链接或时间段无效';
   let old=next.find(y=>identity(y)===identity(x));
   let entry={id:old?.id||id(),title:old&&/[一-龥]/.test(old.title)&&!/[一-龥]/.test(x.title)?old.title:x.title,platform:x.platform,summary:x.summary||'',url:x.url,end,video:x.video||'',clip:x.clip||'',at:Date.now()};
   entry.gen=all('tcBriefDeletes').find(d=>d.key===identity(entry))?.gen||0;
   if(old&&entry.summary===old.summary&&entry.end===old.end){
    if(old.readAt)entry.readAt=old.readAt;
    if(!entry.video&&old.video){entry.video=old.video;entry.clip=old.clip}
   }
   next=[entry,...next.filter(y=>y.id!==entry.id)];
  }
  if(!commit({tcBriefs:next.slice(0,30)}))return '请检查简报格式';
  topic='brief';unread=false;
 },null,'导入')
}
function choose(k){topic=k;unread=false;render()}
function isRead(x){return x.src==='brief'?!!x.readAt:!!seen[sig(x)]}
function markRead(rows){
 const at=Date.now(),keys=new Set();
 for(const x of rows){if(x.src==='brief')keys.add(identity(x));else seen[sig(x)]=at}
 if(keys.size&&all('tcBriefs').some(x=>keys.has(identity(x))&&!x.readAt))
  commit({tcBriefs:all('tcBriefs').map(x=>keys.has(identity(x))&&!x.readAt?{...x,readAt:at}:x)});
}
function readAll(){
 markRead(cards().filter(x=>!topic||x.sources.includes(topic)));
 putCache();redraw()
}
function auto(){
 prefs.auto=prefs.auto===false;putCache();redraw();
 if(prefs.auto){lastTry=0;refresh()}
}
function removeBrief(k){
 const row=item('tcBriefs',k);if(!row||!confirm('移除这条简报？同步后其他设备也会移除。'))return;
 const key=identity(row),ds=all('tcBriefDeletes'),gen=(ds.find(d=>d.key===key)?.gen||0)+1;
 commit({tcBriefs:all('tcBriefs').filter(x=>identity(x)!==key),tcBriefDeletes:[...ds.filter(d=>d.key!==key),{key,gen}]});redraw()
}
const date=n=>!Number.isFinite(new Date(n).getTime())?'未知':new Date(n).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
function card(x,i){
 let game=!!feeds[x.src]||x.src==='brief',word=encodeURIComponent(x.title+' 实机玩法 无解说'),video=http(x.video);
 return `<article class="panel story" data-story="${i}">
 <div class="row spread"><small>${isRead(x)?'':'<i class="fresh"></i>'}${esc(x.label)}${x.checked?' · '+date(x.checked)+' 更新':''}</small>${x.end?'<span class="'+(x.end-Date.now()<24*hour?'gold':'muted')+'">'+date(x.end)+' 截止</span>':''}</div>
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
 if(topic&&!custom&&topic!=='brief'&&!list.some(s=>s.id===topic))topic='brief';
 let src=list.find(s=>s.id===topic),group=allRows.filter(x=>!topic||x.sources.includes(topic)),n=group.filter(x=>!isRead(x)).length;
 displayed=group.filter(x=>!unread||!isRead(x));
 let failed=errors.filter(x=>!topic||x.id===topic).map(x=>x.name);
 let last=Math.max(0,...list.filter(s=>!topic||topic===s.id).map(s=>stamp(s)?.at||0));
 return `<section class="life"><div class="row spread lifetop"><h2>时事资讯</h2><div class="row"><button onclick="Life.manageFeeds()">来源设置</button><button onclick="Life.briefs()">导入简报</button><button onclick="Life.editTopic()">＋ 专题</button><button class="primary" ${running?'disabled':''} onclick="Life.refresh(true)">${running?'更新中…':'刷新'}</button></div></div>
 <div class="row filters">${chip('全部','',topic,'choose')}${chip('我的简报','brief',topic,'choose')}${Object.entries(feeds).filter(([k])=>enabled(k)).map(([key,s])=>chip(s.label,key,topic,'choose')).join('')}${all('tcTopics').map(s=>chip(s.name+(s.enabled?'':' · 暂停'),s.id,topic,'choose')).join('')}${custom?'<button class="tag" onclick="Life.editTopic(\''+custom.id+'\')">编辑专题</button>':''}</div>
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
 if(x){markRead([x]);putCache();setTimeout(redraw,0)}
});
// Window collections are snapshots of URLs, so editing a bookmark cannot silently change a launch.
let draft=[],activeURL='',drag=null,blockClick=0;
function normalize(s){
 s=s.trim();return http(/^[a-z][\w+.-]*:/i.test(s)&&!/^([^/:]+):\d+(\/|$)/.test(s)?s:'https://'+s)
}
function worksets(){return all('tcSets').slice().sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id))}
function selected(){return worksets().filter(s=>s.work)}
function launchData(k){
 let sets=k?[item('tcSets',k)].filter(Boolean):selected();
 return sets.map(s=>({urls:s.urls.slice(),active:s.urls.indexOf(s.active)+1}))
}
let busyUntil=0;
function launch(k){
 let windows=launchData(k);
 if(!windows.length)return toast('请在集合编辑中勾选「加入开始工作」');
 if(!isNative){details(k);return}
 if(Date.now()<busyUntil)return toast('正在打开，请稍候');
 busyUntil=Date.now()+15000;native('tcWindows',{windows});
}
window.tcLaunchDone=msg=>{busyUntil=0;toast(msg)};
function titleFor(u){return all('tcLinks').find(x=>x.url===u)?.name||new URL(u).hostname}
function details(k){
 let groups=k?worksets().filter(s=>s.id===k):selected();
 form('集合网址',groups.map(s=>'<strong>'+esc(s.name)+'</strong>'+s.urls.map(u=>open(u,esc(titleFor(u))+' ↗ <small>'+esc(u)+'</small>')).join('')).join(''),()=>{},null,'完成')
}
function collectionBar(){
 let groups=worksets(),work=selected();
 return `<section class="panel workspace"><div class="row spread"><h3>网址集合</h3><div class="row"><button onclick="Life.group()">＋ 新建集合</button>${work.length?`<button class="primary" onclick="Life.launch()">${isNative?'开始工作':'查看工作集合'} · ${work.length} 个窗口</button>`:''}</div></div>
 ${groups.length?'<div class="setGrid">'+groups.map(s=>`<article><button class="setMain" onclick="Life.launch('${s.id}')" title="${isNative?'新建 Chrome 窗口':'逐个访问网址'}"><span>${esc(s.icon)}</span><div><b>${esc(s.name)}</b><small>${s.urls.length} 个标签页${s.work?' · 工作':''}</small></div></button>${isNative?`<button type="button" aria-label="查看网址" title="查看网址" onclick="Life.details('${s.id}')">☰</button>`:''}<button type="button" title="编辑集合"  aria-label="编辑集合" onclick="Life.group('${s.id}')">${editIcon}</button></article>`).join('')+'</div>':'<small>一个集合对应一个 Chrome 窗口。把多个集合加入「开始工作」，在 Mac 上一次打开。</small>'}</section>`
}
function group(key,copy=false){
 let x=item('tcSets',key);
 if(key&&!x)return toast(stale);
 draft=x?x.urls.slice():[];activeURL=x?.active||'';
 let options=all('tcLinks').map(l=>chk('pick',draft.includes(l.url),l.name+' · '+new URL(l.url).hostname,l.id)).join('');
 form(copy?'复制集合':x?'编辑集合':'新建集合',
 '<div class="row"><label>图标<input style="width:72px" maxlength="12" name="symbol" value="'+esc(x?.icon||'📂')+'"></label><div style="flex:1;min-width:120px">'+input('集合名称','label',copy?(x.name+' 副本').slice(0,48):x?.name,48,'如 日常投放',true)+'</div></div>'+
 chk('work',copy?false:x?.work??true,'加入「开始工作」')+
 (options?'<details><summary>勾选已存网址</summary><div class="picks">'+options+'</div></details>':'')+
 '<textarea name="batch" rows="3" placeholder="批量粘贴，每行一个网址"></textarea><button type="button" onclick="Life.appendBatch()">添加到列表</button><small>拖动六点排序，圆点选择默认显示页。集合独立保存网址副本。</small><div id="setRows"></div>'+
 (x&&!copy?'<button type="button" onclick="Life.group(\''+key+'\',true)">复制此集合</button>':''),d=>{
 if(!appendBatch())return '请检查网址';
 if(x&&!copy&&changed('tcSets',x))return stale;
 let label=d.get('label').trim();if(!label||!draft.length)return '请填写名称并添加至少一个网址';
 let set={id:copy||!x?id():key,created:copy||!x?Date.now():x.created,name:label,icon:d.get('symbol').trim()||'📂',work:d.has('work'),urls:draft.slice(),active:activeURL};
 if(!commit({tcSets:replace('tcSets',set)}))return '请检查集合内容'
 },x&&!copy&&(()=>{if(changed('tcSets',x))return toast(stale);return confirm('删除集合「'+x.name+'」？单独保存的网址会保留。')&&commit({tcSets:without('tcSets',key)})}));
 modal.querySelector('form').classList.add('wideSet');
 modal.querySelectorAll('input[name=pick]').forEach(b=>{let u=item('tcLinks',b.value).url;b.onchange=()=>{if(b.checked)draft=[...new Set([...draft,u])];else draft=draft.filter(v=>v!==u);paintRows()}});
 paintRows()
}
function appendBatch(){
 let box=modal.querySelector('textarea'),urls=box.value.split(/\r?\n/).filter(v=>v.trim()).map(normalize);
 if(urls.some(v=>!v)){modal.querySelector('.error').textContent='无效网址，请每行填一个 http 或 https 链接';return false}
 draft=[...new Set([...draft,...urls])];box.value='';modal.querySelector('.error').textContent='';paintRows();return true
}
function paintRows(){
 if(!draft.includes(activeURL))activeURL=draft[0]||'';
 modal.querySelectorAll('input[name=pick]').forEach(b=>b.checked=draft.includes(item('tcLinks',b.value)?.url));
 $('setRows').innerHTML=draft.map((u,i)=>`<div data-pos="${i}" class="setRow"><button type="button" data-grip aria-label="拖动排序" title="拖动或用方向键排序">⠿</button><input aria-label="默认页 ${i+1}" name="focus" type="radio" ${u===activeURL?'checked':''} onchange="Life.focusTab(${i})"><div><b>${esc(titleFor(u))}</b><small>${esc(u)}</small></div><button type="button" aria-label="移除标签页" onclick="Life.dropTab(${i})">×</button></div>`).join('')||'<small>还没有标签页</small>'
}
function navOrder(){return [...new Set([...(S.settings?.tcNav||[]).filter(t=>tabs.includes(t)),...tabs])]}
function reorder(a,i,j){let b=a.slice();b.splice(j,0,...b.splice(i,1));return b}
function applyMove(nav,i,j,before){
 if(!TCCloudMerge.eq(before,nav?navOrder():draft)){if(nav)render();return toast(stale)}
 if(i===j||j<0||j>=before.length)return;
 if(nav){commit({tcNav:reorder(before,i,j)});render()}else{draft=reorder(before,i,j);paintRows()}
}
function endDrag(cancel){
 let d=drag;if(!d)return;drag=null;clearTimeout(d.timer);
 if(!d.active)return;
 blockClick=Date.now()+350;d.el.classList.remove('sorting');d.ghost.remove();
 if(cancel||d.from===d.to){if(d.nav)render();else paintRows();return}
 applyMove(d.nav,d.from,d.to,d.before)
}
document.addEventListener('pointerdown',e=>{
 let handle=e.target.closest?.('#nav button,[data-grip]');if(!handle||e.button!==0||drag)return;
 let nav=!!handle.closest('#nav'),el=nav?handle:handle.parentElement,parent=el.parentElement;
 let from=Array.from(parent.children).indexOf(el);
 let d=drag={el,parent,nav,from,to:from,before:nav?navOrder():draft.slice(),x:e.clientX,y:e.clientY,p:e.pointerId};
 d.begin=()=>{if(drag!==d||!el.isConnected)return;
 let r=el.getBoundingClientRect();d.active=true;d.dx=d.x-r.left;d.dy=d.y-r.top;
 d.ghost=el.cloneNode(true);d.ghost.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));
 d.ghost.querySelectorAll('input').forEach(x=>x.removeAttribute('name'));
 d.ghost.style.cssText='position:fixed;pointer-events:none;z-index:99;opacity:.92;background:#215449;width:'+r.width+'px;left:'+r.left+'px;top:'+r.top+'px';
 document.body.appendChild(d.ghost);el.classList.add('sorting');
 try{parent.setPointerCapture(e.pointerId)}catch{}
 };
 if(e.pointerType==='touch')d.timer=setTimeout(d.begin,320)
});
document.addEventListener('pointermove',e=>{
 let d=drag;if(!d||e.pointerId!==d.p)return;
 if(!d.active){if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<6)return;if(d.timer)return endDrag(true);d.begin()}
 if(!d.active)return;
 e.preventDefault();d.ghost.style.left=(e.clientX-d.dx)+'px';d.ghost.style.top=(e.clientY-d.dy)+'px';
 if(!d.nav){let box=d.parent.closest('form'),r=box.getBoundingClientRect();if(e.clientY>r.bottom-48)box.scrollTop+=14;if(e.clientY<r.top+48)box.scrollTop-=14}
 let other=document.elementFromPoint(e.clientX,e.clientY)?.closest(d.nav?'#nav button':'.setRow');
 if(!other||other===d.el||other.parentElement!==d.parent)return;
 if(d.hit&&Math.hypot(e.clientX-d.hit.x,e.clientY-d.hit.y)<8)return;
 d.hit={x:e.clientX,y:e.clientY};
 let next=Array.from(d.parent.children).indexOf(other);
 d.parent.insertBefore(d.el,next>d.to?other.nextSibling:other);d.to=next;
},{passive:false});
document.addEventListener('pointerup',e=>{if(drag?.p===e.pointerId)endDrag(false)});
document.addEventListener('pointercancel',e=>{if(drag?.p===e.pointerId)endDrag(true)});
window.addEventListener('blur',()=>endDrag(true));
document.addEventListener('click',e=>{if(Date.now()<blockClick&&e.target.closest?.('#nav,#setRows')){e.preventDefault();e.stopImmediatePropagation()}},true);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&drag)return endDrag(true);
 let h=e.target.closest?.('[data-grip],#nav button');if(!h)return;
 let nav=!!h.closest('#nav');if(nav&&!e.altKey)return;
 let delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[e.key];if(!delta)return;
 e.preventDefault();let before=nav?navOrder():draft.slice(),i=Array.from(document.querySelectorAll(nav?'#nav button':'[data-grip]')).indexOf(h);
 applyMove(nav,i,i+delta,before);document.querySelectorAll(nav?'#nav button':'[data-grip]')[i+delta]?.focus()
});
// Calendar history derives entirely from existing doneAt fields.
let histOpen=false,histMode='day',histAnchor='';
function histRange(mode,anchor){
 let a=new Date((anchor||todoDate(new Date()))+'T00:00:00');
 if(mode==='week')a.setDate(a.getDate()-(a.getDay()+6)%7);
 if(mode==='month')a.setDate(1);
 let b=new Date(a);if(mode==='month')b.setMonth(b.getMonth()+1);else b.setDate(b.getDate()+(mode==='week'?7:1));
 return [+a,+b]
}
function historyPanel(items){
 let done=items.filter(t=>t.doneAt&&!t.deletedAt).sort((a,b)=>b.doneAt-a.doneAt);
 let today=todoDate(new Date()),count=done.filter(t=>todoDate(new Date(t.doneAt))===today).length;
 let start=`<details class="panel history" ${histOpen?'open':''} ontoggle="Life.historyOpen(this)"><summary>已完成记录　<small>今日 ${count} 项 · 累计 ${done.length} 项</small></summary>`;
 if(!histOpen)return start+'</details>';
 let [a,b]=histRange(histMode,histAnchor),rows=done.filter(t=>t.doneAt>=a&&t.doneAt<b),last='',body='';
 for(let x of rows){let d=new Date(x.doneAt),day=todoDate(d);
 if(day!==last){body+='<h3>'+day+'　周'+'日一二三四五六'[d.getDay()]+'</h3>';last=day}
 body+=`<div class="past"><small>${d.toTimeString().slice(0,5)}</small><div>${esc(x.text)}</div><button onclick="todoToggle('${x.id}',false)">撤销完成</button><button aria-label="删除记录" onclick="todoDelete('${x.id}')">删除</button></div>`
 }
 return start+`<div class="row">${['day','week','month'].map((k,i)=>chip(['日','周','月'][i],k,histMode,'historyMode')).join('')}<button onclick="Life.histShift(-1)">‹</button><input aria-label="查看日期" type="date" min="1000-01-01" max="9998-12-31" value="${histAnchor||today}" onchange="if(this.validity.valid)Life.histDate(this.value)"><button onclick="Life.histShift(1)">›</button><button onclick="Life.histDate('')">今天</button></div>
 <p class="muted">${todoDate(new Date(a))}${histMode==='day'?'':' 至 '+todoDate(new Date(b-1))}　完成 ${rows.length} 项</p>${body||'<small>这段时间没有完成记录</small>'}</details>`
}
function historyOpen(el){if(!el.isConnected||el.open===histOpen)return;histOpen=el.open;if(histOpen)render()}
function histShift(n){
 let d=new Date(histRange(histMode,histAnchor)[0]);
 if(histMode==='month')d.setMonth(d.getMonth()+n);else d.setDate(d.getDate()+(histMode==='week'?7:1)*n);
 if(d.getFullYear()<1000||d.getFullYear()>9998)return;
 histAnchor=todoDate(d);render()
}
// Domain-only lookup. Never send the saved path, query or fragment as an icon request.
const brands=[
 ['ads.google.com','https://ads.google.com/favicon.ico'],['facebook.com','https://www.meta.com/favicon.ico'],['meta.com','https://www.meta.com/favicon.ico'],
 ['applovin.com','https://www.applovin.com/favicon.ico'],['feishu.cn','https://www.feishu.cn/favicon.ico'],
 ['notion.so','https://www.notion.so/images/favicon.ico'],['notion.site','https://www.notion.so/images/favicon.ico'],
 ['chatgpt.com','https://chatgpt.com/favicon.ico'],['bilibili.com','https://www.bilibili.com/favicon.ico'],['youtube.com','https://www.youtube.com/favicon.ico'],
 ['github.com','https://github.githubassets.com/favicons/favicon.svg'],['steampowered.com','https://store.steampowered.com/favicon.ico'],
 ['epicgames.com','https://store.epicgames.com/favicon.ico']
];
const remembered=new Map();
function icons(x){
 let host=new URL(x.url).hostname,brand=brands.find(([k])=>host===k||host.endsWith('.'+k));
 let candidates=[x.logo,brand?.[1]];
 if(host.includes('.')&&!/^\d+\.\d+\.\d+\.\d+$/.test(host)&&!host.endsWith('.local'))candidates.push('https://'+host+'/apple-touch-icon.png','https://'+host+'/favicon.ico');
 return [...new Set(candidates.filter(u=>http(u)&&u.startsWith('https://')))]
}
function brandMark(x){
 if(x.logo)return '';
 let u=new URL(x.url),h=u.hostname,is=k=>h===k||h.endsWith('.'+k),shape='';
 if(is('ads.google.com')||is('adwords.google.com'))shape='<path stroke="#fbbc04" stroke-width="8" stroke-linecap="round" d="M6 25 16 7"/><path stroke="#4285f4" stroke-linecap="round" stroke-width="8" d="M16 7 26 25"/><circle fill="#34a853" cx="6" cy="25" r="4"/>';
 else if(is('meta.com')||is('facebook.com'))shape='<path fill="none" stroke="#0866ff" stroke-width="3.2" d="M16 15C12 9 11 8 8.7 8 4.8 8 2 15 2 20c0 3 1.5 4.6 4 4.6 4.1 0 6-5.5 10.5-12.1C18.7 9.3 20.4 8 23 8c4 0 7 6.3 7 12 0 3-1.6 4.6-4 4.6-3.5 0-5.2-3.1-10-9.6Z"/>';
 else if(is('youtube.com')||is('youtu.be'))shape='<rect fill="#f00" x="1" y="6" width="30" height="20" rx="5"/><path fill="white" d="M13 11v10l9-5Z"/>';
 else if(is('bilibili.com')||is('b23.tv'))shape='<g stroke="#ff6699" stroke-width="3.3" fill="none" stroke-linecap="round"><rect x="2" y="9" width="28" height="19" rx="5"/><path d="m9 4 5 5m9-5-5 5m-8 8v3m12-3v3"/></g>';
 else if(is('notion.so')||is('notion.site')||is('notion.com'))shape='<path stroke="#111" stroke-width="2" fill="white" stroke-linejoin="round" d="M2 4 24 2l6 5v21L7 30l-5-6Zm0 0 5 5 23-2M7 9v21"/><text x="10" y="26" font-family="Georgia,serif" font-weight="900" font-size="21">N</text>';
 return shape?'<span class="monogram"><svg width="40" height="40" style="background:white;padding:5px;border-radius:10px" viewBox="0 0 32 32" aria-hidden="true">'+shape+'</svg></span>':''
}
function logo(x){
 let mark=brandMark(x);if(mark)return mark;
 let choices=icons(x),letter=esc(Array.from(x.name)[0].toUpperCase());
 if(!choices.length)return '<span class="monogram">'+letter+'</span>';
 let src=remembered.get(x.id);
 if(!choices.includes(src)){src=choices[0];try{let known=localStorage.getItem('tc.icon.'+x.id);if(!x.logo&&choices.includes(known))src=known}catch{}}
 return `<span class="monogram"><span>${letter}</span><img hidden alt="" referrerpolicy="no-referrer" data-link="${x.id}" onerror="Life.nextIcon(this)" onload="Life.iconLoaded(this)" src="${esc(src)}"></span>`
}
function nextIcon(el){
 let x=item('tcLinks',el.dataset.link);if(!x)return;
 let urls=icons(x),i=urls.indexOf(el.getAttribute('src'));remembered.delete(x.id);
 if(i>=0&&urls[i+1])el.src=urls[i+1];else el.remove()
}
function iconLoaded(el){let x=item('tcLinks',el.dataset.link);if(x&&!x.logo&&icons(x).includes(el.getAttribute('src')))try{localStorage.setItem('tc.icon.'+x.id,el.getAttribute('src'))}catch{}
 remembered.set(el.dataset.link,el.getAttribute('src'));el.hidden=false;el.previousElementSibling.hidden=true}
const chinese={261550:'骑马与砍杀2：霸主',361420:'异星探险家',1318690:'异形工厂',990630:'最后的篝火',448510:'胡闹厨房',728880:'胡闹厨房2',413150:'星露谷物语',292030:'巫师3：狂猎',1091500:'赛博朋克2077',1245620:'艾尔登法环',1086940:'博德之门3',105600:'泰拉瑞亚',1145360:'哈迪斯',367520:'空洞骑士',431960:'壁纸引擎',427520:'异星工厂',1426210:'双人成行',250900:'以撒的结合：重生',646570:'杀戮尖塔',2358720:'黑神话：悟空',1623730:'幻兽帕鲁',1794680:'吸血鬼幸存者',242760:'森林',275850:'无人深空'};
function steamID(url){return /^https?:\/\/store\.steampowered\.com\/app\/(\d+)(?:[/?#]|$)/i.exec(url)?.[1]}
function identity(x){return TCCloudMerge.briefKey(x)}
const langCache=new Map();
function localTitle(x){
 let app=steamID(x.url);return /[\u3400-\u9fff]/.test(x.title)?x.title:chinese[app]||langCache.get(app)||x.title
}
async function localize(rows){
 let until=Date.now()+12000;
 for(let x of rows){
  if(Date.now()>until)break;
  let app=steamID(x.url);if(!app)continue;
  x.title=localTitle(x);if(/[\u3400-\u9fff]/.test(x.title))continue;
  try{
   let r=JSON.parse(await request({url:'https://store.steampowered.com/api/appdetails?appids='+app+'&cc=cn&l=schinese&filters=basic'}));
   let label=r[app]?.data?.name;
   if(name(label,170)&&/[\u3400-\u9fff]/.test(label)){langCache.set(app,label);x.title=label}
  }catch{}
 }
}
function enabled(k){return S.settings?.['feed_'+k]!==false}
function followed(x){return x.src==='brief'||!Object.hasOwnProperty.call(feeds,x.src)||S.settings?.['notice_'+x.src]===true}
function manageFeeds(){
 form('资讯来源',Object.entries(feeds).map(([k,s])=>'<div class="row spread"><b>'+s.label+'</b>'+chk('feed_'+k,enabled(k),'显示并获取')+chk('notice_'+k,followed({src:k}),'未读提醒')+'</div>').join('')+'<small>我的简报和已启用的自定义专题默认提醒。关闭来源会隐藏该栏并停止后续抓取，已导入的简报保留。</small>',d=>{
 let delta={};for(let k of Object.keys(feeds)){delta['feed_'+k]=d.has('feed_'+k);delta['notice_'+k]=d.has('notice_'+k)&&delta['feed_'+k]}
 commit(delta);if(topic&&delta['feed_'+topic]===false)topic='brief';lastTry=0;setTimeout(()=>refresh(),0)
 })
}
function collect(){
 let rows=new Map(),now=Date.now();
 function add(x){
  if(x.end&&x.end<=now)return;
  let key=identity(x),old=rows.get(key);
  if(old){
   if(!old.end&&x.end)old.end=x.end;
   if(!/[\u3400-\u9fff]/.test(old.title)&&/[\u3400-\u9fff]/.test(x.title))old.title=x.title;
   if(!old.sources.includes(x.src))old.sources.push(x.src);return
  }
  rows.set(key,{...x,title:localTitle(x),sources:[x.src]})
 }
 for(let x of all('tcBriefs').slice().sort((a,b)=>b.at-a.at))add({...x,src:'brief',label:x.platform+' · 简报'});
 for(let s of sources()){
  let pack=stamp(s);if(!pack||!Array.isArray(pack.cards)||pack.at<now-48*hour)continue;
  for(let x of pack.cards)if(goodCard(x))add({...x,src:s.id,label:s.label,checked:pack.at})
 }
 return [...rows.values()].sort((a,b)=>(a.end||Infinity)-(b.end||Infinity)||b.at-a.at)
}
function resetNews(){topic='brief';unread=false}

function boot(){
 getCache();
 if(all('tcBriefs').length){
  const rows=all('tcBriefs').map(x=>{const prev=seen[sig({...x,src:'brief'})];return !x.readAt&&!x.gen&&prev?{...x,readAt:prev}:x});
  const compact={};TCCloudMerge.mergeBriefs({},{...S.settings,tcBriefs:rows},{},compact);
  if(!TCCloudMerge.eq(compact.tcBriefs,all('tcBriefs')))commit(compact);
 }
 badge();
 setTimeout(()=>refresh(),1000);
 setInterval(()=>{if(ready&&!document.hidden){refresh();if(tab==='时事资讯'&&!modal&&!document.querySelector('.life details[open]'))redraw();else badge()}},60000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 window.addEventListener('online',()=>{lastTry=0;refresh()})
}
function afterLogin(){
 if(isNative&&prefs.auto!==false&&all('tcDigest').length===0&&!running){lastTry=0;refresh(true)}
}
return {launchData,navOrder,group,launch,details,appendBatch,focusTab:i=>activeURL=draft[i],dropTab:i=>{draft.splice(i,1);paintRows()},dragging:()=>!!drag?.active,historyPanel,historyOpen,histRange,histShift,histDate:v=>{histAnchor=v;render()},historyMode:v=>{histMode=v;render()},nextIcon,iconLoaded,manageFeeds,resetNews,afterLogin,links,news,editTag,editLink,tag,search,editTopic,briefs,removeBrief,readAll,choose,auto,toggle:()=>{unread=!unread;render()},refresh,valid,badge,boot,close,parseFeed};
})();
