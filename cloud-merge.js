/* Pure, conservative three-way merge. Sessions are atomic: a timer and its finished segments share one unit. */
(function(root){
const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
const canonical=x=>x===undefined?'undefined':x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
const eq=(a,b)=>canonical(a)===canonical(b);
const clean=s=>{let x=clone(s);delete x._cloud;return x};
function merge(base,local,remote){
  const conflicts=[];
  function pick(b,l,r,path){if(eq(l,r))return clone(l);if(eq(l,b))return clone(r);if(eq(r,b))return clone(l);conflicts.push(path);return clone(l)}
  function mapMerge(b,l,r,path,picker=pick){let out=Object.create(null);for(let k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){let v=picker(b[k],l[k],r[k],path+'/'+k);if(v!==undefined)out[k]=v}return out}
  function indexed(xs){return Object.fromEntries(xs.map(x=>[x.id,x]))}
  function units(s){let m=Object.create(null);for(let r of s.records){let k=r.session?'session:'+r.session:'record:'+r.id;(m[k]??={records:[]}).records.push(r)}for(let t of s.timers){let k='session:'+t.id;(m[k]??={records:[]}).timer=t}for(let v of Object.values(m))v.records.sort((a,b)=>a.id.localeCompare(b.id));return m}
  let out=clean(local);for(let k of ['activities','templates','outputs','metrics'])out[k]=Object.values(mapMerge(indexed(base[k]),indexed(local[k]),indexed(remote[k]),k));
  if(base.trash||local.trash||remote.trash)out.trash=Object.values(mapMerge(indexed(base.trash||[]),indexed(local.trash||[]),indexed(remote.trash||[]),'回收站'));
  let u=Object.values(mapMerge(units(base),units(local),units(remote),'任务/流水'));out.records=u.flatMap(x=>x.records).sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));out.timers=u.filter(x=>x.timer).map(x=>x.timer);
  let bs=base.settings||{},ls=local.settings||{},rs=remote.settings||{};let {lastNotes:b={},lastRoles:br={},...bo}=bs,{lastNotes:l={},lastRoles:lr={},...lo}=ls,{lastNotes:r={},lastRoles:rr={},...ro}=rs;
  out.settings=mapMerge(bo,lo,ro,'settings');out.settings.lastNotes=mapMerge(b,l,r,'lastNotes',(b,l,r,p)=>{if(!l||!r||eq(l,r)||eq(l,b)||eq(r,b))return pick(b,l,r,p);if(l.at!==r.at)return clone(l.at>r.at?l:r);return pick(b,l,r,p)});
  if(Object.keys(br).length||Object.keys(lr).length||Object.keys(rr).length)out.settings.lastRoles=mapMerge(br,lr,rr,'lastRoles',(b,l,r,p)=>{if(!l||!r||eq(l,r)||eq(l,b)||eq(r,b))return pick(b,l,r,p);if(l.at!==r.at)return clone(l.at>r.at?l:r);return pick(b,l,r,p)});
  // Simultaneous independent starts may both claim main. Preserve their historical roles; the existing analysis resolves overlap by latest start.
  // Activities referenced by other entities must not disappear.
  let ids=new Set(out.activities.map(a=>a.id));for(let r of [...out.records,...out.timers,...out.templates,...out.outputs])if(!ids.has(r.activity))conflicts.push('活动引用缺失/'+r.activity);
  let active=new Set(out.records.map(r=>r.id)),removed=new Set(),discarded=new Set();for(let t of out.trash||[]){let sessions=new Set();for(let r of t.records||[]){if(active.has(r.id)||removed.has(r.id))conflicts.push('回收站/记录重复/'+r.id);removed.add(r.id);if(t.kind==='discard'&&r.session)sessions.add(r.session)}for(let session of sessions){if(discarded.has(session)||out.timers.some(x=>x.id===session)||out.records.some(x=>x.session===session))conflicts.push('回收站/任务冲突/'+session);discarded.add(session)}}
  return {state:out,conflicts:[...new Set(conflicts)]};
}
root.TCCloudMerge={clone,eq,clean,merge};if(typeof module!=='undefined')module.exports=root.TCCloudMerge;
})(globalThis);
