// Dates are UTC. Null means there is no observation, including outside coverage.
export const prerelease = version => version.split('+')[0].includes('-');
export function series(records, metric) {
  if (metric === 'cdn') {
    const maps = records.map(r => new Map(r.stats?.points || []));
    const dates = [...new Set(maps.flatMap(m => [...m.keys()]))].sort();
    // Never interpolate request totals. Also show wholly missing days within a short window.
    if (dates.length) {
      const first = Date.parse(dates[0]), last = Date.parse(dates.at(-1));
      if (last - first <= 366 * 86400000) {
        dates.length = 0;
        for (let t = first; t <= last; t += 86400000) dates.push(new Date(t).toISOString().slice(0,10));
      }
    }
    return dates.map(key => ({key, values:maps.map(m => m.get(key) ?? null)}));
  }
  const sets = records.map(({pkg}) => {
    const byYear = new Map();
    let start = Infinity, end = Number(pkg.capturedAt?.slice(0,4)) || 0;
    for (const v of pkg.versions) {
      if (!v.publishedAt) continue;
      const year = Number(v.publishedAt.slice(0,4));
      start = Math.min(year,start);
      end = Math.max(end,year);
      if (metric !== 'all' && prerelease(v.version) !== (metric === 'pre')) continue;
      if (!byYear.has(year)) byYear.set(year,[]);
      byYear.get(year).push(v);
    }
    return {byYear,start,end};
  });
  const rows = [];
  const end = Math.max(...sets.map(s=>s.end));
  for(let y=Math.min(...sets.map(s=>s.start)); y<=end; y++) {
    const versions = sets.map(s => y<s.start || y>s.end ? null : s.byYear.get(y) || []);
    rows.push({key:String(y),values:versions.map(v=>v?.length ?? null),versions});
  }
  return rows;
}
export function peak(rows, index) {
  return rows.reduce((best,r) => r.values[index] !== null && (!best || r.values[index] > best.values[index]) ? r : best, null);
}
export function milestones(pkg) {
  return pkg.versions.filter(v=>/^v?\d+\.0\.0$/.test(v.version) && v.publishedAt).reverse();
}
export function changes(a,b) {
  const rows = [];
  for(const [key,label] of [['dependencies','Runtime'],['peerDependencies','Peer'],['optionalDependencies','Optional'],['engines','Engine']]) {
    const left = new Map(Object.entries(a[key] || {})), right = new Map(Object.entries(b[key] || {}));
    for(const name of [...new Set([...left.keys(),...right.keys()])].sort()) {
      if(left.get(name)===right.get(name)) continue;
      rows.push({label,name,before:left.get(name) ?? null,after:right.get(name) ?? null,
        action:!left.has(name)?'Added':!right.has(name)?'Removed':'Changed'});
    }
  }
  return rows;
}

// Versions retain the normalized capture order (newest first, undated last).
export function versionSteps(versions,index) {
  if(!versions[index]?.publishedAt)return {older:-1,newer:-1};
  return {
    older:versions[index+1]?.publishedAt ? index+1 : -1,
    newer:versions[index-1]?.publishedAt ? index-1 : -1
  };
}
