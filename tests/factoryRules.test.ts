import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { bottleHoleClearance } from '../src/config/linerRules.ts'
import { selectLinerRules, type SideRule } from '../src/config/selectLinerRules.ts'
import { designLiners, fitMaterial, type Material } from '../src/design.ts'
import { generateDielineDXF } from '../src/geometry/dxfExport.ts'
import type { Size } from '../src/styles/plain.ts'

const heights = [0,1,1.5,2,3,3.5,4,4.5,5,7,8,9,9.5,10,12,20,20.01]
const horizontal = [0,2,4,10,15]
const axes = ['length','width'] as const
const ruleText = ({kind,count}:SideRule) => kind==='none' ? '无' : `${count}${kind==='stop'?'扣':'半圆'}`

interface Case {
  id:string
  gaps:Size
  circular:boolean
  bottle:Size
  material:Exclude<Material,'auto'>
  expectFallback?:boolean
}

const matrix:Case[] = []
for (const circular of [false,true]) for (const height of heights) {
  for (const length of horizontal) for (const width of horizontal) {
    matrix.push({
      id:`${circular?'圆':'方'}-${length}-${width}-${height}`,
      gaps:[length,width,height],circular,bottle:circular?[60,60,134]:[60,54,134],material:'E',
    })
  }
}
matrix.push(
  {id:'方-三面折备选',gaps:[26,15,12],circular:false,bottle:[60,54,134],material:'E'},
  {id:'方-挖孔',gaps:[26,24,12],circular:false,bottle:[60,54,134],material:'E-special'},
  {id:'圆-挖孔',gaps:[26,24,12],circular:true,bottle:[60,60,134],material:'F'},
  {id:'小数高度间隙',gaps:[0,0,4.25],circular:false,bottle:[60,54,134],material:'E'},
  {id:'狭小盒反折受限',gaps:[4,4,12],circular:false,bottle:[2,1,1],material:'E',expectFallback:true},
  {id:'大间隙长扣受限',gaps:[35,0,2],circular:false,bottle:[50,10,8],material:'E',expectFallback:true},
)

test('厂长规则的端点、半圆窗口和三面／四面默认摆位', () => {
  assert.deepEqual(heights.map(height=>selectLinerRules([0,0,height],false).height.plans),
    [['plain'],['plain'],['plain'],['addBase'],['addBase'],['addBase'],['twoBases'],['twoBases'],
      ['down'],['down'],['down'],['down'],['down'],['down'],['down'],['down'],['lift']])
  assert.deepEqual(horizontal.map(gap=>ruleText(selectLinerRules([gap,0,0],false).length)),
    ['无','1半圆','2半圆','1扣','1扣'])
  assert.equal(selectLinerRules([26,15,12],false).openFaces,3)
  assert.equal(selectLinerRules([26,15,12],false).overall,'perforated')
  assert.equal(selectLinerRules([26,24,12],false).overall,'perforated')
  assert.equal(selectLinerRules([26,24,12],true).overall,'perforated')
  assert.equal(selectLinerRules([26,9,12],true).overall,'wall')
  assert.deepEqual(selectLinerRules([0,0,20],true).height.plans,['down'])
  assert.deepEqual(selectLinerRules([0,0,20.01],true).height.plans,['lift'])
  assert.equal(selectLinerRules([0,0,7],true).height.confirmation,'已明确')
})

test('高度 × 水平间隙规则回归，逐组检查推荐实体并记录受限时的替代方案', () => {
  const rows = [[
    '用例','瓶型','坑型','内衬总间隙（长×宽×高 mm）','规则编号','预期总体','预期高度',
    '预期长向','预期宽向','推荐方案','推荐状态','实际高度','实际长向','实际宽向','全部方案（含状态）','推荐兜底','对比',
  ]]
  for (const entry of matrix) {
    const {id,gaps,circular,bottle,material,expectFallback=false} = entry
    const deductions = material==='F' ? [2,2,2] : material==='E-special' ? [2.5,2.5,3] : [3,3,3]
    const outer = bottle.map((value,index)=>value+gaps[index]+deductions[index]) as Size
    const fit = fitMaterial(outer,bottle,material)
    assert.deepEqual(fit.gap,gaps)
    const rule = selectLinerRules(gaps,circular)
    const plans=designLiners('auto',fit,{size:bottle,circular})
    const best = plans[0]
    assert.ok(plans.length>=2 && plans.length<=3,id)
    for (const plan of plans) {
      assert.deepEqual(plan.audit.errors,[],id+' '+plan.label)
      assert.ok(plan.drawing.layout.cutOutline.length && plan.drawing.layout.foldLines.length,id)
      assert.match(generateDielineDXF(plan.drawing.layout,plan.drawing.arcs),/\nEOF\s*$/,id)
      const {position,...checks}=plan.audit.manufacturing
      assert.ok(!Object.values(checks).includes('fail'),id)
      assert.equal(position,plan.drawing.rectangularStops?.length===2
        ? Math.abs(gaps[0]-gaps[1])<=2 ? 'pass' : 'fail' : 'na',id)
    }
    if (rule.overall==='perforated' && best.audit.opening) {
      const [length,width] = best.audit.opening
      assert.ok(Math.abs(length-bottle[0]-bottleHoleClearance)<1e-6,id)
      assert.ok(Math.abs(width-bottle[1]-bottleHoleClearance)<1e-6,id)
    }
    const actual = best.applied!
    if (expectFallback) assert.equal(best.nearest,true,id)
    if (!best.nearest) {
      assert.ok(actual.height && rule.height.plans.some(height=>height===actual.height),id)
      if (actual.overall==='wall') for (const axis of axes) assert.deepEqual(actual[axis],rule[axis],id+' '+axis)
    }
    const overallName = (kind:typeof rule.overall) => ({wall:'普通壁面',perforated:'挖孔'})[kind]
    rows.push([
      id,circular?'圆瓶':'方瓶',material,gaps.join('×'),rule.height.id,overallName(rule.overall),
      rule.height.plans.join(' / '),ruleText(rule.length),ruleText(rule.width),best.label,best.status,
      actual.height ?? '整体结构',ruleText(actual.length),ruleText(actual.width),
      plans.map(plan=>`${plan.label}（${plan.status}${plan.nearest?'，兜底':''}）`).join('；'),
      best.nearest?'是':'否',best.nearest?'空间受限':'一致',
    ])
  }
  const output = new URL('../samples/',import.meta.url)
  mkdirSync(output,{recursive:true})
  const file = new URL('内衬规则回归.csv',output)
  const csv = rows.map(row=>row.map(value=>'"'+value.replaceAll('"','""')+'"').join(',')).join('\r\n')
  writeFileSync(file,'\uFEFF'+csv+'\r\n')
})
