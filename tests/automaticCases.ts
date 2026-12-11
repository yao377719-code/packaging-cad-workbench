import type { Material } from '../src/design'
import type { Size } from '../src/styles/plain'

export interface AutomaticCase {
  id: string
  outer: Size
  bottle: Size
  circular: boolean
  material: Material
}

export const specifiedCases: AutomaticCase[] = [
  [[100,80,150],[88,72,140]],
  [[100,80,150],[80,72,140]],
  [[100,80,150],[60,60,134]],
  [[88,72,140],[60,60,134]],
  [[100,78,150],[46,56,34]],
].map(([outer,bottle],i)=>({id:`指定-${i+1}`,outer:outer as Size,bottle:bottle as Size,circular:false,material:'auto'}))

specifiedCases.push({
  id:'指定-圆瓶',outer:[100,80,150],bottle:[60,60,134],circular:true,material:'auto',
})

export function randomCases(count=50): AutomaticCase[] {
  let seed = 241124
  const integer = (min:number,max:number) => {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0
    return min + Math.floor(seed/(2**32)*(max+1-min))
  }
  const materials = ['E','E-special','F','auto'] as const
  return Array.from({length:count},(_,i)=>{
    const material = materials[i%materials.length]
    const circular = i%4 === 0 || i%7 === 0
    const compact = i%6 === 0
    const bottleLength = compact ? integer(1,19) : integer(20,110)
    const bottle: Size = [bottleLength,circular ? bottleLength : integer(1,110),compact ? integer(1,20) : integer(24,240)]
    const gaps: Size = [integer(1,30),integer(1,30),integer(1,30)]
    const selected = material === 'auto' ? (Math.min(...gaps)<2 ? 'F' : 'E') : material
    const deduction = selected === 'F' ? [2,2,2] : selected === 'E-special' ? [2.5,2.5,3] : [3,3,3]
    const outer = bottle.map((value,i)=>value+gaps[i]+deduction[i]) as Size
    return {id:`随机-${String(i+1).padStart(2,'0')}`,outer,bottle,circular,material}
  })
}
