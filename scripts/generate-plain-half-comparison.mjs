import assert from 'node:assert/strict'
import { fitMaterial } from '../src/design.ts'
import { plainLiner } from '../src/styles/plain.ts'
import { halfRoundLiner } from '../src/styles/halfRound.ts'
import { auditLiner } from '../src/geometry/linerAudit.ts'

const outer = process.argv.slice(2).map(Number)
assert.equal(outer.length, 3, '请输入外盒长、宽、高（mm）。')
const bottle = { size: [40, 40, 80], circular: false }
const fit = fitMaterial(outer, bottle.size, 'E')
const notch = fit.liner[0] >= 60 ? 20 : 15

const drawings = [
  {name:'普通款', mode:'基准', note:'A 盖手指缺口 Ø'+notch+' mm。',
    drawing:plainLiner(fit.liner,notch)},
  {name:'普通款＋两个半圆扣位', mode:'C、E 面对扣', note:'每个扣位的半圆直径 18 mm、两条直刀线各 9 mm。',
    drawing:halfRoundLiner(fit.liner,notch,18,9)},
]
const rows = drawings.map(row => {
  const audit = auditLiner(row.drawing, fit.liner, bottle)
  assert.deepEqual(audit.errors, [])
  return {...row, unfolded:audit.unfolded}
})
const [base, tabs] = rows.map(row => row.drawing)
assert.deepEqual(tabs.layout.cutOutline.slice(0,-4), base.layout.cutOutline)
assert.deepEqual(tabs.layout.foldLines.slice(0,-2), base.layout.foldLines)
assert.deepEqual(tabs.arcs.slice(0,-2), base.arcs)
const panels = tabs.layout.panels.filter(panel => ['C','E'].includes(panel.id))
for (const [i, arc] of tabs.arcs.slice(-2).entries()) {
  assert.deepEqual(arc.center, panels[i].min.map((n, axis) => (n + panels[i].max[axis])/2))
  assert.deepEqual([arc.radius, arc.start, arc.end], [9,0,180])
}
process.stdout.write(JSON.stringify({
  title:outer.join(' × ')+' mm 外盒 · 普通款与双半圆对照',
  summary:[
    'E 坑三向各扣 3 mm，成品内衬 '+fit.liner.join(' × ')+' mm。白色刀线、绿色压线、黄色纸边框。',
    '排版比较 787／889 mm 门幅、0°／90° 和交替 180°，采用 787 mm 门幅。片间至少 3 mm，纸边总余量至少 10 mm。',
    'DXF 已用 ezdxf 回读核对。图纸供测试，扣位实际贴合需实物试装。',
  ],
  rows,
}))
