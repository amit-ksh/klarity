"""Build Dash — Klarity's plush research bunny with a boba cup — in Blender.

Run: blender -b --python build_dash.py -- <out_glb> <out_png>
"""
import bpy
import math
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT_GLB = argv[0] if len(argv) > 0 else "D:/personal/apps/klarity/public/mascot/dash.glb"
OUT_PNG = argv[1] if len(argv) > 1 else "C:/Users/ksami/AppData/Local/Temp/claude/s/443430220929/scratchpad/dash_preview.png"

# ── clean scene ─────────────────────────────────────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
coll = scene.collection


def srgb(hex_color):
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), 1.0)


def set_in(bsdf, names, value):
    for n in names:
        if n in bsdf.inputs:
            try:
                bsdf.inputs[n].default_value = value
                return True
            except Exception:
                pass
    return False


def material(name, color, rough=0.55, metallic=0.0, alpha=1.0, coat=0.0,
             sheen=0.0, subsurface=0.0, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    set_in(bsdf, ["Base Color"], srgb(color))
    set_in(bsdf, ["Roughness"], rough)
    set_in(bsdf, ["Metallic"], metallic)
    set_in(bsdf, ["Alpha"], alpha)
    set_in(bsdf, ["Coat Weight", "Clearcoat"], coat)
    set_in(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.08)
    set_in(bsdf, ["Sheen Weight", "Sheen"], sheen)
    set_in(bsdf, ["Subsurface Weight", "Subsurface"], subsurface)
    set_in(bsdf, ["Subsurface Radius"], (0.7, 0.45, 0.9))
    set_in(bsdf, ["Subsurface Scale"], 0.12)
    if emission:
        set_in(bsdf, ["Emission Color", "Emission"], srgb(emission))
        set_in(bsdf, ["Emission Strength"], emission_strength)
    if alpha < 1.0:
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
        try:
            m.blend_method = "BLEND"
        except Exception:
            pass
    m.use_backface_culling = False
    return m


MAT_WHITE = material("PlushWhite", "#FBFAFF", rough=0.88, sheen=0.3, subsurface=0.06, coat=0.0)
MAT_EAR = material("EarLavender", "#B6A3F6", rough=0.82, sheen=0.22, subsurface=0.14, coat=0.0)
MAT_CHEEK = material("CheekPink", "#F5B4D9", rough=0.9, sheen=0.2, subsurface=0.2)
MAT_EYE = material("EyeGloss", "#17122B", rough=0.08, coat=0.5)
MAT_EYE_RING = material("EyeIris", "#3A2D6B", rough=0.22, coat=0.35)
MAT_HIGHLIGHT = material("EyeHighlight", "#FFFFFF", rough=0.12, emission="#FFFFFF", emission_strength=1.1)
MAT_NOSE = material("NosePink", "#E88BB8", rough=0.5, coat=0.15, subsurface=0.15)
MAT_MOUTH = material("MouthDark", "#3A2145", rough=0.65)
MAT_TONGUE = material("TonguePink", "#F07AAE", rough=0.5, subsurface=0.15)
MAT_TOOTH = material("Tooth", "#FFFFFF", rough=0.35, coat=0.1)
MAT_WHISKER = material("Whisker", "#D8D2EA", rough=0.6)
MAT_GLASS = material("Glass", "#F3EEFF", rough=0.06, alpha=0.18, coat=0.35)
MAT_RIM = material("GlassRim", "#FFFFFF", rough=0.1, alpha=0.45, coat=0.3)
MAT_LIQUID = material("BobaLiquid", "#8A57D0", rough=0.4, alpha=0.72, subsurface=0.1, emission="#3A1B66", emission_strength=0.12)
MAT_PEARL = material("Pearl", "#3A2160", rough=0.3, coat=0.4)
MAT_ICE = material("Ice", "#FFFFFF", rough=0.12, alpha=0.45, coat=0.4)
MAT_STRAW = material("Straw", "#C3AFF7", rough=0.5, coat=0.05)
MAT_LID = material("DomeLid", "#FFFFFF", rough=0.08, alpha=0.22, coat=0.4)


def add_sphere(name, loc, scale=(1, 1, 1), rot=(0, 0, 0), mat=None, seg=48, ring=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=ring, radius=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.rotation_euler = rot
    if mat:
        o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def add_cylinder(name, loc, radius, depth, rot=(0, 0, 0), mat=None, verts=40, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    o = bpy.context.object
    o.name = name
    o.rotation_euler = rot
    o.scale = scale
    if mat:
        o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def add_torus(name, loc, major, minor, rot=(0, 0, 0), mat=None, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=loc,
                                     major_segments=48, minor_segments=14)
    o = bpy.context.object
    o.name = name
    o.rotation_euler = rot
    o.scale = scale
    if mat:
        o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def add_cube(name, loc, scale=(1, 1, 1), rot=(0, 0, 0), mat=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.rotation_euler = rot
    if mat:
        o.data.materials.append(mat)
    return o


def fuse(name, objects, voxel=0.032, smooth_iter=8):
    """Join objects and voxel-remesh into one seamless soft plush form."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    # bake transforms into mesh so joining keeps world positions
    for o in objects:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    remesh = obj.modifiers.new("Remesh", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = voxel
    remesh.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=remesh.name)
    if smooth_iter:
        sm = obj.modifiers.new("Smooth", "SMOOTH")
        sm.factor = 0.6
        sm.iterations = smooth_iter
        bpy.ops.object.modifier_apply(modifier=sm.name)
    # Keep the silhouette smooth but lightweight enough to render twice in the UI.
    dec = obj.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = 0.22
    bpy.ops.object.modifier_apply(modifier=dec.name)
    bpy.ops.object.shade_smooth()
    return obj


# ── body (torso + feet + tail + arms fused) ─────────────────────────────
body_parts = [
    add_sphere("torso", (0, 0, 1.02), (0.98, 0.82, 1.06), mat=MAT_WHITE),
    add_sphere("foot_l", (-0.48, -0.22, 0.24), (0.44, 0.64, 0.3), mat=MAT_WHITE),
    add_sphere("foot_r", (0.48, -0.22, 0.24), (0.44, 0.64, 0.3), mat=MAT_WHITE),
    add_sphere("tail", (0.0, 0.78, 0.82), (0.3, 0.3, 0.3), mat=MAT_WHITE),
    # arms wrapping forward around the cup
    add_sphere("arm_l", (-0.68, -0.34, 1.18), (0.26, 0.52, 0.27), rot=(math.radians(24), 0, math.radians(18)), mat=MAT_WHITE),
    add_sphere("arm_r", (0.68, -0.34, 1.18), (0.26, 0.52, 0.27), rot=(math.radians(24), 0, math.radians(-18)), mat=MAT_WHITE),
    add_sphere("paw_l", (-0.43, -0.98, 1.05), (0.2, 0.25, 0.28), mat=MAT_WHITE),
    add_sphere("paw_r", (0.43, -0.98, 1.05), (0.2, 0.25, 0.28), mat=MAT_WHITE),
]
body = fuse("Body", body_parts, voxel=0.024, smooth_iter=12)

# ── head (skull + muzzle + cheeks fused) ────────────────────────────────
head_parts = [
    add_sphere("skull", (0, -0.02, 2.2), (1.12, 1.0, 0.98), mat=MAT_WHITE),
    add_sphere("muzzle_l", (-0.27, -0.78, 2.02), (0.36, 0.28, 0.3), mat=MAT_WHITE),
    add_sphere("muzzle_r", (0.27, -0.78, 2.02), (0.36, 0.28, 0.3), mat=MAT_WHITE),
    add_sphere("chin", (0.0, -0.8, 1.93), (0.27, 0.24, 0.22), mat=MAT_WHITE),
]
head = fuse("Head", head_parts, voxel=0.02, smooth_iter=14)
head_center = Vector((0, 0, 2.15))

# ── empties for animation hierarchy ─────────────────────────────────────
def empty(name, loc):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.1
    e.location = loc
    coll.objects.link(e)
    return e


root = empty("Dash", (0, 0, 0))
head_empty = empty("HeadPivot", (0, 0, 2.15))
bpy.context.view_layer.update()
body.parent = root
head.parent = head_empty
head.matrix_parent_inverse = head_empty.matrix_world.inverted()
head_empty.parent = root
bpy.context.view_layer.update()

# ── ears (outer + inner), parented to head pivot ────────────────────────
def make_ear(side):
    sx = -1 if side == "L" else 1
    ear = add_sphere(f"Ear{side}", (sx * 0.5, 0.02, 3.18), (0.25, 0.16, 0.64),
                     rot=(math.radians(-4), math.radians(sx * 13), 0), mat=MAT_WHITE, seg=48, ring=28)
    inner = add_sphere(f"Ear{side}Inner", (sx * 0.49, -0.13, 3.16), (0.145, 0.06, 0.44),
                       rot=(math.radians(-4), math.radians(sx * 13), 0), mat=MAT_EAR, seg=40, ring=24)
    return ear, inner

ear_l, ear_l_in = make_ear("L")
ear_r, ear_r_in = make_ear("R")
for o in (ear_l, ear_l_in, ear_r, ear_r_in):
    o.parent = head_empty
    o.matrix_parent_inverse = head_empty.matrix_world.inverted()

# ── face ────────────────────────────────────────────────────────────────
def parent_to_head(o):
    o.parent = head_empty
    o.matrix_parent_inverse = head_empty.matrix_world.inverted()
    return o

# big glossy eyes
eye_l = parent_to_head(add_sphere("EyeL", (-0.43, -0.92, 2.33), (0.26, 0.17, 0.3), mat=MAT_EYE, seg=48, ring=32))
eye_r = parent_to_head(add_sphere("EyeR", (0.43, -0.92, 2.33), (0.26, 0.17, 0.3), mat=MAT_EYE, seg=48, ring=32))
# subtle iris ring behind/around
parent_to_head(add_sphere("EyeRingL", (-0.43, -0.9, 2.32), (0.27, 0.14, 0.31), mat=MAT_EYE_RING))
parent_to_head(add_sphere("EyeRingR", (0.43, -0.9, 2.32), (0.27, 0.14, 0.31), mat=MAT_EYE_RING))
# catchlights
parent_to_head(add_sphere("CatchL1", (-0.51, -1.07, 2.43), (0.075, 0.04, 0.085), mat=MAT_HIGHLIGHT, seg=24, ring=16))
parent_to_head(add_sphere("CatchR1", (0.35, -1.07, 2.43), (0.075, 0.04, 0.085), mat=MAT_HIGHLIGHT, seg=24, ring=16))
parent_to_head(add_sphere("CatchL2", (-0.36, -1.06, 2.24), (0.032, 0.02, 0.036), mat=MAT_HIGHLIGHT, seg=20, ring=12))
parent_to_head(add_sphere("CatchR2", (0.5, -1.06, 2.24), (0.032, 0.02, 0.036), mat=MAT_HIGHLIGHT, seg=20, ring=12))
# brows (tiny soft plush dots above eyes)
parent_to_head(add_sphere("BrowL", (-0.42, -0.82, 2.66), (0.16, 0.07, 0.06), rot=(0, 0, math.radians(10)), mat=MAT_WHITE, seg=24, ring=16))
parent_to_head(add_sphere("BrowR", (0.42, -0.82, 2.66), (0.16, 0.07, 0.06), rot=(0, 0, math.radians(-10)), mat=MAT_WHITE, seg=24, ring=16))

# nose + mouth + tongue + teeth
parent_to_head(add_sphere("Nose", (0, -1.09, 2.15), (0.095, 0.07, 0.07), mat=MAT_NOSE, seg=32, ring=20))
parent_to_head(add_sphere("Mouth", (0, -1.06, 2.0), (0.125, 0.055, 0.08), mat=MAT_MOUTH, seg=32, ring=20))
parent_to_head(add_sphere("Tongue", (0, -1.075, 1.965), (0.07, 0.04, 0.045), mat=MAT_TONGUE, seg=24, ring=16))
parent_to_head(add_sphere("ToothL", (-0.03, -1.095, 2.025), (0.03, 0.022, 0.03), mat=MAT_TOOTH, seg=20, ring=14))
parent_to_head(add_sphere("ToothR", (0.03, -1.095, 2.025), (0.03, 0.022, 0.03), mat=MAT_TOOTH, seg=20, ring=14))

# blush cheeks
parent_to_head(add_sphere("BlushL", (-0.72, -0.78, 2.06), (0.2, 0.06, 0.13), mat=MAT_CHEEK, seg=32, ring=20))
parent_to_head(add_sphere("BlushR", (0.72, -0.78, 2.06), (0.2, 0.06, 0.13), mat=MAT_CHEEK, seg=32, ring=20))

# whiskers
for side in (-1, 1):
    for i, (dz, tilt) in enumerate([(0.08, 14), (0.0, 0), (-0.08, -14)]):
        w = add_cylinder(f"Whisker{side}{i}", (side * 0.78, -0.86, 2.03 + dz), 0.011, 0.5,
                         rot=(0, math.radians(90 + tilt * 0.3), math.radians(side * -12)),
                         mat=MAT_WHISKER, verts=8)
        parent_to_head(w)

# ── boba cup (parented to cup pivot) ────────────────────────────────────
cup_empty = empty("CupPivot", (0, -0.92, 1.0))
cup_empty.parent = root
bpy.context.view_layer.update()

def parent_to_cup(o):
    o.parent = cup_empty
    o.matrix_parent_inverse = cup_empty.matrix_world.inverted()
    return o

# cup body centered at world (0, -0.92, 1.0)
parent_to_cup(add_cylinder("CupGlass", (0, -0.92, 0.98), 0.36, 0.86, mat=MAT_GLASS, verts=48))
# taper: add slightly narrower bottom cylinder + torus rims
parent_to_cup(add_torus("CupRimTop", (0, -0.92, 1.41), 0.36, 0.022, mat=MAT_RIM))
parent_to_cup(add_torus("CupRimBottom", (0, -0.92, 0.55), 0.36, 0.02, mat=MAT_RIM))
# dome lid
parent_to_cup(add_sphere("CupDome", (0, -0.92, 1.42), (0.36, 0.36, 0.24), mat=MAT_LID, seg=40, ring=20))
# liquid
parent_to_cup(add_cylinder("BobaLiquid", (0, -0.92, 0.84), 0.3, 0.5, mat=MAT_LIQUID, verts=40))
# pearls
pearl_positions = [(-0.14, -1.1, 0.66), (0.02, -1.13, 0.64), (0.16, -1.09, 0.67),
                   (-0.08, -0.99, 0.68), (0.1, -0.98, 0.67), (0.01, -1.06, 0.73)]
for i, pos in enumerate(pearl_positions):
    parent_to_cup(add_sphere(f"Pearl{i}", pos, (0.065, 0.065, 0.065), mat=MAT_PEARL, seg=20, ring=14))
# ice cubes
for i, (pos, rot) in enumerate([
    ((-0.1, -1.05, 1.0), (0.2, 0.3, 0.2)),
    ((0.11, -1.04, 1.06), (-0.2, 0.2, 0.1)),
    ((0.0, -0.94, 1.16), (0.1, 0.4, 0.3)),
]):
    parent_to_cup(add_cube(f"Ice{i}", pos, (0.14, 0.14, 0.14), rot=rot, mat=MAT_ICE))
# straw from cup up toward mouth
straw = add_cylinder("Straw", (0.03, -0.97, 1.56), 0.032, 1.12,
                     rot=(math.radians(6), 0, math.radians(-3)), mat=MAT_STRAW, verts=20)
parent_to_cup(straw)

# ── camera + lights for preview render ──────────────────────────────────
cam_data = bpy.data.cameras.new("Camera")
cam = bpy.data.objects.new("Camera", cam_data)
coll.objects.link(cam)
cam.location = (0, -8.4, 2.0)
cam_dir = Vector((0, 0, 1.84)) - cam.location
cam.rotation_euler = cam_dir.to_track_quat("-Z", "Y").to_euler()
cam_data.lens = 58
scene.camera = cam

def area_light(name, loc, energy, size, color=(1, 1, 1)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.size = size
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    coll.objects.link(lo)
    lo.location = loc
    direction = Vector((0, 0, 1.6)) - Vector(loc)
    lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return lo

key = area_light("Key", (-3.5, -4.5, 5.5), 900, 4.0, (1.0, 0.98, 0.95))
fill = area_light("Fill", (4.0, -3.0, 2.6), 380, 5.0, (0.86, 0.82, 1.0))
rim = area_light("Rim", (0.5, 4.0, 4.5), 700, 3.0, (0.85, 0.78, 1.0))

# soft lavender world
world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = srgb("#E7E2FF")
    bg.inputs[1].default_value = 0.7

scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 720
scene.render.resolution_y = 720
scene.render.film_transparent = False
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = OUT_PNG

# ── export GLB (model only) ─────────────────────────────────────────────
model_objs = [o for o in coll.objects if o.type in {"MESH", "EMPTY"}]
bpy.ops.object.select_all(action="DESELECT")
for o in model_objs if False else model_objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = root
import os
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
try:
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
except TypeError:
    bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format="GLB", use_selection=True)
print("EXPORTED", OUT_GLB, os.path.getsize(OUT_GLB))

# ── render preview ──────────────────────────────────────────────────────
bpy.ops.render.render(write_still=True)
print("RENDERED", OUT_PNG)
