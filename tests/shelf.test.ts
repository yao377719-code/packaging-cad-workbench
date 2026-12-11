import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateFit } from '../src/fit.ts'
import { generateDielineDXF } from '../src/geometry/dxfExport.ts'
import { shelfLiner } from '../src/styles/shelfLiner.ts'

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`)

test('原图试样的孔板尺寸、孔径和三支脚可复算', () => {
  // The filed blank is measured separately from the label on the photographed carton.
  const drawing = shelfLiner([67, 67, 116.75], 20, { size: [46, 46, 118], circular: true }, { roundClearance: -0.25 })
  assert.deepEqual(drawing.support, { opening: [45.75, 45.75], rise: 35, width: 65, depth: 65 })
  assert.equal(drawing.layout.foldLines.length, 6)
  const hinge=drawing.layout.foldLines.at(-1)!
  const [left,right,front]=drawing.layout.reverseFolds
  near(hinge.a[0], left.a[0])
  near(hinge.b[0], right.a[0])
  assert.deepEqual(left.b, front.a)
  assert.deepEqual(right.b, front.b)
  near(left.a[1] - left.b[1], 65)
  near(drawing.arcs[1].radius, 22.875)
  near(drawing.arcs[1].center[1]+drawing.arcs[1].radius,hinge.a[1])
})

test('同一外盒换圆柱瓶，孔径和孔板支脚高度跟随瓶身变化', () => {
  const first = shelfLiner([68, 68, 126], 20, { size: [40, 40, 101], circular: true })
  const second = shelfLiner([68, 68, 126], 20, { size: [48, 48, 116], circular: true })
  near(second.arcs[1].radius - first.arcs[1].radius, 4)
  near(second.support.rise - first.support.rise, 15 * 35 / 118)
  near(first.support.depth/2, first.layout.foldLines.at(-1)!.a[1]-first.arcs[1].center[1])
  near(second.arcs[1].center[1] - first.arcs[1].center[1], second.support.rise - first.support.rise - 4 + 12.75)
  assert.match(generateDielineDXF(second.layout, second.arcs), /\nCIRCLE\n/)
})

test('矩形开口分别根据瓶长、瓶宽生成闭合刀线，材料扣减不改变孔口余量', () => {
  const bottle = { size: [50, 35, 116] as [number, number, number], circular: false }
  for (const value of [3, 2.5, 2]) {
    const { liner } = calculateFit([74, 62, 144], bottle.size, [value, value, value])
    const drawing = shelfLiner(liner, 20, bottle)
    const slot = drawing.layout.cutOutline.at(-1)!
    assert.deepEqual(slot[0], slot[4])
    near(slot[1][0] - slot[0][0], 50.5)
    near(Math.abs(slot[2][1] - slot[1][1]), 35.5)
    near(drawing.support.width, 74 - value - 2)
  }
})

test('承托边过窄或瓶子过矮时明确拒绝出图', () => {
  assert.throws(() => shelfLiner([55, 55, 95], 15, { size: [50, 50, 80], circular: true }), /承托边/)
  assert.throws(() => shelfLiner([65, 65, 75], 20, { size: [40, 40, 12], circular: false }), /支脚高度/)
})
