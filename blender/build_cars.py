"""VELOCITY CHAOS - generador de vehículos en Blender (bpy).

Uso:
    python blender/build_cars.py            # con el módulo `bpy` de PyPI
    blender -b -P blender/build_cars.py     # con Blender instalado
    ... -- --preview                        # además renderiza una imagen de cada carro

Convenciones
    * Metros. Origen en el piso, centro del carro. El frente apunta a +Y en Blender,
      que al exportar a glTF queda en -Z (la dirección "adelante" del juego).
    * Todo lo fijo se une en el objeto `body` (una primitiva por material = pocos draw calls).
    * Lo que se anima va aparte, con su origen en el punto de giro:
      wheel_FL/FR/RL/RR, wing, flap_L/flap_R, halo.
    * Los materiales se identifican por nombre; el juego los reemplaza por los suyos.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets', 'cars')
MATS = ['paint', 'accent', 'carbon', 'glass', 'neon', 'metal', 'tire', 'light', 'brake', 'thrust', 'holo']
M = {n: i for i, n in enumerate(MATS)}


def make_materials(spec):
    """Materiales de vista previa; los nombres son el contrato con el juego."""
    def mat(name, color, metal=0., rough=.5, emit=0., alpha=1.):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        b.inputs['Base Color'].default_value = (*color, 1)
        b.inputs['Metallic'].default_value = metal
        b.inputs['Roughness'].default_value = rough
        b.inputs['Alpha'].default_value = alpha
        if emit:
            b.inputs['Emission Color'].default_value = (*color, 1)
            b.inputs['Emission Strength'].default_value = emit
        return m
    n = spec['neon']
    return [mat('paint', spec['paint'], .7, .28), mat('accent', spec['accent'], .8, .3),
            mat('carbon', (.018, .018, .022), .3, .45), mat('glass', (.01, .015, .03), .9, .05),
            mat('neon', n, 0, .4, 4), mat('metal', (.55, .57, .6), 1, .25), mat('tire', (.012, .012, .014), 0, .8),
            mat('light', (1, .97, .9), 0, .3, 6), mat('brake', (1, .03, .02), 0, .3, 3),
            mat('thrust', spec.get('thrust', n), 0, .3, 6), mat('holo', n, 0, .2, 1.5, .45)]


class Part:
    """Acumula geometría en un bmesh; cada primitiva acepta material y espejo en X."""

    def __init__(self):
        self.bm = bmesh.new()

    def poly(self, verts, faces, mat, mirror=False):
        for sx in ((1, -1) if mirror else (1,)):
            vs = [self.bm.verts.new((v[0] * sx, v[1], v[2])) for v in verts]
            for f in faces:
                idx = f if sx == 1 else f[::-1]
                try:
                    fc = self.bm.faces.new([vs[i] for i in idx])
                    fc.material_index = M[mat]
                except ValueError:
                    pass

    def add_bm(self, tmp, mat, mirror=False, xf=None):
        if xf:
            tmp.transform(xf)
        tmp.verts.index_update()
        self.poly([v.co.copy() for v in tmp.verts], [[v.index for v in f.verts] for f in tmp.faces], mat, mirror)
        tmp.free()

    def box(self, c, s, mat, mirror=False, rot=(0, 0, 0), bevel=.012, taper=None):
        """Caja biselada. taper=(sx,sz) encoge la cara delantera (+Y)."""
        t = bmesh.new()
        bmesh.ops.create_cube(t, size=1)
        for v in t.verts:
            if taper and v.co.y > 0:
                v.co.x *= taper[0]
                v.co.z *= taper[1]
            v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2]))
        if bevel:
            bmesh.ops.bevel(t, geom=t.edges[:], offset=min(bevel, min(s) * .3), segments=1, affect='EDGES')
        R = Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X')
        self.add_bm(t, mat, mirror, Matrix.Translation(c) @ R)

    def cyl(self, c, r, h, mat, axis='Y', seg=20, r2=None, mirror=False, cap=True):
        t = bmesh.new()
        bmesh.ops.create_cone(t, cap_ends=cap, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
        R = {'X': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'Y': Matrix.Rotation(-math.pi / 2, 4, 'X'), 'Z': Matrix()}[axis]
        self.add_bm(t, mat, mirror, Matrix.Translation(c) @ R)

    def lathe(self, prof, mat, c=(0, 0, 0), axis='X', seg=32, mirror=False, a0=0, a1=2 * math.pi):
        """Revoluciona el perfil [(radio, a lo largo del eje)]."""
        full = abs(a1 - a0 - 2 * math.pi) < 1e-6
        n = seg if full else seg + 1
        vs, fs = [], []
        for i in range(n):
            a = a0 + (a1 - a0) * i / seg
            for r, h in prof:
                p = {'X': (h, r * math.cos(a), r * math.sin(a)), 'Y': (r * math.cos(a), h, r * math.sin(a)),
                     'Z': (r * math.cos(a), r * math.sin(a), h)}[axis]
                vs.append((p[0] + c[0], p[1] + c[1], p[2] + c[2]))
        k = len(prof)
        for i in range(seg):
            j = (i + 1) % n
            for q in range(k - 1):
                fs.append((i * k + q, i * k + q + 1, j * k + q + 1, j * k + q))
        self.poly(vs, fs, mat, mirror)

    def sphere(self, c, r, mat, mirror=False, scale=(1, 1, 1), sub=2):
        t = bmesh.new()
        bmesh.ops.create_icosphere(t, subdivisions=sub, radius=r)
        self.add_bm(t, mat, mirror, Matrix.Translation(c) @ Matrix.Diagonal((*scale, 1)))

    def tube(self, pts, r, mat, mirror=False, seg=8, r_end=None):
        """Tubo que sigue una polilínea (con radio final opcional: cuernos, colmillos)."""
        pts = smooth_path(pts, 5)
        vs, fs = [], []
        n = len(pts)
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            a = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized()
            b = d.cross(a)
            rr = r if r_end is None else r + (r_end - r) * i / (n - 1)
            for k in range(seg):
                t = 2 * math.pi * k / seg
                vs.append(p + a * math.cos(t) * rr + b * math.sin(t) * rr)
        for i in range(n - 1):
            for k in range(seg):
                k2 = (k + 1) % seg
                fs.append((i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k))
        fs += [tuple(range(seg))[::-1], tuple((n - 1) * seg + k for k in range(seg))]
        self.poly(vs, fs, mat, mirror)

    def prism(self, outline, x0, x1, mat, mirror=False, lean=0):
        """Extruye en X un contorno (y,z). `lean` desplaza X con la altura (aletas inclinadas)."""
        n = len(outline)
        vs = [(x0 + lean * z, y, z) for y, z in outline] + [(x1 + lean * z, y, z) for y, z in outline]
        fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
        fs += [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
        self.poly(vs, fs, mat, mirror)

    def plate(self, outline, z0, z1, mat, mirror=False):
        """Extruye en Z un contorno (x,y): splitters, faldones, pisos."""
        n = len(outline)
        vs = [(x, y, z0) for x, y in outline] + [(x, y, z1) for x, y in outline]
        fs = [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
        fs += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        self.poly(vs, fs, mat, mirror)

    def finish(self, name, mats, origin=(0, 0, 0), sharp=32):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces[:])
        self.bm.transform(Matrix.Translation(-Vector(origin)))
        for f in self.bm.faces:
            f.smooth = True
        for e in self.bm.edges:
            e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < math.radians(sharp)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in mats:
            me.materials.append(m)
        ob = bpy.data.objects.new(name, me)
        ob.location = origin
        bpy.context.collection.objects.link(ob)
        return ob


def smooth_path(pts, k):
    """Catmull-Rom sobre la polilínea, k pasos por tramo."""
    P = [Vector(p) for p in pts]
    if len(P) < 3:
        return P
    out = []
    for i in range(len(P) - 1):
        a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        for s in range(k):
            t = s / k
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-1]]


def loft(stations, mats, creases, sub=2, mat='paint'):
    """Carrocería por secciones. Estación: (y, x_piso, x_medio, x_hombro, x_int, z_piso, z_medio, z_hombro, z_int, z_centro)."""
    bm = bmesh.new()
    rings = []
    for y, xb, xm, xs, xi, zb, zm, zs, zi, zc in stations:
        half = [(xb * .85, zb), (xb, zb + .05), (xm, zm), (xs, zs), (xi, zi)]
        pts = [(0, zb)] + half + [(0, zc)] + [(-x, z) for x, z in half[::-1]]
        rings.append([bm.verts.new((x, y, z)) for x, z in pts])
    n = len(rings[0])
    cl = bm.edges.layers.float.new('crease_edge')
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            f = bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
            f.material_index = M[mat]
    for r in (rings[0][::-1], rings[-1]):
        # tapas en cuadriláteros: subdividen limpio, sin el pellizco de un n-gon
        for i in range(n // 2):
            q = [r[i], r[i + 1], r[(n - i - 1) % n], r[(n - i) % n]]
            q = list(dict.fromkeys(q))
            if len(q) >= 3:
                bm.faces.new(q).material_index = M[mat]
    bm.edges.ensure_lookup_table()
    for a, b in zip(rings, rings[1:]):
        for i, c in creases.items():
            for j in {i, (n - i) % n}:
                e = bm.edges.get((a[j], b[j]))
                if e:
                    e[cl] = c
    for r in (rings[0], rings[-1]):
        for i in range(n):
            e = bm.edges.get((r[i], r[(i + 1) % n]))
            if e:
                e[cl] = .75
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new('loft')
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new('loft', me)
    bpy.context.collection.objects.link(ob)
    s = ob.modifiers.new('sub', 'SUBSURF')
    s.levels = sub
    s.render_levels = sub
    return ob


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me


def cut_arches(ob, wheels, mats):
    """Pasos de rueda reales por booleano: el interior queda en fibra de carbono."""
    p = Part()
    for x, y, z, r, w in wheels:
        for sx in (1, -1):
            p.cyl((sx * (x + .35), y, z), r * 1.09, w + .9, 'carbon', 'X', 40)
    cutter = p.finish('cutter', mats)
    b = ob.modifiers.new('arch', 'BOOLEAN')
    b.object = cutter
    b.operation = 'DIFFERENCE'
    b.solver = 'EXACT'
    apply_mods(ob)
    bpy.data.objects.remove(cutter)


def join_into(part, ob):
    """Pasa la malla de un objeto al bmesh de la carrocería y elimina el objeto."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.index_update()
    base = [part.bm.verts.new(v.co) for v in bm.verts]
    for f in bm.faces:
        try:
            part.bm.faces.new([base[v.index] for v in f.verts]).material_index = f.material_index
        except ValueError:
            pass
    bm.free()
    bpy.data.objects.remove(ob)


class Skin:
    """Proyecta líneas sobre la carrocería: luces, neones y cortes de panel pegados a la superficie."""

    def __init__(self, objs):
        self.trees = [BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()) for o in objs]

    def hit(self, o, d):
        best = None
        for t in self.trees:
            loc, nor, _, dist = t.ray_cast(Vector(o), Vector(d))
            if loc and (best is None or dist < best[2]):
                best = (loc, nor, dist)
        return best

    def strip(self, part, pts, width, mat, view='top', mirror=True, off=.014, taper=False):
        """view: top -> pts (x,y); side -> (y,z); front/rear -> (x,z)."""
        path = smooth_path([(*p, 0) for p in pts], 7)
        P = []
        for q in path:
            o, d = {'top': ((q.x, q.y, 4), (0, 0, -1)), 'side': ((4, q.x, q.y), (-1, 0, 0)),
                    'front': ((q.x, 6, q.y), (0, -1, 0)), 'rear': ((q.x, -6, q.y), (0, 1, 0))}[view]
            h = self.hit(o, d)
            if h:
                n = h[1] if h[1].dot(Vector(d)) < 0 else -h[1]
                P.append((h[0], n))
        if len(P) < 2:
            return
        vs, fs = [], []
        for i, (p, n) in enumerate(P):
            t = (P[min(i + 1, len(P) - 1)][0] - P[max(i - 1, 0)][0]).normalized()
            s = n.cross(t).normalized() * width / 2
            if taper:
                s *= max(.08, math.sin(math.pi * (i + .5) / len(P)) ** .6)
            vs += [p - s - n * .01, p - s * .8 + n * off, p + s * .8 + n * off, p + s - n * .01]
        for i in range(len(P) - 1):
            for k in range(3):
                fs.append((i * 4 + k, i * 4 + k + 1, i * 4 + k + 5, i * 4 + k + 4))
        part.poly(vs, fs, mat, mirror)


def wheel(name, pos, r, w, side, style, mats):
    """Rueda completa: llanta con banda, disco de freno, mordaza, radios y aro luminoso. Gira sobre X."""
    p = Part()
    s = side
    hw = w / 2
    p.lathe([(r * .66, -hw * .9), (r * .9, -hw), (r * .975, -hw * .86), (r, -hw * .55), (r * .985, -hw * .5), (r * .985, -hw * .42),
             (r, -hw * .37), (r, hw * .37), (r * .985, hw * .42), (r * .985, hw * .5), (r, hw * .55), (r * .975, hw * .86), (r * .9, hw), (r * .66, hw * .9)], 'tire', seg=36)
    p.lathe([(r * .7, s * hw * .92), (r * .655, s * hw * 1.0), (r * .62, s * hw * .8), (r * .6, -s * hw * .8)], 'metal', seg=36)
    p.lathe([(r * .74, s * hw * .985), (r * .725, s * hw * 1.05), (r * .7, s * hw * .985)], 'neon', seg=36)
    p.lathe([(r * .5, s * hw * .1), (r * .5, s * hw * .22), (.02, s * hw * .22)], 'carbon', seg=24)
    n = style['n']
    for i in range(n):
        a = 2 * math.pi * i / n
        t = bmesh.new()
        bmesh.ops.create_cube(t, size=1)
        for v in t.verts:
            out = v.co.z > 0
            v.co = Vector((v.co.x * hw * (.22 if out else .4) + s * hw * (.86 if out else .6),
                           v.co.y * r * (style['o'] if out else style['i']) + (style['tw'] * r if out else 0), (.64 if out else .1) * r))
        bmesh.ops.bevel(t, geom=t.edges[:], offset=.006, segments=1, affect='EDGES')
        p.add_bm(t, style['mat'], xf=Matrix.Rotation(a, 4, 'X'))
    p.lathe([(r * .17, s * hw * .5), (r * .16, s * hw * .92), (r * .1, s * hw * .98), (0.001, s * hw * .98)], 'accent', seg=16)
    return p.finish(name, mats, sharp=28), pos


def thruster(p, c, r, mirror=True, depth=.34):
    c = (c[0], c[1] + .12, c[2])
    p.lathe([(r * .8, .12), (r * 1.12, .06), (r * 1.18, -.1), (r, -depth * .8), (r * .9, -depth * .8), (r * .82, -.12), (r * .8, -.06)], 'metal', c, 'Y', 28, mirror)
    p.lathe([(r * .82, -depth * .3), (r * .5, -depth * .16), (.002, -depth * .1)], 'thrust', c, 'Y', 24, mirror)
    p.lathe([(r * 1.2, -.04), (r * 1.26, -.07), (r * 1.2, -.1)], 'neon', c, 'Y', 28, mirror)


def airfoil(p, span, chord, thick, mat, z=0, y=0, sweep=0, curve=0, x0=0., mirror=False, tip=1., dihedral=0.):
    """Ala con perfil real, flecha, curvatura y estrechamiento en la punta."""
    prof = [(-.5, 0), (-.3, .35), (0, .55), (.3, .5), (.46, .2), (.5, 0), (.4, -.25), (0, -.3), (-.3, -.12)]
    n, seg = len(prof), 10
    vs, fs = [], []
    for i in range(seg + 1):
        t = i / seg if mirror else i / seg * 2 - 1
        x = x0 + (span - x0) * t if mirror else span * t
        u = abs(t)
        ch = chord * (1 + (tip - 1) * u)
        for a, b in prof:
            vs.append((x, y + a * ch - sweep * u, z + b * thick + curve * (1 - u * u) + dihedral * u))
    for i in range(seg):
        for k in range(n):
            k2 = (k + 1) % n
            fs.append((i * n + k, i * n + k2, (i + 1) * n + k2, (i + 1) * n + k))
    fs += [tuple(range(n))[::-1], tuple(seg * n + k for k in range(n))]
    p.poly(vs, fs, mat, mirror)


def canopy(mats, st, sub=2):
    """Cabina: loft de vidrio con las mismas estaciones que la carrocería."""
    return loft(st, mats, {4: .25}, sub, 'glass')


def base_underbody(p, W, L0, L1, z=.13):
    """Piso, splitter, faldones y difusor en carbono."""
    p.plate([(-W * .9, L0 + .25), (W * .9, L0 + .25), (W * .97, -.6), (W * .97, .7), (W * .82, L1 - .3), (-W * .82, L1 - .3), (-W * .97, .7), (-W * .97, -.6)], z, z + .06, 'carbon')
    for i in range(-3, 4):
        p.prism([(L0 - .06, z + .0), (L0 + .6, z - .03), (L0 + .6, z + .1), (L0 + .02, z + .26)], i * W * .21 - .012, i * W * .21 + .012, 'carbon')


# --------------------------------------------------------------------------- vehículos
# Cada función devuelve la lista de objetos del carro. y: atrás(-) -> adelante(+)

def neon_phantom(mats):
    """Superdeportivo en cuña: morro bajísimo, cintura estrecha y barra de luz completa."""
    st = [
        # y     xb   xm    xs   xi   zb   zm   zs   zi   zc
        (-2.28, .80, .92, .86, .55, .34, .50, .74, .78, .78),
        (-2.05, .88, 1.00, .94, .60, .26, .48, .82, .84, .83),
        (-1.45, .94, 1.16, 1.06, .60, .18, .52, 1.06, .88, .87),
        (-.85, .90, .97, .84, .56, .16, .42, .80, .84, .90),
        (-.30, .86, .87, .80, .54, .16, .38, .70, .80, .86),
        (.30, .86, .86, .82, .54, .16, .36, .64, .70, .74),
        (.90, .88, 1.00, .90, .52, .16, .40, .80, .64, .65),
        (1.38, .92, 1.12, 1.02, .52, .16, .46, 1.00, .60, .57),
        (1.88, .86, 1.04, .92, .46, .16, .36, .68, .47, .47),
        (2.28, .66, .78, .66, .40, .17, .26, .37, .35, .36),
        (2.46, .46, .54, .46, .30, .18, .23, .29, .29, .29)]
    body = loft(st, mats, {2: .35, 3: .7, 4: .3})
    apply_mods(body)
    R, W = .37, .30
    ws = [(.86, 1.38, R, R, W), (.86, -1.45, R + .02, R + .02, W + .06)]
    cut_arches(body, ws, mats)
    cab = canopy(mats, [
        (-1.55, .16, .20, .18, .10, .70, .76, .82, .86, .87), (-1.0, .40, .46, .40, .22, .66, .78, .94, 1.00, 1.01),
        (-.45, .54, .60, .50, .28, .62, .76, 1.00, 1.09, 1.10), (.05, .56, .62, .50, .28, .58, .70, .96, 1.06, 1.08),
        (.60, .50, .56, .44, .24, .54, .62, .78, .86, .87), (1.12, .30, .34, .26, .14, .50, .54, .60, .62, .62)])
    apply_mods(cab)
    p = Part()
    sk = Skin([body, cab])
    bsk = Skin([body])
    base_underbody(p, .98, -2.35, 2.3)
    p.plate([(-.95, 1.75), (-.98, 2.05), (-.62, 2.5), (0, 2.62), (.62, 2.5), (.98, 2.05), (.95, 1.75)], .11, .14, 'carbon')
    # faros en cuchilla, luz diurna y barra trasera
    bsk.strip(p, [(.80, 1.98), (.66, 2.18), (.44, 2.32)], .07, 'light', taper=True)
    bsk.strip(p, [(.84, 1.80), (.74, 2.08), (.52, 2.30), (.2, 2.42)], .025, 'neon')
    bsk.strip(p, [(-.80, .64), (-.4, .69), (0, .70), (.4, .69), (.80, .64)], .06, 'brake', 'rear', False)
    bsk.strip(p, [(-.72, .53), (0, .57), (.72, .53)], .10, 'carbon', 'rear', False)
    # conductos de energía laterales y sobre el techo
    bsk.strip(p, [(-1.0, .34), (-.4, .30), (.3, .28), (.9, .36)], .035, 'neon', 'side')
    bsk.strip(p, [(-.95, .60), (-.5, .52), (.1, .47), (.8, .50)], .16, 'carbon', 'side', taper=True)
    bsk.strip(p, [(.52, -1.95), (.60, -1.3), (.62, -.7)], .03, 'neon')
    sk.strip(p, [(0, -1.95), (0, -1.0), (0, 0), (0, .9), (0, 2.3)], .09, 'accent', mirror=False)
    sk.strip(p, [(.42, .95), (.50, .3), (.50, -.4), (.36, -1.1), (.14, -1.6)], .045, 'paint')
    bsk.strip(p, [(.30, 2.1), (.36, 1.6), (.48, 1.1)], .10, 'carbon', taper=True)
    for i in range(5):
        p.box((0, -1.42 - i * .13, .885 - i * .012), (.66 - i * .05, .03, .035), 'carbon', rot=(.5, 0, 0))
    p.prism([(-2.1, .80), (-1.3, .86), (-1.0, 1.0), (-1.2, 1.04), (-2.05, 1.16)], -.014, .014, 'carbon')
    p.box((.92, .52, .82), (.16, .1, .07), 'paint', True, (0, 0, -.2), .02)
    p.tube([(.72, .5, .68), (.8, .5, .76), (.88, .5, .81)], .014, 'carbon', True)
    thruster(p, (.42, -2.24, .43), .13)
    thruster(p, (0, -2.26, .42), .09, False)
    join_into(p, body); join_into(p, cab)
    objs = [p.finish('body', mats)]
    g = Part()
    airfoil(g, 1.0, .36, .06, 'carbon', 1.16, -2.12, sweep=-.08, curve=.03)
    airfoil(g, .96, .05, .02, 'neon', 1.17, -2.31, sweep=-.08, curve=.03)
    g.prism([(-2.38, 1.02), (-1.9, 1.05), (-1.86, 1.2), (-2.4, 1.27)], .985, 1.01, 'paint', True)
    g.prism([(-2.2, .78), (-1.95, .78), (-2.02, 1.15), (-2.2, 1.15)], .50, .525, 'metal', True)
    objs.append(g.finish('wing', mats, (0, -2.05, .8)))
    return objs, ws, dict(n=10, o=.05, i=.05, tw=.12, mat='metal')


def inferno_rex(mats):
    """Bestia blindada: alto, ruedas enormes, lomo de placas, cuernos y parrilla con dientes."""
    st = [
        (-2.12, .84, .96, .92, .62, .50, .76, 1.06, 1.12, 1.12),
        (-1.85, .92, 1.06, 1.00, .66, .40, .74, 1.14, 1.18, 1.18),
        (-1.25, .92, 1.10, 1.04, .64, .34, .72, 1.20, 1.18, 1.20),
        (-.60, .90, .96, .92, .62, .32, .66, 1.08, 1.14, 1.18),
        (.10, .90, .93, .90, .62, .32, .64, 1.02, 1.08, 1.12),
        (.75, .92, 1.00, .96, .60, .32, .64, 1.06, 1.06, 1.08),
        (1.30, .94, 1.12, 1.04, .58, .34, .68, 1.12, 1.02, 1.06),
        (1.80, .92, 1.06, .98, .54, .36, .64, 1.00, .96, 1.00),
        (2.12, .84, .94, .86, .50, .38, .58, .84, .86, .90),
        (2.28, .74, .82, .74, .44, .42, .54, .70, .74, .76)]
    body = loft(st, mats, {2: .8, 3: .85, 4: .7})
    apply_mods(body)
    R, W = .50, .42
    ws = [(.92, 1.30, R, R, W), (.94, -1.25, R + .04, R + .04, W + .06)]
    cut_arches(body, ws, mats)
    cab = canopy(mats, [
        (-1.05, .50, .56, .46, .26, 1.08, 1.14, 1.22, 1.24, 1.25), (-.65, .60, .66, .54, .32, 1.02, 1.14, 1.40, 1.44, 1.45),
        (-.05, .62, .68, .54, .32, .98, 1.12, 1.44, 1.50, 1.51), (.42, .58, .64, .52, .30, .96, 1.06, 1.32, 1.38, 1.39),
        (.90, .46, .50, .40, .22, .94, 1.0, 1.07, 1.09, 1.10)])
    apply_mods(cab)
    p = Part()
    bsk, sk = Skin([body]), Skin([body, cab])
    base_underbody(p, 1.0, -2.2, 2.15, .26)
    # mandíbula: parrilla con dientes y colmillos
    p.box((0, 2.24, .60), (1.24, .10, .26), 'carbon', bevel=.03)
    p.box((0, 2.27, .60), (1.12, .05, .16), 'neon')
    for i in range(-4, 5):
        p.prism([(2.27, .745), (2.37, .73), (2.30, .56)], i * .13 - .045, i * .13 + .045, 'metal')
        if i < 4:
            p.prism([(2.27, .46), (2.37, .47), (2.30, .62)], i * .13 + .02, i * .13 + .11, 'metal')
    p.plate([(-1.02, 1.95), (-.86, 2.38), (.86, 2.38), (1.02, 1.95)], .28, .36, 'carbon')
    p.tube([(.78, 2.02, .42), (.86, 2.36, .40), (.80, 2.58, .54), (.72, 2.66, .74)], .06, 'metal', True, r_end=.008)
    # cuernos y placas dorsales
    p.tube([(.60, 1.62, 1.0), (.72, 1.86, 1.14), (.74, 2.10, 1.32), (.68, 2.22, 1.52)], .085, 'metal', True, r_end=.008)
    for i, (y, h) in enumerate([(-.55, .20), (-.86, .30), (-1.2, .38), (-1.55, .34), (-1.88, .24)]):
        z = 1.42 if i == 0 else 1.30 if i == 1 else 1.16
        p.prism([(y - .17, z - .06), (y + .17, z - .06), (y - .10, z + h)], -.035, .035, 'accent')
        p.prism([(y - .13, z), (y + .06, z), (y - .10, z + h * .62)], -.045, .045, 'neon')
    # placas de blindaje atornilladas
    for y, z, w in ((-.32, .74, .52), (.34, .72, .56)):
        p.box((.965, y, z), (.07, w, .34), 'accent', True, bevel=.03)
        for dy in (-.18, .18):
            p.cyl((1.005, y + dy, z + .1), .022, .03, 'metal', 'X', 8, mirror=True)
            p.cyl((1.005, y + dy, z - .1), .022, .03, 'metal', 'X', 8, mirror=True)
    p.box((.98, 0, .42), (.14, 1.35, .12), 'carbon', True, bevel=.04)
    # aletas de guardabarros
    for y, r in ((1.30, R), (-1.25, R + .04)):
        p.lathe([(r * 1.10, .98), (r * 1.13, 1.17), (r * 1.22, 1.17), (r * 1.26, 1.0)], 'carbon', (0, y, r), 'X', 22, True, math.radians(-4), math.radians(184))
    # ojos, grietas de lava y barras
    bsk.strip(p, [(.42, .90), (.60, .88), (.80, .80)], .075, 'light', 'front', taper=True)
    bsk.strip(p, [(.36, .95), (.60, .945), (.86, .86)], .03, 'neon', 'front')
    for a in ([(.12, 1.95), (.26, 1.6), (.20, 1.3), (.36, .95)], [(.30, 1.55), (.50, 1.42), (.58, 1.2)], [(.72, .5), (.80, .1), (.72, -.4)], [(.40, -1.95), (.52, -1.6), (.42, -1.3)]):
        bsk.strip(p, a, .035, 'neon', taper=True)
    sk.strip(p, [(.46, .6), (.50, .1), (.48, -.6)], .06, 'accent')
    p.box((0, .1, 1.53), (.8, .16, .07), 'carbon', bevel=.02)
    for x in (-.28, -.1, .1, .28):
        p.box((x, .19, 1.535), (.13, .03, .05), 'light')
    bsk.strip(p, [(.36, .98), (.60, .97), (.84, .93)], .08, 'brake', 'rear', taper=False)
    # motor expuesto y escapes verticales que escupen fuego
    p.box((0, 1.28, 1.12), (.44, .56, .16), 'metal', bevel=.03)
    for i in range(4):
        p.cyl((.13, 1.09 + i * .13, 1.23), .042, .12, 'accent', 'Z', 12, mirror=True)
    for y in (-1.02, -1.32):
        p.tube([(.62, y, 1.12), (.72, y - .04, 1.30), (.74, y - .12, 1.52)], .075, 'metal', True, 12)
        p.cyl((.742, y - .122, 1.53), .055, .012, 'thrust', 'Z', 12, mirror=True)
    thruster(p, (.40, -2.12, .72), .17)
    join_into(p, body); join_into(p, cab)
    objs = [p.finish('body', mats)]
    g = Part()
    airfoil(g, 1.02, .42, .09, 'accent', 1.60, -2.06, sweep=.12)
    g.prism([(-2.42, 1.44), (-1.85, 1.50), (-1.80, 1.66), (-2.48, 1.86)], 1.0, 1.05, 'carbon', True)
    g.box((.55, -1.98, 1.38), (.06, .22, .46), 'carbon', True, (.15, 0, 0))
    objs.append(g.finish('wing', mats, (0, -1.95, 1.2)))
    return objs, ws, dict(n=6, o=.13, i=.10, tw=0, mat='accent')


def cyber_viper(mats):
    """Serpiente mecánica: cabeza triangular, costillas expuestas, colmillos y cola bífida."""
    st = [
        (-2.40, .46, .54, .50, .30, .32, .44, .60, .64, .64),
        (-2.08, .74, .94, .88, .42, .24, .46, .84, .74, .73),
        (-1.50, .92, 1.18, 1.06, .48, .16, .50, 1.06, .78, .76),
        (-.95, .72, .80, .70, .42, .15, .36, .66, .72, .76),
        (-.35, .58, .62, .56, .40, .15, .32, .58, .68, .72),
        (.30, .60, .64, .58, .40, .15, .30, .54, .60, .64),
        (.92, .80, .94, .82, .40, .15, .38, .76, .56, .57),
        (1.45, .92, 1.12, 1.00, .40, .15, .44, 1.00, .54, .52),
        (1.95, .86, 1.04, .88, .36, .15, .32, .62, .44, .46),
        (2.35, .54, .66, .52, .28, .16, .24, .35, .35, .38),
        (2.64, .22, .28, .22, .14, .18, .22, .28, .29, .30)]
    body = loft(st, mats, {2: .5, 3: .45, 4: .2})
    apply_mods(body)
    R, W = .36, .30
    ws = [(.86, 1.45, R, R, W), (.88, -1.50, R + .03, R + .03, W + .08)]
    cut_arches(body, ws, mats)
    cab = canopy(mats, [
        (-1.40, .12, .15, .13, .08, .62, .67, .73, .76, .77), (-.80, .34, .39, .33, .18, .60, .70, .85, .89, .90),
        (-.20, .44, .49, .40, .22, .54, .66, .90, .97, .98), (.35, .42, .47, .37, .20, .50, .60, .82, .89, .90),
        (.95, .26, .30, .23, .12, .46, .52, .58, .60, .61)])
    apply_mods(cab)
    p = Part()
    bsk, sk = Skin([body]), Skin([body, cab])
    base_underbody(p, .80, -2.35, 2.35, .12)
    # colmillos / splitter partido
    p.tube([(.30, 2.42, .24), (.52, 2.62, .17), (.50, 2.92, .13)], .05, 'metal', True, r_end=.006)
    p.plate([(.20, 1.8), (.98, 1.8), (1.0, 2.1), (.72, 2.62), (.60, 2.60), (.55, 2.3), (.20, 2.3)], .10, .13, 'carbon', True)
    # ojos rasgados con párpado
    bsk.strip(p, [(.30, 2.34), (.50, 2.14), (.74, 1.84)], .085, 'neon', taper=True)
    bsk.strip(p, [(.36, 2.30), (.50, 2.16), (.62, 2.02)], .03, 'light', taper=True)
    # costillas y vértebras: la estructura expuesta entre los ejes
    for i in range(8):
        y = -.98 + i * .235
        k = math.sin((i + .5) / 8 * math.pi)
        o = .98 - .10 * k
        p.tube([(.46, y - .10, .62 - .02 * i), (o - .12, y - .03, .54), (o, y + .04, .36), (o - .10, y + .08, .17)], .036, 'accent' if i % 2 else 'metal', True, 8, .022)
    p.tube([(.93, -1.02, .34), (.86, -.3, .34), (.90, .82, .32)], .02, 'neon', True)
    p.tube([(.72, -1.0, .24), (.72, 0, .22), (.76, .85, .24)], .07, 'carbon', True, 10)
    for i in range(11):
        y = .55 - i * .235
        h = sk.hit((0, y, 4), (0, 0, -1))
        if h:
            z = h[0].z
            p.prism([(y - .09, z - .03), (y + .10, z - .03), (y + .03, z + .035), (y - .11, z + .085)], -.05, .05, 'accent')
            p.prism([(y - .10, z - .02), (y + .02, z - .02), (y - .09, z + .06)], -.062, .062, 'neon')
    # escamas (paneles) sobre los guardabarros
    for y0 in (1.45, -1.50):
        for i in range(-2, 3):
            bsk.strip(p, [(.60, y0 + i * .16 - .06), (.76, y0 + i * .16 + .03), (.90, y0 + i * .16 - .02)], .035, 'neon' if i % 2 == 0 else 'carbon', taper=True)
    bsk.strip(p, [(.14, 2.45), (.24, 1.9), (.34, 1.2), (.40, .5)], .03, 'neon')
    bsk.strip(p, [(.20, .54), (.52, .60), (.74, .62)], .05, 'brake', 'rear')
    # cola bífida
    p.prism([(-1.75, .62), (-1.25, .66), (-2.15, 1.18), (-2.52, 1.24), (-2.36, .95)], .62, .655, 'paint', True, .18)
    p.prism([(-2.18, 1.16), (-2.52, 1.24), (-2.46, 1.14), (-2.2, 1.09)], .61, .665, 'neon', True, .18)
    thruster(p, (.24, -2.36, .47), .12)
    for z in (.36, .48):
        p.cyl((.62, -2.2, z), .05, .2, 'metal', 'Y', 12, mirror=True)
        p.cyl((.62, -2.305, z), .04, .01, 'thrust', 'Y', 12, mirror=True)
    join_into(p, body); join_into(p, cab)
    objs = [p.finish('body', mats)]
    g = Part()
    airfoil(g, .80, .22, .045, 'carbon', 1.02, -2.28, curve=-.05)
    airfoil(g, .78, .035, .018, 'neon', 1.03, -2.405, curve=-.05)
    objs.append(g.finish('wing', mats, (0, -2.2, 1.02)))
    return objs, ws, dict(n=7, o=.03, i=.09, tw=.2, mat='accent')


def storm_breaker(mats):
    """Caza de tormentas: horquilla frontal, núcleos eléctricos enjaulados y alas articuladas."""
    st = [
        (-2.10, .66, .78, .72, .44, .36, .56, .84, .88, .88),
        (-1.85, .80, .94, .88, .50, .26, .54, .92, .92, .92),
        (-1.35, .92, 1.14, 1.06, .52, .20, .56, 1.06, .90, .92),
        (-.80, .80, .84, .76, .50, .18, .48, .84, .88, .94),
        (-.20, .70, .74, .68, .48, .18, .44, .74, .82, .88),
        (.45, .72, .76, .70, .46, .18, .42, .68, .74, .78),
        (.92, .84, .96, .88, .42, .18, .44, .84, .68, .71),
        (1.40, .90, 1.10, 1.02, .38, .18, .50, 1.00, .62, .61),
        (1.86, .80, 1.00, .90, .30, .20, .42, .72, .50, .51),
        (2.02, .40, .50, .42, .18, .24, .34, .46, .44, .45)]
    body = loft(st, mats, {2: .85, 3: .9, 4: .8})
    apply_mods(body)
    R, W = .39, .32
    ws = [(.86, 1.40, R, R, W), (.86, -1.35, R + .03, R + .03, W + .06)]
    cut_arches(body, ws, mats)
    cab = canopy(mats, [
        (-1.25, .26, .30, .24, .12, .82, .88, .93, .95, .95), (-.75, .42, .48, .38, .16, .78, .90, 1.08, 1.13, 1.14),
        (-.15, .48, .54, .42, .18, .72, .84, 1.10, 1.18, 1.20), (.40, .44, .50, .38, .16, .68, .76, .94, 1.0, 1.02), (1.05, .20, .24, .18, .08, .62, .66, .70, .71, .71)])
    apply_mods(cab)
    p = Part()
    bsk, sk = Skin([body]), Skin([body, cab])
    base_underbody(p, .92, -2.2, 1.95, .14)
    # horquilla: dos púas que guían el arco eléctrico
    p.prism([(1.55, .20), (1.55, .50), (2.05, .46), (2.72, .30), (2.76, .22), (2.2, .16)], .50, .68, 'paint', True)
    p.prism([(1.9, .47), (2.70, .305), (2.72, .33), (1.95, .53)], .55, .63, 'neon', True)
    for i in range(5):
        p.lathe([(.05, 0), (.075, .018), (.05, .036)], 'metal', (0, 2.02 + i * .07, .34), 'Y', 14)
    p.sphere((0, 2.42, .34), .075, 'neon')
    p.tube([(.50, 2.42, .30), (.25, 2.44, .33), (.06, 2.42, .34)], .018, 'metal', True)
    # núcleos de energía enjaulados a los costados
    for y in (-.42, .18):
        p.sphere((.80, y, .48), .13, 'neon', True)
        for a in (0, 1, 2):
            R1 = Matrix.Translation((.80, y, .48)) @ Matrix.Rotation(a * math.pi / 3, 4, 'Z')
            t = Part()
            t.lathe([(.165, -.016), (.19, -.016), (.19, .016), (.165, .016), (.165, -.016)], 'metal', axis='X', seg=20)
            t.bm.transform(R1)
            p.add_bm(t.bm, 'metal', True)
    p.box((.80, -.12, .24), (.24, 1.25, .10), 'carbon', True, bevel=.03)
    # faros en Z, venas de relámpago
    bsk.strip(p, [(.50, 1.98), (.66, 1.80), (.62, 1.72), (.84, 1.55)], .055, 'light')
    for a in ([(.10, 1.9), (.24, 1.5), (.16, 1.35), (.34, .9)], [(.60, -.2), (.70, -.6), (.60, -.7), (.74, -1.15)]):
        sk2 = bsk
        sk2.strip(p, a, .035, 'neon')
    sk.strip(p, [(0, 1.0), (0, .3), (0, -.4), (0, -1.2)], .12, 'accent', mirror=False)
    sk.strip(p, [(0, .95), (0, .3), (0, -.4), (0, -1.15)], .03, 'neon', mirror=False, off=.028)
    bsk.strip(p, [(.10, .74), (.42, .80), (.40, .70), (.74, .76)], .05, 'brake', 'rear')
    # bobinas Tesla traseras
    for i in range(6):
        p.lathe([(.075 - i * .006, 0), (.10 - i * .008, .022), (.075 - i * .006, .044)], 'metal', (.34, -1.62, .92 + i * .05), 'Z', 14, True)
    p.sphere((.34, -1.62, 1.25), .065, 'neon', True)
    p.prism([(-2.05, .80), (-1.5, .88), (-1.95, 1.30), (-2.28, 1.42)], -.02, .02, 'accent')
    p.box((0, -2.10, .60), (1.2, .08, .2), 'carbon', bevel=.03)
    for x in (.22, .56):
        thruster(p, (x, -2.12, .58), .125)
    join_into(p, body); join_into(p, cab)
    objs = [p.finish('body', mats)]
    # alas articuladas: cada una pivota desde el hombro
    for s, nme in ((1, 'flap_R'), (-1, 'flap_L')):
        g = Part()
        for k, (y, z, sp, ch) in enumerate([(-1.45, .96, 1.32, .46), (-1.80, 1.12, 1.18, .34)]):
            t = Part()
            airfoil(t, sp, ch, .05, 'paint', z, y, sweep=.42, x0=.62, mirror=True, tip=.35, dihedral=.26 + k * .16)
            airfoil(t, sp * .985, .035, .02, 'neon', z + .004, y - ch * .5, sweep=.42 - ch * .325, x0=.66, mirror=True, dihedral=.26 + k * .16)
            bad = [v for v in t.bm.verts if v.co.x * s < 0]
            bmesh.ops.delete(t.bm, geom=bad, context='VERTS')
            t.bm.verts.index_update()
            for m in ('paint', 'neon'):
                fs = [f for f in t.bm.faces if f.material_index == M[m]]
                g.poly([v.co.copy() for v in t.bm.verts], [[v.index for v in f.verts] for f in fs], m)
            t.bm.free()
        loose = [v for v in g.bm.verts if not v.link_faces]
        bmesh.ops.delete(g.bm, geom=loose, context='VERTS')
        g.cyl((s * .66, -1.6, 1.0), .05, .6, 'metal', 'Y', 12)
        objs.append(g.finish(nme, mats, (s * .64, -1.6, .98)))
    return objs, ws, dict(n=5, o=.10, i=.16, tw=.1, mat='metal')


def quantum_zero(mats):
    """Experimental: fuselaje gota, cápsulas de rueda flotando sin unión visible y halo giratorio."""
    st = [
        (-2.20, .10, .14, .12, .07, .50, .56, .62, .64, .64),
        (-1.75, .28, .36, .32, .18, .36, .52, .72, .78, .79),
        (-1.10, .42, .52, .46, .26, .24, .46, .78, .88, .90),
        (-.40, .48, .58, .50, .28, .20, .42, .76, .90, .93),
        (.30, .46, .56, .48, .26, .20, .38, .66, .78, .81),
        (1.00, .38, .48, .40, .22, .20, .34, .52, .58, .60),
        (1.70, .26, .34, .28, .15, .20, .29, .39, .42, .43),
        (2.30, .13, .18, .15, .08, .21, .25, .30, .31, .31),
        (2.62, .04, .06, .05, .03, .22, .24, .26, .26, .26)]
    body = loft(st, mats, {2: .3, 3: .3})
    apply_mods(body)
    cab = canopy(mats, [
        (-1.30, .10, .13, .11, .06, .78, .84, .90, .92, .92), (-.80, .30, .35, .29, .16, .74, .86, 1.00, 1.05, 1.06),
        (-.20, .38, .43, .35, .19, .66, .80, 1.02, 1.09, 1.10), (.40, .36, .41, .32, .17, .60, .68, .86, .93, .94), (1.20, .16, .19, .14, .07, .50, .54, .58, .59, .59)])
    apply_mods(cab)
    p = Part()
    bsk, sk = Skin([body]), Skin([body, cab])
    R, W = .37, .26
    ws = [(.98, 1.42, R, R, W), (1.0, -1.38, R + .03, R + .03, W + .06)]
    # cápsulas flotantes: separadas del fuselaje por un vacío, unidas solo por luz
    for (x, y, z, r, w) in ws:
        L = 1.0 if y > 0 else 1.12
        pod = loft([(y - L * .82, .03, .05, .04, .02, z + .18, z + .22, z + .26, z + .27, z + .27),
                    (y - L * .5, .13, .18, .15, .09, z - .10, z + .16, z + .40, z + .44, z + .45),
                    (y, .17, .22, .18, .10, z - .16, z + .16, z + .48, z + .54, z + .55),
                    (y + L * .46, .13, .18, .14, .08, z - .20, z + .06, z + .32, z + .37, z + .38),
                    (y + L * .82, .02, .04, .03, .015, z - .14, z - .11, z - .07, z - .06, z - .06)], mats, {2: .5, 3: .5})
        for v in pod.data.vertices:
            v.co.x += x
        apply_mods(pod)
        c = Part()
        c.cyl((x + .2, y, z), r * 1.1, .9, 'carbon', 'X', 40)
        co = c.finish('c', mats)
        b = pod.modifiers.new('b', 'BOOLEAN'); b.object = co; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'
        apply_mods(pod)
        bpy.data.objects.remove(co)
        psk = Skin([pod])
        psk.strip(p, [(x, y - L * .7), (x, y - .1), (x, y + L * .7)], .03, 'neon')
        q = Part()
        join_into(q, pod)
        p.add_bm(q.bm.copy(), 'paint', True)
        q.bm.free()
        # haces de energía que "sostienen" la cápsula
        for dy in (-.14, .14):
            p.tube([(.36, y + dy, z + .10), (.62, y + dy * .6, z + .16), (x - .16, y + dy, z + .14)], .016, 'neon', True, 6)
        p.poly([(.34, y - .22, z + .12), (x - .18, y - .22, z + .16), (x - .18, y + .22, z + .16), (.34, y + .22, z + .12)], [(0, 1, 2, 3)], 'holo', True)
    # alerón delantero en dos hojas y quilla
    airfoil(p, 1.10, .30, .035, 'carbon', .17, 2.34, sweep=.22, tip=.6)
    airfoil(p, 1.04, .18, .03, 'paint', .25, 2.16, sweep=.20, tip=.6)
    p.prism([(2.0, .14), (2.55, .14), (2.35, .34), (1.95, .38)], 1.07, 1.09, 'neon', True)
    # paneles holográficos laterales
    p.poly([(.66, -.72, .30), (.80, -.62, .62), (.80, .52, .56), (.66, .74, .28)], [(0, 1, 2, 3)], 'holo', True)
    p.tube([(.80, -.62, .62), (.80, 0, .60), (.80, .52, .56)], .012, 'neon', True, 6)
    p.tube([(.66, -.72, .30), (.66, 0, .28), (.66, .74, .28)], .02, 'metal', True, 8)
    sk.strip(p, [(0, 2.5), (0, 1.6), (0, .6), (0, -.4), (0, -1.9)], .035, 'neon', mirror=False)
    bsk.strip(p, [(-1.7, .56), (-.8, .56), (0, .52), (.9, .42), (1.9, .30)], .03, 'neon', 'side')
    bsk.strip(p, [(-1.3, .40), (-.4, .34), (.6, .30)], .10, 'accent', 'side', taper=True)
    bsk.strip(p, [(.10, 2.28), (.17, 2.0), (.24, 1.7)], .035, 'light', taper=True)
    p.box((0, -2.16, .60), (.34, .05, .05), 'brake')
    p.box((1.0, -2.36, .67), (.05, .05, .10), 'brake', True)
    thruster(p, (0, -2.02, .50), .13, False)
    join_into(p, body); join_into(p, cab)
    objs = [p.finish('body', mats)]
    # halo: anillo partido que gira detrás del piloto
    g = Part()
    for k in range(3):
        a0 = k * 2 * math.pi / 3 + .16
        g.lathe([(.60, -.05), (.68, -.07), (.71, 0), (.68, .07), (.60, .05), (.60, -.05)], 'paint', (0, -1.62, .82), 'Y', 14, False, a0, a0 + 1.78)
        g.lathe([(.585, -.018), (.572, 0), (.585, .018)], 'neon', (0, -1.62, .82), 'Y', 14, False, a0, a0 + 1.78)
        am = a0 - .16
        g.sphere((.65 * math.cos(am), -1.62, .82 + .65 * math.sin(am)), .05, 'light')
    objs.append(g.finish('halo', mats, (0, -1.62, .82)))
    return objs, ws, dict(n=3, o=.22, i=.10, tw=.0, mat='paint')


CARS = {
    'phantom': (neon_phantom, dict(paint=(.012, .05, .34), accent=(.55, .62, .75), neon=(.02, .45, 1))),
    'rex': (inferno_rex, dict(paint=(.30, .015, .008), accent=(.05, .045, .05), neon=(1, .16, .01), thrust=(1, .25, .02))),
    'viper': (cyber_viper, dict(paint=(.008, .07, .035), accent=(.45, .5, .3), neon=(.12, 1, .12))),
    'storm': (storm_breaker, dict(paint=(.52, .54, .62), accent=(.10, .03, .28), neon=(.42, .08, 1))),
    'quantum': (quantum_zero, dict(paint=(.85, .88, .92), accent=(.02, .35, .38), neon=(.02, .9, .85))),
}


def build(key, preview):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    fn, spec = CARS[key]
    mats = make_materials(spec)
    objs, ws, style = fn(mats)
    for (x, y, z, r, w), row in zip(ws, 'FR'):
        for side, s in ((1, 'R'), (-1, 'L')):
            ob, pos = wheel(f'wheel_{row}{s}', (x * side, y, z), r, w, side, style, mats)
            ob.location = pos
            objs.append(ob)
    for o in objs:
        o.data.validate()
    tris = sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in objs)
    path = os.path.abspath(os.path.join(OUT, key + '.glb'))
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True,
                              export_animations=False, export_texcoords=False, export_materials='EXPORT')
    print(f'[ok] {key}: {tris} triángulos, {os.path.getsize(path) // 1024} KB')
    if preview:
        render(key)


def render(key):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (.10, .11, .15, 1)
    def area(loc, size, e, rot):
        l = bpy.data.lights.new('l', 'AREA'); l.size = size; l.energy = e
        o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = rot
        sc.collection.objects.link(o)
    area((0, 0, 6), 6, 700, (0, 0, 0)); area((6, 3, 3), 3, 350, (0, 1.1, .4)); area((-6, -3, 3), 3, 350, (0, -1.1, .4))
    me = bpy.data.meshes.new('g'); me.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)])
    sc.collection.objects.link(bpy.data.objects.new('g', me))
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.lens = 48
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 640, 400
    for tag, loc in (('front', (4.6, 5.6, 2.2)), ('rear', (-4.4, -5.8, 2.6))):
        cam.location = loc
        cam.rotation_euler = (Vector((0, 0, .55)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(HERE, 'preview', f'{key}_{tag}.png')
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    only = [k for k in CARS if k in args] or list(CARS)
    for k in only:
        build(k, '--preview' in args)
