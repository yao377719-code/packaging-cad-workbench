import test from 'node:test'
import assert from 'node:assert/strict'
import { designLiners, fitMaterial } from '../src/design.ts'
import { auditManufacturing } from '../src/geometry/auditManufacturing.ts'
import { countNearParallelLines } from '../src/geometry/nearParallel.ts'
import { partnerCases } from './partnerCases.ts'

test('十组对接人回归案例均出图，核对已指定的推荐、贴面和备选',()=>{
  for(const {size,circular=false,expected,mount,alternative,stopTrial} of partnerCases) {
    const fit=fitMaterial([100,80,150],size,'E')
    const plans=designLiners('auto',fit,{size,circular})
    assert.ok(plans.length>=2 && plans.length<=3)
    if (expected) assert.equal(plans[0].label,expected,size.join('×'))
    if (mount) assert.equal(plans[0].drawing.perforation?.mount,mount)
    if (alternative) assert.equal(plans[1].label,alternative)
    if (stopTrial) {
      const large=plans.find(plan=>plan.label.startsWith('大扣位'))!
      assert.equal(large.warning,'请打样确认。')
      assert.equal(large.audit.stops[0].lines.length,7)
    }
    for(const plan of plans) assert.deepEqual(plan.audit.errors,[],plan.label)
  }
})

test('对接样品应用实样的跨面位置、底距和高度',()=>{
  const expected=[
    {index:2,seams:[179],stopHeight:45},
    {index:3,seams:[102,276],stopHeight:60},
    {index:5,seams:[179],stopHeight:45},
    {index:6,seams:[179],stopHeight:45},
    {index:8,seams:[179],stopHeight:60},
  ]
  for (const {index,seams,stopHeight} of expected) {
    const {size,circular=false}=partnerCases[index]
    const fit=fitMaterial([100,80,150],size,'E')
    const {drawing,audit}=designLiners('auto',fit,{size,circular}).find(plan=>
      plan.audit.stops.length===seams.length && (seams.length!==1 || plan.label.startsWith('大扣位')))!
    const stops=drawing.rectangularStops!
    assert.deepEqual(stops.map(stop=>stop.seam?.a[0]),seams)
    for (const stop of audit.stops) {
      assert.equal(stop.height,stopHeight)
      assert.equal(stop.bottomClearance,15)
      assert.equal(stop.maxDeviation,0)
    }
  }
  const size=partnerCases[2].size
  const [differentLiner]=designLiners('auto',fitMaterial([100,95,150],size,'E'),{size,circular:false})
  assert.equal(differentLiner.applied?.height,'down')
  assert.equal(differentLiner.audit.downDepth,6)
  assert.equal(differentLiner.drawing.rectangularStops?.[0].seam.a[0],194)
  assert.deepEqual(differentLiner.audit.stops[0].panelWidths,{left:90,right:74})
  assert.equal(differentLiner.audit.stops[0].maxDeviation,0)
  const shortSize=partnerCases[4].size
  const shortFit=fitMaterial([100,80,150],shortSize,'E')
  const shortPlans=designLiners('auto',shortFit,{size:shortSize,circular:false})
  assert.equal(shortPlans[0].label,'挖孔＋抬高')
  const shortStops=shortPlans.find(plan=>plan.audit.stops.length===2)?.audit.stops
  assert.deepEqual(shortStops?.map(stop=>[stop.bottomClearance,stop.height]),[[82.5,49.5],[82.5,49.5]])
})

test('挖孔按单边余量居中或贴靠 D 面，大高度差孔落在上片',()=>{
  for (const index of [1,4,7,9]) {
    const {size,circular=false}=partnerCases[index]
    const fit=fitMaterial([100,80,150],size,'E')
    const [{drawing,audit}]=designLiners('auto',fit,{size,circular})
    const {panelSize,pressDepth,supportHeight,base,press}=drawing.perforation!
    assert.deepEqual(panelSize,[95,75])
    assert.deepEqual(audit.opening,[size[0]+0.5,size[1]+0.5])
    const holeY=circular ? drawing.arcs.find(arc=>arc.end-arc.start===360)!.center[1] :
      drawing.layout.cutOutline.find(path=>path.length===5 && path[0][0]===path[4][0] && path[0][1]===path[4][1])!
        .map(point=>point[1]).sort((a,b)=>a-b).filter((_,i)=>i===0||i===4).reduce((a,b)=>a+b)/2
    if (fit.gap[2]>20) {
      assert.equal(pressDepth,size[2]/2)
      assert.equal(base.a[1],82+supportHeight!)
      assert.equal(press.a[1]-base.a[1],size[2]/2)
      assert.equal(holeY,press.a[1]+(index===9 ? panelSize[1] : size[1]+0.5)/2)
    } else {
      assert.equal(pressDepth,undefined)
      assert.equal(holeY,base.a[1]-(size[1]+0.5)/2)
    }
  }
})

test('半圆 D、C、E、B 顺序、居中和手动高度均落在实体上',()=>{
  const size:[number,number,number]=[93,73,145]
  const fit=fitMaterial([100,80,150],size,'E')
  const draw=(height?:number)=>designLiners('auto',fit,{size,circular:false},{semicircleHeight:height})[0].drawing
  const arcs=draw().arcs.filter(arc=>arc.feature==='semicircleTab')
  assert.deepEqual(arcs.map(a=>a.center[0]),[227.5,140.5,314.5,53.5])
  assert.ok(arcs.every(a=>a.radius===10 && a.center[1]===165.5))
  assert.ok(draw(35).arcs.filter(a=>a.feature==='semicircleTab').every(a=>a.center[1]===127))
})

test('自动检查以刀线和压线实测，能检出破坏的折片、孔、半圆和扣位',()=>{
  const expected=[
    ['panel','semicircle','solid'],['panel','hole','solid'],['panel','stop','solid'],['panel','stop','solid','pair'],
    ['panel','hole','deep','liftWingClosure'],['stop'],['panel','stop','solid'],['panel','hole','solid'],
    ['panel','stop','solid'],['panel','hole','deep','liftWingClosure'],
  ]
  for (const [i,{size,circular=false}] of partnerCases.entries()) {
    const bottle={size,circular}
    const fit=fitMaterial([100,80,150],size,'E')
    const stopCount=expected[i].includes('pair') ? 2 : expected[i].includes('stop') ? 1 : 0
    const {drawing,audit}=designLiners('auto',fit,bottle).find(plan=>plan.audit.stops.length===stopCount)!
    const verify=()=>auditManufacturing(drawing,fit,bottle,audit.opening).status
    const extra=['duplicate','height',...(i===5?[]:['join']),...([0,1,2,3,6,7,8].includes(i)?['pressure']:[]),
      ...([1,4,7,9].includes(i)?['seat']:[]),...([2,3,5,6,8].includes(i)?['lines','symmetry']:[])]
    assert.deepEqual(Object.keys(audit.manufacturing).filter(key=>audit.manufacturing[key]==='pass').sort(),
      [...expected[i],...extra].sort(),size.join('×'))
    const plate=drawing.foldPlates?.[0]
    if (plate) {
      plate.hinge.b[0]-=1
      assert.equal(verify().panel,'fail')
      plate.hinge.b[0]+=1
    }
    if (audit.opening) assert.equal(auditManufacturing(drawing,fit,bottle,[size[0],size[1]]).status.hole,'fail')
    const tab=drawing.arcs.find(arc=>arc.feature==='semicircleTab')
    if (tab) {
      tab.radius-=1
      assert.equal(verify().semicircle,'fail')
    }
    const lock=drawing.rectangularStops?.[0]
    if (lock) {
      lock.replacementFolds[1].a[0]+=1
      lock.replacementFolds[1].b[0]+=1
      assert.equal(verify().lines,'fail')
      if (lock.variant!=='single') assert.equal(verify().pair,'fail')
    }
  }
  for(const i of [1,4,7,9]){
    const {size,circular=false}=partnerCases[i]
    const fit=fitMaterial([100,80,150],size,'E')
    const bottle={size,circular}
    const [{drawing,audit}]=designLiners('auto',fit,bottle)
    const {base:lower,press:upper}=drawing.perforation!
    const deep=fit.gap[2]>20
    const plate=deep ? lower : upper
    drawing.arcs.push({center:[(plate.a[0]+plate.b[0])/2,plate.a[1]+(deep?-10:10)],radius:2,start:0,end:360})
    assert.equal(auditManufacturing(drawing,fit,bottle,audit.opening).status[deep?'deep':'solid'],'fail')
  }
})

test('重复线检查贯穿刀线、压线与反折线，连续但无重叠的线段可保留',()=>{
  const size=partnerCases[3].size
  const fit=fitMaterial([100,80,150],size,'E')
  const {drawing:{layout,rectangularStops}}=designLiners('auto',fit,{size,circular:false}).find(plan=>plan.audit.stops.length===2)!
  const {a:[x,y0],b:[,y1]}=rectangularStops![0].replacementFolds[1]
  assert.equal(countNearParallelLines(layout),0)
  layout.cutOutline.push([[x+0.2,y0],[x+0.2,y1]])
  assert.equal(countNearParallelLines(layout),1)
  layout.cutOutline.pop()
  layout.cutOutline.push([[x+0.5,y0],[x+0.5,y1]],[[x,y1],[x,y1+1]])
  assert.equal(countNearParallelLines(layout),0)
})
