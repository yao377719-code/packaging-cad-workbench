
import {fitMaterial} from '../src/design.ts'
import {styles} from '../src/styles/catalog.ts'
import {automaticOptions} from '../src/styles/automaticLiner.ts'
import {drawHeightLiner} from '../src/styles/heightLiner.ts'
import {halfRoundLiner} from '../src/styles/halfRound.ts'
import {auditDualOpening} from '../src/geometry/auditDualOpening.ts'
import {auditManufacturing} from '../src/geometry/auditManufacturing.ts'

const bottle={size:[40,40,80],circular:false}
const outer=[60,60,100]
const fit=fitMaterial(outer,bottle.size,'auto')
const notch=15
const offset=fit.gap[2]-fit.thickness
const rows=[]
function push(name,drawing,note,mode,expectedTabs){
  const points=auditDualOpening(drawing,fit.liner,bottle)
  const mfg=auditManufacturing(drawing,fit,bottle,points.opening,expectedTabs ? 18 : undefined,expectedTabs)
  const errors=[...points.errors,...mfg.errors]
  if(errors.length) throw new Error(name+'：'+errors.join('；'))
  rows.push({name,mode,note,unfolded:points.unfolded,opening:points.opening,downDepth:mfg.downDepth,
    stops:mfg.stops.map(x=>x.height),drawing:{layout:drawing.layout,arcs:drawing.arcs}})
}
function catalog(id,name,note,mode){
  push(name,styles[id].build(fit.liner,notch,bottle,fit),note,mode)
}
catalog('plain','普通型','基准对照。三向总间隙均 17 mm。','对照')
push('普通型＋两个半圆扣位',halfRoundLiner(fit.liner,notch,18,9),
  '按正式参考图复用 C／E 对扣拓扑，沿用实样 Ø18 mm、直刀线 9 mm。同一轴对扣，另一轴和高度仍有间隙。','对照')
push('普通型加底部',drawHeightLiner(fit.liner,notch,{bottom:{offset,reverse:false}}),
  '折片偏移 15 mm。17 mm 高度差超出项目常规加底区间，供折叠对照。','超范围试图')
push('普通型加盖子',drawHeightLiner(fit.liner,notch,{top:{offset,reverse:false}}),
  '折片偏移 15 mm。17 mm 高度差超出项目常规加盖区间，供折叠对照。','超范围试图')
catalog('down','普通型反折下压','按现行工艺下压量 17 mm；横向仍需定位。','对照')
push('普通型反折抬高',drawHeightLiner(fit.liner,notch,{bottom:{offset,reverse:true}}),
  '按技能反折公式得抬高折片偏移 15 mm。现行项目在高度差超过 20 mm 时才推荐抬高。','超范围试图')
catalog('threePanel','三面折＋下压','现有三面折结构，叠加 17 mm 下压；需实物折装确认。','对照')
catalog('shelf','孔板卡槽','瓶身方孔 40.5 × 40.5 mm；装瓶限位需试装。','对照')
const [hole,stops]=automaticOptions(fit,bottle,notch)
push('挖孔＋反折下压',hole.drawing,'贴 D 面；瓶身方孔 40.5 × 40.5 mm，实测下压 17 mm。','自动首选')
catalog('oneTab','大扣位＋下压','单个矩形大扣位；实测扣高 48 mm。项目宽向大扣位入口在本例与此款同图。','对照')
push('双矩形扣位＋下压',stops.drawing,'两只矩形扣位，实测扣高 48 mm，下压 17 mm。与手动双扣入口同图。','自动备选')
const signature=x=>JSON.stringify([x.layout.cutOutline,x.layout.foldLines,x.layout.reverseFolds,x.arcs])
for(const [id,row] of [['widthTab',9],['adjacent',10],['perforatedDown',8]]){
  if(signature(styles[id].build(fit.liner,notch,bottle,fit))!==signature(rows[row].drawing)) throw Error('款式不同：'+id)
}
process.stdout.write(JSON.stringify(rows))
