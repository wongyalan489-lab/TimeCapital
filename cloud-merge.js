/* Pure, conservative three-way merge. Sessions are atomic: a timer and its finished segments share one unit. */
(function(root){
const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
const canonical=x=>x===undefined?'undefined':x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
const eq=(a,b)=>canonical(a)===canonical(b);
const clean=s=>{let x=clone(s);delete x._cloud;return x};
function briefKey(x){
 const u=new URL(x.url);
 const steam=/^\/app\/(\d+)(?:\/|$)/i.exec(u.pathname);
 if(u.hostname==='store.steampowered.com'&&steam)return 'steam:'+steam[1];
 const epic=u.pathname.match(/\/p\/([^/]+)/i);
 if(u.hostname==='store.epicgames.com'&&epic)return 'epic:'+epic[1].toLowerCase();
 return u.origin+u.pathname.replace(/\/$/,'')+(u.hostname==='store.epicgames.com'?'':u.search)+(u.pathname.endsWith('/free-games')?'#'+x.title:'');
}
// Deletion increments a per-product generation. Only an import that has
// observed that generation may restore it. No dependence on device clocks.
function mergeBriefs(bs,ls,rs,out){
 const gens=new Map();
 for(const s of [bs,ls,rs])for(const x of s.tcBriefDeletes||[])gens.set(x.key,Math.max(x.gen,gens.get(x.key)||0));
 if(gens.size)out.tcBriefDeletes=Array.from(gens,([key,gen])=>({key,gen})).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 const groups=new Map();
 for(const s of [ls,rs])for(const x of s.tcBriefs||[]){
  const k=briefKey(x);
  if((x.gen||0)!==(gens.get(k)||0))continue;
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push(x);
 }
 const rows=[];
 for(const xs of groups.values()){
  xs.sort((a,b)=>b.at-a.at||(canonical(a)<canonical(b)?-1:canonical(a)>canonical(b)?1:0));
  const winner=clone(xs[0]);
  const cn=xs.find(x=>/[\u3400-\u9fff]/.test(x.title));
  if(cn)winner.title=cn.title;
  const same=xs.filter(x=>x.summary===winner.summary&&x.end===winner.end);
  const read=Math.max(...same.map(x=>x.readAt||0));
  if(read)winner.readAt=read;
  if(!winner.video){const v=same.find(x=>x.video);if(v){winner.video=v.video;winner.clip=v.clip}}
  rows.push(winner);
 }
 out.tcBriefs=rows.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).slice(0,30);
}
function merge(base,local,remote,choices={}){
  const conflicts=[],recoveries=[];
  function pick(b,l,r,path){if(eq(l,r))return clone(l);if(eq(l,b))return clone(r);if(eq(r,b))return clone(l);if(choices[path]==='local')return clone(l);if(choices[path]==='remote')return clone(r);conflicts.push(path);return clone(l)}
  function mapMerge(b,l,r,path,picker=pick){let out=Object.create(null);for(let k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){let v=picker(b[k],l[k],r[k],path+'/'+k);if(v!==undefined)out[k]=v}return out}
  function indexed(xs){return Object.fromEntries(xs.map(x=>[x.id,x]))}
  function discardSession(t){let ids=new Set((t.records||[]).map(r=>r.session));return t.kind==='discard'&&ids.size===1&&[...ids][0]?[...ids][0]:null}
  function units(s){let m=Object.create(null);for(let r of s.records){let k=r.session?'session:'+r.session:'record:'+r.id;(m[k]??={records:[]}).records.push(r)}for(let t of s.timers){let k='session:'+t.id;(m[k]??={records:[]}).timer=t}for(let t of s.trash||[]){let session=discardSession(t);if(session)(m['session:'+session]??={records:[]}).discards??=[];if(session)m['session:'+session].discards.push(t)}for(let v of Object.values(m)){v.records.sort((a,b)=>a.id.localeCompare(b.id));if(v.discards)v.discards.sort((a,b)=>a.id.localeCompare(b.id))}return m}
  const completed=u=>u&&!u.timer&&u.records.length&&!u.discards?.length;
  const isDiscarded=u=>u&&!u.timer&&!u.records.length&&u.discards?.length===1;
  const running=u=>u?.timer&&!u.records.length&&!u.discards?.length;
  const ordered=xs=>xs.slice().sort((a,b)=>a.start-b.start||a.end-b.end||a.id.localeCompare(b.id));
  function prefix(a,b){a=ordered(a);b=ordered(b);return a.length>0&&a.length===b.length&&a.every((x,i)=>{let y=b[i];return ['start','role','activity','note','session','source','participation','attentionShare'].every(k=>eq(x[k],y[k]))&&(i===a.length-1?x.end<=y.end:x.end===y.end)})}
  function archive(path,winner,loser,reason){let key=path.split('/').pop().replace(':','-')+'-'+reason+'-'+(loser.discards?.[0]?.id||loser.records?.[0]?.id||loser.timer?.id||'unknown');recoveries.push({id:key,reason,path,winner:clone(winner),loser:clone(loser)});return clone(winner)}
  function taskPick(b,l,r,path){if(eq(l,r))return pick(b,l,r,path);if(path.startsWith('任务/流水/session:')){
    for(let [x,y] of [[l,r],[r,l]]){
      if(completed(x)&&isDiscarded(y)&&prefix(x.records,y.discards[0].records)&&Math.max(...x.records.map(z=>z.created||Infinity))<=y.discards[0].at)return archive(path,x,y,'completed-before-stale-discard');
      if((!b||running(b))&&!eq(l,b)&&!eq(r,b)&&(completed(x)||isDiscarded(x))&&running(y))return archive(path,x,y,'terminal-over-running');
      if((!b||running(b))&&!eq(l,b)&&!eq(r,b)&&completed(x)&&completed(y)&&prefix(x.records,y.records)&&Math.max(...x.records.map(z=>z.created||Infinity))<=Math.min(...y.records.map(z=>z.created||0)))return archive(path,x,y,'duplicate-stop');
    }
  }return pick(b,l,r,path)}
  let out=clean(local);for(let k of ['activities','templates','outputs','metrics'])out[k]=Object.values(mapMerge(indexed(base[k]),indexed(local[k]),indexed(remote[k]),k));
  let otherTrash=s=>(s.trash||[]).filter(t=>!discardSession(t));
  out.trash=Object.values(mapMerge(indexed(otherTrash(base)),indexed(otherTrash(local)),indexed(otherTrash(remote)),'回收站'));
  let u=Object.values(mapMerge(units(base),units(local),units(remote),'任务/流水',taskPick));out.records=u.flatMap(x=>x.records).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));out.timers=u.filter(x=>x.timer).map(x=>x.timer);out.trash.push(...u.flatMap(x=>x.discards||[]));
  let logs=Object.values(mapMerge(indexed(base.syncArchive||[]),indexed(local.syncArchive||[]),indexed(remote.syncArchive||[]),'同步修复档案'));for(let a of recoveries)if(!logs.some(x=>x.id===a.id))logs.push(a);if(logs.length)out.syncArchive=logs.sort((a,b)=>a.id.localeCompare(b.id));else delete out.syncArchive;
  let bs=base.settings||{},ls=local.settings||{},rs=remote.settings||{};let {lastNotes:b={},lastRoles:br={},todos:bt,...bo}=bs,{lastNotes:l={},lastRoles:lr={},todos:lt,...lo}=ls,{lastNotes:r={},lastRoles:rr={},todos:rt,...ro}=rs;
  const discardedIds=new Set(out.trash.filter(t=>t.kind==='discard').flatMap(t=>t.records.map(r=>r.session)));
  const liveIds=new Set([...out.records.map(r=>r.session||r.id),...out.timers.map(t=>t.id)]);
  function hint(b,l,r){let vals=[l,r].filter(v=>v&&(!discardedIds.has(v.session)||liveIds.has(v.session)));if(!vals.length)return undefined;if(vals.length===1)return clone(vals[0]);return clone(vals.sort((a,b)=>(Number(b.at)||0)-(Number(a.at)||0)||canonical(a).localeCompare(canonical(b)))[0])}
  // Each todo has its own identity; disjoint field edits (e.g. completion vs moving) merge independently.
  // Deletion is a reversible tombstone, not removal from the list. Truly competing changes use the existing conflict protection.
  function todoPick(b,l,r,path){if(eq(l,r)||eq(l,b)||eq(r,b)||!b||!l||!r)return pick(b,l,r,path);let item={};for(let k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){let v=(k==='updatedAt'||(k==='at'&&path.startsWith('tcLinks/')))?Math.max(b[k]||0,l[k]||0,r[k]||0):pick(b[k],l[k],r[k],path+'/'+k);if(v!==undefined)item[k]=v}return item}
  for(let k of ['tcSets','tcLinks','tcTags','tcTopics','tcBriefs','tcBriefDeletes','tcDigest']){delete bo[k];delete lo[k];delete ro[k]}
  out.settings=mapMerge(bo,lo,ro,'settings');if(bt!==undefined||lt!==undefined||rt!==undefined)out.settings.todos=Object.values(mapMerge(indexed(bt||[]),indexed(lt||[]),indexed(rt||[]),'待办',todoPick)).sort((a,b)=>a.id.localeCompare(b.id));out.settings.lastNotes=mapMerge(b,l,r,'lastNotes',hint);
  if(Object.keys(br).length||Object.keys(lr).length||Object.keys(rr).length)out.settings.lastRoles=mapMerge(br,lr,rr,'lastRoles',hint);
  // Keep per-item changes independent and do not let a stale feed lock time sync.
  if([bs,ls,rs].some(s=>s.tcBriefs||s.tcBriefDeletes))mergeBriefs(bs,ls,rs,out.settings);
  for(let key of ['tcSets','tcLinks','tcTags','tcTopics','tcDigest']){
    if(![bs,ls,rs].some(v=>v[key]!==undefined))continue;
    let latest=(b,l,r,path)=>{
      if(eq(l,r)||eq(l,b)||eq(r,b))return pick(b,l,r,path);
      if(!l||!r)return undefined;
      return clone(l.at===r.at?(canonical(l)>canonical(r)?l:r):(l.at>r.at?l:r))
    };
    let rows=Object.values(mapMerge(indexed(bs[key]||[]),indexed(ls[key]||[]),indexed(rs[key]||[]),key,key==='tcDigest'?latest:key==='tcSets'?pick:todoPick));
    rows.sort((a,b)=>a.id.localeCompare(b.id));

    out.settings[key]=rows;
  }
  const labels=new Set((out.settings.tcTags||[]).map(t=>t.id));
  for(let x of out.settings.tcLinks||[])x.tags=x.tags.filter(k=>labels.has(k));
  if(out.settings.tcDigest){
    const topics=new Map((out.settings.tcTopics||[]).filter(x=>x.enabled).map(x=>[x.id,x.query]));
    let bytes=0;
    out.settings.tcDigest=out.settings.tcDigest.filter(x=>['free','sale','epic'].includes(x.id)||topics.get(x.id)===x.query)
      .sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)).filter(x=>{const n=new TextEncoder().encode(JSON.stringify(x)).length;if(bytes+n>24576)return false;bytes+=n;return true});
  }
  // Simultaneous independent starts may both claim main. Preserve their historical roles; the existing analysis resolves overlap by latest start.
  // Activities referenced by other entities must not disappear.
  let ids=new Set(out.activities.map(a=>a.id));for(let r of [...out.records,...out.timers,...out.templates,...out.outputs])if(!ids.has(r.activity))conflicts.push('活动引用缺失/'+r.activity);
  let active=new Set(out.records.map(r=>r.id)),removed=new Set(),discarded=new Set();for(let t of out.trash||[]){let sessions=new Set();for(let r of t.records||[]){if(active.has(r.id)||removed.has(r.id))conflicts.push('回收站/记录重复/'+r.id);removed.add(r.id);if(t.kind==='discard'&&r.session)sessions.add(r.session)}for(let session of sessions){if(discarded.has(session)||out.timers.some(x=>x.id===session)||out.records.some(x=>x.session===session))conflicts.push('回收站/任务冲突/'+session);discarded.add(session)}}
  return {state:out,conflicts:[...new Set(conflicts)]};
}
root.TCCloudMerge={clone,eq,clean,merge,briefKey,mergeBriefs};if(typeof module!=='undefined')module.exports=root.TCCloudMerge;
})(globalThis);
