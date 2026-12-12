import {amount, busiest, history, identify, lookup, reader, releaseFile, search, sources} from './model.mjs';

const $=id=>document.getElementById(id);
function el(tag,text,cls) {
  const item=document.createElement(tag);
  if(text!=null) item.textContent=text;
  if(cls) item.className=cls;
  return item;
}
function button(text,fn,cls='secondary') {
  const b=el('button',text,cls);
  b.type='button';
  b.onclick=fn;
  return b;
}
const link=(name,url)=>Object.assign(el('a',name),{href:url,referrerPolicy:'no-referrer'});
const stamp=v=>v.slice(0,16).replace('T',' ')+' UTC';
const monthNames='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const side=i=>i===0?'A':'B';
const count=n=>n===null?'—':n.toLocaleString('en-CA');
const releases=n=>n===null?'outside coverage':count(n)+(n===1?' release':' releases');
function message(text,bad=false) {
  $('notice').textContent=text;
  $('notice').classList.toggle('error',bad);
}
const describe=e=>e.name==='TimeoutError'?'The registry took too long. Try again.':
  e instanceof TypeError?'The browser could not retrieve that registry. Please try again.':e.message;

let config,saved=[],slots=[],records=[],years=[],year,month=null,active;
function newReader(signal) {
  return reader(config,AbortSignal.any([signal,AbortSignal.timeout(config.requestTimeoutMs)]));
}
function slot(i) {
  const panel=el('div',null,'slot p'+i);
  const label=el('label',side(i)+' · Registry');
  const select=el('select');
  select.id='registry-'+i;
  for(const [key,source] of Object.entries(sources)) select.add(new Option(source.label,key));
  label.append(select);
  const enter=el('label',side(i)+' · Package'+(i?' (optional)':''));
  const input=Object.assign(el('input'),{id:'name-'+i,required:!i,spellcheck:false});
  enter.append(input);
  const items=el('div',null,'suggestions');
  items.setAttribute('aria-live','polite');
  let request;
  function reset() {
    request?.abort();
    items.replaceChildren();
    input.placeholder=sources[select.value].example;
  }
  const find=button('Find names',async()=>{
    reset();
    request=new AbortController();
    const {signal}=request;
    items.textContent='Finding packages…';
    try {
      const hits=await search(select.value,input.value,config.registrySuggestions,newReader(signal));
      if(signal.aborted) return;
      items.textContent=hits.length?'Pick a name':'No matches. Try another search.';
      for(const name of hits) items.append(button(name,()=>{input.value=name;reset();input.focus();}));
    } catch(e) {
      if(!signal.aborted) items.textContent=describe(e);
    }
  });
  select.onchange=()=>{input.value='';reset();input.focus();};
  input.oninput=reset;
  panel.append(label,enter,find,items);
  $('slots').append(panel);
  return {set(pair) {
    select.value=pair?.registry||'npm';
    input.value=pair?.name||'';
    reset();
  },get() {
    reset();
    return i&&!input.value.trim()?null:identify(select.value,input.value);
  }};
}

function showSaved() {
  active?.abort();
  $('submit').disabled=false;
  slots.forEach((s,i)=>s.set(saved[i]));
  records=saved;
  if(!records.length) {
    $('jump').hidden=$('results').hidden=true;
    message('No saved examples yet. Use Compare live.');
    return;
  }
  message('Saved comparison · Each package shows when its record was checked.');
  chart();
}
async function compare(event) {
  event.preventDefault();
  let selections;
  try {
    selections=slots.map(s=>s.get()).filter(Boolean);
    if(selections.length===2 && selections[0].registry===selections[1].registry &&
        selections[0].name.toLowerCase()===selections[1].name.toLowerCase())
      throw Error('Pick a different second package, or clear its name to explore one.');
  } catch(err) {message(describe(err),true);return;}
  active?.abort();
  active=new AbortController();
  const {signal}=active;
  $('submit').disabled=true;
  $('jump').hidden=$('results').hidden=true;
  message('Fetching release histories for '+selections.map(s=>s.name).join(' and ')+'…');
  const responses=await Promise.allSettled(selections.map(({registry,name})=>
    lookup(registry,name,newReader(signal))));
  if(signal.aborted) return;
  $('submit').disabled=false;
  records=responses.filter(r=>r.status==='fulfilled').map(r=>r.value);
  const failures=responses.flatMap((r,i)=>r.status==='rejected'?[selections[i].name+' · '+describe(r.reason)]:[]);
  message(failures.length?failures.join(' ')+(records.length?' Showing only '+records[0].name+'.':''):
    'Live results · '+records.map(r=>r.name).join(' and '),!!failures.length);
  if(records.length) chart();
  if($('notice').getBoundingClientRect().top>innerHeight*.6) $('notice').scrollIntoView({block:'start'});
}

const days=()=>$('metric').value==='days';
const units=n=>n===null?'outside coverage':days()?count(n)+(n===1?' release day':' release days'):releases(n);
const measure=v=>amount(v,$('metric').value);
function peak(i) {
  return years.reduce((best,row)=>(measure(row.values[i])||0)>(measure(best?.values[i])||0)?row:best,null);
}
function card(r,i) {
  const box=el('article',null,'p'+i);
  const versions=years.flatMap(y=>y.values[i]||[]);
  const high=peak(i);
  box.append(el('small',sources[r.registry].label),link(r.name,r.link),el('strong',releases(versions.length)+' · '+count(amount(versions,'days'))+' days'));
  if(high) {
    const newest=years.findLast(y=>y.values[i]?.length).values[i][0];
    box.append(el('span','Most recent by date · '+newest.version+' on '+newest.publishedAt.slice(0,10)));
    box.append(button('Peak · '+high.year+' ('+count(measure(high.values[i]))+')',()=>{
      choose(high.year,null,true);
      $('years').querySelector('[aria-pressed=true]').focus();
    }));
  } else box.append(el('span','Try another preview filter.'));
  const note=el('small','Checked '+stamp(r.capturedAt)+' · ');
  note.append(link('Metadata',r.source));
  box.append(note);
  return box;
}

function bars(rows,id,labels,select) {
  const top=Math.max(1,...rows.flatMap(r=>r.values.map(v=>measure(v)||0)));
  const buttons=rows.map(({values},i)=>{
    const counts=values.map(measure);
    const caption=labels[i]+' · '+counts.map((n,k)=>records[k].name+' '+units(n)).join(' · ');
    const btn=button('',()=>select(i),'bar');
    btn.title=caption;
    btn.setAttribute('aria-label',caption);
    const plot=el('span',null,'columns');
    plot.setAttribute('aria-hidden','true');
    counts.forEach((n,k)=>{
      const mark=el('span',n===null?'—':n===0?'0':'','p'+k);
      if(n) mark.style.height=Math.max(1,n/top*100)+'%';
      plot.append(mark);
    });
    btn.append(plot,el('span',labels[i]));
    return btn;
  });
  $(id).replaceChildren(...buttons);
}
function highlight(id,index,recenter) {
  const group=$(id);
  [...group.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
  const b=group.children[index];
  if(recenter && b) group.scrollLeft+=b.getBoundingClientRect().left-group.getBoundingClientRect().left-(group.clientWidth-b.offsetWidth)/2;
}

function ledger(r,i,versions) {
  const column=el('article',null,'p'+i);
  const label=(month!==null?monthNames[month]+' ':'')+year;
  column.append(el('h3',r.name+' · '+label),el('p',releases(versions?.length??null)));
  if(!versions?.length) return column;
  const list=el('ol');
  column.append(list);
  let offset=0;
  const more=button('Show more',()=>{
    for(const v of versions.slice(offset,offset+config.releasePageSize)) {
      const row=el('li');
      row.append(el('time',v.publishedAt.slice(0,10)),el('code',v.version));
      if(v.preview) row.append(el('small','Preview'));
      if(v.basis==='source time') row.append(el('small','Source date'));
      list.append(row);
    }
    offset+=config.releasePageSize;
    more.hidden=offset>=versions.length;
  });
  column.append(more);
  more.click();
  return column;
}
function showMonth(values,m) {
  month=m;
  highlight('months',month??-1,true);
  $('whole').disabled=month===null;
  $('lists').replaceChildren(...records.map((r,i)=>ledger(r,i,values[i])));
}
function choose(y,m,center=false) {
  year=y;
  $('jump').textContent='See '+records.map(r=>r.name).join(' vs ')+' in '+y+' ↓';
  const index=years.findIndex(row=>row.year===y);
  const {values}=years[index];
  highlight('years',index,center);
  $('summary').replaceChildren(el('strong',year),...records.map((r,i)=>
    el('span',r.name+' · '+units(measure(values[i])),'p'+i)));
  $('month-title').textContent='Explore '+year+' by month';
  const months=monthNames.map((_,i)=>({values:values.map(v=>v?v.filter(entry=>Number(entry.publishedAt.slice(5,7))===i+1):null)}));
  bars(months,'months',monthNames,i=>showMonth(months[i].values,i));
  $('whole').onclick=()=>showMonth(values,null);
  showMonth(m===null?values:months[m].values,m);
}
function chart(wanted=null) {
  $('jump').hidden=$('results').hidden=false;
  $('title').textContent=days()?'Release days per year':'Releases per year';
  years=history(records,$('channel').value);
  $('cards').replaceChildren(...records.map(card));
  bars(years,'years',years.map(row=>row.year),i=>choose(years[i].year,null));
  const y=years.find(v=>v.year===wanted) || busiest(years,$('metric').value);
  choose(y.year,null,true);
}
function download() {
  const data=releaseFile(records,years);
  const url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
  const a=link('Download',url);
  a.download='package-pulse-registries.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function init() {
  config=await (await fetch('../config.json')).json();
  slots=[slot(0),slot(1)];
  $('picker').onsubmit=compare;
  $('restore').onclick=showSaved;
  $('export').onclick=download;
  $('metric').onchange=$('channel').onchange=()=>chart(year);
  $('examples').append(el('span','Try live'));
  for (const [label,...pair] of config.registryExamples) {
    $('examples').append(button(label,()=>{
      slots.forEach((s,i)=>s.set(pair[i]&&identify(...pair[i])));
      $('picker').requestSubmit();
    }));
  }
  try {saved=(await (await fetch('../data/defaults.json')).json()).registries||[];}
  catch {saved=[];}
  $('submit').disabled=false;
  $('restore').disabled=!saved.length;
  showSaved();
}
init().catch(()=>message('Could not open the comparison. Reload to try again.',true));
