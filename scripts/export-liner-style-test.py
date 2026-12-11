import html
import json
import math
import sys
from collections import Counter
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

TEMPLATE = Path('liner-generator/assets/verified-autocad2026-r12-down.dxf')
COLORS = {'CUT': '#f5f6fa', 'CREASE': '#61e69a', 'REVERSE': '#ffd451', 'SHEET': '#ffd451'}
EPS = 1e-7
SPACING = 3


def single(drawing):
    layout = drawing['layout']
    entities = []
    for path in layout['cutOutline']:
        entities.extend(('CUT', 'LINE', tuple(a), tuple(b)) for a, b in zip(path, path[1:]))
    for key, layer in [('foldLines', 'CREASE'), ('reverseFolds', 'REVERSE')]:
        entities.extend((layer, 'LINE', tuple(f['a']), tuple(f['b'])) for f in layout.get(key, []))
    for arc in drawing['arcs']:
        part = ('CUT', 'CIRCLE', tuple(arc['center']), arc['radius'])
        entities.append(part if arc['end']-arc['start'] == 360 else
                        ('CUT', 'ARC', *part[2:], arc['start']%360, arc['end']%360))
    return entities


def radial(p, r, angle):
    a = math.radians(angle)
    return p[0]+r*math.cos(a), p[1]+r*math.sin(a)


def extrema(e):
    _, kind, p, *rest = e
    if kind == 'LINE':
        return [p, rest[0]]
    if kind == 'CIRCLE':
        r, = rest
        return [(p[0]-r,p[1]-r), (p[0]+r,p[1]+r)]
    r, a, b = rest
    return [radial(p,r,t) for t in [a,b,0,90,180,270] if (t-a)%360 <= (b-a)%360+EPS]


def bounds(points):
    x, y = zip(*points)
    return min(x), min(y), max(x), max(y)


def validate_ends(entities):
    def endpoints(e):
        _, kind, p, *rest = e
        if kind == 'ARC':
            r, a, b = rest
            return [radial(p,r,a), radial(p,r,b)]
        return [p, rest[0]] if kind == 'LINE' else []

    def touches(e, p):
        _, kind, a, *rest = e
        if kind == 'LINE':
            b, = rest
            cross = (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
            return abs(cross) <= EPS*math.dist(a,b) and all(
                min(a[i],b[i])-EPS <= p[i] <= max(a[i],b[i])+EPS for i in (0,1))
        return any(math.dist(p,q) <= EPS for q in endpoints(e))

    cut = [e for e in entities if e[0] == 'CUT']
    for e in cut:
        for p in endpoints(e):
            ties = [other for other in entities if other is not e and touches(other,p)]
            assert ties, ('dangling cut',e,p)
    for e in entities:
        if e[0] == 'REVERSE':
            assert all(any(touches(c,p) for c in cut) for p in endpoints(e)), e


def transform(entities, angle=0, dx=0, dy=0):
    def move(p):
        x, y = p
        x, y = [(x,y),(-y,x),(-x,-y),(y,-x)][angle//90]
        return x+dx, y+dy
    result = []
    for layer, kind, p, *rest in entities:
        q = move(p)
        if kind == 'LINE':
            result.append((layer,kind,q,move(rest[0])))
        elif kind == 'ARC':
            r, a, b = rest
            result.append((layer,kind,q,r,(a+angle)%360,(b+angle)%360))
        else:
            result.append((layer,kind,q,rest[0]))
    return result


def convex_hull(points):
    def chain(points):
        result = []
        for p in points:
            while len(result) >= 2:
                a,b = result[-2:]
                cross = (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
                if cross > 0:
                    break
                result.pop()
            result.append(p)
        return result
    ordered = sorted(set(points))
    return chain(ordered)[:-1]+chain(reversed(ordered))[:-1]


def occupied(entities):
    points = []
    for e in entities:
        if e[1] == 'LINE':
            points.extend(extrema(e))
        else:
            # Bounding corners include the entire true arc, including its curved portions.
            x0,y0,x1,y1 = bounds(extrema(e))
            points.extend([(x0,y0),(x0,y1),(x1,y0),(x1,y1)])
    return convex_hull(points)


def envelope(hull, x):
    ys = []
    for (a,b),(c,d) in zip(hull,hull[1:]+hull[:1]):
        if min(a,c)-EPS <= x <= max(a,c)+EPS:
            if abs(c-a) < EPS:
                ys.extend([b,d])
            else:
                ys.append(b+(d-b)*(x-a)/(c-a))
    return min(ys), max(ys)


def vertical_clearance(lower, upper):
    xmin = max(min(x for x,_ in poly) for poly in (lower,upper))
    xmax = min(max(x for x,_ in poly) for poly in (lower,upper))
    if xmin > xmax + EPS:
        return float('inf')
    # Both envelopes are piecewise linear, so all extrema occur at these breakpoints.
    xs = {xmin,xmax} | {x for polygon in (lower,upper) for x,_ in polygon if xmin <= x <= xmax}
    return min(envelope(upper,x)[0]-envelope(lower,x)[1] for x in xs)


def grid(entities, sheet_width, angle, alternate):
    profiles = []
    for turn in [angle,(angle+180)%360]:
        blank = transform(entities,turn)
        x0,y0,x1,y1 = bounds([p for e in blank for p in extrema(e)])
        blank = transform(blank,dx=-x0,dy=-y0)
        profiles.append((blank,occupied(blank)))
    w = max(x for x,_ in profiles[0][1])
    columns = math.floor((sheet_width-10+SPACING)/(w+SPACING))
    if columns < 1:
        return None
    copies, hulls = [], []
    xmin = (sheet_width-(columns*w+(columns-1)*SPACING))/2
    for c in range(columns):
        x = xmin+c*(w+SPACING)
        last = None
        for row in range(3):
            blank,hull = profiles[row%2 if alternate else 0]
            hull = [(a+x,b) for a,b in hull]
            y = 5 if last is None else SPACING-vertical_clearance(last,hull)
            hull = [(a,b+y) for a,b in hull]
            copies.extend(transform(blank,dx=x,dy=y))
            hulls.append(hull)
            last = hull
    for i,p in enumerate(hulls):
        for q in hulls[i+1:]:
            assert max(vertical_clearance(p,q),vertical_clearance(q,p)) >= SPACING-EPS
    length = math.ceil((max(y for hull in hulls for _,y in hull)+5-EPS)*100)/100
    assert all(5-EPS <= x <= sheet_width-5+EPS and 5-EPS <= y <= length-5+EPS
               for hull in hulls for x,y in hull)
    frame = [(0,0),(sheet_width,0),(sheet_width,length),(0,length),(0,0)]
    border = [('SHEET','LINE',a,b) for a,b in zip(frame,frame[1:])]
    count = len(hulls)
    return {'width':sheet_width,'length':length,'count':count,'angle':angle,
            'alternate':alternate,'columns':columns,'materialPerPart':sheet_width*length/count,
            'entities':copies+border}


def export(path, entities, expected):
    import ezdxf
    from ezdxf import bbox

    template = TEMPLATE.read_text(encoding='ascii').split('2\nENTITIES\n',1)[0]
    if any(layer=='SHEET' for layer,*_ in entities):
        template = template.replace('2\nLAYER\n70\n4\n','2\nLAYER\n70\n5\n',1)
        layer = '0\nLAYER\n2\nSHEET\n70\n0\n62\n2\n6\nCONTINUOUS\n'
        pos = template.index('0\nENDTAB\n',template.index('2\nLAYER\n70\n5\n'))
        template = template[:pos]+layer+template[pos:]
    tags = []
    for layer, kind, (x,y), *rest in entities:
        tags.extend([0,kind,8,layer,10,x,20,y,30,0])
        if kind == 'LINE':
            (u,v), = rest
            tags.extend([11,u,21,v,31,0])
        else:
            tags.extend([40,rest[0]])
            if kind == 'ARC':
                tags.extend([50,rest[1],51,rest[2]])
    text = template+'2\nENTITIES\n'+'\n'.join(map(str,tags))+'\n0\nENDSEC\n0\nEOF\n'
    path.write_bytes(text.replace('\n','\r\n').encode('ascii'))
    read = ezdxf.readfile(path)
    auditor = read.audit()
    assert not auditor.errors and not auditor.fixes, (path, auditor.errors,auditor.fixes)
    model = list(read.modelspace())
    assert read.dxfversion=='AC1009' and len(model)==len(entities)>0
    assert all(read.layers.get(layer).color == color for layer,color in
               [('CUT',7),('CREASE',3),('REVERSE',2)] + ([('SHEET',2)] if any(e[0]=='SHEET' for e in entities) else []))
    actual=[]
    for e in model:
        kind,layer=e.dxftype(),e.dxf.layer
        if kind=='LINE':
            a,b=e.dxf.start,e.dxf.end
            assert a.z==b.z==0 and a!=b
            actual.append((layer,kind,(a.x,a.y),(b.x,b.y)))
        else:
            p=e.dxf.center
            assert p.z==0 and e.dxf.radius>0
            arc=(layer,kind,(p.x,p.y),e.dxf.radius)
            actual.append((*arc,e.dxf.start_angle,e.dxf.end_angle) if kind=='ARC' else arc)
    assert actual==entities
    extents=bbox.extents(model)
    assert all(abs(a-b)<=0.01 for a,b in zip(tuple(extents.size),(*expected,0))), (path,extents.size,expected)
    return Counter(e[0] for e in actual)


def preview(path, entities):
    x0,y0,x1,y1 = bounds([p for e in entities for p in extrema(e)])
    w,h=x1-x0,y1-y0
    parts=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w+20:g} {h+20:g}">',
           '<rect width="100%" height="100%" fill="#18212a"/>']
    def point(p):
        return f'{p[0]-x0+10:.6f} {y1-p[1]+10:.6f}'
    for layer,kind,p,*rest in entities:
        color=COLORS[layer]
        props=f'fill="none" stroke="{color}" stroke-width="1.5" vector-effect="non-scaling-stroke"'
        if kind=='LINE':
            cmd=f'M {point(p)} L {point(rest[0])}'
        elif kind=='ARC':
            r,a,b=rest
            large=int((b-a)%360>180)
            cmd=f'M {point(radial(p,r,a))} A {r:g} {r:g} 0 {large} 0 {point(radial(p,r,b))}'
        else:
            x,y=point(p).split()
            parts.append(f'<circle cx="{x}" cy="{y}" r="{rest[0]:g}" {props}/>')
            continue
        parts.append(f'<path d="{cmd}" {props}/>')
    path.write_text('\n'.join(parts+['</svg>']),encoding='utf-8')


def main(root, data):
    metadata = data if isinstance(data, dict) else {}
    rows = metadata.get("rows", data)
    items=[]
    for index, row in enumerate(rows,1):
        name=f'{index:02}-{row["name"]}'
        geometry=single(row['drawing'])
        validate_ends(geometry)
        choices = {}
        for width in (787,889):
            layouts=[grid(geometry,width,a,r) for a in (0,90) for r in (False,True)]
            choices[width]=min((layout for layout in layouts if layout),key=lambda x:x['materialPerPart'])
        chosen=choices[787]
        base=root/'单图'/name
        plan=root/'排版'/name
        single_counts=export(base.with_suffix('.dxf'),geometry,row['unfolded'])
        preview(base.with_suffix('.svg'),geometry)
        export(plan.with_suffix('.dxf'),chosen['entities'],(chosen['width'],chosen['length']))
        preview(plan.with_suffix('.svg'),chosen['entities'])
        print(name,dict(single_counts),chosen['count'],chosen['length'],flush=True)
        items.append((name,row,choices,single_counts))
    index_page(root, items, metadata)


def index_page(root, items, metadata):
    esc=html.escape
    def num(n):
        return f'{n:g}'
    head='''<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>60 × 60 × 100 mm 外盒 · 内衬试图</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:24px;font:15px/1.65 system-ui,sans-serif;color:#172637;background:#f2f5f7}main{max-width:1160px;margin:auto}h1,h2{line-height:1.2}h1{margin:0 0 12px}h2{font-size:19px;margin-top:0}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:16px}article,.summary{padding:16px;background:white;border:1px solid #dce4ec;border-radius:10px}.summary{margin-bottom:20px}img{display:block;width:100%;height:210px;object-fit:contain;background:#18212a;border-radius:6px}a{color:#13604e;font-weight:600}small{color:#4d5c6c}details{margin-top:12px}details img{margin:8px 0}.flag{font-size:13px;color:#6d470e}.data{font-variant-numeric:tabular-nums}p{margin:0 0 10px}
</style><main>
<h1>60 × 60 × 100 mm 外盒 · 内衬试图</h1>
<div class="summary">
<p>40 × 40 × 80 mm 按方瓶计算。采用 E 坑，默认三向各扣 3 mm，内衬 57 × 57 × 97 mm，三向总间隙均 17 mm。F 坑对算为 58 × 58 × 98 mm，三向总间隙均 18 mm。</p>
<p>自动首选 <a href="#s09">挖孔＋反折下压</a>，备选 <a href="#s11">双矩形扣位＋下压</a>。工程尺寸按 1 图形单位 = 1 mm。白色为刀线，绿色为压线，黄色为反折线或纸边框。</p>
<p>双孔参考款暂缺瓶盖实际外径，未出图。当前加底、加盖和反折抬高为超范围几何试图。手指缺口统一 Ø15 mm。</p>
<p>排版比较 787／889 mm 门幅、0°／90° 和逐行 180° 交替，交付 787 mm 版本。纸边总余量至少 10 mm，以凸包保留片间 3 mm，未采用共刀。纸耗按每件占用整张纸面积比较。</p>
<p>DXF 已用 ezdxf 独立打开、审计并复核尺寸、实体、坐标和图层。所有图纸供测试，装配需用实物确认。</p></div><section class="cards">'''
    if metadata:
        title=esc(metadata['title'])
        head=head.replace('60 × 60 × 100 mm 外盒 · 内衬试图',title)
        start=head.index('<div class="summary">')
        end=head.index('</div><section',start)
        summary=''.join(f'<p>{esc(line)}</p>' for line in metadata['summary'])
        head=head[:start]+'<div class="summary">'+summary+head[end:]
    cards=[]
    for index,(name,row,choices,counts) in enumerate(items,1):
        chosen=choices[787]
        f=esc(name,quote=True)
        shape=' × '.join(map(num,row['unfolded']))
        comparisons='；'.join(f'{k} mm 门幅 {x["count"]} 拼，{num(x["length"])} mm 裁长，'
            f'{x["materialPerPart"]/100:.1f} cm²/件' for k,x in choices.items())
        cards.append(f'''<article id="s{index:02}"><h2>{esc(name)}</h2>
<p class="flag">{esc(row["mode"])}</p>
<a href="单图/{f}.svg"><img src="单图/{f}.svg" alt="{f} 刀线预览"></a>
<p>{esc(row["note"])}</p>
<p class="data">展开 {shape} mm · {sum(counts.values())} 个实体<br>
排版 {chosen["count"]} 拼 · 787 × {num(chosen["length"])} mm</p>
<a href="单图/{f}.dxf">单图 DXF</a> · <a href="排版/{f}.dxf">排版 DXF</a>
<details><summary>排版预览与门幅对比</summary>
<a href="排版/{f}.svg"><img src="排版/{f}.svg" alt="{f} 排版"></a>
<small>{comparisons}。交付排法起始 {chosen["angle"]}°，{'逐行 180° 交替' if chosen['alternate'] else '各行同向'}。</small></details></article>''')
    (root/'款式总览.html').write_text(head+'\n'.join(cards)+'</section></main>',encoding='utf-8')
    with ZipFile(root/'全款式测试图.zip','w',ZIP_DEFLATED) as z:
        for folder in ('单图','排版'):
            for path in sorted((root/folder).iterdir()):
                z.write(path,path.relative_to(root))
        z.write(root/'款式总览.html','款式总览.html')
    with ZipFile(root/'全款式测试图.zip') as z:
        assert z.testzip() is None and len(z.namelist())==4*len(items)+1


if __name__=='__main__':
    if not TEMPLATE.is_file():
        sys.exit('缺少本地 R12 模板，无法生成旧式排版验收图。')
    root = Path(sys.argv[1])
    for d in ('单图','排版'):
        (root/d).mkdir(parents=True,exist_ok=True)
    main(root, json.load(sys.stdin))
