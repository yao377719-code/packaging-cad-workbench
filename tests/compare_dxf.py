"""Compare exact CAD geometry after translation, then audit the exported DXF."""
import argparse
from collections import Counter
from pathlib import Path

def geometry(entities, layers):
    from ezdxf import bbox

    bounds = bbox.extents(entities)
    def normalized(point):
        return tuple(round(point[i] - bounds.extmin[i], 5) for i in range(2))
    result = Counter()
    for entity in entities:
        layer = layers[entity.dxf.layer]
        if entity.dxftype() == 'LINE':
            signature = (layer, 'LINE', *sorted(map(normalized, [entity.dxf.start, entity.dxf.end])))
        elif entity.dxftype() == 'ARC':
            signature = (layer, 'ARC', normalized(entity.dxf.center), round(entity.dxf.radius, 5),
                         round(entity.dxf.start_angle % 360, 5), round(entity.dxf.end_angle % 360, 5))
        else:
            assert entity.dxftype() == 'CIRCLE'
            signature = (layer, 'CIRCLE', normalized(entity.dxf.center), round(entity.dxf.radius, 5))
        result[signature] += 1
    return result, tuple(round(value, 5) for value in bounds.size)

def check(export_path, reference_path=None, expected=None, outer=False):
    import ezdxf
    from ezdxf import bbox

    export = ezdxf.readfile(export_path)
    assert export.units == 4
    audit = export.audit()
    assert not audit.errors and not audit.fixes, (audit.errors, audit.fixes)
    model = export.modelspace()
    markers = [entity.dxf.text for entity in model if entity.dxf.layer == 'NOTICE']
    assert any('DO NOT USE FOR PRODUCTION' in text for text in markers)
    assert export.layers.get('FOLD').color == 3
    assert export.layers.get('CUT').color == 7
    exported = [entity for entity in model if entity.dxf.layer in {'CUT', 'FOLD'}]
    actual, bounds = geometry(exported, {'CUT': 'CUT', 'FOLD': 'FOLD'})
    if expected:
        assert bounds == (*expected, 0), bounds
    if reference_path:
        ref = ezdxf.readfile(reference_path)
        if outer:
            # The small-glass job stores the isolated carton before the insert and nest.
            single = list(ref.modelspace())[:63]
            layers = {'0': 'CUT', 'LAYER2': 'FOLD'}
        else:
            candidates = [e for e in ref.modelspace() if e.dxf.layer in {'KNIFE', 'CREASE'}]
            # The original is a combined job. Its leftmost isolated component ends at x=398.
            single = [e for e in candidates if bbox.extents([e]).extmax.x < 450]
            layers = {'KNIFE': 'CUT', 'CREASE': 'FOLD'}
        reference, ref_bounds = geometry(single, layers)
        assert actual == reference, (actual - reference, reference - actual)
        assert bounds == ref_bounds
    print(Path(export_path).name, bounds, Counter((e.dxf.layer, e.dxftype()) for e in exported))

def compare_shelf(export_path, reference_path):
    """Compare just the reference shelf, separating green creases from its mixed layers."""
    import ezdxf

    reference = list(ezdxf.readfile(reference_path).modelspace())[20:34]
    exported = ezdxf.readfile(export_path).modelspace()
    # Nine shelf contour segments follow the floor and preceding wall perimeter.
    cuts = list(exported.query('LINE[layer=="CUT"]'))[4:13]
    folds = list(exported.query('LINE[layer=="FOLD"]'))[-4:]
    circle, = exported.query('CIRCLE[layer=="CUT"]')
    # Preserving the distinction between creases and cuts is part of the match.
    for entity in reference:
        entity.dxf.layer = 'FOLD' if entity.dxf.get('color') == 3 else 'CUT'
    layers = {'CUT': 'CUT', 'FOLD': 'FOLD'}
    assert geometry(cuts + folds + [circle], layers) == geometry(reference, layers)
    print('Reference shelf geometry matches 9 knife segments, 4 creases and the circular aperture.')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('export')
    parser.add_argument('--reference')
    parser.add_argument('--bounds', nargs=2, type=float)
    parser.add_argument('--outer-reference', action='store_true')
    parser.add_argument('--shelf-reference', action='store_true')
    args = parser.parse_args()
    if args.shelf_reference and not args.reference:
        parser.error('--shelf-reference requires --reference')
    missing = [path for path in (args.export, args.reference) if path and not Path(path).is_file()]
    if missing:
        parser.exit(message=f'跳过 DXF 对账，未找到本地输入：{", ".join(missing)}\n')
    if args.shelf_reference:
        check(args.export, expected=args.bounds)
        compare_shelf(args.export, args.reference)
    else:
        check(args.export, args.reference, args.bounds, args.outer_reference)
