/** Preserve Firebase collection keys for older workspaces and external consumers. */
export function storeRows(previous:any, rows:any[]) {
  if (!previous || Array.isArray(previous)) return rows;
  const keys=new Map(Object.entries(previous).map(([key,row]:[string,any])=>[row?.id,key]));
  const used=new Set(Object.keys(previous));
  const numeric=Object.keys(previous).every(k=>/^\d+$/.test(k));
  let next=numeric?Math.max(-1,...Object.keys(previous).map(Number))+1:0;
  return Object.fromEntries(rows.map(row=>{
    let key=keys.get(row.id);
    if (!key) {
      key=numeric?String(next++):String(row.id).replace(/[.#$/\[\]]/g,'_');
      while (used.has(key)) key += '_';
      used.add(key);
    }
    return [key,row];
  }));
}
