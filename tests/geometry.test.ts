import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { calculateFit } from '../src/fit.ts'
import { plainLiner } from '../src/styles/plain.ts'
import { halfRoundLiner } from '../src/styles/halfRound.ts'
import { outerCarton } from '../src/styles/outerCarton.ts'
import { generateDielineDXF } from '../src/geometry/dxfExport.ts'

test('每个方向只扣一次并检查瓶身冲突', () => {
  assert.deepEqual(calculateFit([61, 61, 123], [55, 55, 118], [3, 3, 3]),
    { liner: [58, 58, 120], gap: [3, 3, 2], clashes: [] })
  assert.deepEqual(calculateFit([61, 61, 123], [59, 55, 121], [2.5, 3, 3]).clashes, ['长', '高'])
  assert.throws(() => calculateFit([NaN, 61, 123], [55, 55, 118], [3, 3, 3]))
  assert.throws(() => calculateFit([3, 61, 123], [55, 55, 118], [3, 3, 3]))
})

test('普通款改变三向尺寸时按面板重算，缺口保留指定直径', () => {
  const initial = plainLiner([97, 77, 147], 20)
  const changed = plainLiner([100, 62, 152], 20)
  assert.deepEqual(initial.layout.bounds, { width: 358, height: 311 })
  assert.deepEqual(changed.layout.bounds, { width: 334, height: 286 })
  assert.deepEqual(changed.layout.panels.map(({ w, h }) => [w, h]),
    [[100, 152], [100, 62], [62, 152], [100, 152], [100, 62], [62, 152]])
  assert.equal(changed.layout.foldLines.length, 5)
  assert.equal(initial.arcs[0].radius, changed.arcs[0].radius)
  assert.throws(() => plainLiner([10, 60, 100], 20))
})

test('半圆扣位成对落在短面内，可调整扣脚', () => {
  const half = halfRoundLiner([97, 77, 147], 20, 18, 9)
  assert.deepEqual(half.arcs.slice(1).map(({ center }) => center), [[140.5, 155.5], [314.5, 155.5]])
  assert.equal(half.layout.foldLines.length, 7)
  assert.throws(() => halfRoundLiner([97, 18, 147], 20, 18, 9))
  assert.throws(() => halfRoundLiner([97, 77, 147], 20, 18, 75))
})

test('外盒插舌四个圆角保持独立，外盒尺寸变化更新外围', () => {
  const sample = outerCarton([62, 42, 118])
  const changed = outerCarton([66, 45, 120])
  assert.equal(sample.layout.bounds.width, 232.4)
  assert.equal(sample.layout.bounds.height, 242.6)
  assert.equal(sample.layout.foldLines.length, 12)
  assert.equal(sample.arcs.length, 4)
  assert.equal(changed.layout.bounds.width - sample.layout.bounds.width, 14)
  assert.deepEqual(changed.arcs.map(({ radius }) => radius), [7.5, 7.5, 7.5, 7.5])
  assert.throws(() => outerCarton([16, 42, 118]))
})

test('四组外盒展开与本次修改前快照逐坐标一致', () => {
  const cases = [
    [[60,38,94], '44a4ecfda682453474495778f67f90e77fff81756f5d0e955ca1e8dff787f1e9'],
    [[62,42,121], '79df72f27b1d079c2cca2b0a0c11dcc1e2641333cc130f9db11cd0354eb1300e'],
    [[79.25,51.5,143.75], '127f8df1602dfe16d94942cb9221bfa941bbdb1f87550c272346055388cf1b3c'],
    [[133,103,152], '9fee46b9f521e8bbfff603a24baf8c47b96f87e0a8b9e8606809ed00c9d369c1'],
  ] as const
  for (const [[length,width,height], baseline] of cases) {
    const drawing = outerCarton([length,width,height-3])
    assert.equal(createHash('sha256').update(JSON.stringify(drawing)).digest('hex'), baseline)
  }
  const {layout:{foldLines}} = outerCarton([60,38,91])
  const bodyOrigin = foldLines.find(({a,b})=>a[0]===b[0])!.a[1]
  assert.ok(Math.abs(foldLines.find(({a,b})=>a[0]===b[0])!.b[1]-bodyOrigin-91)<1e-9)
  assert.ok(Math.abs(foldLines[1].a[1]-bodyOrigin-91.5)<1e-9)
})

test('DXF 使用 AutoCAD 2004 文件头并写入毫米、刀线、压痕和测试标记', () => {
  const { layout, arcs } = plainLiner([97, 77, 147], 20)
  const dxf = generateDielineDXF(layout, arcs)
  assert.match(dxf, /\$ACADVER\s+1\s+AC1018\s/)
  assert.match(dxf, /\$INSUNITS\s+70\s+4\s/)
  for (const name of ['CUT', 'FOLD', 'NOTICE', 'ARC', 'LINE']) assert.match(dxf, new RegExp('\n' + name + '\n'))
  assert.match(dxf, /DO NOT USE FOR PRODUCTION/)
  assert.match(dxf, /EOF\s*$/)
})
