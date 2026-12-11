import type { Size } from '../styles/plain'
export type StopBoundary='BC'|'DE'

interface Fitting {
  bottle: Size
  circular?:boolean
  windows?: {axis:0|1; boundary:StopBoundary}[]
  threePanelAlternate?:boolean
}

// Factory feedback for the 100 × 80 × 150 E-flute samples.
const sampleLiner:Size=[97,77,147]
const fittings:Fitting[]=[
  {bottle:[88,72,140],windows:[{axis:0,boundary:'BC'}]},
  {bottle:[80,72,140],windows:[{axis:0,boundary:'BC'},{axis:0,boundary:'DE'}]},
  {bottle:[95,50,137],windows:[{axis:1,boundary:'BC'},{axis:1,boundary:'DE'}]},
  {bottle:[60,60,137],circular:true,threePanelAlternate:true},
]

export function findLinerFitting(liner:Size,bottle:Size,circular:boolean) {
  const same=(a:Size,b:Size)=>a.every((value,index)=>Math.abs(value-b[index])<1e-6)
  if (same(liner,sampleLiner)) return fittings.find(fitting=>!!fitting.circular===circular && same(fitting.bottle,bottle))
}
