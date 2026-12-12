import {csvCell, npmURL, packageName, registryURL} from '../model.mjs';

export const sources = {
  php:{label:'Packagist · PHP', example:'laravel/framework'},
  hex:{label:'Hex · Elixir and Erlang', example:'phoenix'},
  nuget:{label:'NuGet · .NET', example:'Newtonsoft.Json'},
  npm:{label:'npm · JavaScript', example:'express'}
};

export function identify(registry, input) {
  if(!Object.hasOwn(sources,registry) || typeof input!=='string') throw Error('Select a registry and enter a public name.');
  const name=input.trim();
  if(registry==='npm') return {registry,name:packageName(name)};
  const pattern={
    php:/^[a-z0-9][a-z0-9_.-]*\/[a-z0-9][a-z0-9_.-]*$/i,
    hex:/^[a-z][a-z0-9_]*$/,
    nuget:/^[a-z0-9_][a-z0-9_.-]*$/i
  }[registry];
  if(!pattern.test(name)) throw Error('Use a public name such as '+sources[registry].example+', or try Find names.');
  return {registry,name:registry==='php'?name.toLowerCase():name};
}

const nugetBase='https://api.nuget.org/v3/registration5-gz-semver2/';
export function endpoints(registry,input) {
  const {name}=identify(registry,input);
  switch(registry) {
    case 'php': return ['https://packagist.org/packages/'+name+'.json','https://packagist.org/packages/'+name];
    case 'hex': return ['https://hex.pm/api/packages/'+name,'https://hex.pm/packages/'+name];
    case 'nuget': return [nugetBase+name.toLowerCase()+'/index.json','https://www.nuget.org/packages/'+name];
    case 'npm': return [registryURL(name), npmURL(name)];
  }
}

export async function search(registry,query,limit,read) {
  if(!query.trim()) throw Error('Type a public package name or keyword first.');
  const q=encodeURIComponent(query.trim());
  const url={
    php:'https://packagist.org/search.json?q='+q,
    hex:'https://hex.pm/api/packages?search='+q+'&sort=downloads&per_page='+Math.min(limit,100),
    nuget:'https://azuresearch-usnc.nuget.org/query?q='+q+'&take='+limit,
    npm:'https://registry.npmjs.org/-/v1/search?text='+q+'&size='+limit
  }[registry];
  if(!Object.hasOwn(sources,registry)) throw Error('Select a registry.');
  const r=await read(url);
  const hits={php:r.results, hex:r, nuget:r.data, npm:r.objects}[registry];
  if(!Array.isArray(hits)) throw Error('The registry did not return a results list.');
  const names=new Set();
  for(const entry of hits) {
    try {names.add(identify(registry, registry==='nuget'?entry.id:registry==='npm'?entry.package.name:entry.name).name);}
    catch {continue;}
    if(names.size>=limit) break;
  }
  return [...names];
}

async function nugetEntries(index,name,read) {
  const pages=index.items;
  if(!Array.isArray(pages)||pages.length!==index.count) throw Error('Incomplete NuGet index.');
  const rows=[];
  for(const page of pages) {
    let items=page.items;
    if(!items) {
      // The package index sometimes links to separate pages. Keep the host and package fixed.
      const base=nugetBase+name.toLowerCase()+'/page/';
      const url=page['@id'];
      if(typeof url!=='string'||!url.startsWith(base)||!/^[-a-z0-9._+]+\/[-a-z0-9._+]+\.json$/i.test(url.slice(base.length)) ||
        new URL(url).href!==url) throw Error('Unexpected NuGet page link.');
      items=(await read(url)).items;
    }
    if(!Array.isArray(items)||page.count!==items.length) throw Error('Incomplete NuGet page.');
    for(const item of items) {
      const e=item.catalogEntry;
      if(e?.id?.toLowerCase()!==name.toLowerCase()) throw Error('Unexpected NuGet package in response.');
      if(e.listed!==false && !e.published?.startsWith('1900-')) rows.push([e.version,e.published]);
    }
  }
  return rows;
}

export async function lookup(registry,input,read,now=()=>new Date().toISOString()) {
  const {name}=identify(registry,input);
  const [source,link]=endpoints(registry,name);
  const data=await read(source);
  let entries=[];
  if(registry==='nuget') entries=await nugetEntries(data,name,read);
  if(registry==='php' && data.package?.name?.toLowerCase()===name) {
    for(const v of Object.values(data.package.versions||{})) {
      const tag=v.version_normalized||v.version;
      if(/(^dev-|-dev$)/i.test(tag)) continue;
      entries.push([v.version,v['published-time']||v.time,tag,v['published-time']?'publication':'source time']);
    }
  }
  if(registry==='hex' && data.name===name) {
    for(const v of data.releases||[]) {
      if(!Object.hasOwn(data.retirements||{},v.version)) entries.push([v.version,v.inserted_at]);
    }
  }
  if(registry==='npm' && data.name===name) {
    entries=Object.keys(data.versions||{}).map(version=>[version,data.time?.[version]]);
  }
  const capturedAt=now();
  const versions=[];
  for(const [version,date,tag=version,basis='publication'] of entries) {
    if(typeof version!=='string'||!version||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(date)) continue;
    const t=Date.parse(date);
    if(!Number.isFinite(t)||t<Date.UTC(1970,0)||t>Date.parse(capturedAt)+86400000) continue;
    versions.push({version, publishedAt:new Date(t).toISOString(),preview:tag.split('+')[0].includes('-'),basis});
  }
  versions.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)||a.version.localeCompare(b.version));
  if(!versions.length) throw Error('No dated releases for '+name+'. Check the name and registry.');
  return {name,registry,source,link,capturedAt,versions};
}

export function history(records,channel) {
  const dates=records.map(r=>r.versions.at(-1).publishedAt.slice(0,4));
  const last=records.map(r=>r.capturedAt.slice(0,4));
  const start=Math.min(...dates),end=Math.max(...last);
  const years=[];
  for(let y=start;y<=end;y++) {
    const values=records.map((r,i)=>y<Number(dates[i])||y>Number(last[i])?null:r.versions.filter(v=>
      Number(v.publishedAt.slice(0,4))===y && (channel==='all'||v.preview===(channel==='preview'))));
    years.push({year:y, values});
  }
  return years;
}

export function amount(versions,metric) {
  if(versions==null) return null;
  return metric==='days'?new Set(versions.map(v=>v.publishedAt.slice(0,10))).size:versions.length;
}

// Prefer a year with releases from both packages, even if their individual peaks predate overlap.
export function busiest(years,metric) {
  const shared=years.filter(y=>y.values.every(versions=>versions?.length));
  const pool=shared.length?shared:years;
  const score=row=>row.values.reduce((sum,v)=>sum+(amount(v,metric)??0),0);
  return pool.reduce((best,row)=>score(row)>score(best)?row:best);
}

export function releaseFile(records,years) {
  const rows=[['registry','package','version','timestamp_utc','timestamp_basis','preview','metadata','retrieved_utc']];
  for(const {values} of years) values.forEach((versions,i)=>{
    const r=records[i];
    for(const v of versions||[]) rows.push([r.registry,r.name,v.version,v.publishedAt,v.basis,v.preview,r.source,r.capturedAt]);
  });
  return rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
}

// A reader belongs to one lookup. For a paginated result the byte guard covers all pages together.
export function reader(config,signal,headers={}) {
  let remaining=config.maxResponseBytes;
  return async url=>{
    const response=await fetch(url,{signal,headers,credentials:'omit',referrerPolicy:'origin',redirect:'error'});
    if(!response.ok) throw Error(response.status===404?'Name not found. Check the registry or use Find names.':
      response.status===429?'The registry is busy. Please try later.':'Registry returned HTTP '+response.status+'.');
    const stream=response.body.getReader(),decoder=new TextDecoder();
    let data='';
    while(true) {
      const {value,done}=await stream.read();
      if(done) break;
      remaining-=value.byteLength;
      if(remaining<0) {
        await stream.cancel();
        throw Error('This history exceeds the configured metadata size limit. No partial totals are shown.');
      }
      data+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(data+decoder.decode());
  };
}
