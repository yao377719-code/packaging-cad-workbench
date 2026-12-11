import assert from 'node:assert/strict'
import test from 'node:test'
import { perforatedDown } from '../src/styles/perforatedDown.ts'
import { threePanelLiner } from '../src/styles/threePanel.ts'
import { buildLiner } from '../src/styles/catalog.ts'
import { actualSemicircleDiameters, semicircleLiner } from '../src/styles/halfRound.ts'
import { auditDualOpening } from '../src/geometry/auditDualOpening.ts'
import { auditLiner } from '../src/geometry/linerAudit.ts'
import { designLiner, fitMaterial } from '../src/design.ts'
import type { Arc, Size } from '../src/styles/plain.ts'
import type { DielineLayout, Point } from '../src/geometry/types.ts'

function checkClosedCut({layout,arcs}: {layout:DielineLayout;arcs:Arc[]}) {
  const edges = new Map<string,number>()
  const pointKey = (point:Point) => point.map(v=>v.toFixed(6)).join(',')
  const add = (point:Point) => {
    const key = pointKey(point)
    edges.set(key,(edges.get(key) ?? 0)+1)
  }
  for (const path of layout.cutOutline) for (let i=1;i<path.length;i++) {
    assert.notDeepEqual(path[i-1],path[i])
    add(path[i-1])
    add(path[i])
  }
  for (const arc of arcs) if (arc.end-arc.start !== 360) for (const angle of [arc.start,arc.end]) {
    const theta = angle*Math.PI/180
    add([arc.center[0]+arc.radius*Math.cos(theta),arc.center[1]+arc.radius*Math.sin(theta)])
  }
  const foldEnds = new Set(layout.foldLines.flatMap(({a,b})=>[pointKey(a),pointKey(b)]))
  for (const [point,degree] of edges) {
    assert.ok(degree===2 || degree===3 || (degree===1 && foldEnds.has(point)), point)
  }
}

test('三面折按企业参考生成两处长六边形槽，壁宽保持一致', () => {
  for (const size of [[86,69.5,138],[103,76,152],[35,24,98]] as Size[]) {
    const drawing = threePanelLiner(size,20)
    const slots = drawing.layout.cutOutline.filter(path=>path.length===7)
    assert.equal(slots.length,2)
    for (const path of slots) assert.deepEqual(path[0],path[6])
    assert.equal(drawing.layout.reverseFolds.length,7)
    assert.equal(drawing.arcs.length,2)
    assert.deepEqual(auditLiner(drawing,size,{size,circular:false}).errors,[])
  }
})

test('尺寸校验量取瓶身孔、瓶盖孔和真实压线', () => {
  const size:Size = [97,77,147]
  const bottle={size:[60,60,134] as Size,circular:true,capDiameter:32}
  const row=perforatedDown(size,20,bottle,13,2,{capHole:true})
  assert.deepEqual(auditDualOpening(row,size,bottle).errors,[])
  row.arcs[2].radius+=0.004
  assert.deepEqual(auditDualOpening(row,size,bottle).errors,[])
  row.arcs[2].radius+=0.002
  assert.ok(auditDualOpening(row,size,bottle).errors.some(e=>e.startsWith('孔径')))
  row.arcs[3].radius+=0.02
  assert.ok(auditDualOpening(row,size,bottle).errors.some(e=>e.includes('瓶盖孔')))
  const fold=row.layout.foldLines.find(line=>line.a[0]===line.b[0])!
  fold.a[0]+=0.02
  fold.b[0]+=0.02
  assert.ok(auditDualOpening(row,size,bottle).errors.some(e=>e.startsWith('B 面')))
})

test('双孔板按企业实测折片复算，孔按各自单边余量定位', () => {
  const measured:Size=[77.5,77.5,120]
  const bottle={size:[59,59,105] as Size,circular:true,capDiameter:30.5}
  const circle=perforatedDown(measured,20,bottle,15,2,{capHole:true,measured:{side:75.5,rise:10,reach:13}})
  assert.deepEqual(circle.arcs.slice(-2).map(a=>a.radius*2),[59.5,31])
  assert.deepEqual(circle.perforation.panelSize,[75.5,75.5])
  const upperReturn=circle.layout.reverseFolds[0]
  assert.equal(upperReturn.a[1]-circle.layout.foldLines.at(-1)!.a[1],75.5)
  assert.ok(circle.arcs.slice(-2).every(a=>a.center[0]===198.75))
  const [body,cap]=circle.arcs.slice(-2)
  assert.equal(body.center[1]+body.radius,circle.perforation.base.a[1])
  assert.equal(cap.center[1]-cap.radius-circle.perforation.press.a[1],22.25)
  for(const mount of ['B','D'] as const) {
    const size:Size=[97,77,147]
    const square={size:[58,42,121] as Size,circular:false,capDiameter:29}
    const row=perforatedDown(size,20,square,26,2,{mount,capHole:true})
    const checked=auditDualOpening(row,size,square)
    assert.deepEqual(checked.errors,[])
    assert.deepEqual(checked.opening,[58.5,42.5])
    assert.equal(checked.capOpening,29.5)
    assert.equal(row.perforation.mount,mount)
  }
})

test('常规挖孔下压仅在底片开孔，手选双孔参考款保留瓶盖孔',()=>{
  for (const circular of [true,false]) {
    const bottle={size:[60,60,134] as Size,circular,capDiameter:32}
    const fit=fitMaterial([100,80,150],bottle.size,'E')
    for (const selection of ['auto','perforatedDown'] as const) {
      const plan=designLiner(selection,fit,bottle)
      assert.deepEqual(plan.audit.opening,[60.5,60.5])
      assert.equal(plan.audit.capOpening,undefined)
      assert.equal(plan.drawing.perforation?.cap,undefined)
      const holes=circular ? plan.drawing.arcs.filter(arc=>arc.end-arc.start===360) :
        plan.drawing.layout.cutOutline.filter(path=>path.length===5 && path[0][0]===path[4][0] && path[0][1]===path[4][1])
      assert.equal(holes.length,1)
    }
    const reference=designLiner('dualReference',fit,bottle)
    assert.equal(reference.status,'待确认')
    assert.equal(reference.audit.capOpening,32.5)
  }
})

test('侧面半圆默认 Ø20，可调且狭窄侧面自动收小', () => {
  const size:Size = [50,30,100]
  const bottle = {size:[46,26,99] as Size,circular:false}
  const fit = fitMaterial([53,33,103],bottle.size,'E')
  const normal = buildLiner('half',fit,bottle)
  const calibrated = semicircleLiner(size,20,['B','C','D','E'],16)
  const small = semicircleLiner([30,14,24],15,['C'])
  assert.deepEqual(actualSemicircleDiameters(normal.arcs),[20])
  assert.deepEqual(actualSemicircleDiameters(calibrated.arcs),[16])
  assert.deepEqual(actualSemicircleDiameters(small.arcs),[4])
  assert.equal(normal.layout.foldLines.length,7)
  for (const [i,arc] of calibrated.arcs.slice(1).entries()) {
    const [[left,arcY],leftFoot] = calibrated.layout.cutOutline.slice(-8)[i*2]
    const [rightLeg,rightFoot] = calibrated.layout.cutOutline.slice(-8)[i*2+1]
    const crease = calibrated.layout.foldLines.slice(-4)[i]
    assert.deepEqual(crease.a,leftFoot)
    assert.deepEqual(crease.b,rightFoot)
    assert.equal(arcY-leftFoot[1],10)
    assert.equal(left,arc.center[0]-arc.radius)
    assert.equal(rightLeg[0],arc.center[0]+arc.radius)
    assert.deepEqual([arc.start,arc.end],[0,180])
  }
})
