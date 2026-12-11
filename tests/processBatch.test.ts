import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { linerRules } from '../src/config/linerRules.ts'
import { designLiners, fitMaterial } from '../src/design.ts'
import { auditManufacturing } from '../src/geometry/auditManufacturing.ts'
import { generateDielineDXF } from '../src/geometry/dxfExport.ts'
import type { Point } from '../src/geometry/types.ts'
import type { StyleId } from '../src/styles/catalog.ts'
import type { Size } from '../src/styles/plain.ts'
import { randomCases } from './automaticCases.ts'
import type { AutomaticCase } from './automaticCases.ts'
import { partnerCases } from './partnerCases.ts'
import { assertDxf2004 } from './assertDxf2004.ts'

type Entity = {type:string;layer:string;coords:Map<number,string>}
type Segment = {a:Point;b:Point}
const epsilon=1e-7
const near=(a:number,b:number)=>Math.abs(a-b)<=0.01
const same=(a:Point,b:Point)=>near(a[0],b[0]) && near(a[1],b[1])
const num=(e:Entity,k:number)=>Number(e.coords.get(k))
const start=(e:Entity):Point=>[num(e,10),num(e,20)]
const end=(e:Entity):Point=>[num(e,11),num(e,21)]
const distance=(a:Point,b:Point)=>Math.hypot(b[0]-a[0],b[1]-a[1])

function readEntities(data:string) {
  const tokens=data.trim().split(/\r?\n/)
  const header=new Map<string,string>()
  const entities:Entity[]=[]
  let active=false
  let current:Entity|undefined
  for(let i=0;i<tokens.length;i+=2){
    const key=Number(tokens[i]),value=tokens[i+1].trim()
    if (key===9 && !active) header.set(value,tokens[i+3]?.trim())
    else if (key===2 && value==='ENTITIES') active=true
    else if (active && key===0 && value==='ENDSEC') break
    else if (active && key===0) {
      current={type:value,layer:'',coords:new Map()}
      entities.push(current)
    } else if (current) {
      if(key===8) current.layer=value
      current.coords.set(key,value)
    }
  }
  assert.ok(entities.some(e=>e.layer==='NOTICE' && e.type==='TEXT'))
  assert.ok(entities.every(e=>['LINE','ARC','CIRCLE','TEXT'].includes(e.type)))
  return {header,entities:entities.filter(e=>e.type!=='TEXT')}
}

function onSegment(p:Point,{a,b}:Segment) {
  const d=distance(a,b)
  return d>0 && Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/d<=0.01 &&
    [0,1].every(i=>p[i]>=Math.min(a[i],b[i])-0.01 && p[i]<=Math.max(a[i],b[i])+0.01)
}

function parallelOverlaps(segments:Segment[]) {
  const basis=segments.map(({a,b})=>{
    const length=distance(a,b)
    assert.ok(length>0)
    return {a,b,length,u:[(b[0]-a[0])/length,(b[1]-a[1])/length] as Point}
  })
  return basis.some(({a,length,u},i)=>basis.slice(i+1).some(other=>{
    if (Math.abs(u[0]*other.u[1]-u[1]*other.u[0])>epsilon) return false
    const offset=(other.a[0]-a[0])*u[1]-(other.a[1]-a[1])*u[0]
    if (Math.abs(offset)>=0.5-epsilon) return false
    const x=(other.a[0]-a[0])*u[0]+(other.a[1]-a[1])*u[1]
    const y=(other.b[0]-a[0])*u[0]+(other.b[1]-a[1])*u[1]
    return Math.min(length,Math.max(x,y))-Math.max(0,Math.min(x,y))>epsilon
  }))
}

const boundaries:AutomaticCase[]=[]
for(const circular of [false,true]) {
  for(const [i,gap] of [0,1,2,3,4,5,7,10,20,20.01,35].entries()){
    for(const [x,y] of [[0,0],[2,4],[8,7],[16,4],[19,18]]){
      const bottle:Size=circular?[52,52,83+i]:[58,43,92+i]
      const outer:Size=[bottle[0]+x+3,bottle[1]+y+3,bottle[2]+gap+3]
      boundaries.push({id:`边界-${boundaries.length+1}`,outer,bottle,circular,material:'E'})
    }
  }
}

const manual: (AutomaticCase & {style:StyleId})[]=[]
for(const circular of [false,true]) {
  const modes:[StyleId,number][]=[
    ['plain',5],['half',8],['extraBase',3],['extraTop',6],['down',14],['lift',30],
    ['threePanel',14],['perforatedDown',12],['dualReference',17],['oneTab',12],['adjacent',12],['shelf',25],
  ]
  for(const [style,headroom] of modes){
    const bottle:Size=circular?[48,48,110]:[57,44,110]
    manual.push({id:`款式-${style}-${circular?'圆':'方'}`,outer:[100,80,bottle[2]+headroom+3],
      bottle,circular,material:'E',style})
  }
}
const trials: (AutomaticCase & {style?:StyleId;inner?:{left:number;right:number}})[]=[]
for(const gap of [5,9,10,20]) {
  trials.push({id:`下压深度回归-${gap}`,outer:[100,80,113+gap],bottle:[60,54,110],circular:false,material:'E',style:'down'})
}
trials.push({id:'绿牌瓶 75×35×124.1',outer:[91.5,50.5,138],bottle:[75,35,124.1],circular:false,material:'E',style:'adjacent'})
for (const style of ['oneTab','adjacent',undefined] as const) {
  const name=style ?? 'auto'
  for (const delta of [2,3,4,10,11,20,20.01,30]) {
    trials.push({id:`试用-${name}-${delta}`,outer:[75,60,118+delta+3],bottle:[47,47,118],
      circular:true,material:'E',style})
  }
  trials.push({id:`实样-${name}`,outer:[65,63,108],bottle:[42,42,99],circular:false,material:'E',style})
  trials.push({id:`DXF实测复算-${name}`,outer:[65.5,63.5,109],bottle:[42,42,99],circular:false,material:'E',style})
}
for (const circular of [true,false]) for (const half of [9.99,10,10.01,14]) {
  trials.push({id:`孔边-${circular?'圆':'方'}-${half}`,outer:[80,45.5+2*half,124],bottle:circular?[40,40,110]:[46,40,110],
    circular,material:'E',style:'perforatedDown'})
}
for (const style of ['oneTab','adjacent',undefined] as const) for (const height of [58.49,58.5,68.5,78.5]) {
  trials.push({id:`扣位限高-${style ?? 'auto'}-${height}`,outer:[75,60,height],bottle:[47,47,height-3],
    circular:true,material:'E',style})
}
for (const right of [17,18.99,19,19.01]) {
  trials.push({id:`双扣手调-17-${right}`,outer:[75,60,132],bottle:[47,47,118],
    circular:true,material:'E',style:'adjacent',inner:{left:17,right}})
}
const largeStopCases: (AutomaticCase & {style:StyleId;panels:[number,number]})[] = [
  {id:'长方形 60×40',outer:[87,78,103],bottle:[60,40,100],circular:false,material:'E',style:'oneTab',panels:[62,42]},
  {id:'长方形 40×60，加盖',outer:[87,78,110],bottle:[40,60,100],circular:false,material:'E',style:'oneTab',panels:[42,62]},
  {id:'方瓶 42×42',outer:[65.5,63.5,109],bottle:[42,42,99],circular:false,material:'E',style:'oneTab',panels:[44,44]},
  {id:'圆瓶 Ø47',outer:[75,60,132],bottle:[47,47,118],circular:true,material:'E',style:'oneTab',panels:[49,49]},
  {id:'2026-12-02 实单 E 坑',outer:[60,38,124],bottle:[45.5,31.5,119.25],circular:false,material:'E',style:'oneTab',panels:[47.5,33.5]},
  {id:'2026-12-02 实单 E 坑特殊',outer:[60,38,124],bottle:[45.5,31.5,119.25],circular:false,material:'E-special',style:'oneTab',panels:[47.5,33.5]},
  {id:'2026-12-02 实单 F 坑',outer:[60,38,124],bottle:[45.5,31.5,119.25],circular:false,material:'F',style:'oneTab',panels:[46.5,32.5]},
  {id:'小数尺寸 E 坑',outer:[84.75,56.25,143.75],bottle:[56.25,42.125,137.375],circular:false,material:'E',style:'oneTab',panels:[58.25,44.125]},
  {id:'小数尺寸 F 坑',outer:[84.75,56.25,143.75],bottle:[56.25,42.125,137.375],circular:false,material:'F',style:'oneTab',panels:[57.25,43.125]},
  {id:'小数圆瓶 F 坑',outer:[70.5,60.25,125.75],bottle:[47.125,47.125,119.375],circular:true,material:'F',style:'oneTab',panels:[48.125,48.125]},
]
const mixedStopCases: (AutomaticCase & {style:StyleId;center:Point})[] = [
  {id:'组合扣位 E 坑',outer:[60,38,124],bottle:[45.5,31.5,119.25],circular:false,material:'E',style:'oneTabHalf',center:[125.25,60]},
  {id:'组合扣位 E 坑特殊',outer:[60,38,124],bottle:[45.5,31.5,119.25],circular:false,material:'E-special',style:'oneTabHalf',center:[126.75,60]},
  {id:'组合扣位 F 坑',outer:[60,38,124],bottle:[45.5,31.5,119.25],circular:false,material:'F',style:'oneTabHalf',center:[128.25,60]},
  {id:'组合扣位宽 C 面',outer:[78,47,127],bottle:[63,40,122],circular:false,material:'E',style:'oneTabHalf',center:[161.5,60]},
]
const sidePressCases:(AutomaticCase & {requiredPlans:string[]})[]=[]
for (const gap of [8,9,10,10.01,11,15,20]) {
  sidePressCases.push(
    {id:`侧压条-双扣与挖孔对照-${gap}`,outer:[91.5,50.5,127+gap],bottle:[75,35,124],circular:false,material:'E',
      requiredPlans:['大扣位＋下压条','双扣＋下压条','挖孔＋下压条']},
    {id:`侧压条-单扣位＋半圆-${gap}`,outer:[78,47,125+gap],bottle:[63,40,122],circular:false,material:'E',
      requiredPlans:gap>10 ? ['单扣位＋半圆','单扣位＋半圆＋下压条'] : ['单扣位＋半圆']},
    {id:`侧压条-半圆对照-${gap}`,outer:[68,47,125+gap],bottle:[63,40,122],circular:false,material:'E',
      requiredPlans:['3 个半圆＋下压条']},
  )
}
const liftWingCases:(AutomaticCase & {requiredPlans:string[]})[]=[
  {id:'12-06 半圆抬高实样',outer:[60.5,60.5,180],bottle:[55,55,64],circular:true,material:'E',
    requiredPlans:['2 个半圆＋抬高']},
  {id:'长方盒普通抬高',outer:[100,80,150],bottle:[97,77,110],circular:false,material:'E',
    requiredPlans:['抬高']},
  {id:'长方盒扣位和挖孔抬高',outer:[100,80,150],bottle:[80,62,110],circular:false,material:'E',
    requiredPlans:['挖孔＋抬高','大扣位＋抬高','双扣＋抬高']},
  {id:'单扣位半圆抬高',outer:[100,65,150],bottle:[70,58,110],circular:false,material:'E',
    requiredPlans:['大扣位＋抬高','单扣位＋半圆＋抬高']},
]
const manualLiftCases:(AutomaticCase & {style:StyleId;expectedPlans:string[]})[]=[
  ...[84.75,104,105].map((outerHeight):AutomaticCase & {style:StyleId;expectedPlans:string[]}=>({
    id:`手选普通抬高-${outerHeight}`,outer:[63.5,47,outerHeight],bottle:[37,37,81.5],circular:true,material:'E',
    style:'lift',expectedPlans:['普通型反折抬高'],
  })),
  {id:'手选挖孔抬高-104',outer:[63.5,47,104],bottle:[37,37,81.5],circular:true,material:'E',
    style:'perforatedLift',expectedPlans:['挖孔＋反折抬高']},
]
const automaticLiftRechecks:(AutomaticCase & {expectedPlans:string[]})[]=[
  {id:'自动选款-高度间隙19.5',outer:[63.5,47,104],bottle:[37,37,81.5],circular:true,material:'E',
    expectedPlans:['大扣位＋下压条','普通款']},
  {id:'自动选款-高度间隙20.5',outer:[63.5,47,105],bottle:[37,37,81.5],circular:true,material:'E',
    expectedPlans:['挖孔＋抬高','大扣位＋抬高']},
]
const addedRules={
  rectangularPanels:[linerRules.rectangularStop.singleWidth.source,linerRules.rectangularStop.singleWidth.directionSource,
    linerRules.rectangularStop.singleWidth.fDirectionSource,linerRules.rectangularStop.mixed.heightSource].join(' '),
  mixedStop:[linerRules.rectangularStop.mixed.source,linerRules.rectangularStop.mixed.narrowOuterSource,
    linerRules.rectangularStop.mixed.halfRoundSource,linerRules.rectangularStop.mixed.heightSource].join(' '),
  equalPanels:'早期扣位参考图方瓶 42×42，E 坑展开 88 mm。上一版试用 E 坑圆瓶 Ø47，展开 98 mm。F 坑按工艺对接人 2026-12-02 回复每片加 1 mm。',
  coverOnly:linerRules.rectangularStop.singleWidth.coverSource,
  centeredScore:linerRules.rectangularStop.symmetrySource,
  pressure:linerRules.downAdjustment.source,
  stopDown:linerRules.downAdjustment.source,
  sidePress:linerRules.sidePress.source,
  noSidePress:linerRules.sidePress.source,
  liftWing:linerRules.liftGeometry.wingSource,
  liftHeight:linerRules.liftGeometry.heightSource,
  levelLiftRim:linerRules.liftGeometry.levelRimSource,
  stopLiftClearance:linerRules.rectangularStop.height.liftClearanceSource,
  liftWingClosure:'12-10 线上回读发现抬高侧翼与 C/E 面底边断开。两侧连接须闭合且无重线。',
  manualLift:'12-09 实测确认手选普通抬高应画无孔抬高刀模，低于或等于 20 mm 提示，挖孔抬高单独选。',
  structure:'工艺对接人 2026-12-04 AutoCAD 2022 复制反馈，Autodesk DXF 公共组码及参考 DXF 宿主和布局结构。',
  dxf2004:'工艺对接人 2026-11-30 打样机另存反馈，AutoCAD 2004/LT2004 DXF。Autodesk DXF 文件头规范，AC1018，毫米单位 4。',
} as const

test('批量解析生成的 DXF 并逐项核对已确认工艺尺寸',()=>{
  const cases=[
    ...randomCases(256),...boundaries,
    ...partnerCases.map(({size,circular=false},i):AutomaticCase=>({id:`对接-${i+1}`,outer:[100,80,150],bottle:size,circular,material:'E'})),
    ...manual,...trials,...largeStopCases,...mixedStopCases,...sidePressCases,...liftWingCases,
    ...manualLiftCases,...automaticLiftRechecks,
  ]
  const totals={inset:0,joins:0,seat:0,centered:0,tangent:0,hole:0,rectangularPanels:0,equalPanels:0,mixedStop:0,coverOnly:0,dxf2004:0,pair:0,scoreOffset:0,
    pressure:0,structure:0,centeredScore:0,duplicate:0,height:0,topClearance:0,stopBase:0,stopDown:0,stopLift:0,position:0,symmetry:0,
    sidePress:0,noSidePress:0,liftWing:0,liftWingClosure:0,manualLift:0,liftHeight:0,levelLiftRim:0,stopLiftClearance:0}
  const rows:string[][]=[]
  let drawings=0
  let fallbackGroups=0
  let trialGroups=0
  let offsetWarnings=0
  for (const entry of cases) {
    const {id,outer,bottle:size,circular,material}=entry
    const fit=fitMaterial(outer,size,material)
    const inner='inner' in entry ? entry.inner : undefined
    const innerLeft=inner?.left ?? fit.liner[1]-size[circular?0:1]-2
    const innerRight=inner?.right ?? fit.liner[0]-size[0]-2
    const style=('style' in entry ? entry.style : undefined) ?? 'auto'
    const plans=designLiners(style,fit,{size,circular},{stopInnerWidths:inner})
    assert.ok(plans.length)
    if ('expectedPlans' in entry) assert.deepEqual(plans.map(plan=>plan.label),entry.expectedPlans,id)
    if ('requiredPlans' in entry) {
      for (const label of entry.requiredPlans) {
        const plan=plans.find(plan=>plan.label===label)
        assert.ok(plan,id+' '+label)
        if (label.endsWith('下压条')) assert.ok(near(plan.audit.downDepth!,fit.gap[2]-1),id+' '+label)
      }
    }
    if ('panels' in entry) assert.equal(plans[0].audit.stops.length,1,id)
    if (id.startsWith('2026-12-02')) {
      const auto=designLiners('auto',fit,{size,circular})[0]
      for (const plan of [plans[0],auto]) {
        assert.deepEqual(plan.audit.errors,[])
        assert.equal(plan.audit.stops[0].lines.length,7)
        assert.deepEqual(plan.audit.stops[0].footprint,[material==='F'?79:81,45])
      }
    }
    if ('center' in entry) {
      const auto=designLiners('auto',fit,{size,circular})
      assert.ok(auto.some(plan=>plan.label.startsWith('大扣位')),id)
      assert.deepEqual(auto.find(plan=>plan.label==='单扣位＋半圆')?.drawing.layout,plans[0].drawing.layout,id)
      assert.equal(plans[0].audit.stops.length,1,id)
    }
    const [length,width,height]=fit.liner
    const applicable=new Set<string>()
    const positionDeltas:number[]=[]
    for (const {drawing,audit,label,applied} of plans) {
      const where=id+' '+label
      assert.ok(audit.errors.every(error=>error==='扣位高度、底距与可用范围检查未通过'),where+' '+audit.errors.join(','))
      const dxf=generateDielineDXF(drawing.layout,drawing.arcs)
      const {header,entities}=readEntities(dxf)
      const lines=entities.filter(e=>e.type==='LINE')
      const layer=(name:string)=>lines.filter(x=>x.layer===name).map(e=>({a:start(e),b:end(e)}))
      const knife=layer('CUT'),fold=layer('FOLD'),reverse=layer('REVERSE')
      const curves=entities.filter(e=>e.type==='ARC')
      const all=[...knife,...fold,...reverse]
      const check=(rule:keyof typeof totals,result:boolean)=>{
        assert.ok(result,where+' '+rule)
        totals[rule]++
        applicable.add(rule)
      }
      check('dxf2004',header.get('$ACADVER')==='AC1018' && header.get('$INSUNITS')==='4' && entities.length>0)
      assertDxf2004(dxf)
      check('structure',true)
      if (style==='oneTab' || style==='oneTabHalf') check('coverOnly',!reverse.length && !drawing.perforation && !audit.opening && audit.baseCount===0)
      const cutAt=(p:Point)=>knife.some(line=>onSegment(p,line)) || curves.some(e=>[50,51].some(key=>{
        const t=num(e,key)*Math.PI/180
        const radius=num(e,40),[x,y]=start(e)
        return same(p,[x+radius*Math.cos(t),y+radius*Math.sin(t)])
      }))
      check('duplicate',!parallelOverlaps(all))
      const xFlap=length+width+6,yTop=(drawing.bodyBaseY??width+5)+height
      const verticalReverse=reverse.filter(({a,b})=>near(a[0],b[0]) && Math.max(a[1],b[1])>yTop+epsilon)
      const gap=fit.gap[2]
      const withSide=!!drawing.rectangularStops?.length && audit.downDepth!==undefined && gap>10 && gap<=20
      if (withSide) {
        const barHeight=gap-1
        const xSide=xFlap-(barHeight-1),yReverse=yTop-barHeight+width-2
        const exact=(p:Point,q:Point)=>distance(p,q)<epsilon
        const hasLine=(lines:Segment[],a:Point,b:Point)=>lines.some(s=>
          exact(s.a,a) && exact(s.b,b) || exact(s.a,b) && exact(s.b,a))
        // 侧条底边沿用 C 面顶边，可跨越多段相接的白刀线。上方已独立排查重叠。
        const bottomLength=knife.filter(({a,b})=>Math.abs(a[1]-yTop)<epsilon && Math.abs(b[1]-yTop)<epsilon)
          .reduce((total,{a,b})=>total+Math.max(0,Math.min(xFlap,Math.max(a[0],b[0]))-Math.max(xSide,Math.min(a[0],b[0]))),0)
        check('sidePress',verticalReverse.length===1 &&
          hasLine(verticalReverse,[xFlap,yTop],[xFlap,yReverse]) &&
          reverse.some(({a,b})=>exact(a,[xFlap,yReverse]) && Math.abs(b[1]-yReverse)<epsilon && b[0]>xFlap) &&
          hasLine(knife,[xFlap,yTop-barHeight],[xFlap,yTop]) &&
          hasLine(knife,[xFlap,yReverse],[xFlap,yReverse+barHeight]) &&
          hasLine(knife,[xSide,yTop],[xSide,yReverse]) &&
          hasLine(knife,[xSide,yReverse],[xFlap,yReverse]) &&
          Math.abs(bottomLength-(barHeight-1))<epsilon)
      } else {
        const sideCut=knife.some(({a,b})=>Math.abs(a[0]-b[0])<epsilon &&
          a[0]>length+5+epsilon && a[0]<length+width+5-epsilon &&
          Math.abs(Math.min(a[1],b[1])-yTop)<epsilon && Math.max(a[1],b[1])>yTop+epsilon)
        check('noSidePress',verticalReverse.length===0 && !sideCut)
      }
      if (reverse.length) check('joins',reverse.every(({a,b})=>cutAt(a) && cutAt(b)) && audit.manufacturing.join==='pass')
      const seats=drawing.seatedOpenings ?? []
      for (const [i,{hinge,direction,cut,panelDepth}] of seats.entries()) {
        const y=hinge.a[1]
        const x=(hinge.a[0]+hinge.b[0])/2
        const target=(i===1 ? audit.capOpening : size[0]+0.5)!
        const depth=i===1 || circular ? target : size[1]+0.5
        const centeredGap=(panelDepth-depth)/2
        const clearance=centeredGap>=10-1e-7 ? centeredGap : 0
        const edgeY=y+direction*clearance
        const attached=fold.some(s=>same(s.a,hinge.a)||same(s.b,hinge.a)) &&
          fold.some(s=>same(s.a,hinge.b)||same(s.b,hinge.b))
        if (circular) {
          const matches=entities.filter(e=>e.type==='CIRCLE' && near(start(e)[0],x) &&
            near((start(e)[1]-y)*direction-num(e,40),clearance))
          check('seat',attached && matches.length===1)
          check('hole',near(num(matches[0],40)*2,target))
        } else {
          const corners:Point[]=[[x-target/2,edgeY],[x+target/2,edgeY],
            [x+target/2,edgeY+direction*depth],[x-target/2,edgeY+direction*depth]]
          const edges= corners.map((a,n)=>({a,b:corners[(n+1)%4]}))
          check('seat',attached && (clearance ? fold.some(({a,b})=>same(a,hinge.a) && same(b,hinge.b)) :
            fold.some(({a,b})=>same(a,corners[0]) || same(b,corners[0]))) && typeof cut.pathIndex==='number')
          check('hole',edges.every(edge=>knife.some(({a,b})=>same(edge.a,a) && same(edge.b,b) ||
            same(edge.a,b) && same(edge.b,a))))
        }
        check(clearance ? 'centered' : 'tangent',audit.manufacturing.seat==='pass')
      }
      const inset=(hinge:Segment)=>near(Math.min(hinge.a[0],hinge.b[0]),length+width+6) &&
        near(Math.max(hinge.a[0],hinge.b[0]),2*length+width+4) && cutAt(hinge.a) && cutAt(hinge.b)
      const perfo=drawing.perforation
      if (style==='lift' || style==='perforatedLift') {
        const circles=entities.filter(entity=>entity.type==='CIRCLE')
        const manualWarning='当前高度间隙 ≤ 20 mm，常规建议下压，请打样确认'
        const hasWarning=plans[0].warning?.includes(manualWarning) ?? false
        const requestedLift=style==='lift'
          ? !perfo && !!drawing.foldPlates?.some(plate=>plate.end==='bottom') && !circles.length && !audit.opening
          : perfo?.pressDepth!==undefined && circles.length===1 && near(num(circles[0],40)*2,size[0]+.5)
        check('manualLift',requestedLift && hasWarning===(gap<=20))
      }
      if (style==='lift' || perfo?.pressDepth!==undefined || applied?.height==='lift' || drawing.stopHeightPlan==='lift') {
        const middle=perfo?.base ?? drawing.foldPlates?.find(plate=>plate.end==='bottom')?.hinge
        assert.ok(middle,where+' 缺少抬高中间折片')
        const [midLeft,midRight]=[middle.a[0],middle.b[0]].sort((a,b)=>a-b)
        const yTop=middle.a[1],yBottom=yTop-(width-2)
        const rimY=drawing.bodyBaseY??width+5
        const span=yTop-rimY
        const targetLift=Math.max(1,gap-linerRules.liftGeometry.deductionMm)
        const limit=perfo ? Math.min(width-2.5,height-3) : Math.max(style==='lift'?1:0,width-4.5)
        check('liftHeight',Math.abs(span-Math.min(targetLift,limit))<.001)
        const wingTop=Math.max(rimY,yBottom+(yTop-yBottom)/2)
        const expected=(a:Point,b:Point)=>knife.filter(line=>distance(line.a,a)<.001 && distance(line.b,b)<.001 ||
          distance(line.a,b)<.001 && distance(line.b,a)<.001).length===1
        check('liftWing',[[midLeft-span,midLeft],[midRight+span,midRight]].every(([outer,inner])=>{
          const bottom:Point=[outer,yBottom],corner:Point=[outer,wingTop]
          return expected(bottom,[inner,yBottom]) && expected(bottom,corner) && expected(corner,[inner,yTop])
        }))
        const leftOuter=midLeft-span,rightOuter=midRight+span
        check('liftWingClosure',audit.manufacturing.liftWingClosure==='pass' &&
          expected([length+5,rimY],[leftOuter,rimY]) &&
          expected([5+2*(length+width),rimY],[rightOuter,rimY]) && rimY>=yBottom)
        if (perfo) {
          const wallTop=rimY+height
          const [bc,cd,de,edge]=[length+5,length+width+5,2*length+width+5,2*(length+width)+5]
          check('levelLiftRim',expected([bc,wallTop],[cd,wallTop]) && expected([de,wallTop],[edge,wallTop]))
        }
        if(id==='12-06 半圆抬高实样') check('liftWing',yTop===115.5 && yBottom===60 && span===53 &&
          expected([62.5,62.5],[68,62.5]) && expected([235,62.5],[229.5,62.5]))
      }
      if (perfo) {
        check('inset',inset(perfo.base)&&inset(perfo.press) && near(perfo.panelSize[0],length-2) && near(perfo.panelSize[1],width-2))
        if(perfo.pressDepth!==undefined){
          check('pressure',near(perfo.press.a[1]-perfo.base.a[1],size[2]/2) && audit.manufacturing.deep==='pass')
        }
      }
      for(const plate of drawing.foldPlates ?? []) check('inset',inset(plate.hinge))
      if(drawing.form==='shelf') check('inset',inset(seats[0].hinge))
      if(drawing.form==='threePanel') {
        const bodyBase=curves.length && start(curves[0])[1]-height-width
        const cover=fold.find(({a,b})=>near(a[0],length+width+6) && near(b[0],2*length+width+4) && a[1]>bodyBase)
        check('inset',!!cover && inset(cover))
      }
      if(audit.manufacturing.pressure==='pass') {
        check('pressure',near(audit.downDepth!,drawing.perforation?.cap ? fit.gap[2] : Math.max(0,fit.gap[2]-1)))
      }
      if (drawing.rectangularStops?.length && style!=='oneTab' && drawing.stopHeightPlan) {
        if (gap>=2 && gap<=4) check('stopBase',audit.baseCount===(gap===4?2:1) && audit.manufacturing.height==='pass')
        if (gap>=5 && gap<=20) check('stopDown',near(audit.downDepth!,gap-1) &&
          audit.manufacturing.height==='pass' && audit.manufacturing.solid==='pass')
        if (gap>20) {
          const [plate]=drawing.foldPlates ?? []
          check('stopLift',!!plate && plate.end==='bottom' && near(plate.hinge.a[1]-(drawing.bodyBaseY ?? width+5),
            Math.min(gap-linerRules.liftGeometry.deductionMm,width-4.5)) && audit.manufacturing.height==='pass')
        }
      }
      const positions:number[]=[]
      for(const stop of drawing.rectangularStops ?? []){
        const liftTop=drawing.liftWings && drawing.foldPlates?.find(plate=>plate.end==='bottom')?.hinge.a[1]
        const base=drawing.bodyBaseY??width+5
        const bottom=liftTop===undefined ? Math.max(15,(drawing.wallTrim?.bottom ?? 0)+1.5) :
          Math.max(15,liftTop-base+10)
        const available=height-(drawing.wallTrim?.top ?? 0)-15-bottom
        const matchedReference=length===62.5 && width===60.5 && height===106 && size.join('×')==='42×42×99'
        const equal=circular || size[0]===size[1]
        const target=Math.min(matchedReference || stop.variant==='mixed' || stop.variant==='single' && !equal ? 45 : 60,available)
        const y=(drawing.bodyBaseY??width+5)+bottom
        const left=stop.replacementFolds[0].a[0],right=stop.replacementFolds[1].a[0]
        const spanAt=(z:number)=>knife.find(({a,b})=>near(a[1],z) && near(b[1],z) && near(a[0],left) && near(b[0],right))
        const lowerCut=spanAt(y),upperCut=spanAt(y+target)
        check('height',!!lowerCut && !!upperCut && target>0 && target<=60 && bottom>=15)
        if(liftTop!==undefined) check('stopLiftClearance',lowerCut!.a[1]-liftTop>=10-epsilon)
        const clear=height+(drawing.bodyBaseY??width+5)-upperCut!.a[1]
        check('topClearance',clear>=15-epsilon)
        const referenceX=stop.variant==='left'?5+length:stop.variant==='right'?5+2*length+width:5+length+width
        const halves=({a,b}:Segment)=>[referenceX-a[0],b[0]-referenceX]
        const lower=halves(spanAt(y)!),upper=halves(spanAt(y+target)!)
        check('symmetry',lower.every((value,i)=>near(value,upper[i])) && audit.manufacturing.symmetry==='pass')
        const scoreX=left+right-referenceX
        const score=fold.find(({a,b})=>Math.abs(a[0]-scoreX)<.001 && Math.abs(b[0]-scoreX)<.001 &&
          Math.min(a[1],b[1])<=y+epsilon && Math.max(a[1],b[1])>=y+target-epsilon)
        check('centeredScore',!!score)
        if(stop.variant==='single') {
          const allowance=fit.material==='F' ? 1 : 2
          const expected='panels' in entry ? entry.panels : [size[0]+allowance,size[circular?0:1]+allowance]
          const middle=left+expected[0]
          const vertical=(x:number)=>fold.filter(({a,b})=>near(a[0],x) && near(b[0],x))
          const covers=(x:number)=>vertical(x).some(({a,b})=>Math.min(a[1],b[1])<=y && Math.max(a[1],b[1])>=y+target-epsilon)
          const broken=(x:number)=>vertical(x).some(({b})=>near(b[1],y)) && vertical(x).some(({a})=>near(a[1],y+target))
          check(equal ? 'equalPanels' : 'rectangularPanels',near(lower[0],expected[1]) && near(lower[1],expected[0]) &&
            near(right-middle,expected[1]) && covers(middle) && (equal ? covers(referenceX) : broken(referenceX) && !covers(referenceX)))
        }
        if (stop.variant==='mixed') {
          const inner=fit.gap[0]-2,outerSpan=width<40?20:40
          const cx=(right+referenceX+length)/2,cy=y+target
          const leg=10
          const arc=curves.find(e=>near(num(e,50),0)&&near(num(e,51),180)&&same(start(e),[cx,cy]))
          const has=(lines:Segment[],a:Point,b:Point)=>lines.some(line=>same(line.a,a)&&same(line.b,b)||same(line.a,b)&&same(line.b,a))
          const r=arc ? num(arc,40) : 0
          check('mixedStop',near(lower[0],outerSpan) && near(lower[1],inner) &&
            has(fold,[left+inner,y],[left+inner,cy]) &&
            has(fold,[referenceX,base+(drawing.wallTrim?.bottom??0)],[referenceX,y]) &&
            has(fold,[referenceX,cy],[referenceX,yTop-(drawing.wallTrim?.top??0)]) &&
            r>0 && has(fold,[cx-r,cy-leg],[cx+r,cy-leg]) &&
            has(knife,[cx-r,cy],[cx-r,cy-leg]) && has(knife,[cx+r,cy],[cx+r,cy-leg]) &&
            (!('center' in entry) || near(r,10)&&same([cx-5,cy-width-5],entry.center)) && audit.manufacturing.semicircle==='pass')
        }
        if(stop.variant==='left' || stop.variant==='right'){
          const leftSide=stop.variant==='left'
          const cut=spanAt(y)!
          check('pair',near(distance(cut.a,cut.b),40+(leftSide ? innerLeft : innerRight)))
          const outerX=leftSide ? cut.a[0] : cut.b[0],innerX=leftSide ? cut.b[0] : cut.a[0]
          const inner=leftSide ? innerLeft : innerRight
          check('scoreOffset',near(Math.abs(score!.a[0]-outerX),inner))
          const seam=fold.find(({a,b})=>near(a[0],referenceX) && near(b[0],referenceX) && near(b[1],y))
          assert.ok(seam,where+' 盒面压线下段')
          const outerFaceX=leftSide ? 5 : 5+2*(length+width)
          const innerFaceX=5+length+width
          const distances=[outerX-outerFaceX,innerX-innerFaceX,outerX-seam.a[0],innerX-seam.a[0],
            score!.a[0]-outerX,score!.a[0]-seam.a[0],cut.a[1]-(drawing.bodyBaseY ?? width+5)].map(Math.abs)
          const expected=(leftSide ? [length-40,width-innerLeft,40,innerLeft,innerLeft,40-innerLeft,bottom] :
            [width-40,length-innerRight,40,innerRight,innerRight,40-innerRight,bottom]).map(Math.abs)
          check('position',distances.every((value,i)=>near(value,expected[i])))
          positions.push(distances[3])
        }
      }
      if (positions.length===2) {
        const delta=Math.abs(positions[0]-positions[1])
        check('position',near(delta,audit.positionDelta!) && audit.manufacturing.position===(delta<=2+epsilon?'pass':'fail'))
        positionDeltas.push(delta)
      }
      drawings++
    }
    const fallback=plans.some(plan=>plan.warning?.includes('基础展开'))
    const trial=plans.some(plan=>plan.warning==='请打样确认。' && plan.audit.stops.length)
    const overLimit=positionDeltas.some(delta=>delta>2+epsilon)
    if(fallback)fallbackGroups++
    if(trial)trialGroups++
    if(overLimit)offsetWarnings++
    rows.push([id,circular?'圆':'方',material,outer.join('×'),size.join('×'),String(plans.length),
      [...applicable].join(' / '),'通过',positionDeltas.length
        ? `${overLimit?'超差提示，仅供打样':'通过'}（${Math.max(...positionDeltas).toFixed(2)} mm）` : '不适用',
      fallback ? '基础展开可导出' : trial ? '扣位可导出，请打样确认' : '正常可导出',
      Object.entries(addedRules).filter(([key])=>applicable.has(key)).map(([key,source])=>`${key}｜${source}`).join(' / ')])
  }
  assert.ok(cases.length>=200)
  for(const [rule,total] of Object.entries(totals)) assert.ok(total>0,rule)
  assert.ok(offsetWarnings>0 && trialGroups>0)
  console.log(JSON.stringify({groups:cases.length,passed:rows.length,fallbackGroups,trialGroups,offsetWarnings,drawings,totals}))
  const headings=['用例','瓶型','材料','外盒 mm','瓶子 mm','方案数','适用检查','回归断言','双扣内侧差 ≤ 2 mm','可导出结果','新增规则来源']
  const csv=[headings,...rows].map(row=>row.map(value=>'"'+value.replaceAll('"','""')+'"').join(',')).join('\r\n')
  const output=new URL('../samples/2026-12-10抬高规则修正验收/',import.meta.url)
  mkdirSync(output,{recursive:true})
  writeFileSync(new URL('批量复测.csv',output),'\uFEFF'+csv+'\r\n')
})

test('切断侧翼连接后刀线检查报错',()=>{
  const bottle={size:[37,37,81.5] as Size,circular:true}
  const fit=fitMaterial([63.5,47,105],bottle.size,'E')
  const plan=designLiners('auto',fit,bottle).find(option=>option.label==='挖孔＋抬高')
  assert.ok(plan)
  assert.equal(plan.audit.manufacturing.liftWingClosure,'pass')
  const {drawing}=plan
  const {layout}=drawing
  const cuts=layout.cutOutline.flatMap(path=>path.slice(1).map((b,i)=>[path[i],b]))
  const isConnector=(point:Point,y:number)=>point[0]===90 && point[1]===y
  const disconnected=cuts.map(([a,b])=>{
    if (isConnector(a,49) && isConnector(b,27.5)) return [[90,48.5] as Point,b]
    if (isConnector(b,49) && isConnector(a,27.5)) return [a,[90,48.5] as Point]
    return [a,b]
  })
  assert.ok(disconnected.some((cut,i)=>cut.some((p,j)=>p!==cuts[i][j])))
  const result=auditManufacturing({...drawing,layout:{...layout,cutOutline:disconnected}},fit,bottle,plan.audit.opening)
  assert.equal(result.status.liftWingClosure,'fail')
  assert.ok(result.errors.includes('抬高侧翼切线闭合检查未通过'))
})
