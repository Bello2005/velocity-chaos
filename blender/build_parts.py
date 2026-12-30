"""VELOCITY CHAOS - piezas intercambiables, alas de transformación y vehículo secreto.

    python blender/build_parts.py [--preview]

Genera assets/cars/parts.glb (alas articuladas, propulsores de flotación, 3 rines, 3 alerones)
y assets/cars/jagua.glb (vehículo secreto). Reutiliza las herramientas de build_cars.py.
"""
import bpy, bmesh, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_cars import *
import build_cars as B
from mathutils import Vector, Matrix


def aurum_jagua(mats):
    """Felino de oro: hombros altos, hocico corto, colmillos y manchas en relieve, inspirado en la orfebrería tumbaga."""
    st = [
        (-2.30, .62, .74, .68, .42, .34, .54, .82, .86, .86),
        (-2.00, .82, .98, .92, .54, .26, .54, .96, .94, .93),
        (-1.45, .94, 1.18, 1.10, .56, .20, .58, 1.14, .96, .95),
        (-.85, .84, .90, .82, .54, .18, .48, .86, .92, .96),
        (-.25, .74, .78, .72, .52, .18, .42, .74, .84, .90),
        (.40, .76, .80, .76, .52, .18, .40, .72, .76, .80),
        (.95, .88, 1.02, .94, .50, .18, .46, .92, .74, .74),
        (1.45, .92, 1.14, 1.06, .46, .18, .50, 1.08, .70, .68),
        (1.95, .82, .98, .86, .42, .20, .42, .74, .60, .62),
        (2.26, .58, .68, .58, .34, .22, .34, .50, .50, .53),
        (2.46, .36, .42, .36, .22, .26, .32, .40, .42, .43)]
    body = loft(st, mats, {2: .55, 3: .6, 4: .35})
    apply_mods(body)
    R, W = .40, .33
    ws = [(.88, 1.42, R, R, W), (.90, -1.45, R + .03, R + .03, W + .07)]
    cut_arches(body, ws, mats)
    cab = canopy(mats, [
        (-1.35, .22, .26, .22, .12, .84, .90, .96, .99, .99), (-.85, .42, .48, .40, .22, .78, .90, 1.06, 1.12, 1.13),
        (-.25, .52, .58, .47, .26, .70, .84, 1.08, 1.17, 1.18), (.30, .50, .56, .44, .25, .66, .76, .98, 1.06, 1.07),
        (1.0, .28, .32, .25, .14, .60, .65, .72, .74, .74)])
    apply_mods(cab)
    p = Part()
    bsk, sk = Skin([body]), Skin([body, cab])
    base_underbody(p, .95, -2.35, 2.15, .15)
    # hocico: nariz, bigotes de luz y colmillos
    p.box((0, 2.44, .42), (.30, .10, .09), 'carbon', bevel=.03)
    for x in (.16, .27):
        p.tube([(x, 2.40, .30), (x + .02, 2.56, .20), (x, 2.60, .06)], .038, 'metal', True, r_end=.005)
    for k in range(3):
        bsk.strip(p, [(.20, 2.36 - k * .07), (.42, 2.24 - k * .08), (.60, 2.02 - k * .1)], .022, 'neon', taper=True)
    # ojos almendrados y orejas-toma de aire
    bsk.strip(p, [(.40, 2.02), (.58, 1.92), (.76, 1.70)], .10, 'light', taper=True)
    bsk.strip(p, [(.36, 2.08), (.60, 1.98), (.82, 1.68)], .03, 'neon')
    p.prism([(-.35, 1.06), (.02, 1.08), (-.22, 1.42), (-.36, 1.36)], .34, .42, 'paint', True, .06)
    p.prism([(-.30, 1.10), (-.04, 1.11), (-.20, 1.34)], .325, .345, 'neon', True, .06)
    # manchas: rosetas partidas sobre hombros, lomo y ancas
    rs = [(.62, 1.62), (.84, 1.30), (.60, 1.10), (.30, 1.40), (.72, .62), (.62, .10), (.70, -.55), (.56, -1.10), (.86, -1.25), (.62, -1.65), (.84, -1.90), (.34, -1.90)]
    for i, (x, y) in enumerate(rs):
        r = .10 + .025 * (i % 3)
        for a0 in (.2, 2.3, 4.4):
            pts = [(x + math.cos(a0 + t * .42) * r, y + math.sin(a0 + t * .42) * r * 1.15) for t in range(4)]
            bsk.strip(p, pts, .042, 'accent', taper=True)
        bsk.strip(p, [(x - .02, y), (x + .02, y)], .035, 'neon', off=.02)
    bsk.strip(p, [(-1.0, .36), (-.3, .32), (.4, .31), (.95, .40)], .035, 'neon', 'side')
    # cresta dorsal de placas de oro
    for i in range(7):
        y = -.55 - i * .24
        h = sk.hit((0, y, 4), (0, 0, -1))
        if h:
            z = h[0].z
            p.prism([(y - .11, z - .03), (y + .11, z - .03), (y - .08, z + .13 - .008 * i)], -.03, .03, 'metal')
    # garras tras las ruedas delanteras
    for k in range(3):
        p.tube([(.94, .84 - k * .13, .42), (1.05, .74 - k * .13, .30), (1.0, .60 - k * .13, .14)], .032, 'metal', True, r_end=.004)
    bsk.strip(p, [(.16, .74), (.46, .82), (.76, .78)], .06, 'brake', 'rear')
    p.box((0, -2.28, .56), (.9, .08, .18), 'carbon', bevel=.03)
    thruster(p, (.32, -2.28, .56), .14)
    # cola: arco de vértebras con punta encendida
    pts = [Vector((0, -1.9, .95)), Vector((0, -2.25, 1.22)), Vector((0, -2.45, 1.55)), Vector((0, -2.30, 1.82))]
    p.tube(pts, .06, 'accent', r_end=.035)
    p.sphere((0, -2.30, 1.84), .075, 'neon')
    join_into(p, body); join_into(p, cab)
    objs = [p.finish('body', mats)]
    g = Part()
    airfoil(g, .98, .34, .06, 'paint', 1.26, -2.08, sweep=.16, tip=.7, curve=-.03)
    airfoil(g, .95, .04, .02, 'neon', 1.27, -2.25, sweep=.13, tip=1, curve=-.03)
    g.prism([(-2.15, .90), (-1.88, .92), (-1.98, 1.25), (-2.16, 1.25)], .55, .58, 'metal', True)
    objs.append(g.finish('wing', mats, (0, -2.05, .9)))
    return objs, ws, dict(n=8, o=.10, i=.07, tw=.16, mat='accent')


def export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_animations=False, export_texcoords=False, export_tangents=False)
    print('OK', path, os.path.getsize(path) // 1024, 'KB')


def parts():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_materials(dict(paint=(.1, .2, .6), accent=(.5, .5, .6), neon=(.1, .7, 1)))
    out = []
    # Alas de planeo: panel interior que pivota en el costado y panel exterior que pivota en la punta del interior.
    # Origen de cada pieza = su bisagra. Se modela el lado derecho; el juego refleja el izquierdo.
    a = Part()
    airfoil(a, 1.25, .95, .07, 'paint', 0, 0, sweep=.30, x0=0, mirror=True, tip=.72, dihedral=.05)
    airfoil(a, 1.25, .05, .03, 'neon', .005, -.47, sweep=.165, x0=0, mirror=True, tip=.8, dihedral=.05)
    for bad in [v for v in a.bm.verts if v.co.x < -1e-4]:
        a.bm.verts.remove(bad)
    for i in range(4):
        x = .2 + i * .28
        a.prism([(-.42 - x * .15, -.02), (.40 - x * .3, .02), (.30 - x * .3, .075), (-.36 - x * .15, .055)], x, x + .035, 'accent')
    a.cyl((.0, 0, 0), .07, .9, 'metal', 'Y', 14)
    a.cyl((1.25, -.30, .05), .055, .62, 'metal', 'Y', 14)
    a.tube([(.05, .1, -.02), (.5, -.02, -.10), (1.1, -.25, -.02)], .025, 'metal')
    out.append(a.finish('glide_in', mats))
    b = Part()
    airfoil(b, 1.35, .66, .05, 'paint', 0, 0, sweep=.55, x0=0, mirror=True, tip=.25, dihedral=.16)
    airfoil(b, 1.32, .04, .022, 'neon', .005, -.33, sweep=.30, x0=0, mirror=True, tip=1, dihedral=.16)
    for bad in [v for v in b.bm.verts if v.co.x < -1e-4]:
        b.bm.verts.remove(bad)
    b.prism([(-.95, .12), (-.52, .14), (-.72, .46), (-.98, .52)], 1.28, 1.31, 'paint')
    b.poly([(.1, -.34, .01), (1.25, -.66, .15), (1.15, -.88, .15), (.1, -.62, .01)], [(0, 1, 2, 3)], 'holo')
    out.append(b.finish('glide_out', mats))
    # Propulsor de flotación: aro con paletas y núcleo
    h = Part()
    h.lathe([(.30, -.05), (.36, -.07), (.40, 0), (.36, .07), (.30, .05), (.30, -.05)], 'metal', axis='Z', seg=28)
    h.lathe([(.29, -.03), (.265, 0), (.29, .03)], 'neon', axis='Z', seg=28)
    for i in range(6):
        h.box((.17 * math.cos(i * math.pi / 3), .17 * math.sin(i * math.pi / 3), 0), (.22, .03, .05), 'accent', rot=(.4, 0, i * math.pi / 3), bevel=.006)
    h.sphere((0, 0, 0), .09, 'thrust', scale=(1, 1, .6))
    h.box((0, 0, .16), (.10, .26, .22), 'carbon', bevel=.02)
    out.append(h.finish('hover', mats))
    # Rines: radio 1 y ancho 1; el juego los escala a cada carro. Cara exterior hacia +X.
    styles = [('rim_turbina', dict(n=15, o=.03, i=.03, tw=.26, mat='metal')), ('rim_garra', dict(n=5, o=.17, i=.07, tw=.30, mat='accent')), ('rim_orbita', dict(n=3, o=.30, i=.22, tw=0, mat='paint'))]
    for n, s in styles:
        ob, _ = wheel(n, (0, 0, 0), 1, 1, 1, s, mats)
        out.append(ob)
    # Alerones, origen en el anclaje
    g = Part()
    for z, c, s in ((.40, .40, 1.02), (.66, .28, .94)):
        airfoil(g, s, c, .06, 'carbon', z, -.05, curve=.03)
        airfoil(g, s * .97, .04, .02, 'neon', z + .01, -.05 - c * .5, curve=.03)
    g.prism([(-.36, .30), (.20, .34), (.16, .78), (-.34, .82)], 1.0, 1.035, 'paint', True)
    g.prism([(-.15, -.05), (.12, -.05), (.05, .40), (-.12, .40)], .45, .48, 'metal', True)
    out.append(g.finish('spoiler_doble', mats))
    g = Part()
    g.prism([(-.55, .02), (.35, -.04), (-.30, .74), (-.68, .84)], .60, .635, 'paint', True, .12)
    g.prism([(-.60, .74), (-.30, .73), (-.68, .85)], .59, .645, 'neon', True, .12)
    airfoil(g, .62, .26, .045, 'accent', .16, -.30)
    out.append(g.finish('spoiler_aletas', mats))
    g = Part()
    g.lathe([(.86, -.10), (.94, -.12), (.97, 0), (.94, .10), (.86, .08), (.86, -.10)], 'paint', (0, -.10, -.08), 'Y', 34, False, math.radians(12), math.radians(168))
    g.lathe([(.845, -.03), (.83, 0), (.845, .03)], 'neon', (0, -.10, -.08), 'Y', 34, False, math.radians(12), math.radians(168))
    out.append(g.finish('spoiler_arco', mats))
    for i, o in enumerate(out):
        o.location = (i * 3, 0, 0)
    return out, mats


def shot(path, objs, at=(0, 0, .5), pos=(5.2, 5.6, 2.6), lens=50):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.12, .14, .2, 1)
    for loc, e in (((4, 4, 6), 900), ((-5, 2, 5), 500), ((0, -6, 4), 500)):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = 4
        o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(o)
    c = bpy.data.cameras.new('c'); c.lens = lens
    o = bpy.data.objects.new('c', c); o.location = pos; o.rotation_euler = (Vector(at) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(o)
    sc.camera = o; sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    preview = '--preview' in sys.argv
    pv = os.path.join(HERE, 'preview'); os.makedirs(pv, exist_ok=True)
    B.CARS['jagua'] = (aurum_jagua, dict(paint=(.75, .42, .06), accent=(.03, .02, .02), neon=(0, .9, .45), thrust=(.1, 1, .5)))
    if 'parts' not in sys.argv:
        B.build('jagua', False)
        if preview:
            shot(os.path.join(pv, 'jagua.png'), None)
            c = bpy.context.scene.camera; c.location = (4.6, -5.6, 2.4); c.rotation_euler = (Vector((0, 0, .5)) - c.location).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.render.filepath = os.path.join(pv, 'jagua_b.png'); bpy.ops.render.render(write_still=True)
    objs, mats = parts()
    if preview:
        shot(os.path.join(pv, 'parts.png'), None, at=(12, 0, 0), pos=(12, 24, 9), lens=36)
    for o in objs:
        o.location = (0, 0, 0)
    export(os.path.join(OUT, 'parts.glb'), objs)
