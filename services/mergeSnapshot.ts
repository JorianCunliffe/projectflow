import {storeRows} from './collection';

// Apply only the fields a user changed to the latest committed organisation data.
const object = (v:any) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const equal = (a:any,b:any):boolean => Object.is(a,b) || (Array.isArray(a) && Array.isArray(b)
  ? a.length===b.length && a.every((v,i)=>equal(v,b[i]))
  : object(a) && object(b) && Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>equal(a[k],b[k])));

export function mergeSnapshot(base:any, desired:any, current:any, path='workspace'):any {
  if (equal(base,desired)) return current;
  if (equal(desired,current)) return current;
  // Firebase omits empty maps. Deleting the last displayed row must preserve rows added since load.
  if (desired === undefined && object(base) && object(current) &&
      Object.values(base).length > 0 && Object.values(base).every((row:any) => object(row) && typeof row.id === 'string')) {
    const remaining = mergeSnapshot(base, {}, current, path);
    return Object.keys(remaining).length ? remaining : undefined;
  }
  if (Array.isArray(desired) || Array.isArray(base)) {
    const rows = (v:any) => v == null ? [] : Array.isArray(v) ? v.filter(Boolean)
      : object(v) ? Object.values(v).filter(Boolean) : null;
    const was=rows(base), next=rows(desired), live=rows(current);
    if (was && next && live && [...was,...next,...live].every(row=>object(row)&&typeof row.id==='string')) {
      const earlier=new Map(was.map(t=>[t.id,t])), latest=new Map(live.map(t=>[t.id,t]));
      const edited=new Map(next.map(t=>[t.id,t]));
      const reorder = !equal(was.filter(t=>edited.has(t.id)).map(t=>t.id),next.filter(t=>earlier.has(t.id)).map(t=>t.id));
      const order = [...new Set((reorder ? [...next,...live] : [...live,...next]).map(t=>t.id))];
      return storeRows(current,order.map(id=>mergeSnapshot(earlier.get(id),edited.get(id),latest.get(id),path+'/'+id)).filter(v=>v!=null));
    }
  }
  if (object(base) && object(desired) && object(current)) {
    const result={...current};
    for (const k of new Set([...Object.keys(base),...Object.keys(desired)])) {
      const value=mergeSnapshot(base[k],desired[k],current[k],path+'/'+k);
      if (value===undefined) delete result[k]; else result[k]=value;
    }
    return result;
  }
  if (equal(base,current) || (current==null && base==null)) return desired;
  if (path.endsWith('/updatedAt') && typeof desired==='number' && typeof current==='number') return Math.max(desired,current);
  throw Error('Concurrent edit to '+path+'. Your changes are still on screen. Review the latest version before saving.');
}

