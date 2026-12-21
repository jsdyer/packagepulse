import {series,peak,milestones,changes,versionSteps} from './history.mjs';
import {latestRelease,npmURL} from './model.mjs';

const $ = id=>document.getElementById(id);
const fmt = n=>n == null ? 'No data' : n.toLocaleString('en-CA');
const day = iso=>iso?.slice(0,10) || 'Date unknown';
function el(tag,text,cls) {
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
function link(text,url) {
  const a=el('a',text);
  a.href=url;
  return a;
}
function button(text,fn) {
  const b=el('button',text);
  b.type='button';
  b.onclick=fn;
  return b;
}
function options(id,items,value) {
  $(id).replaceChildren(...items.map(([k,v])=>new Option(v,k)));
  if(value!=null && items.some(([k])=>k===value)) $(id).value=value;
}
function jump(id) {
  $(id).focus({preventScroll:true});
  $(id).scrollIntoView({block:'start'});
}
function table(head,rows) {
  const box=el('div',null,'table-scroll'), t=el('table');
  const h=t.createTHead().insertRow();
  for(const label of head) h.append(el('th',label));
  const body=t.createTBody();
  for(const row of rows) {
    const tr=body.insertRow();
    for(const value of row) tr.insertCell().append(value);
  }
  box.append(t);
  return box;
}

export function explorer(saved,restore) {
  let records=[], retained=false, rows=[], selected='', pageSize=30;
  const metric=()=>$('metric').value;
  const pkg=()=>records.find(r=>r.pkg.name===$('diff-name').value).pkg;
  function share(which,updateAddress=true) {
    const note=which==='versions'?$('share-note'):$('chart-link');
    if(!retained) return;
    const query=which==='versions'
      ? {package:pkg().name,from:$('before').value,to:$('after').value}
      : {metric:metric(),[metric()==='cdn'?'day':'year']:selected};
    const url='#'+new URLSearchParams(query);
    note.replaceChildren(link(which==='versions'?'Link to this version comparison':'Link to this chart selection',url),
      document.createTextNode(' · Opens the saved packages, which refresh over time.'));
    if(updateAddress) history.replaceState(null,'',url);
  }
  function delta() {
    const p=pkg(), a=p.versions.find(v=>v.version===$('before').value), b=p.versions.find(v=>v.version===$('after').value);
    for(const id of ['before','after']){
      const picker=$(id);
      const steps=versionSteps(p.versions,picker.selectedIndex);
      for(const [direction,index] of Object.entries(steps)) {
        const step=$(id+'-'+direction);
        step.disabled=index<0;
        step.title=index<0?'No adjacent dated version':p.versions[index].version+' · '+day(p.versions[index].publishedAt);
      }
    }
    $('reverse').disabled=a===b;
    $('version-status').textContent=p.name+' · '+a.version+' → '+b.version;
    const out=$('delta');
    const source=v=>link(v.version,npmURL(p.name)+'/v/'+encodeURIComponent(v.version));
    const size=v=>v.unpackedSize==null?'Not supplied':fmt(v.unpackedSize)+' bytes';
    const diff=changes(a,b);
    const summary=el('p',a===b?'Same version selected. Change either version to compare.':
      ['Added','Removed','Changed'].map(k=>k+' '+fmt(diff.filter(d=>d.action===k).length)).join('   ·   '),'headline');
    out.replaceChildren(summary,table(['Published metadata','From','To'],[
      ['npm record',source(a),source(b)],['Published (UTC)',day(a.publishedAt),day(b.publishedAt)],
      ['Runtime dependencies',fmt(Object.keys(a.dependencies).length),fmt(Object.keys(b.dependencies).length)],
      ['Unpacked size',size(a),size(b)],['Licence',a.license||'Not supplied',b.license||'Not supplied'],
      ['Deprecation notice',a.deprecated||'None shown',b.deprecated||'None shown']
    ]));
    if(a.unpackedSize!=null && b.unpackedSize!=null) {
      const n=b.unpackedSize-a.unpackedSize;
      out.append(el('p',n===0?'Both versions have the same reported unpacked size.':
        'The second version unpacks to '+fmt(Math.abs(n))+' bytes '+(n>0?'more.':'less.')));
    }
    out.append(el('h3','Dependency and engine changes'));
    if(diff.length) out.append(table(['Change','Declaration','From','To'],diff.map(d=>
      [d.action,d.label+' · '+d.name,d.before??'Absent',d.after??'Absent'])));
    else out.append(el('p','The two records have the same runtime, peer, optional and engine declarations.'));
    out.append(el('p','Each changed declaration counts once per category. A changed version range can use the same installed code. Unpacked bytes describe the package files alone. A missing size stays unknown.','small'));
  }
  function pair(name,from,to,focus=false,save=true) {
    $('diff-name').value=name;
    const p=pkg(), list=p.versions.map(v=>[v.version,v.version+' · '+day(v.publishedAt)]);
    const target=latestRelease(p)||p.versions[0];
    options('after',list,to||target.version);
    const i=p.versions.findIndex(v=>v.version===$('after').value);
    options('before',list,from||p.versions[i+1]?.version||p.versions[0].version);
    const controls=$('milestones');
    controls.replaceChildren(button('First dated → latest tag',()=>pair(name,p.versions.filter(v=>v.publishedAt).at(-1)?.version,target.version)));
    controls.firstChild.disabled=!latestRelease(p)||!p.versions.some(v=>v.publishedAt);
    const major=milestones(p);
    if(major.length>1) {
      controls.append(el('span','Compare major releases'));
      for(let i=1;i<major.length;i++) {
        const a=major[i-1].version,b=major[i].version;
        controls.append(button(a+' → '+b,()=>pair(name,a,b)));
      }
    }
    delta();
    if(focus) jump('versions');
    if(save) share('versions');
  }
  function inspect(key,save=true) {
    selected=key;
    const row=rows.find(r=>r.key===key);
    for(const b of $('plot').children) b.setAttribute('aria-pressed',String(b.dataset.key===key));
    const read=$('reading'), drill=$('drill');
    read.replaceChildren();
    drill.replaceChildren();
    if(!row) {
      read.append(el('p',metric()==='cdn'?'No daily jsDelivr counts were supplied. Switch to releases to explore the npm records.':'No dated releases in this record.'));
      return;
    }
    read.append(el('strong',key));
    records.forEach(({pkg:p},i)=>{
      const n=row.values[i];
      read.append(el('span',p.name+' · '+fmt(n),'value p'+i));
      const versions=row.versions?.[i];
      if(!versions?.length) return;
      const col=el('div'), first=versions.at(-1),last=versions[0];
      col.append(el('strong',p.name+' in '+key),el('p',versions.length===1?
        first.version+' on '+day(first.publishedAt):
        first.version+' on '+day(first.publishedAt)+' to '+last.version+' on '+day(last.publishedAt)));
      if(versions.length>1) col.append(button('Compare first and last',()=>pair(p.name,first.version,last.version,true)));
      const list=el('details');
      list.append(el('summary','Browse '+fmt(versions.length)+' '+(versions.length===1?'release':'releases')));
      let shown=0;
      const more=button('More versions',()=>{
        more.remove();
        for(const v of versions.slice(shown,shown+pageSize)) {
          const item=el('p');
          item.append(link(v.version,npmURL(p.name)+'/v/'+encodeURIComponent(v.version)),document.createTextNode(' · '+day(v.publishedAt)+' '),
            button('Compare with preceding release',()=>{
              const ix=p.versions.indexOf(v);
              pair(p.name,p.versions[ix+1].version,v.version,true);
            }));
          item.lastChild.disabled=!p.versions[p.versions.indexOf(v)+1]?.publishedAt;
          list.append(item);
        }
        shown+=pageSize;
        if(shown<versions.length) list.append(more);
      });
      // Populate only when expanded, keeping the initial view light.
      list.ontoggle=()=>{if(list.open&&!shown) more.click();};
      col.append(list);
      drill.append(col);
    });
    if(save) share('history');
  }
  function chart(wanted) {
    const cdn=metric()==='cdn';
    rows=series(records,metric());
    $('chart-title').textContent=cdn?'CDN requests per day':'npm releases per year';
    const legend=$('key'),plot=$('plot');
    legend.replaceChildren();
    plot.replaceChildren();
    const max=rows.reduce((m,r)=>Math.max(m,...r.values),0);
    records.forEach(({pkg:p,stats},i)=>{
      const high=peak(rows,i);
      const label=el('div',null,'p'+i);
      label.append(el('strong',p.name));
      if(high && high.values[i]>0) label.append(button('Peak '+high.key+' · '+fmt(high.values[i]),()=>{
        inspect(high.key);
        plot.children[rows.indexOf(high)].scrollIntoView({block:'nearest',inline:'center'});
      }));
      else label.append(el('span',high?'No positive counts':'No dated counts'));
      const date=day(cdn?stats?.capturedAt:p.capturedAt);
      const missing=p.versions.filter(v=>!v.publishedAt).length;
      label.append(el('small',(retained?'Saved':'Retrieved')+' '+date+(!cdn&&missing?' · '+fmt(missing)+' undated versions excluded':'')));
      legend.append(label);
    });
    const labels=rows.map(row=>{
      const b=button('',()=>inspect(row.key));
      b.dataset.key=row.key;
      const title=row.key+' · '+records.map(({pkg:p},j)=>p.name+' '+fmt(row.values[j])).join(' · ');
      b.title=title;b.setAttribute('aria-label',title);
      const bars=el('span',null,'bars');
      row.values.forEach((n,j)=>{
        const bar=el('span',null,'column p'+j);
        if(n==null || n===0) bar.textContent=n==null?'–':'0';
        else bar.style.height=(100*n/max)+'%';
        bars.append(bar);
      });
      b.append(bars,el('span',cdn?row.key.slice(5):row.key));
      return b;
    });
    plot.append(...labels);
    $('coverage').textContent=(rows.length?'Select a '+(cdn?'day':'year')+' for exact counts. Scroll sideways for more dates. The scale runs from zero to '+fmt(max)+'. ':'')+
      (cdn?'Dates use month and day. Each count covers requests to jsDelivr for that package across versions. One visitor can make many requests. A dash means no daily figure.':
      'Counts include only versions still in the npm record, by UTC publication date. The capture year can be incomplete. A dash falls outside the dated history. Zero means no matching releases. A prerelease has a suffix such as -beta.1.');
    const choice=rows.find(r=>r.key===wanted)||peak(rows,0)||peak(rows,1);
    inspect(choice?.key||'',false);
    if(choice) {
      const item=labels[rows.indexOf(choice)];
      plot.scrollLeft=item.offsetLeft-plot.clientWidth/2+item.clientWidth/2;
    }
  }
  $('metric').onchange=()=>{chart(selected);share('history');};
  $('diff-name').onchange=()=>pair($('diff-name').value);
  function changed() {
    delta();
    share('versions');
  }
  for(const id of ['before','after']){
    const picker=$(id);
    picker.onchange=changed;
    for(const direction of ['older','newer']){
      const step=$(id+'-'+direction);
      step.onclick=()=>{
        const index=versionSteps(pkg().versions,picker.selectedIndex)[direction];
        if(index<0)return;
        picker.selectedIndex=index;
        changed();
        if(step.disabled)picker.focus({preventScroll:true});
      };
    }
  }
  $('reverse').onclick=()=>{
    const from=$('before').value;
    $('before').value=$('after').value;
    $('after').value=from;
    changed();
  };

  function load(input,size,isSaved) {
    records=input.filter(r=>r.pkg);retained=isSaved;pageSize=size;
    $('explore').hidden=$('result-jump').hidden=!records.length;
    $('chart-link').replaceChildren();
    $('share-note').textContent=retained?'':'Live results stay in this tab. Save a JSON receipt below to keep a copy.';
    if(!retained && location.hash.includes('=')) history.replaceState(null,'',location.pathname+location.search);
    if(!records.length) return;
    options('diff-name',records.map(r=>[r.pkg.name,r.pkg.name]));
    $('metric').value='all';
    chart();
    pair(pkg().name,null,null,false,false);
    if(retained) {
      share('history',false);
      share('versions',false);
    }
  }
  function open() {
    const q=new URLSearchParams(location.hash.slice(1));
    if(!['metric','year','day','package'].some(k=>q.has(k))) return;
    restore();
    if(!records.length) return;
    const name=q.get('package');
    if(name) {
      const p=records.find(r=>r.pkg.name===name)?.pkg;
      if(!p || ['from','to'].some(k=>!p.versions.some(v=>v.version===q.get(k)))) {
        $('share-note').textContent='That saved version pair is unavailable in this capture. Choose a new pair above.';
        jump('versions');return;
      }
      pair(name,q.get('from'),q.get('to'),true);
    } else {
      $('metric').value=['all','stable','pre','cdn'].includes(q.get('metric'))?q.get('metric'):'all';
      const date=q.get('day')||q.get('year');
      chart(date);
      share('history');
      if(date && selected!==date) $('coverage').prepend('That date is unavailable in this capture. Showing an available selection instead. ');
      jump('history');
    }
  }
  const examples=$('shortcuts');
  function example(title,params) {
    const a=link(title+'\u00a0→','#'+new URLSearchParams(params));
    a.onclick=e=>{if(location.hash===a.hash&&!e.ctrlKey&&!e.metaKey) {e.preventDefault();open();}};
    examples.append(a);
  }
  const valid=saved.filter(r=>r.pkg);
  const annual=series(valid,'all'), high=peak(annual,valid.length-1);
  if(high) example((valid.length>1?'Who published more in ':'What shipped in ')+high.key+'?',{year:high.key});
  for(const {pkg:p} of valid) {
    const major=milestones(p);
    if(major.length<2) continue;
    const [a,b]=major.slice(-2);
    example('What changed from '+p.name+' '+a.version+' to '+b.version+'?',{package:p.name,from:a.version,to:b.version});
  }
  if(valid.some(r=>r.stats?.points?.length)) example('Which day had the most CDN requests?',{metric:'cdn'});
  window.addEventListener('hashchange',open);
  return {load,open};
}
