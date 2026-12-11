// 工艺配置。长度单位均为 mm。修改后运行 npm test，再重新构建发布。
export type HeightPlan = 'plain' | 'addBase' | 'twoBases' | 'lift' | 'down'
export type ValidationStatus = '已验证' | '待验证' | '未验证'
type FactoryHeightRule = {
  id: string
  max: number
  includeMax: boolean
  plans: HeightPlan[]
  confirmation: '已明确' | '待确认'
  note: string
}

const downFrom=5
const liftAbove=20

export const linerRules = {
  // 按从小到大的顺序匹配。Infinity 表示无上限。
  height: [
    {id:'H0',max:1,includeMax:true,plans:['plain'],confirmation:'已明确',note:'0–1 mm 用普通款。'},
    {id:'H0a',max:2,includeMax:false,plans:['plain'],confirmation:'待确认',note:'1 与 2 mm 之间暂用普通款。'},
    {id:'H1',max:3,includeMax:true,plans:['addBase'],confirmation:'已明确',note:'2–3 mm 加一个底。'},
    {id:'H1a',max:4,includeMax:false,plans:['addBase'],confirmation:'待确认',note:'3 与 4 mm 之间暂加一个底。'},
    {id:'H2',max:4,includeMax:true,plans:['twoBases'],confirmation:'已明确',note:'4 mm 加两个底。'},
    {id:'H2a',max:downFrom,includeMax:false,plans:['twoBases'],confirmation:'待确认',note:'4 与 5 mm 之间暂加两个底。'},
    {id:'H3',max:liftAbove,includeMax:true,plans:['down'],confirmation:'已明确',note:'5–9 mm 正常下压、10–20 mm 下压条，按原深度抬高 1 mm，下压片不开孔。'},
    {id:'H4',max:Infinity,includeMax:true,plans:['lift'],confirmation:'已明确',note:'超过 20 mm 用抬高，下片无孔，上片中心开孔。'},
  ] as FactoryHeightRule[],
  downFrom,
  downAdjustment: {
    deltaMm:-1,
    source:'工艺对接人 2026-12-04「下压高度好像每次都多压深了 1mm」「现在的基础上调高 1mm」。',
    liftPress:'抬高款的下压片仍用瓶高 ÷ 2，待确认。',
  },
  sidePress: {
    thresholdMm:10,
    includeThreshold:false,
    useAdjustedHeight:false,
    widthReductionMm:1,
    note:'边界含不含 10mm 待确认，是否按调高后的下压条高度判断待确认。默认按高度间隙 > 10 mm。',
    source:'工艺对接人 2026-12-04「超过 10mm 可以加一个侧压条」「侧压条 宽度是 下压条 高度减 1mm」「只加在扣位款上」。侧压条参考 DXF 的左侧连接边为反折线。',
  },
  tallGap: {
    liftAbove, confirmation:'已明确', note:'5–20 mm 下压，超过 20 mm 改用抬高。',
  },
  liftGeometry: {
    deductionMm:0,
    confirmation:'待打样复核',
    heightSource:'工艺对接人 2026-12-09「抬高尺寸总感觉差点」及确认所有抬高款使用同一公式，目标取高度间隙。',
    levelRimSource:'工艺对接人 2026-12-09 红圈反馈及修正图，挖孔抬高的 C/E 面顶切线与 B 面顶边齐平。',
    wingSource:'工艺对接人 2026-12-09「连到中心点去了」及确认图，斜线外端取盒底与折片中点的较高处。',
  },
  horizontal: {
    semicircles: [{target:2,count:1},{target:4,count:2}],
    tolerance:0.5,
    largeGapAbove:9,
    balancedLock:{min:6,max:9,headroomMax:2},
    stopClearance:0.5,
    confirmation:'待确认',
    note:'总间隙在 2 或 4 的 ±0.5 内用半圆。大于 9 的每轴加一扣，优先于小间隙半圆。两轴均在 6–9、几乎无高度差时先给一大扣。',
  },
  // 扣位工艺规则。本表记录 stopReference.ts 的当前实现。
  rectangularStop: {
    singleWidth: {
      allowancePerPanelMm:{E:2,F:1},
      source:'工艺对接人 2026-11-30 回复及右图手绘长宽分别加 2 mm。2026-12-02 回复「F 坑的话，他原版扣位要大 2MM，F 坑只要大 1mm」。',
      note:'E 坑两片分别为瓶长、瓶宽各加 2；F 坑各加 1。圆瓶两片以直径计算。',
      directionSource:'工艺对接人 2026-12-02「搞反了」及实测扣位参考图左图。C/D 左伸瓶宽＋加量，右伸瓶长＋加量，非等边款在扣位处断开 C/D。',
      fDirectionSource:'大扣位定位来自 E 坑 DXF，F 坑套用待确认。',
      coverSource:'工艺对接人 2026-11-30 回复「2MM 只搞盖就可以了，不用搞挖孔和反折条」，适用于单独的大扣位款。',
    },
    mixed: {
      smallClearanceMm:2,
      narrowOuterMm:20,
      heightMm:45,
      source:'工艺对接人 2026-12-02「宽就差 2mm 直接用一个半圆了」及实测扣位参考图右图。宽间隙减 2 后约 2 mm；内侧为长间隙减 2 mm。',
      narrowOuterSource:'12-02 DXF 右图 C 面 35.5 mm 时取 20 mm；沿用 40 mm，放不下才改 20 mm，具体缩减阈值待确认。',
      halfRoundSource:'半圆居中于 D 面剩余区，圆心与扣位上沿对齐，来自 12-02 DXF，其他盒高待确认。',
      heightSource:'12-02 DXF 左、右图扣高均为 45 mm，沿用矮盒可用高度限高。',
    },
    doubleOuterSpanMm:40,
    doubleOuterSpanSource:'早期扣位参考图左、右外侧段实测均为 40 mm。',
    doubleWidth: {
      gapDeductionMm:2,
      source:'对接人本轮修正。实样内衬 62.5 × 60.5、瓶 42 × 42，左 16.5、右 18.5。',
      note:'左内侧＝内衬宽 − 瓶宽 − 2，右内侧＝内衬长 − 瓶长 − 2。上、下两处用同一尺寸。手动值覆盖对应轴。',
    },
    doublePositionToleranceMm:2,
    doublePositionToleranceSource:'对接人前一轮规定差 2 mm，本轮修正为超限仅提示，保留导出。',
    symmetrySource:'工艺对接人 2026-12-04 标注 40/40、19/19 及「这个扣要平行 对称 才行」「没有正确缩减」。每个扣位中间压线＝左界＋右界−盒面压线。',
    exportSource:'对接人本轮修正。几何检查有提示时保留图纸及导出。',
    height: {
      preferredMinMm:40,
      maxMm:60,
      bottomClearanceMm:15,
      topClearanceMm:15,
      clearanceAboveLiftMm:10,
      liftClearanceSource:'工艺对接人 2026-12-09 黄框标注并确认，扣位下刀线距抬高顶部绿折线至少 10 mm。',
      source:'对接人本轮修正。底距 15 mm，40–60 mm 为优选范围，矮盒按可用高度缩小。',
      topClearanceSource:'原工作台工艺默认及本轮矮盒对照 25.5 mm 所用值。通用性待确认。',
      reference:{dxfLinerMm:[62.5,60.5,106],bottleMm:[42,42,99],stopMm:45,source:'早期参考图两种单件扣位线坐标留档，扣位高 45 mm。'},
      note:'默认最高 60，扣除折片占位、底距和顶部留白后随可用空间缩小，低于 40 提醒打样，实样精确尺寸保留实测高度。',
    },
  },
  placement: {
    holeCenterMinSideClearanceMm: {
      value:10, confirmation:'待确认',
      note:'净折片深度减孔深，除以二为居中时单边余量。达到阈值居中，小于阈值时贴靠折线，间距为零。',
    },
    openFaceAbove:10,
    perforationAxisAbove:9,
    rectangularCenteredGapDifferenceMax:5,
    confirmation:'待确认',
    note:'按计划摆位后的单侧余量数面。圆瓶默认居中；方瓶两轴居中后每侧都大于 10 且两轴总间隙相差不超过 5 时居中，否则贴较紧轴的一侧。三面有空隙用三面折，长、宽两轴间隙都大于 9 优先挖孔，只有一轴偏大时用扣位。整体模板有自己的折片，另给按高度规则生成的方案。',
  },
  holeClearance: {
    value:0.5, min:0, max:0.5, confirmation:'已明确',
    note:'圆孔按瓶径加值，方孔按瓶长和瓶宽分别加值。',
  },
  // 已验证仅指已有参考支持的基础刀线结构。
  validation: {
    plain:'已验证',addBase:'已验证',twoBases:'待验证',cover:'已验证',lift:'待验证',down:'已验证',
    threePanel:'待验证',perforated:'待验证',sideStops:'未验证',fallback:'未验证',
    base:'已验证',plainSameSide:'待验证',
  } satisfies Record<HeightPlan | 'cover' | 'threePanel' | 'perforated' | 'sideStops' | 'fallback' | 'base' | 'plainSameSide',ValidationStatus>,
} as const

export function adjustedDownDepth(oldDrop:number) {
  return Math.max(0,oldDrop+linerRules.downAdjustment.deltaMm)
}

export function requestedLiftHeight(gap:number) {
  return Math.max(1,gap-linerRules.liftGeometry.deductionMm)
}

export function sidePressWidth(gap:number,barHeight:number) {
  const {thresholdMm,includeThreshold,useAdjustedHeight,widthReductionMm}=linerRules.sidePress
  const value=useAdjustedHeight ? barHeight : gap
  const enabled=includeThreshold ? value>=thresholdMm : value>thresholdMm
  return enabled ? Math.max(0,barHeight-widthReductionMm) : 0
}

export const bottleHoleClearance = Number(linerRules.holeClearance.value)
if (!Number.isFinite(bottleHoleClearance) ||
    bottleHoleClearance < linerRules.holeClearance.min || bottleHoleClearance > linerRules.holeClearance.max) {
  throw new RangeError('孔径加值须在 0–0.5 mm。')
}
