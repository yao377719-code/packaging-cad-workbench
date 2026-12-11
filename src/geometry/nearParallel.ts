import type { DielineLayout, FoldLine } from './types'

export const parallelClearance=0.5
const epsilon=1e-7

// Adjacent segments sharing an endpoint do not occupy the same run.
export function countNearParallelLines(layout:DielineLayout) {
  const lines:FoldLine[]=[
    ...layout.foldLines,...layout.reverseFolds ?? [],
    ...layout.cutOutline.flatMap(path=>path.slice(1).map((b,i)=>({a:path[i],b}))),
  ]
  const vectors=lines.map(({a,b})=>{
    const dx=b[0]-a[0], dy=b[1]-a[1], length=Math.hypot(dx,dy)
    return {a,b,length,ux:dx/length,uy:dy/length}
  }).filter(line=>line.length>epsilon)
  let count=0
  for (const [i,{a,length,ux,uy}] of vectors.entries()) {
    for (let j=i+1;j<vectors.length;j++) {
      const other=vectors[j]
      if (Math.abs(ux*other.uy-uy*other.ux)>epsilon) continue
      const x=other.a[0]-a[0], y=other.a[1]-a[1]
      if (Math.abs(ux*y-uy*x)>=parallelClearance-epsilon) continue
      const start=x*ux+y*uy
      const end=start+(other.b[0]-other.a[0])*ux+(other.b[1]-other.a[1])*uy
      const overlap=Math.min(length,Math.max(start,end))-Math.max(0,Math.min(start,end))
      if (overlap>epsilon) count++
    }
  }
  return count
}
