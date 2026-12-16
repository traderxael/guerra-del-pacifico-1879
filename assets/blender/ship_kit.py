"""Procedural fitting & rigging kit used by build_ships.py.

Everything here produces editable, parametric geometry (no external meshes) so the
1879 ships can be rebuilt from scratch with `build_all.ps1`.  A `Kit` accumulates
many small primitives (rivets, rails, ropes, gratings, gun barrels...) into a
single bmesh which is afterwards emitted as one mesh object, keeping the exported
glTF node tree small and game-friendly.
"""

import math

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

import common_pbr as pbr

TAU = math.pi * 2.0


def clamp(v, a=0.0, b=1.0):
    return max(a, min(b, v))


def lerp(a, b, t):
    return a + (b - a) * t


def _perp(axis):
    a = Vector(axis).normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(a.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    u = a.cross(ref).normalized()
    v = a.cross(u).normalized()
    return a, u, v


class Kit:
    """Accumulates primitives into one bmesh -> one mesh object at emit()."""

    def __init__(self, uv_scale=0.32):
        self.bm = bmesh.new()
        self.uv_scale = uv_scale
        self.ops = 0

    # ------------------------------------------------------------------ core
    def _face(self, verts):
        try:
            return self.bm.faces.new(verts)
        except ValueError:
            return None

    def box(self, center, size, rot=None):
        m = Matrix.Translation(Vector(center))
        if rot is not None:
            if isinstance(rot, Matrix):
                m = m @ rot.to_4x4()
            else:
                m = m @ Euler(rot, "XYZ").to_matrix().to_4x4()
        m = m @ Matrix.Diagonal(Vector((size[0], size[1], size[2], 1.0)))
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self.ops += 1

    def box_axes(self, center, ax, ay, az, size):
        """Box of dimensions size along arbitrary orthonormal axes ax, ay, az."""
        ax = Vector(ax).normalized()
        ay = Vector(ay).normalized()
        az = Vector(az).normalized()
        c = Vector(center)
        m = Matrix((
            (ax.x * size[0], ay.x * size[1], az.x * size[2], c.x),
            (ax.y * size[0], ay.y * size[1], az.y * size[2], c.y),
            (ax.z * size[0], ay.z * size[1], az.z * size[2], c.z),
            (0.0, 0.0, 0.0, 1.0),
        ))
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self.ops += 1

    def sphere(self, center, radius, segs=8, rings=5, scale=None, rot=None):
        m = Matrix.Translation(Vector(center))
        if rot is not None:
            m = m @ (rot.to_4x4() if isinstance(rot, Matrix) else Euler(rot, "XYZ").to_matrix().to_4x4())
        if scale is not None:
            m = m @ Matrix.Diagonal(Vector((scale[0], scale[1], scale[2], 1.0)))
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius, matrix=m)
        self.ops += 1

    def lathe(self, origin, axis, profile, segs=12, cap_start=True, cap_end=True, closed=False):
        """Surface of revolution: profile = [(height_along_axis, radius), ...]."""
        a, u, v = _perp(axis)
        o = Vector(origin)
        angs = [TAU * j / segs for j in range(segs)]
        rings = []
        for h, r in profile:
            if r <= 1e-6:
                rings.append([self.bm.verts.new(o + a * h)])
            else:
                rings.append([
                    self.bm.verts.new(o + a * h + (u * math.cos(t) + v * math.sin(t)) * r)
                    for t in angs
                ])
        n = len(rings)
        pairs = [(i, i + 1) for i in range(n - 1)]
        if closed:
            pairs.append((n - 1, 0))
        for i0, i1 in pairs:
            r0, r1 = rings[i0], rings[i1]
            if len(r0) == 1 and len(r1) == 1:
                continue
            if len(r0) == 1:
                for j in range(segs):
                    self._face((r0[0], r1[(j + 1) % segs], r1[j]))
            elif len(r1) == 1:
                for j in range(segs):
                    self._face((r0[j], r0[(j + 1) % segs], r1[0]))
            else:
                for j in range(segs):
                    self._face((r0[j], r0[(j + 1) % segs], r1[(j + 1) % segs], r1[j]))
        if not closed:
            if cap_start and len(rings[0]) > 1:
                self._face(list(reversed(rings[0])))
            if cap_end and len(rings[-1]) > 1:
                self._face(rings[-1])
        self.ops += 1

    def cyl(self, p0, p1, r0, r1=None, segs=10, caps=True):
        p0 = Vector(p0)
        p1 = Vector(p1)
        d = p1 - p0
        length = d.length
        if length < 1e-7:
            return
        r1 = r0 if r1 is None else r1
        self.lathe(p0, d / length, [(0.0, r0), (length, r1)], segs=segs, cap_start=caps, cap_end=caps)

    def band(self, origin, axis, r_in, r_out, h0, h1, segs=16):
        """Closed annular band (hoop) around `axis`."""
        self.lathe(origin, axis, [(h0, r_out), (h1, r_out), (h1, r_in), (h0, r_in)], segs=segs, closed=True)

    def torus(self, center, axis, R, r, segs_major=14, segs_minor=6):
        a, u, v = _perp(axis)
        o = Vector(center)
        rings = []
        for i in range(segs_major):
            th = TAU * i / segs_major
            radial = u * math.cos(th) + v * math.sin(th)
            c = o + radial * R
            ring = []
            for j in range(segs_minor):
                ph = TAU * j / segs_minor
                ring.append(self.bm.verts.new(c + radial * (r * math.cos(ph)) + a * (r * math.sin(ph))))
            rings.append(ring)
        for i in range(segs_major):
            ra = rings[i]
            rb = rings[(i + 1) % segs_major]
            for j in range(segs_minor):
                self._face((ra[j], ra[(j + 1) % segs_minor], rb[(j + 1) % segs_minor], rb[j]))
        self.ops += 1

    def rivet(self, pos, normal, r=0.06, h=0.055, segs=5):
        self.lathe(pos, normal, [(0.0, r), (h * 0.65, r * 0.82), (h, 0.0)], segs=segs, cap_start=True, cap_end=False)

    def tube(self, points, radius, segs=6, caps=True, radii=None):
        """Round tube following a polyline (used for ropes, rails, davits, anchors)."""
        pts = [Vector(p) for p in points]
        clean = [pts[0]]
        for p in pts[1:]:
            if (p - clean[-1]).length > 1e-5:
                clean.append(p)
        pts = clean
        if len(pts) < 2:
            return
        rings = []
        prev_u = None
        for i, p in enumerate(pts):
            if i == 0:
                t = pts[1] - pts[0]
            elif i == len(pts) - 1:
                t = pts[-1] - pts[-2]
            else:
                t = pts[i + 1] - pts[i - 1]
            t.normalize()
            if prev_u is None:
                ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
                u = t.cross(ref).normalized()
            else:
                u = prev_u - t * prev_u.dot(t)
                if u.length < 1e-4:
                    ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
                    u = t.cross(ref)
                u.normalize()
            v = t.cross(u).normalized()
            prev_u = u
            rr = radii[i] if radii is not None else radius
            rings.append([
                self.bm.verts.new(p + (u * math.cos(TAU * j / segs) + v * math.sin(TAU * j / segs)) * rr)
                for j in range(segs)
            ])
        for i in range(len(rings) - 1):
            for j in range(segs):
                self._face((rings[i][j], rings[i][(j + 1) % segs], rings[i + 1][(j + 1) % segs], rings[i + 1][j]))
        if caps:
            self._face(list(reversed(rings[0])))
            self._face(rings[-1])
        self.ops += 1

    def rope(self, p0, p1, r=0.028, segs=5):
        self.cyl(p0, p1, r, r, segs=segs)

    def sag_rope(self, p0, p1, sag=0.4, r=0.022, n=7, segs=5):
        p0 = Vector(p0)
        p1 = Vector(p1)
        pts = []
        for i in range(n + 1):
            t = i / n
            p = p0.lerp(p1, t)
            p.z -= 4.0 * sag * t * (1.0 - t)
            pts.append(p)
        self.tube(pts, r, segs=segs)

    def sweep(self, sections, closed=True, cap_ends=True):
        """Loft a sequence of sections (each a list of 3D points, same length)."""
        secs = [[Vector(p) for p in s] for s in sections]
        m = len(secs[0])
        vr = [[self.bm.verts.new(p) for p in s] for s in secs]
        cols = m if closed else m - 1
        for i in range(len(vr) - 1):
            a = vr[i]
            b = vr[i + 1]
            for j in range(cols):
                j1 = (j + 1) % m
                self._face((a[j], a[j1], b[j1], b[j]))
        if cap_ends and closed and m >= 3:
            self._face(list(reversed(vr[0])))
            self._face(vr[-1])
        self.ops += 1

    def emit(self, name, mat, parent=None, location=(0, 0, 0), smooth=True, uv_scale=None):
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        obj = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(obj)
        obj.location = location
        if parent is not None:
            obj.parent = parent
        if mat is not None:
            obj.data.materials.append(mat)
        pbr.finalize_mesh_object(obj, smooth=smooth, box_uv_scale=self.uv_scale if uv_scale is None else uv_scale)
        return obj


# ====================================================================== hull maths
def hull_w(y, length):
    """Beam factor of hull station at y (mirrors _create_hull_mesh)."""
    t = clamp((y + length * 0.5) / length)
    if t < 0.15:
        w = 0.35 + 0.65 * math.sin((t / 0.15) * math.pi * 0.5)
    elif t > 0.72:
        w = math.cos(((t - 0.72) / 0.28) * math.pi * 0.5) ** 0.85
    else:
        w = 1.0
    return max(w, 0.025)


def hull_sheer(y, length, bow=0.85, stern=0.65):
    t = clamp((y + length * 0.5) / length)
    if t > 0.84:
        return (t - 0.84) / 0.16 * bow
    if t < 0.16:
        return (0.16 - t) / 0.16 * stern
    return 0.0


def hull_top_z(y, length, freeboard, bow=0.85, stern=0.65):
    return freeboard + hull_sheer(y, length, bow, stern)


def hull_side_x(y, z, length, beam, freeboard, tumblehome=0.92, bow=0.85, stern=0.65):
    """Absolute half-width of the outer hull skin at height z (for |y| inside the hull)."""
    bx = beam * 0.5 * hull_w(y, length)
    z_top = freeboard + hull_sheer(y, length, bow, stern)
    z_low = freeboard * 0.25
    s = clamp((z - z_low) / max(z_top - z_low, 1e-4))
    return bx * (1.0 + (tumblehome - 1.0) * s)


def hull_strake(kit, side, ys, z0, z1, length, beam, freeboard, tumblehome=0.92,
                thickness=0.07, embed=0.12, bow=0.85, stern=0.65):
    """Raised armor belt / rubbing strake following the hull skin along ys."""
    secs = []
    for y in ys:
        xb = hull_side_x(y, z0, length, beam, freeboard, tumblehome, bow, stern)
        xt = hull_side_x(y, z1, length, beam, freeboard, tumblehome, bow, stern)
        secs.append([
            (side * (xb + thickness), y, z0),
            (side * (xt + thickness), y, z1),
            (side * (xt - embed), y, z1),
            (side * (xb - embed), y, z0),
        ])
    kit.sweep(secs, closed=True, cap_ends=True)


def yrange(y0, y1, step):
    n = max(1, int(round(abs(y1 - y0) / step)))
    return [y0 + (y1 - y0) * i / n for i in range(n + 1)]


def hull_rivet_row(kit, side, y0, y1, spacing, z_fn, length, beam, freeboard, tumblehome=0.92,
                   bow=0.85, stern=0.65, r=0.06, h=0.055, segs=5, stagger=0.0):
    n = max(1, int(round(abs(y1 - y0) / spacing)))
    for i in range(n + 1):
        y = y0 + (y1 - y0) * i / n
        z = z_fn(y) + (stagger if i % 2 else 0.0)
        x = hull_side_x(y, z, length, beam, freeboard, tumblehome, bow, stern)
        kit.rivet((side * (x - 0.015), y, z), (side, 0.0, 0.10), r=r, h=h, segs=segs)


def hull_bolt_strip(kit, side, ys, z, length, beam, freeboard, tumblehome=0.92,
                    bow=0.85, stern=0.65, r=0.055, h=0.05, segs=4):
    """A single row of bolts at arbitrary (non uniform) station list."""
    for y in ys:
        x = hull_side_x(y, z, length, beam, freeboard, tumblehome, bow, stern)
        kit.rivet((side * (x - 0.015), y, z), (side, 0.0, 0.10), r=r, h=h, segs=segs)


# ====================================================================== rigging
def add_shroud_set(kits, side, my, top_z, top_y_half, top_x, edge_fn, n=4, channel_half=1.55,
                   rat_step=0.46, rat_min_dz=0.9, deadeye_r=0.15, shroud_r=0.03, rat_r=0.017,
                   chain_drop=0.9, wood_key="wood", iron_key="iron"):
    """Channel plank + deadeyes + fanned shrouds + ratlines for one side of a mast."""
    rope = kits["rope"]
    wood = kits[wood_key]
    iron = kits[iron_key]
    ys = [my + channel_half * (2.0 * i / (n - 1) - 1.0) for i in range(n)]
    # channel plank following the hull edge
    ch_secs = []
    for y in yrange(ys[0] - 0.42, ys[-1] + 0.42, 0.62):
        xe, ze = edge_fn(y)
        ch_secs.append([
            (side * (xe - 0.06), y, ze - 0.02),
            (side * (xe + 0.46), y, ze - 0.02),
            (side * (xe + 0.46), y, ze + 0.10),
            (side * (xe - 0.06), y, ze + 0.10),
        ])
    wood.sweep(ch_secs, closed=True, cap_ends=True)
    ch_pts, top_pts = [], []
    for i, y in enumerate(ys):
        xe, ze = edge_fn(y)
        ch_pt = Vector((side * (xe + 0.34), y, ze + 0.20))
        ch_pts.append(ch_pt)
        ty = my + top_y_half * (2.0 * i / (n - 1) - 1.0)
        top_pts.append(Vector((side * top_x, ty, top_z)))
        # deadeye + iron chainplate running down the hull side
        wood.cyl(ch_pt + Vector((0, 0, -0.03)), ch_pt + Vector((0, 0, 0.15)), deadeye_r, deadeye_r, segs=8)
        iron.box((side * (xe + 0.34), y, ze - 0.05 - chain_drop * 0.5), (0.055, 0.085, chain_drop))
        iron.box((side * (xe + 0.30), y, ze - 0.05 - chain_drop), (0.07, 0.16, 0.08))
        rope.cyl(ch_pt + Vector((0, 0, 0.12)), top_pts[i], shroud_r, shroud_r, segs=5)
    # ratlines spanning between consecutive shrouds
    z_lo = min(max(p.z for p in ch_pts) + rat_min_dz, top_z - 1.2)
    z_hi = top_z - 0.55
    z = z_lo
    while z <= z_hi + 1e-4:
        pts = []
        for i in range(n):
            a = ch_pts[i] + Vector((0, 0, 0.12))
            b = top_pts[i]
            t = (z - a.z) / (b.z - a.z)
            pts.append(a.lerp(b, t))
        for i in range(n - 1):
            rope.cyl(pts[i], pts[i + 1], rat_r, rat_r, segs=4)
        z += rat_step


def add_stay(rope, p0, p1, sag=0.0, r=0.032, segs=5, n=8):
    if sag > 1e-4:
        rope.sag_rope(p0, p1, sag, r, n=n, segs=segs)
    else:
        rope.cyl(p0, p1, r, r, segs=segs)


def rig_yard(kits, my, z, half_len, lift_h=3.0, r=0.022, braces=(), footropes=True, yard_y=0.38,
             foot_sag=0.40):
    """Lifts, footropes + stirrups and braces for a square yard."""
    rope = kits["rope"]
    ya = my + yard_y
    for s in (-1, 1):
        arm = Vector((s * half_len * 0.96, ya, z + 0.06))
        rope.cyl(arm, Vector((0.0, my + 0.16, z + lift_h)), r, r, segs=4)
        if footropes:
            p_in = Vector((s * 0.22, ya, z - 0.03))
            p_out = Vector((s * half_len * 0.84, ya, z - 0.03))
            rope.sag_rope(p_in, p_out, foot_sag, r, n=6, segs=4)
            for f in (0.34, 0.66):
                q = p_in.lerp(p_out, f)
                dip = 4.0 * foot_sag * f * (1.0 - f)
                rope.cyl(Vector((q.x, ya, z - 0.05)), Vector((q.x, ya, q.z - dip)), r * 0.8, r * 0.8, segs=4)
    for s, tgt in braces:
        arm = Vector((s * half_len * 0.97, ya, z))
        rope.cyl(arm, Vector(tgt), r * 1.05, r * 1.05, segs=4)


def fitting_top(kits, my, z, mast_r, radius=1.5, style="armored", segs=16, parapet_h=0.62,
                structure_key=None, trim_key="steel", deck_key="wood"):
    """Fighting top: platform ring + rim + armored parapet (or open wooden rail)."""
    if structure_key is None:
        structure_key = "iron" if style == "armored" else "wood"
    structure = kits[structure_key]
    trim = kits[trim_key]
    deck = kits[deck_key]
    # wooden planked deck ring
    deck.lathe((0.0, my, z - 0.06), (0, 0, 1),
               [(0.0, radius - 0.06), (0.10, radius - 0.06), (0.10, mast_r + 0.01), (0.0, mast_r + 0.01)],
               segs=segs, closed=True)
    # rim / coaming and trestle trees below
    structure.band((0.0, my, z - 0.14), (0, 0, 1), radius - 0.16, radius + 0.04, 0.0, 0.22, segs=segs)
    structure.box((0.0, my, z - 0.44), (mast_r * 6.2, 0.24, 0.22))
    structure.box((0.0, my, z - 0.44), (0.24, mast_r * 6.2, 0.22))
    for sx in (-1, 1):
        for sy in (-1, 1):
            structure.box_axes((sx * mast_r * 1.15, my + sy * mast_r * 1.15, z - 0.78),
                               (sx, 0, 0), (0, sy, 0), (0, 0, 1), (0.13, 0.95, 0.14))
    if parapet_h > 0.0 and style == "armored":
        r_out = radius - 0.04
        structure.band((0.0, my, z + 0.06), (0, 0, 1), r_out - 0.075, r_out, 0.0, parapet_h, segs=segs)
        trim.band((0.0, my, z + 0.06 + parapet_h), (0, 0, 1), r_out - 0.07, r_out + 0.035, 0.0, 0.07, segs=segs)
        # dark vision / rifle slits around the parapet
        for k in range(8):
            ang = TAU * (k + 0.5) / 8.0
            er = Vector((math.cos(ang), math.sin(ang), 0.0))
            et = Vector((-math.sin(ang), math.cos(ang), 0.0))
            c = Vector((er.x * r_out, my + er.y * r_out, z + 0.06 + parapet_h * 0.55))
            trim.box_axes(c, et, er, (0, 0, 1), (0.40, 0.07, 0.13))
        # rivet row on parapet
        for k in range(16):
            ang = TAU * k / 16.0 + 0.1
            er = Vector((math.cos(ang), math.sin(ang), 0.0))
            trim.rivet((er.x * r_out, my + er.y * r_out, z + 0.16), er, r=0.055, h=0.05, segs=4)
    else:
        # open wooden top: stanchions + two rings of rail
        n_st = 10
        for k in range(n_st):
            ang = TAU * k / n_st
            px, py = math.cos(ang) * (radius - 0.10), my + math.sin(ang) * (radius - 0.10)
            structure.cyl((px, py, z + 0.06), (px, py, z + 0.92), 0.045, 0.04, segs=5)
        trim.torus((0.0, my, z + 0.90), (0, 0, 1), radius - 0.10, 0.045, segs_major=segs, segs_minor=5)
        trim.torus((0.0, my, z + 0.50), (0, 0, 1), radius - 0.10, 0.032, segs_major=segs, segs_minor=4)


def mast_hoops(kits, my, base_z, mh, fracs, r_base, r_top, key="iron", extra=0.035, half_w=0.075):
    kit = kits[key]
    for f in fracs:
        r = lerp(r_base, r_top, f)
        kit.band((0.0, my, base_z), (0, 0, 1), r - 0.01, r + extra, mh * f - half_w, mh * f + half_w, segs=10)


# ====================================================================== ordnance
def gun_barrel(kit, origin, direction, length, r_breech, r_muzzle, style="bronze", segs=14):
    """Lathe a profiled cannon barrel along `direction` starting at the breech face."""
    L = length
    Rb = r_breech
    Rm = r_muzzle
    if style == "rml300":      # Huascar 12.5-inch 300-pdr Armstrong muzzle loader
        prof = [(0.0, 0.28), (0.022, 0.72), (0.05, 0.86), (0.09, 0.94), (0.14, 1.0), (0.19, 1.085),
                (0.25, 1.085), (0.285, 0.95), (0.46, 0.86), (0.50, 0.935), (0.56, 0.935), (0.595, 0.82),
                (0.80, 0.70)]
    elif style == "rbl9":      # Cochrane 9-inch 250-lb Armstrong breech loader
        prof = [(0.0, 0.52), (0.018, 0.80), (0.045, 0.98), (0.11, 1.03), (0.17, 1.13), (0.25, 1.13),
                (0.285, 0.97), (0.47, 0.90), (0.51, 0.97), (0.57, 0.97), (0.605, 0.84), (0.82, 0.70)]
    else:                      # bronze naval muzzle loader (Esmeralda)
        prof = [(0.0, 0.28), (0.022, 0.56), (0.045, 0.70), (0.075, 0.64), (0.115, 0.95), (0.155, 1.06),
                (0.20, 0.95), (0.30, 0.93), (0.335, 0.99), (0.375, 0.91), (0.52, 0.86), (0.555, 0.905),
                (0.59, 0.82), (0.80, 0.68)]
    bore = Rm * 0.60
    bore_depth = L * 0.17
    pts = [(L * f, Rb * m) for f, m in prof]
    pts += [(L * 0.855, Rm * 1.00), (L * 0.90, Rm * 1.20), (L * 0.945, Rm * 1.40), (L * 0.975, Rm * 1.45),
            (L, Rm * 1.34), (L, bore), (L - bore_depth, bore)]
    kit.lathe(origin, direction, pts, segs=segs, cap_start=True, cap_end=True)
    d = Vector(direction).normalized()
    o = Vector(origin)
    if style == "bronze":
        kit.sphere(o - d * (Rb * 0.12), Rb * 0.36, segs=8, rings=5)
    elif style == "rbl9":
        kit.cyl(o - d * (L * 0.16), o + d * (L * 0.04), Rb * 0.76, Rb * 0.80, segs=12)


# ====================================================================== canvas
def sail_point(cx, y_base, z_top, width, height, belly, roach, u, v):
    shape = (math.sin(math.pi * clamp(v)) ** 0.85) * (0.70 + 0.30 * math.cos(math.pi * (u - 0.5)))
    z = z_top - height * v + roach * (v ** 3) * ((2.0 * abs(u - 0.5)) ** 2)
    return Vector((cx + (u - 0.5) * width, y_base + belly * shape, z))


def sail_sheet(kit, cx, y_base, z_top, width, height, belly=0.75, roach=0.35, thickness=0.08, nu=14, nv=6):
    """Billowed, thick (closed) set square sail hanging from a yard."""
    A, B = [], []
    for i in range(nu + 1):
        u = i / nu
        col_a, col_b = [], []
        for j in range(nv + 1):
            v = j / nv
            p = sail_point(cx, y_base, z_top, width, height, belly, roach, u, v)
            col_a.append(kit.bm.verts.new(p + Vector((0, thickness * 0.5, 0))))
            col_b.append(kit.bm.verts.new(p - Vector((0, thickness * 0.5, 0))))
        A.append(col_a)
        B.append(col_b)
    for i in range(nu):
        for j in range(nv):
            kit._face((A[i][j], A[i + 1][j], A[i + 1][j + 1], A[i][j + 1]))
            kit._face((B[i][j], B[i][j + 1], B[i + 1][j + 1], B[i + 1][j]))
    for i in range(nu):
        kit._face((A[i][0], B[i][0], B[i + 1][0], A[i + 1][0]))
        kit._face((A[i][nv], A[i + 1][nv], B[i + 1][nv], B[i][nv]))
    for j in range(nv):
        kit._face((A[0][j], A[0][j + 1], B[0][j + 1], B[0][j]))
        kit._face((A[nu][j], B[nu][j], B[nu][j + 1], A[nu][j + 1]))
    kit.ops += 1


def sail_rigging(rope, cx, y_base, z_top, width, height, belly, roach, reef_bands=(0.20, 0.32), r=0.035, seams=5):
    """Bolt rope around the sail edges + reef bands, reef points and cloth seams."""
    edges = [
        [(i / 10.0, 0.0) for i in range(11)],
        [(i / 10.0, 1.0) for i in range(11)],
        [(0.0, j / 6.0) for j in range(7)],
        [(1.0, j / 6.0) for j in range(7)],
    ]
    for e in edges:
        pts = [sail_point(cx, y_base, z_top, width, height, belly, roach, u, v) + Vector((0, 0.055, 0)) for u, v in e]
        rope.tube(pts, r, segs=4)
    for vb in reef_bands:
        pts = [sail_point(cx, y_base, z_top, width, height, belly, roach, i / 12.0, vb) + Vector((0, 0.06, 0)) for i in range(13)]
        rope.tube(pts, r * 0.62, segs=4)
        for i in range(1, 12, 2):
            p = sail_point(cx, y_base, z_top, width, height, belly, roach, i / 12.0, vb) + Vector((0, 0.065, 0))
            rope.cyl(p, p + Vector((0, 0.02, -0.34)), r * 0.42, r * 0.42, segs=3)
    for s in range(1, seams + 1):
        us = s / (seams + 1.0)
        pts = [sail_point(cx, y_base, z_top, width, height, belly, roach, us, j / 7.0) + Vector((0, 0.052, 0)) for j in range(8)]
        rope.tube(pts, r * 0.36, segs=4)


def furled_sail(cloth, rope, x_center, y, z, half_len, r=0.27, lobes=5, gaskets=6):
    """Furled square sail: lumpy canvas bundle under the yard tied with gaskets."""
    cloth.cyl((x_center - half_len, y, z), (x_center + half_len, y, z), r * 0.76, r * 0.76, segs=8)
    for k in range(lobes):
        u = (k + 0.5) / lobes
        x = x_center + (u - 0.5) * 2.0 * half_len
        e = math.sin(math.pi * u) ** 0.35
        sx = ((half_len / lobes) * 0.82) / (r * 0.9)
        cloth.sphere((x, y + 0.01, z - r * 0.10), r * 0.92 * e, segs=7, rings=4, scale=(sx, 0.86, 0.95))
    for k in range(gaskets):
        u = (k + 0.3) / gaskets
        x = x_center + (u - 0.5) * 2.0 * half_len * 0.92
        rope.torus((x, y, z - r * 0.06), (1, 0, 0), r * 0.94 + 0.035, 0.032, segs_major=8, segs_minor=4)


def mast_pole(kits, my, base_z, mh, r_bot, r_top, key="wood", bands=(), band_key="iron", truck=True, truck_key="brass"):
    """Topgallant pole extension above the main mast tube, with a truck ball."""
    wood = kits[key]
    top_z = base_z + mh
    wood.cyl((0.0, my, top_z - 1.2), (0.0, my, top_z + 3.6), r_top * 1.15, r_top * 0.42, segs=8)
    for f in bands:
        wood.band((0.0, my, top_z - 1.2), (0, 0, 1), r_top * 1.0, r_top * 1.28, f * 4.8 - 0.06, f * 4.8 + 0.06, segs=8)
    if truck:
        kits[truck_key].sphere((0.0, my, top_z + 3.68), r_top * 0.62, segs=8, rings=5)
    return top_z + 3.6


# ====================================================================== deck fittings
def bollard_pair(kit, center, axis=(0, 1, 0), spacing=0.62, r=0.15, h=0.46):
    c = Vector(center)
    a = Vector(axis).normalized()
    for s in (-1, 1):
        p = c + a * (s * spacing * 0.5)
        kit.lathe(p, (0, 0, 1), [(0.0, r * 1.1), (h * 0.55, r * 1.05), (h * 0.62, r * 1.28),
                                (h, r * 1.20), (h + 0.03, 0.0)], segs=10, cap_start=True, cap_end=False)
    bx = (spacing + 0.12) if abs(a.x) > 0.5 else 0.1
    by = (spacing + 0.12) if abs(a.y) > 0.5 else 0.1
    kit.box(c + Vector((0, 0, h * 0.62)), (bx, by, 0.10))


def capstan(kit_body, kit_trim, center, r=0.50, h=1.2, bars=6, bar_len=1.9):
    c = Vector(center)
    kit_body.lathe(c, (0, 0, 1), [(0.0, r * 1.08), (0.12, r * 1.08), (0.16, r * 0.80), (h * 0.62, r * 0.74),
                                  (h * 0.66, r * 0.92), (h * 0.86, r * 1.08), (h, r * 1.16),
                                  (h + 0.05, r * 1.04), (h + 0.05, 0.0)], segs=14)
    for k in range(8):
        ang = TAU * k / 8.0 + 0.2
        er = Vector((math.cos(ang), math.sin(ang), 0))
        et = Vector((-math.sin(ang), math.cos(ang), 0))
        kit_body.box_axes(c + er * (r * 1.02) + Vector((0, 0, h * 0.77)), et, er, (0, 0, 1), (0.11, 0.10, h * 0.30))
    kit_trim.band(c, (0, 0, 1), r * 1.02, r * 1.14, 0.03, 0.10, segs=14)
    kit_trim.band(c, (0, 0, 1), r * 0.70, r * 0.82, h * 0.60, h * 0.66, segs=14)
    for k in range(bars):
        ang = TAU * k / bars + 0.2
        d = Vector((math.cos(ang), math.sin(ang), 0))
        p0 = c + d * (r * 0.95) + Vector((0, 0, h * 0.80))
        p1 = c + d * (r + bar_len) + Vector((0, 0, h * 0.80))
        kit_trim.cyl(p0, p1, 0.045, 0.035, segs=6)


def _coaming(kit, c, sx, sy, h, t=0.11):
    kit.box(c + Vector((0, sy * 0.5 - t * 0.5, h * 0.5)), (sx, t, h))
    kit.box(c + Vector((0, -sy * 0.5 + t * 0.5, h * 0.5)), (sx, t, h))
    kit.box(c + Vector((sx * 0.5 - t * 0.5, 0, h * 0.5)), (t, sy - 2 * t, h))
    kit.box(c + Vector((-sx * 0.5 + t * 0.5, 0, h * 0.5)), (t, sy - 2 * t, h))


def hatch(kit_frame, kit_lid, kit_iron, center, sx, sy, h=0.26, battens=4, hinges_side=1):
    c = Vector(center)
    _coaming(kit_frame, c, sx, sy, h)
    kit_lid.box(c + Vector((0, 0, h + 0.035)), (sx - 0.18, sy - 0.18, 0.07))
    for k in range(battens):
        yy = -sy * 0.5 + 0.24 + (sy - 0.48) * k / max(battens - 1, 1)
        kit_lid.box(c + Vector((0, yy, h + 0.095)), (sx - 0.26, 0.09, 0.05))
    for k in range(2):
        xx = -sx * 0.3 + 0.6 * sx * k
        kit_iron.box(c + Vector((xx, hinges_side * (sy * 0.5 - 0.04), h)), (0.22, 0.08, 0.10))


def grating_hatch(kit_frame, kit_wood, kit_dark, center, sx, sy, h=0.24):
    c = Vector(center)
    t = 0.10
    _coaming(kit_frame, c, sx, sy, h, t)
    kit_dark.box(c + Vector((0, 0, h * 0.74)), (sx - 2 * t, sy - 2 * t, 0.04))
    n = max(3, int((sy - 2 * t) / 0.26))
    for k in range(n + 1):
        yy = -sy * 0.5 + t + (sy - 2 * t) * k / n
        kit_wood.box(c + Vector((0, yy, h - 0.025)), (sx - 2 * t, 0.06, 0.075))
    m = max(2, int((sx - 2 * t) / 0.55))
    for k in range(1, m):
        xx = -sx * 0.5 + t + (sx - 2 * t) * k / m
        kit_wood.box(c + Vector((xx, 0, h - 0.015)), (0.07, sy - 2 * t, 0.09))
    # lifting rings on the corners
    for sx_i in (-1, 1):
        kit_wood.torus(c + Vector((sx_i * (sx * 0.5 - t), 0, h + 0.05)), (0, 1, 0), 0.07, 0.02, segs_major=8, segs_minor=4)


def skylight(kit_base, kit_glass, kit_wood, center, sx, sy, h=0.30, roof_h=0.34, panes=3):
    c = Vector(center)
    _coaming(kit_base, c, sx, sy, h, 0.10)
    z_eave = c.z + h + 0.04
    ridge_z = z_eave + roof_h
    half = sx * 0.5
    for s in (-1, 1):
        d = Vector((s * half, 0, -roof_h))
        length = d.length
        dn = d.normalized()
        nrm = Vector((s * roof_h, 0, half)).normalized()
        mid = Vector((c.x + s * sx * 0.25, 0.0, z_eave + roof_h * 0.5))
        for j in range(panes):
            cy = c.y - sy * 0.5 + 0.10 + (sy - 0.20) * (j + 0.5) / panes
            ctr = Vector((mid.x, cy, mid.z)) + nrm * 0.035
            kit_glass.box_axes(ctr, (0, 1, 0), dn, nrm, ((sy - 0.20) / panes - 0.10, length - 0.14, 0.05))
            if j > 0:
                my_y = c.y - sy * 0.5 + 0.10 + (sy - 0.20) * j / panes
                kit_wood.box_axes(Vector((mid.x, my_y, mid.z)) + nrm * 0.05, (0, 1, 0), dn, nrm, (0.07, length - 0.06, 0.075))
        kit_wood.box_axes(Vector((c.x + s * half, c.y, z_eave)), (0, 1, 0), dn, nrm, (sy, 0.13, 0.10))
    kit_wood.box(Vector((c.x, c.y, ridge_z + 0.02)), (0.16, sy + 0.06, 0.12))
    for s in (-1, 1):
        kit_base.box(Vector((c.x, c.y + s * (sy * 0.5 - 0.04), z_eave + roof_h * 0.48)), (sx - 0.12, 0.08, roof_h * 0.86))


def cowl_vent(kit, center, height=1.6, r=0.22, face=(0, 0, 1), bend=0.52, segs=8, trim=None):
    c = Vector(center)
    d = Vector(face)
    d.z = 0.0
    if d.length < 1e-4:
        d = Vector((0, 1, 0))
    d.normalize()
    kit.lathe(c, (0, 0, 1), [(0.0, r * 1.35), (0.10, r * 1.35), (0.14, r), (height, r)], segs=segs)
    pts, radii = [], []
    n = 6
    for i in range(n + 1):
        a = (i / n) * math.pi * 0.62
        pts.append(c + Vector((0, 0, height)) + d * (bend * (1.0 - math.cos(a))) + Vector((0, 0, bend * math.sin(a))))
        radii.append(r * (1.0 + 0.55 * (i / n) ** 1.2))
    kit.tube(pts, r, segs=segs, radii=radii)
    end_dir = (d * math.sin(math.pi * 0.62) + Vector((0, 0, math.cos(math.pi * 0.62)))).normalized()
    kit.torus(pts[-1], end_dir, radii[-1] * 0.97, 0.045, segs_major=10, segs_minor=4)
    if trim is not None:
        trim.band(c, (0, 0, 1), r * 1.05, r * 1.42, 0.02, 0.12, segs=segs)


def anchor(kit_iron, kit_wood, top, scale=1.0, side=1, flip=1):
    """Admiralty-pattern anchor hanging with ring at `top`; arms fore/aft, wooden stock."""
    t = Vector(top)
    s = scale
    crown = t + Vector((side * 0.10 * s, 0.0, -1.55 * s))
    kit_iron.torus(t, (1, 0, 0), 0.15 * s, 0.045 * s, segs_major=10, segs_minor=5)
    kit_iron.cyl(t + Vector((0, 0, -0.12 * s)), crown, 0.075 * s, 0.088 * s, segs=8)
    st_c = t.lerp(crown, 0.20)
    kit_wood.box(st_c, (0.14 * s, 1.55 * s, 0.15 * s))
    for sy in (-1, 1):
        kit_iron.sphere(st_c + Vector((0, sy * 0.79 * s, 0)), 0.10 * s, segs=6, rings=4)
    for sy in (-1, 1):
        pts = [crown + Vector((0, 0, 0.12 * s)), crown + Vector((0, sy * 0.28 * flip * s, 0.06 * s)),
               crown + Vector((0, sy * 0.60 * flip * s, 0.26 * s)), crown + Vector((0, sy * 0.82 * flip * s, 0.72 * s))]
        kit_iron.tube(pts, 0.075 * s, segs=7, radii=[0.088 * s, 0.08 * s, 0.07 * s, 0.055 * s])
        tip = pts[-1]
        kit_iron.box_axes(tip + Vector((0, sy * flip * 0.04 * s, 0.06 * s)), (1, 0, 0), (0, 0.55 * sy * flip, 0.83), (0, -0.83 * sy * flip, 0.55), (0.44 * s, 0.42 * s, 0.075 * s))


def davit(kit, base, side, height=1.7, outreach=0.85, r=0.065, tip_block=True):
    b = Vector(base)
    pts = [b, b + Vector((0, 0, height * 0.45)), b + Vector((side * outreach * 0.30, 0, height * 0.80)),
           b + Vector((side * outreach * 0.78, 0, height * 0.97)), b + Vector((side * outreach, 0, height))]
    kit.tube(pts, r, segs=7, radii=[r * 1.15, r, r * 0.95, r * 0.9, r * 0.85])
    if tip_block:
        kit.sphere(pts[-1] - Vector((0, 0, 0.10)), 0.11, segs=6, rings=4, scale=(1, 0.7, 1.2))
    return pts[-1]


def boat(kit_hull, kit_trim, center, length, beam, depth, wall=0.07, rot_z=0.0, thwarts=3, oars=2, sheer=0.16):
    """Open ship's boat (double-skinned lofted shell) with gunwales, keel, thwarts and stowed oars."""
    c = Vector(center)
    cz, sz = math.cos(rot_z), math.sin(rot_z)
    rx = Vector((cz, sz, 0.0))
    ry = Vector((-sz, cz, 0.0))
    rz = Vector((0, 0, 1))

    def tf(x, y, z):
        return c + rx * x + ry * y + rz * z

    def shape(t):
        tt = clamp(t, 0.012, 0.988)
        prof_w = max(math.sin(math.pi * tt) ** 0.55, 0.04) * (0.82 + 0.18 * math.sin(math.pi * tt))
        w = beam * 0.5 * prof_w
        k = 2.0 * t - 1.0
        zt = sheer * depth * (k * k) + 0.02
        zb = -depth + 0.22 * depth * (k * k)
        zm = 0.5 * (zt + zb)
        w2 = max(w - wall, 0.02)
        pts2 = [
            (w, zt), (w * 0.98, zm), (w * 0.62, zb), (0.0, zb - 0.035),
            (-w * 0.62, zb), (-w * 0.98, zm), (-w, zt),
            (-w2, zt), (-w2 * 0.98, zm + 0.02), (-w2 * 0.62, zb + wall), (0.0, zb + wall - 0.035),
            (w2 * 0.62, zb + wall), (w2 * 0.98, zm + 0.02), (w2, zt),
        ]
        return w, w2, zt, zb, zm, pts2

    ts = [0.0, 0.05, 0.14, 0.28, 0.5, 0.72, 0.86, 0.95, 1.0]
    kit_hull.sweep([[tf(x, (t - 0.5) * length, z) for x, z in shape(t)[5]] for t in ts], closed=True, cap_ends=True)
    for sx in (-1, 1):
        pts = []
        for i in range(15):
            t = i / 14.0
            w, w2, zt, zb, zm, _ = shape(t)
            pts.append(tf(sx * (w2 + wall * 0.5), (t - 0.5) * length, zt + 0.035))
        kit_trim.tube(pts, 0.055, segs=6)
    pts = []
    for i in range(9):
        t = i / 8.0
        zb = shape(t)[3]
        pts.append(tf(0.0, (t - 0.5) * length, zb - 0.055))
    kit_trim.tube(pts, 0.06, segs=5)
    for k in range(thwarts):
        t = 0.33 + 0.34 * (k / max(thwarts - 1, 1))
        w, w2, zt, zb, zm, _ = shape(t)
        kit_trim.box_axes(tf(0.0, (t - 0.5) * length, zt - 0.30 * depth), rx, ry, rz, (2.0 * w2 - 0.03, 0.22, 0.06))
    for k in range(oars):
        ox = ((-0.28 + 0.56 * (k / max(oars - 1, 1))) * beam * 0.5) if oars > 1 else 0.0
        kit_trim.cyl(tf(ox, -0.30 * length, -depth * 0.42), tf(ox, 0.30 * length, -depth * 0.34), 0.038, 0.03, segs=5)


def chain_run(kit, pts, r=0.045, link_r=0.085, every=0.5, sag=0.0):
    """Heavy chain/ cable along a polyline: thick tube + spaced torus links."""
    P = [Vector(p) for p in pts]
    if sag > 1e-4:
        out = []
        for a, b in zip(P[:-1], P[1:]):
            seg = []
            n = 5
            for i in range(n + 1):
                t = i / n
                q = a.lerp(b, t)
                q.z -= 4.0 * sag * t * (1.0 - t)
                seg.append(q)
            out.extend(seg if not out else seg[1:])
        P = out
    kit.tube(P, r, segs=6)
    # torus links along the path
    acc = 0.0
    nxt = every * 0.5
    for a, b in zip(P[:-1], P[1:]):
        seg_len = (b - a).length
        if seg_len < 1e-6:
            continue
        d = (b - a) / seg_len
        while nxt <= acc + seg_len:
            q = a.lerp(b, (nxt - acc) / seg_len)
            kit.torus(q, d, link_r, link_r * 0.33, segs_major=6, segs_minor=4)
            nxt += every
        acc += seg_len


def ladder(kit, p_bot, p_top, width=0.55, rungs=6, rail_r=0.035, rung_r=0.028, side_axis=(1, 0, 0)):
    p0 = Vector(p_bot)
    p1 = Vector(p_top)
    side = Vector(side_axis).normalized() * (width * 0.5)
    for s in (-1, 1):
        kit.cyl(p0 + side * s, p1 + side * s, rail_r, rail_r, segs=5)
    n = max(2, rungs)
    for k in range(1, n + 1):
        q = p0.lerp(p1, k / (n + 1.0))
        kit.cyl(q - side, q + side, rung_r, rung_r, segs=5)


def ship_wheel(kit_wood, kit_brass, center, radius=0.55, axis=(0, 1, 0)):
    c = Vector(center)
    a = Vector(axis).normalized()
    _, u, v = _perp(a)
    for off in (-0.14, 0.14):
        kit_wood.torus(c + a * off, a, radius, 0.045, segs_major=14, segs_minor=5)
        kit_brass.torus(c + a * off, a, radius * 0.84, 0.022, segs_major=14, segs_minor=4)
    kit_wood.cyl(c - a * 0.24, c + a * 0.24, 0.10, 0.10, segs=10)
    for k in range(8):
        ang = TAU * k / 8.0
        d = u * math.cos(ang) + v * math.sin(ang)
        kit_wood.cyl(c + d * 0.08, c + d * (radius + 0.18), 0.028, 0.024, segs=5)
        kit_brass.cyl(c + d * (radius - 0.02), c + d * (radius + 0.05), 0.045, 0.045, segs=6)
    # pedestal
    kit_wood.box(c - Vector((0, 0, radius + 0.28)), (0.62, 0.48, 0.50))


def binnacle(kit_wood, kit_brass, center, h=0.95):
    c = Vector(center)
    kit_wood.box(c + Vector((0, 0, h * 0.5)), (0.55, 0.55, h))
    kit_wood.box(c + Vector((0, 0, 0.06)), (0.74, 0.74, 0.12))
    kit_brass.lathe(c + Vector((0, 0, h)), (0, 0, 1), [(0.0, 0.24), (0.05, 0.26), (0.20, 0.20), (0.30, 0.21), (0.32, 0.0)], segs=10)


def lantern(kit_frame, kit_glass, center, s=1.0):
    c = Vector(center)
    kit_glass.lathe(c, (0, 0, 1), [(0.0, 0.11 * s), (0.28 * s, 0.14 * s), (0.34 * s, 0.10 * s), (0.46 * s, 0.07 * s), (0.50 * s, 0.0)], segs=8)
    kit_frame.lathe(c + Vector((0, 0, 0.44 * s)), (0, 0, 1), [(0.0, 0.12 * s), (0.08 * s, 0.08 * s), (0.16 * s, 0.015 * s), (0.18 * s, 0.0)], segs=8)
    kit_frame.cyl(c + Vector((0, 0, -0.07 * s)), c + Vector((0, 0, 0.02 * s)), 0.15 * s, 0.13 * s, segs=8)
    for k in range(4):
        ang = TAU * k / 4.0 + 0.4
        dx, dy = math.cos(ang) * 0.135 * s, math.sin(ang) * 0.135 * s
        kit_frame.cyl(c + Vector((dx, dy, 0.0)), c + Vector((dx * 0.8, dy * 0.8, 0.40 * s)), 0.018 * s, 0.018 * s, segs=4)


def stanchion_rail(kit_rail, kit_rope, pts, height=0.85, mid_rail=True, top_r=0.05, post_r=0.038, finial=False):
    """Posts at each (x, y, z_base) point plus continuous top and middle rails."""
    P = [Vector(p) for p in pts]
    for p in P:
        kit_rail.cyl(p, p + Vector((0, 0, height)), post_r, post_r * 0.85, segs=6)
        if finial:
            kit_rail.sphere(p + Vector((0, 0, height + 0.03)), post_r * 1.5, segs=6, rings=4)
    kit_rail.tube([p + Vector((0, 0, height)) for p in P], top_r, segs=6)
    if mid_rail:
        kit_rope.tube([p + Vector((0, 0, height * 0.5)) for p in P], top_r * 0.55, segs=5)


def hammock_nettings(kit_post, kit_roll, kit_net, pts, height=0.86, roll_r=0.115, net=True, mid_rail=True):
    """Posts at pts + rolled hammocks stowed along the top + criss-cross stowage netting."""
    P = [Vector(p) for p in pts]
    stanchion_rail(kit_post, kit_net, P, height=height, mid_rail=mid_rail)
    for a, b in zip(P[:-1], P[1:]):
        d = b - a
        bay = d.length
        if bay < 0.2:
            continue
        yaw = math.atan2(d.y, d.x)
        n = max(1, int(round(bay / 0.62)))
        for i in range(n):
            length_i = bay / n - 0.13
            q = a.lerp(b, (i + 0.5) / n) + Vector((0, 0, height * 0.72))
            kit_roll.sphere(q, roll_r, segs=7, rings=4, scale=(length_i / (2.0 * roll_r), 1.0, 1.0), rot=(0, 0, yaw))
        if net:
            # crossed lashings in the bay
            for f in (0.28, 0.72):
                p_bot_a = a + Vector((0, 0, height * 0.16)) + d * (f - 0.22)
                p_top_a = a + Vector((0, 0, height * 0.94)) + d * (f + 0.22)
                kit_net.rope(p_bot_a, p_top_a, 0.015, segs=4)
                p_bot_b = a + Vector((0, 0, height * 0.16)) + d * (f + 0.22)
                p_top_b = a + Vector((0, 0, height * 0.94)) + d * (f - 0.22)
                kit_net.rope(p_bot_b, p_top_b, 0.015, segs=4)


def figurehead(kit_gilt, hip, stem_return, scale=1.0):
    """Gilded classical female figurehead leaning forward under the bowsprit."""
    s = scale
    h = Vector(hip)
    fwd = Vector((0.0, 1.0, 0.0))
    up = Vector((0.0, 0.0, 1.0))
    # flowing drapery from the figure back to the stem
    kit_gilt.tube([h + up * 0.05, h + Vector((0, -0.22, -0.10)) * s, Vector(stem_return), Vector(stem_return) + Vector((0, -0.35, -0.55)) * s],
                  0.20 * s, segs=8, radii=[0.26 * s, 0.24 * s, 0.17 * s, 0.05 * s])
    # torso (leaning forward)
    shoulder = h + Vector((0, 0.42, 0.86)) * s
    kit_gilt.lathe(h, (shoulder - h).normalized(), [(0.0, 0.27 * s), (0.25 * s, 0.31 * s), (0.52 * s, 0.27 * s),
                                                     (0.74 * s, 0.30 * s), (0.90 * s, 0.22 * s), (0.98 * s, 0.10 * s)],
                   segs=9, cap_start=True, cap_end=True)
    # neck + head + hair
    head = h + Vector((0, 0.50, 1.12)) * s
    kit_gilt.cyl(shoulder, head - up * 0.10 * s, 0.08 * s, 0.075 * s, segs=7)
    kit_gilt.sphere(head, 0.155 * s, segs=9, rings=6, scale=(0.86, 1.0, 1.12))
    kit_gilt.sphere(head + Vector((0, -0.11, 0.06)) * s, 0.13 * s, segs=8, rings=5, scale=(0.95, 1.0, 1.1))
    # outstretched arm holding a garland
    sh_r = shoulder + Vector((0.20, 0.02, -0.05)) * s
    elbow = shoulder + Vector((0.27, 0.34, 0.16)) * s
    hand = shoulder + Vector((0.10, 0.62, 0.34)) * s
    kit_gilt.tube([sh_r, elbow, hand], 0.062 * s, segs=6, radii=[0.07 * s, 0.058 * s, 0.05 * s])
    kit_gilt.torus(hand + Vector((0.0, 0.08, 0.0)) * s, (0, 0.4, 1), 0.11 * s, 0.035 * s, segs_major=12, segs_minor=5)
    # shoulder garland / sash across the torso
    kit_gilt.torus(h + Vector((0, 0.30, 0.62)) * s, (0, 0.55, 1), 0.30 * s, 0.035 * s, segs_major=12, segs_minor=4)
    # scroll bracket beneath the bust
    kit_gilt.tube([h + Vector((0, -0.05, -0.10)) * s, h + Vector((0, 0.35, -0.34)) * s, h + Vector((0, 0.72, -0.20)) * s,
                   h + Vector((0, 0.82, 0.08)) * s, h + Vector((0, 0.62, 0.14)) * s], 0.085 * s, segs=7,
                  radii=[0.11 * s, 0.10 * s, 0.085 * s, 0.07 * s, 0.045 * s])
