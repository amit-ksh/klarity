"""Build Dash (Klarity's plush boba bunny) from primitives and export a rigged GLB.

Run from the repo root (Blender 4.2+):
  blender -b --factory-startup --python scripts/mascot/build_dash.py -- public/mascot/dash.glb [preview.png]

Proportions, palette and props follow the Dash activity / appearance concept boards in
docs/klarity-dash-mascot-kit. Node names are the rig contract used by
src/components/mascot/Mascot3D.tsx — keep them stable when editing.

Blender is Z-up and the character faces -Y. The glTF exporter converts to Y-up
facing +Z, so identity transforms stay identity in three.js.
"""
import math
import sys

import bpy
import bmesh
from mathutils import Euler, Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0] if argv else "dash.glb"
PREVIEW = argv[1] if len(argv) > 1 else None

# ── scene reset ────────────────────────────────────────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c)


_mats = {}


def mat(name, hex_, rough=0.8, alpha=1.0, metal=0.0):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    r, g, b = srgb(hex_)
    bsdf.inputs["Base Color"].default_value = (r, g, b, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if alpha < 1:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            m.blend_method = "BLEND"
    _mats[name] = m
    return m


FUR = mat("Fur", "#FFF3EB", 0.92)
EAR_IN = mat("EarInner", "#F7AFBE", 0.85)
PAD = mat("PawPad", "#F7A9BA", 0.8)
NOSE = mat("Nose", "#F08FA6", 0.45)
BLUSH = mat("Blush", "#FF8FAB", 0.9)
EYE = mat("EyeDark", "#1B1212", 0.12)
IRIS = mat("EyeIris", "#4A2A22", 0.2)
SHINE = mat("EyeShine", "#FFFFFF", 0.1)
LINE = mat("FaceLine", "#3B2326", 0.6)
CAVITY = mat("MouthCavity", "#7C2D3C", 0.6)
TONGUE = mat("Tongue", "#F48A9E", 0.5)
SCARF = mat("Scarf", "#A99BEA", 0.95)
GLASS = mat("CupGlass", "#FFFFFF", 0.06, alpha=0.22)
RIM = mat("CupRim", "#FFFFFF", 0.1, alpha=0.55)
TEA = mat("MilkTea", "#D9A66B", 0.35)
PEARL = mat("Pearl", "#2A1812", 0.25)
STRAW = mat("Straw", "#1D1B22", 0.4)
COVER = mat("BookCover", "#8D8FE3", 0.7)
PAGES = mat("BookPages", "#FFF9EE", 0.85)
SPINE = mat("BookSpine", "#7376CF", 0.7)
INK = mat("BookInk", "#B4ACDA", 0.9)


def smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def link_only(obj):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    scene.collection.objects.link(obj)


def sphere(name, loc, radii, material, seg=48, rings=32, deform=None, rot=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=1.0, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = name
    if deform:
        for v in o.data.vertices:
            v.co = deform(v.co.copy())
    o.scale = radii
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.location = loc
    if rot is not None:
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = rot
    o.data.materials.append(material)
    smooth(o)
    return o


def empty(name, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.1
    e.location = loc
    scene.collection.objects.link(e)
    return e


def parent(child, par):
    bpy.context.view_layer.update()
    mw = child.matrix_world.copy()
    child.parent = par
    child.matrix_world = mw


def curve_mesh(name, pts, radius, material):
    """Tube along a polyline (local XZ plane, facing -Y)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 4
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (p[0], p[1], p[2], 1)
    o = bpy.data.objects.new(name, cu)
    scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    for ob in bpy.context.selected_objects:
        ob.select_set(False)
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    o.data.materials.clear()
    o.data.materials.append(material)
    smooth(o)
    return o


def face_point(target, x, z, out=0.0):
    """Ray-cast onto the front of `target` at (x, z); return (location, normal)."""
    bpy.context.view_layer.update()
    mw = target.matrix_world
    inv = mw.inverted()
    o = inv @ Vector((x, -5, z))
    d = (inv.to_3x3() @ Vector((0, 1, 0))).normalized()
    ok, loc, nrm, _ = target.ray_cast(o, d)
    if not ok:
        raise RuntimeError(f"no hit at {x},{z}")
    loc = mw @ loc
    nrm = (mw.to_3x3().inverted().transposed() @ nrm).normalized()
    return loc + nrm * out, nrm


def facing(nrm, roll=0.0):
    q = Vector((0, -1, 0)).rotation_difference(nrm)
    if roll:
        q = q @ Quaternion((0, 1, 0), roll)
    return q


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ── proportions (chibi: head ≈ 1.25× body width) ──────────────────────────
HEAD_C = Vector((0, 0, 1.98))
HEAD_R = (1.1, 0.95, 0.93)
BODY_C = Vector((0, 0.02, 0.8))
BODY_R = (0.88, 0.78, 0.82)
NECK = Vector((0, 0, 1.22))

root = empty("Dash")

# body: pear-shaped, fuller at the bottom
def body_deform(co):
    t = -co.z  # 1 at bottom, -1 at top
    k = 1 + 0.09 * t
    co.x *= k
    co.y *= k
    if co.z < -0.55:  # flatten the seat
        co.z = -0.55 + (co.z + 0.55) * 0.45
    return co


body = sphere("Body", BODY_C, BODY_R, FUR, 64, 40, body_deform)
parent(body, root)

tail = sphere("Tail", (0, 0.78, 0.45), (0.22, 0.2, 0.2), FUR, 32, 20)
parent(tail, root)

# feet with pink pads + toe beans, soles facing the viewer
for side, nm in ((-1, "L"), (1, "R")):
    fc = Vector((side * 0.42, -0.5, 0.18))
    foot = sphere(f"Foot{nm}", fc, (0.27, 0.36, 0.19), FUR, 40, 24)
    foot.rotation_euler = Euler((math.radians(-12), 0, math.radians(side * -8)))
    parent(foot, root)
    bpy.context.view_layer.update()
    # sole pad on the front-bottom of the foot
    ploc, pn = Vector((side * 0.42, -0.83, 0.16)), Vector((0, -1, 0.15)).normalized()
    pad = sphere(f"FootPad{nm}", ploc, (0.12, 0.03, 0.09), PAD, 32, 16, rot=facing(pn))
    parent(pad, root)
    for i, dx in enumerate((-0.11, 0, 0.11)):
        bean = sphere(
            f"ToeBean{nm}{i}",
            (side * 0.42 + dx, -0.8, 0.29 + (0.02 if i == 1 else 0)),
            (0.045, 0.02, 0.04),
            PAD,
            20,
            12,
            rot=facing(pn),
        )
        parent(bean, root)

# ── scarf (lavender neckerchief with a side knot) ─────────────────────────
scarf_root = empty("Scarf", NECK)
parent(scarf_root, root)
bpy.ops.mesh.primitive_torus_add(major_radius=0.69, minor_radius=0.15, major_segments=64, minor_segments=20, location=(0, 0.02, 1.2))
band = bpy.context.active_object
band.name = "ScarfBand"
band.scale = (1.0, 0.93, 0.85)
band.rotation_euler = Euler((math.radians(-6), 0, 0))
band.data.materials.append(SCARF)
smooth(band)
parent(band, scarf_root)
knot = sphere("ScarfKnot", (0.4, -0.58, 1.13), (0.15, 0.12, 0.13), SCARF, 32, 20)
parent(knot, scarf_root)
for i, (dx, dz, ang) in enumerate(((0.14, -0.13, -38), (0.03, -0.17, -8))):
    tail_s = sphere(
        f"ScarfTail{i}",
        (0.4 + dx, -0.64, 1.13 + dz),
        (0.09, 0.04, 0.19),
        SCARF,
        28,
        16,
        deform=lambda co: (co.__setitem__(0, co.x * (0.55 + 0.45 * (1 - (co.z + 1) / 2))) or co),
        rot=Quaternion((0, 1, 0), math.radians(ang)),
    )
    parent(tail_s, scarf_root)

# ── head + face ────────────────────────────────────────────────────────────
head_pivot = empty("HeadPivot", NECK)
parent(head_pivot, root)


def head_deform(co):
    # fuller cheeks in the lower half, slightly flatter crown
    low = smoothstep(0.3, -0.7, co.z)
    co.x *= 1 + 0.07 * low
    co.y *= 1 + 0.03 * low
    if co.z > 0:
        co.z *= 0.96
    return co


head = sphere("Head", HEAD_C, HEAD_R, FUR, 72, 48, head_deform)
parent(head, head_pivot)

# ears: tall leaf shape, cupped, pink inner shell
def ear_deform(co):
    t = (co.z + 1) / 2  # 0 base → 1 tip
    w = 0.6 + 0.4 * math.sin(math.pi * min(1, t * 1.02))
    co.x *= w
    return co


for side, nm in ((-1, "L"), (1, "R")):
    base = Vector((side * 0.46, 0.06, 2.62))
    pivot = empty(f"EarPivot{nm}", base)
    parent(pivot, head_pivot)
    tilt = Quaternion((0, 1, 0), math.radians(side * 14)) @ Quaternion((1, 0, 0), math.radians(-6))
    up = tilt @ Vector((0, 0, 1))
    c = base + up * 0.66
    outer = sphere(f"Ear{nm}", c, (0.33, 0.15, 0.76), FUR, 48, 32, ear_deform, rot=tilt)
    parent(outer, pivot)
    inner = sphere(
        f"EarInner{nm}",
        c + up * 0.03 + (tilt @ Vector((0, -0.1, 0))),
        (0.205, 0.06, 0.56),
        EAR_IN,
        40,
        24,
        ear_deform,
        rot=tilt,
    )
    parent(inner, pivot)

face = empty("Face", HEAD_C)
parent(face, head_pivot)

EYE_X, EYE_Z = 0.44, 1.9
for side, nm in ((-1, "L"), (1, "R")):
    loc, n = face_point(head, side * EYE_X, EYE_Z)
    q = facing(n)
    grp = empty(f"Eye{nm}", loc)
    parent(grp, face)
    ball = sphere(f"EyeBall{nm}", loc + n * 0.0, (0.2, 0.07, 0.235), EYE, 40, 24, rot=q)
    parent(ball, grp)
    iris = sphere(f"EyeIris{nm}", loc + n * 0.04 + Vector((0, 0, -0.09)), (0.12, 0.03, 0.08), IRIS, 32, 16, rot=q)
    parent(iris, grp)
    # catchlights: big upper-outer, small lower-inner
    c1 = sphere(f"EyeShine{nm}1", loc + n * 0.07 + Vector((0.06, 0, 0.08)), (0.068, 0.02, 0.074), SHINE, 24, 12, rot=q)
    c2 = sphere(f"EyeShine{nm}2", loc + n * 0.07 + Vector((-0.075, 0, -0.085)), (0.03, 0.015, 0.032), SHINE, 20, 10, rot=q)
    parent(c1, grp)
    parent(c2, grp)

    # closed-eye arcs (hidden at runtime until needed)
    happy = curve_mesh(
        f"EyeHappy{nm}",
        [(0.15 * math.cos(t), 0, 0.075 * math.sin(t) - 0.02) for t in [math.pi * i / 20 for i in range(21)]],
        0.024,
        LINE,
    )
    happy.location = loc + n * 0.03
    happy.rotation_mode = "QUATERNION"
    happy.rotation_quaternion = q
    parent(happy, face)
    rest = curve_mesh(
        f"EyeRest{nm}",
        [(0.14 * math.cos(t), 0, -0.05 * math.sin(t) + 0.0) for t in [math.pi * i / 20 for i in range(21)]],
        0.022,
        LINE,
    )
    rest.location = loc + n * 0.03
    rest.rotation_mode = "QUATERNION"
    rest.rotation_quaternion = q
    parent(rest, face)

    bl, bn = face_point(head, side * 0.72, 1.66, 0.012)
    blush = sphere(f"Blush{nm}", bl, (0.2, 0.01, 0.12), BLUSH, 32, 12, rot=facing(bn))
    parent(blush, face)

nl, nn = face_point(head, 0, 1.72, -0.005)
nose = sphere("Nose", nl, (0.07, 0.045, 0.05), NOSE, 32, 16, rot=facing(nn))
parent(nose, face)

ml, mn = face_point(head, 0, 1.62, 0.005)
w = []
for i in range(25):
    s = -1 + 2 * i / 24
    w.append((0.085 * s, 0, -0.035 * math.sin(math.pi * abs(s)) + 0.0))
mouth_w = curve_mesh("MouthW", w, 0.014, LINE)
mouth_w.location = ml
mouth_w.rotation_mode = "QUATERNION"
mouth_w.rotation_quaternion = facing(mn)
parent(mouth_w, face)
# philtrum line nose → mouth
ph = curve_mesh("MouthLine", [(0, 0, 0.055), (0, 0, 0.0)], 0.012, LINE)
ph.location = ml
ph.rotation_mode = "QUATERNION"
ph.rotation_quaternion = facing(mn)
parent(ph, face)

ol, on = face_point(head, 0, 1.55, -0.01)
mouth_open = empty("MouthOpen", ol)
parent(mouth_open, face)
cav = sphere("MouthCavity", ol, (0.095, 0.04, 0.085), CAVITY, 32, 16, rot=facing(on))
parent(cav, mouth_open)
tg = sphere("Tongue", ol + on * 0.022 + Vector((0, 0, -0.035)), (0.06, 0.025, 0.04), TONGUE, 24, 12, rot=facing(on))
parent(tg, mouth_open)

# ── arms (stubby, hugging the cup) ────────────────────────────────────────
CUP_C = Vector((0, -0.98, 0.86))
for side, nm in ((-1, "L"), (1, "R")):
    shoulder = Vector((side * 0.55, -0.3, 1.12))
    paw = Vector((side * 0.27, -0.98, 0.82))
    pivot = empty(f"ArmPivot{nm}", shoulder)
    parent(pivot, root)
    d = paw - shoulder
    length = d.length
    q = Vector((0, 0, -1)).rotation_difference(d.normalized())
    arm = sphere(
        f"Arm{nm}",
        shoulder + d * 0.5,
        (0.17, 0.16, length * 0.5 + 0.12),
        FUR,
        40,
        28,
        deform=lambda co: (co.__setitem__(0, co.x * (1 + 0.12 * (-co.z))) or co.__setitem__(1, co.y * (1 + 0.12 * (-co.z))) or co),
        rot=q,
    )
    parent(arm, pivot)

# ── boba cup ───────────────────────────────────────────────────────────────
cup = empty("CupPivot", CUP_C)
parent(cup, root)
H = 0.6
bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=0.2, radius2=0.26, depth=H, location=CUP_C, end_fill_type="NGON")
glass = bpy.context.active_object
glass.name = "CupGlass"
glass.data.materials.append(GLASS)
smooth(glass)
parent(glass, cup)
bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=0.185, radius2=0.235, depth=H * 0.8, location=CUP_C + Vector((0, 0, -H * 0.08)), end_fill_type="NGON")
tea = bpy.context.active_object
tea.name = "CupTea"
tea.data.materials.append(TEA)
smooth(tea)
parent(tea, cup)
for i, z in enumerate((H / 2 - 0.005,)):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.262, minor_radius=0.014, major_segments=64, minor_segments=10, location=CUP_C + Vector((0, 0, z)))
    rim = bpy.context.active_object
    rim.name = "CupRim"
    rim.data.materials.append(RIM)
    smooth(rim)
    parent(rim, cup)
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.258, depth=0.02, location=CUP_C + Vector((0, 0, H / 2 + 0.005)))
lid = bpy.context.active_object
lid.name = "CupLid"
lid.data.materials.append(RIM)
parent(lid, cup)
# pearls hugging the front wall at the bottom
k = 0
for ring_z, count, rr in ((-H / 2 + 0.07, 9, 0.17), (-H / 2 + 0.16, 8, 0.185), (-H / 2 + 0.25, 4, 0.19)):
    for j in range(count):
        a = -math.pi / 2 + (j - (count - 1) / 2) * (math.pi * 1.6 / count)
        if ring_z > -H / 2 + 0.2 and abs(a + math.pi / 2) > 0.7:
            continue
        p = CUP_C + Vector((math.cos(a) * rr, math.sin(a) * rr, ring_z))
        pr = sphere(f"Pearl{k}", p, (0.048, 0.048, 0.048), PEARL, 20, 12)
        parent(pr, cup)
        k += 1
straw_bot = CUP_C + Vector((0.03, 0.02, -0.1))
straw_top = CUP_C + Vector((0.0, 0.1, 0.62))
d = straw_top - straw_bot
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.036, depth=d.length, location=(straw_bot + straw_top) / 2)
straw = bpy.context.active_object
straw.name = "Straw"
straw.rotation_mode = "QUATERNION"
straw.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
straw.data.materials.append(STRAW)
smooth(straw)
parent(straw, cup)

# ── book (hidden at rest; used for reading) ───────────────────────────────
BOOK_C = Vector((0, -1.0, 0.95))
book = empty("BookPivot", BOOK_C)
parent(book, root)
for side, nm in ((-1, "L"), (1, "R")):
    half = empty(f"BookHalf{nm}", BOOK_C)
    half.rotation_euler = Euler((0, 0, math.radians(side * 26)))
    parent(half, book)
    bpy.ops.mesh.primitive_cube_add(size=1, location=BOOK_C + Vector((side * 0.17, 0.0, 0)))
    cv = bpy.context.active_object
    cv.name = f"BookCover{nm}"
    cv.scale = (0.34, 0.025, 0.46)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = cv.modifiers.new("bev", "BEVEL")
    bev.width = 0.01
    bev.segments = 2
    cv.data.materials.append(COVER)
    parent(cv, half)
    bpy.ops.mesh.primitive_cube_add(size=1, location=BOOK_C + Vector((side * 0.16, 0.03, 0)))
    pg = bpy.context.active_object
    pg.name = f"BookPages{nm}"
    pg.scale = (0.31, 0.04, 0.42)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    pg.data.materials.append(PAGES)
    parent(pg, half)
    # faint text lines so the pages read as a book at small sizes
    for li in range(6):
        wdt = 0.2 if li % 3 != 2 else 0.13
        bpy.ops.mesh.primitive_cube_add(size=1, location=BOOK_C + Vector((side * (0.16 + (0.2 - wdt) / 2 * -side * 0), 0.052, 0.13 - li * 0.055)))
        ln = bpy.context.active_object
        ln.name = f"BookLine{nm}{li}"
        ln.scale = (wdt, 0.004, 0.016)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        ln.data.materials.append(INK)
        parent(ln, half)
bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.03, depth=0.46, location=BOOK_C + Vector((0, 0.01, 0)))
sp = bpy.context.active_object
sp.name = "BookSpine"
sp.data.materials.append(SPINE)
parent(sp, book)

# ── export ─────────────────────────────────────────────────────────────────
bpy.context.view_layer.update()
for o in scene.objects:
    o.select_set(True)
kw = dict(filepath=OUT, export_format="GLB", use_selection=False, export_apply=True, export_yup=True)
try:
    bpy.ops.export_scene.gltf(**kw, export_extras=False, export_animations=False)
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("EXPORTED", OUT)

if PREVIEW:
    # quick Eevee preview from the front, book hidden
    for o in scene.objects:
        if o.name.startswith("Book") or o.name.startswith("EyeHappy") or o.name.startswith("EyeRest") or o.name in ("MouthOpen", "MouthCavity", "Tongue"):
            o.hide_render = True
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 85
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (0, -11.5, 2.2)
    cam.rotation_euler = Euler((math.radians(88), 0, 0))
    scene.camera = cam
    for nm, loc, e in (("key", (-4, -6, 7), 900), ("fill", (5, -4, 3), 400), ("rim", (0, 5, 5), 500)):
        ld = bpy.data.lights.new(nm, "AREA")
        ld.energy = e
        ld.size = 4
        lo = bpy.data.objects.new(nm, ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 1.8)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.95, 0.93, 0.97, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    scene.world = world
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
    except Exception:
        scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 700
    scene.render.resolution_y = 800
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print("PREVIEW", PREVIEW)
