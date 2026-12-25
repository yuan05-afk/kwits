"""Builds and photographs the market stalls. All shapes are made here, nothing is downloaded.

    python art/stalls.py <out folder> [--fast] [--only bakery-front]

Needs the `bpy` package (Blender as a Python module). For every trade it writes:
  <trade>-<view>-on.png    the stall with its lamps lit
  <trade>-<view>-off.png   the same stall in the dark
and once per view, awning-<view>.png: where the coloured stripes are, so CSS can tint them.
`art/pack.py` turns these into the small files the sites use.
"""
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ARGS = sys.argv[1:]
OUT = Path(ARGS[0]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
FAST = "--fast" in ARGS
ONLY = ARGS[ARGS.index("--only") + 1] if "--only" in ARGS else ""
SIZE = 360 if FAST else 900
VIEWS = {"front": 0, "side": 38}  # degrees the stall is turned. CSS mirrors "side" for the other side.
W, D, H = 2.5, 1.5, 2.12  # stall width, depth and post height, in metres


# ------------------------------------------------------------------ materials
def srgb(hex_colour):
    parts = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in parts) + (1,)


CACHE = {}


def mat(colour, rough=.6, metal=0, glow=0, bump=0, clear=0):
    key = (colour, rough, metal, glow, bump, clear)
    if key in CACHE:
        return CACHE[key]
    m = bpy.data.materials.new(str(key))
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(colour)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if clear:
        b.inputs["Coat Weight"].default_value = clear
    if glow:
        b.inputs["Emission Color"].default_value = srgb(colour)
        b.inputs["Emission Strength"].default_value = glow
    if bump:
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = bump
        noise.inputs["Detail"].default_value = 6
        n = nodes.new("ShaderNodeBump")
        n.inputs["Strength"].default_value = .25
        links.new(noise.outputs["Fac"], n.inputs["Height"])
        links.new(n.outputs["Normal"], b.inputs["Normal"])
        ramp = nodes.new("ShaderNodeMixRGB")
        ramp.blend_type = "MULTIPLY"
        ramp.inputs["Fac"].default_value = .45
        ramp.inputs["Color1"].default_value = srgb(colour)
        links.new(noise.outputs["Color"], ramp.inputs["Color2"])
        links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    CACHE[key] = m
    return m


WOOD, WOOD_DARK = ("#8a5733", .62, 0, 0, 5), ("#5c3820", .7, 0, 0, 5)
STEEL = ("#b9c0c4", .28, 1)
ROOT = None


def add(material, bevel=0, smooth=True, name=""):
    o = bpy.context.object
    o.data.materials.clear()
    o.data.materials.append(mat(*material) if isinstance(material, tuple) else material)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width = bevel
        mod.segments = 4
        mod.limit_method = "ANGLE"
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    o.parent = ROOT
    if name:
        o.name = name
    return o


def box(x, y, z, sx, sy, sz, material, bevel=.012, turn=0, tilt=0, lean=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z), rotation=(tilt, lean, turn))
    bpy.context.object.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return add(material, bevel, smooth=bevel > 0)


def tube(x, y, z, r, length, material, rot=(0, 0, 0), bevel=.01, sides=48):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=length, location=(x, y, z), rotation=rot, vertices=sides)
    return add(material, bevel)


def ball(x, y, z, r, material, squash=(1, 1, 1), turn=0, tilt=0):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(x, y, z), segments=48, ring_count=24, rotation=(tilt, 0, turn))
    bpy.context.object.scale = squash
    return add(material)


def ring(x, y, z, r, thick, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=thick, location=(x, y, z), rotation=rot, major_segments=64, minor_segments=20)
    return add(material)


# ------------------------------------------------------------------ the stall itself
STRIPES = []  # objects that take the shop's own colour
TOP = 1.0  # height of the counter
FLOOR = .2  # the pavement. The stall is modelled a little too tall and sunk to fit.


def frame():
    for x in (-1, 1):
        box(x * (W / 2 - .06), -D / 2 + .06, H / 2, .085, .085, H, WOOD)
        box(x * (W / 2 - .06), D / 2 - .06, (H + .35) / 2, .085, .085, H + .35, WOOD)
        box(x * (W / 2 - .06), 0, H - .06, .06, D - .1, .06, WOOD)
    box(0, -D / 2 + .06, H - .06, W - .1, .06, .06, WOOD)
    # counter: planks in front, a thick top
    n = 11
    for i in range(n):
        random.seed(i)
        box(-W / 2 + .14 + i * (W - .28) / (n - 1), -D / 2 + .16, .49, (W - .28) / (n - 1) - .014, .035, .86, WOOD_DARK if random.random() < .35 else WOOD, .008)
    box(0, -D / 2 + .34, TOP - .035, W + .12, .72, .07, ("#a86f42", .45, 0, 0, 4), .02)
    for x in (-1, 1):
        box(x * (W / 2 - .12), 0, .49, .035, D - .3, .86, WOOD, .008)
    # back wall and shelf
    for i in range(6):
        box(0, D / 2 - .09, 1.12 + i * .2, W - .2, .03, .188, WOOD_DARK, .006)
    box(0, D / 2 - .26, 1.55, W - .3, .32, .04, WOOD)


def cloth():
    """Thin canvas: some of the lamplight comes through it."""
    m = mat("#f4f1ea", .85)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    if "Translucent BSDF" not in nodes:
        thin = nodes.new("ShaderNodeBsdfTranslucent")
        thin.inputs[0].default_value = srgb("#fff3df")
        mix = nodes.new("ShaderNodeMixShader")
        mix.inputs[0].default_value = .5
        links.new(nodes["Principled BSDF"].outputs[0], mix.inputs[1])
        links.new(thin.outputs[0], mix.inputs[2])
        links.new(mix.outputs[0], nodes["Material Output"].inputs[0])
    return m


def awning():
    """A sloping striped cloth with a scalloped edge. Stripes that take the shop's colour are separate."""
    n, over = 10, .2
    left, step = -(W / 2 + over), (W + 2 * over) / n
    y0, z0 = D / 2 + .08, H + .5  # back edge, high
    y1, z1 = -D / 2 - .3, H + .06  # front edge, low
    for i in range(n):
        x0, x1 = left + i * step, left + (i + 1) * step
        verts, faces = [], []
        cols, rows = 8, 12
        for r in range(rows + 1):
            t = r / rows
            for c in range(cols + 1):
                u = c / cols
                sag = -.05 * math.sin(math.pi * t) + .012 * math.sin(math.pi * u)
                verts.append((x0 + (x1 - x0) * u, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t + sag))
        edge = len(verts) - (cols + 1)
        for r in range(1, 5):
            for c in range(cols + 1):
                u = c / cols
                depth = .07 + .09 * math.sin(math.pi * u)
                x, y, z = verts[edge + c]
                verts.append((x, y - .012 * r, z - depth * r / 4))
        total = rows + 4
        for r in range(total):
            for c in range(cols):
                a = r * (cols + 1) + c
                faces.append((a, a + 1, a + cols + 2, a + cols + 1))
        mesh = bpy.data.meshes.new("cloth")
        mesh.from_pydata(verts, [], faces)
        o = bpy.data.objects.new("cloth", mesh)
        bpy.context.collection.objects.link(o)
        bpy.context.view_layer.objects.active = o
        add(cloth(), smooth=True)
        solid = o.modifiers.new("s", "SOLIDIFY")
        solid.thickness = .018
        if i % 2 == 0:
            STRIPES.append(o)


def lamps(on):
    for x in (-.72, 0, .72):
        tube(x, -.42, H - .13, .006, .26, ("#1c1c1c", .6), bevel=0, sides=8)
        tube(x, -.42, H - .26, .03, .05, ("#1c1c1c", .5), bevel=.004)
        ball(x, -.42, H - .335, .062, ("#ffd896", .3, 0, 26 if on else 0) if on else ("#8d8a80", .1, 0, 0, 0, 1), (1, 1, 1.12))
        if on:
            bpy.ops.object.light_add(type="POINT", location=(x, -.42, H - .36))
            light = bpy.context.object
            light.data.energy = 40
            light.data.color = (1, .72, .42)
            light.data.shadow_soft_size = .08
            light.parent = ROOT
    if on:  # light that spills over the counter onto the pavement
        for x in (-.8, .8):
            bpy.ops.object.light_add(type="POINT", location=(x, -D / 2 - .75, 1.75))
            light = bpy.context.object
            light.data.energy = 26
            light.data.color = (1, .7, .4)
            light.data.shadow_soft_size = .35
            light.parent = ROOT


# ------------------------------------------------------------------ what each trade sells
FRONT = -D / 2 + .3


def loaf(x, y, z, size=1, turn=0, colour="#c47a34"):
    ball(x, y, z + .075 * size, .15 * size, (colour, .55, 0, 0, 9), (1.5, .85, .72), turn)
    for i in (-1, 0, 1):
        ring(x + i * .1 * size * math.cos(turn), y + i * .1 * size * math.sin(turn), z + .085 * size, .092 * size, .012 * size, ("#eec07c", .7), (0, math.radians(68), turn))


def bakery():
    # a woven basket of pandesal
    for i in range(7):
        ring(-.72, FRONT, TOP + .02 + i * .032, .3 + i * .009, .02, ("#9a6a35" if i % 2 else "#b98548", .75))
    random.seed(4)
    spots = [(0, 0)] + [(math.cos(a) * .19, math.sin(a) * .19) for a in [i * math.tau / 6 for i in range(6)]]
    for lift, scale in ((.2, 1), (.3, .62)):
        for dx, dy in spots if lift < .25 else spots[:5]:
            ball(-.72 + dx * scale * 1.05, FRONT + dy * scale * 1.05, TOP + lift + random.random() * .02, .1, (random.choice(["#d9974a", "#cf8a3e", "#e0a558"]), .6, 0, 0, 12), (1.05, .95, .7), random.random() * 3)
    # loaves on a tray
    box(.12, FRONT, TOP + .015, .78, .46, .03, STEEL, .01)
    for i, x in enumerate((-.1, .14, .38)):
        loaf(x, FRONT + .02, TOP + .03, 1.05, math.radians(82))
    # ensaymada in a glass case
    for level in (0, 1):
        box(.88, FRONT + .02, TOP + .02 + level * .24, .46, .42, .022, ("#e8e2d4", .4), .006)
        for i in range(2):
            for j in range(2):
                x, y = .78 + i * .2, FRONT - .07 + j * .19
                ball(x, y, TOP + .065 + level * .24, .085, ("#edbd6c", .5, 0, 0, 10), (1, 1, .55))
                ball(x, y, TOP + .115 + level * .24, .05, ("#fff3d2", .8), (1, 1, .5))
    for x in (.66, 1.1):
        for y in (FRONT - .18, FRONT + .22):
            box(x, y, TOP + .27, .02, .02, .52, WOOD_DARK, .003)
    box(.88, FRONT + .02, TOP + .53, .5, .46, .03, WOOD, .006)
    # flour sacks and trays behind
    for x in (-.75, -.35):
        box(x, D / 2 - .27, 1.72, .3, .2, .3, ("#ddd3bd", .95, 0, 0, 14), .07)
    for x in (.2, .55, .9):
        loaf(x, D / 2 - .27, 1.57, .85, math.radians(12), "#b86c2b")


def print_shop():
    # rolls of tarpaulin
    for i, (c, h) in enumerate((("#e8493f", .95), ("#f4b62f", .8), ("#2a8fc9", 1.05), ("#f3f1ea", .72), ("#2f9d68", .88))):
        x, y = -.95 + (i % 3) * .17 + (i // 3) * .08, FRONT - .04 + (i // 3) * .17
        tube(x, y, TOP + h * .3, .07, h * .6, (c, .35, 0, 0, 0, .4), (math.radians(4), math.radians(-5 + i * 2), 0))
        tube(x + (.0 if i else 0), y, TOP + .02, .085, .04, ("#2b2b2b", .6))
    # a printed poster on a stand
    box(-.1, FRONT + .02, TOP + .29, .5, .02, .56, ("#f5f1e6", .7), .004, tilt=math.radians(-10))
    for z, w, c in ((.45, .36, "#e8493f"), (.34, .4, "#22313a"), (.27, .4, "#22313a"), (.2, .26, "#22313a")):
        box(-.1, FRONT - .012 - (z - .29) * -.17, TOP + z, w, .006, .06 if z > .4 else .022, (c, .6), .002, tilt=math.radians(-10))
    ball(-.1, FRONT + .03, TOP + .09, .045, ("#f4b62f", .6), (1, .3, 1))
    # boxes to fold, and a stack of cards
    for i, (x, z, s, t) in enumerate(((.55, .14, .28, .1), (.88, .14, .28, -.12), (.7, .4, .26, .3))):
        box(x, FRONT + .05, TOP + z, s, s, s * .95, ("#c08a52", .85, 0, 0, 16), .008, t)
        box(x, FRONT + .05, TOP + z + s * .476, s * .18, s * 1.005, .004, ("#e7d2a4", .5), 0, t)
    for i in range(7):
        box(.3, FRONT - .16, TOP + .01 + i * .013, .2, .13, .011, ("#f7f4ea" if i % 2 else "#e8493f", .7), .001, .1 * math.sin(i * 2))
    # paper on the shelf
    for x, c in ((-.8, "#2a8fc9"), (-.45, "#f4b62f"), (.0, "#e8493f"), (.45, "#2f9d68"), (.85, "#f3f1ea")):
        for i in range(5):
            box(x, D / 2 - .27, 1.595 + i * .045, .3, .22, .04, (c if i % 2 else "#efece2", .75), .004, .03 * i)


def repair():
    # a wheel leaning on the counter
    ring(-.76, FRONT, TOP + .36, .28, .085, ("#1b1c1e", .75, 0, 0, 20), (math.radians(80), 0, math.radians(14)))
    ring(-.76, FRONT, TOP + .36, .205, .022, STEEL, (math.radians(80), 0, math.radians(14)))
    for i in range(9):
        a = i * math.tau / 9
        tube(-.76 + math.cos(a) * .1, FRONT, TOP + .36 + math.sin(a) * .1, .006, .2, STEEL, (0, math.pi / 2 - a, 0), 0, 8)
    tube(-.76, FRONT, TOP + .36, .05, .1, STEEL, (math.pi / 2, 0, 0))
    # an open toolbox
    red = ("#cf3b2e", .35, 0, 0, 0, .6)
    box(.02, FRONT + .02, TOP + .12, .62, .3, .24, red, .02)
    box(.02, FRONT - .135, TOP + .15, .12, .02, .05, STEEL, .006)
    tube(.02, FRONT + .02, TOP + .37, .018, .42, ("#26282a", .5), (0, math.pi / 2, 0))
    for x in (-.17, .21):
        box(x, FRONT + .02, TOP + .3, .025, .03, .14, ("#26282a", .5), .005)
    # wrenches standing in a tin
    tube(.6, FRONT + .04, TOP + .13, .1, .26, ("#3b7f9c", .4, .3))
    for i, a in enumerate((-14, 0, 13)):
        lean = math.radians(a)
        x = .6 + math.sin(lean) * .3
        box(x, FRONT + .04 + i * .02 - .02, TOP + .36, .035, .014, .38, STEEL, .005, 0, 0, lean)
        ring(.6 + math.sin(lean) * .52, FRONT + .04 + i * .02 - .02, TOP + .57, .042, .016, STEEL, (math.pi / 2, 0, 0))
    # oil bottles
    for x, c in ((.88, "#e8a92e"), (1.04, "#2c6b4a")):
        box(x, FRONT + .02, TOP + .14, .13, .1, .28, (c, .3, 0, 0, 0, .5), .025)
        tube(x, FRONT + .02, TOP + .31, .024, .05, ("#1d1d1d", .5))
    # chain, helmet and tyres on the shelf
    for x in (-.8, -.25):
        ring(x, D / 2 - .27, 1.83, .19, .065, ("#1b1c1e", .8, 0, 0, 20), (math.radians(82), 0, 0))
    ball(.35, D / 2 - .27, 1.7, .17, ("#e7e4da", .18, 0, 0, 0, 1), (1, 1.05, .95))
    box(.35, D / 2 - .42, 1.69, .22, .06, .1, ("#15181a", .1, 0, 0, 0, 1), .03)
    for x in (.75, .95):
        tube(x, D / 2 - .27, 1.68, .075, .22, ("#cf3b2e" if x < .8 else "#e8a92e", .35, .2))


def tailor():
    # a black sewing machine on its base
    black = ("#17181b", .18, 0, 0, 0, 1)
    gold = ("#d2a24a", .3, 1)
    x0 = -.55
    box(x0, FRONT + .02, TOP + .035, .78, .3, .07, ("#7a4a29", .4, 0, 0, 5), .015)
    box(x0, FRONT + .02, TOP + .09, .7, .22, .05, black, .02)
    box(x0 + .25, FRONT + .02, TOP + .26, .15, .16, .34, black, .05)
    box(x0 - .02, FRONT + .02, TOP + .42, .66, .13, .13, black, .055)
    box(x0 - .29, FRONT + .02, TOP + .32, .1, .11, .24, black, .035)
    tube(x0 - .29, FRONT + .02, TOP + .17, .009, .14, STEEL, bevel=0, sides=12)
    tube(x0 + .37, FRONT + .02, TOP + .4, .115, .035, gold, (0, math.pi / 2, 0))
    ring(x0 + .39, FRONT + .02, TOP + .4, .105, .018, STEEL, (0, math.pi / 2, 0))
    box(x0 - .02, FRONT - .05, TOP + .42, .36, .008, .018, gold, .002)
    tube(x0 + .05, FRONT + .02, TOP + .53, .035, .09, ("#d8417a", .7))
    # thread
    for i, c in enumerate(("#d8417a", "#f0b531", "#2b8fb8", "#3b9d68", "#efece2")):
        x, y = .16 + (i % 3) * .13, FRONT - .1 + (i // 3) * .15
        tube(x, y, TOP + .075, .043, .1, (c, .8, 0, 0, 40))
        for z in (.018, .132):
            tube(x, y, TOP + z, .055, .014, ("#c99a60", .6))
    # folded cloth
    for i, c in enumerate(("#345b8c", "#efece2", "#b4456e", "#e0b04b", "#3e7d63", "#efece2")):
        box(.86, FRONT + .04, TOP + .035 + i * .062, .46 - .012 * (i % 2), .34, .056, (c, .92, 0, 0, 30), .024, .03 * math.sin(i * 3))
    # shirts behind
    for i, (x, c) in enumerate(((-.8, "#f1efe6"), (-.3, "#345b8c"), (.2, "#b4456e"), (.7, "#f1efe6"))):
        tube(x, D / 2 - .17, 2.02, .008, .4, STEEL, (0, math.pi / 2, 0), 0, 8)
        box(x, D / 2 - .17, 1.8, .34, .07, .4, (c, .9, 0, 0, 20), .03)
        for s in (-1, 1):
            box(x + s * .2, D / 2 - .17, 1.89, .14, .07, .17, (c, .9, 0, 0, 20), .03, 0, 0, s * math.radians(28))


def electric():
    # coils of wire
    for x, y, c in ((-.86, 0, "#e5533c"), (-.5, .05, "#2b8fb8")):
        for i in range(5):
            ring(x, FRONT + y, TOP + .035 + i * .05, .17 - .006 * (i % 2), .03, (c, .4, 0, 0, 0, .3))
    # a breaker box with its door open
    box(.02, FRONT + .06, TOP + .27, .42, .14, .52, ("#c3cacb", .4, .4), .015)
    box(.02, FRONT - .015, TOP + .27, .35, .02, .45, ("#30383c", .6), .006)
    for r in range(4):
        for c in (-1, 1):
            box(.02 + c * .08, FRONT - .035, TOP + .13 + r * .095, .12, .03, .065, ("#f1efe6", .5), .006)
            box(.02 + c * .08 + .02 * c, FRONT - .055, TOP + .13 + r * .095, .035, .025, .03, ("#e5533c" if r == 1 and c == 1 else "#2c3236", .5), .004)
    # bulbs in a tray, one lit
    box(.62, FRONT, TOP + .03, .5, .34, .06, WOOD, .01)
    for i in range(6):
        x, y = .47 + (i % 3) * .15, FRONT - .08 + (i // 3) * .16
        tube(x, y, TOP + .09, .03, .07, STEEL)
        ball(x, y, TOP + .185, .065, ("#fff0cf", .06, 0, 3 if i == 4 else 0, 0, 1), (1, 1, 1.15))
    # a hard hat
    yellow = ("#f2b51d", .3, 0, 0, 0, .7)
    ball(1.02, FRONT + .04, TOP + .07, .165, yellow, (1, 1.12, .95))
    tube(1.02, FRONT + .0, TOP + .06, .2, .02, yellow)
    box(1.02, FRONT + .04, TOP + .215, .05, .28, .03, yellow, .014)
    # conduit and outlets behind
    for i in range(5):
        tube(-.95 + i * .1, D / 2 - .2, 1.88, .03, .62, (("#d9dcd8", "#e58b2f")[i % 2], .45))
    for i in range(5):
        box(-.25 + i * .28, D / 2 - .27, 1.67, .2, .1, .2, ("#f1efe6", .5), .02)
        for s in (-1, 1):
            box(-.25 + i * .28 + s * .035, D / 2 - .325, 1.68, .018, .01, .06, ("#22282b", .6), .002)


def store():
    """For any other trade: a sari-sari counter with jars, tins and sachets."""
    for i, c in enumerate(("#e5533c", "#f0b531", "#3b9d68")):
        x = -.9 + i * .3
        tube(x, FRONT, TOP + .16, .12, .3, ("#dfe9e6", .08, 0, 0, 0, 1))
        for z in range(3):
            for a in range(5):
                ball(x + math.cos(a * 1.257 + z) * .07, FRONT + math.sin(a * 1.257 + z) * .07 - .055, TOP + .06 + z * .08, .035, (c, .4))
        tube(x, FRONT, TOP + .33, .105, .05, ("#cf3b2e", .4))
    box(.15, FRONT + .02, TOP + .17, .34, .28, .34, ("#cbb185", .95, 0, 0, 14), .09)
    ball(.15, FRONT + .02, TOP + .33, .15, ("#f7f3e6", .9, 0, 0, 60), (1, .8, .35))
    for i in range(5):
        x, z = .55 + (i % 3) * .19 + (i // 3) * .095, TOP + .1 + (i // 3) * .2
        tube(x, FRONT + .03, z, .085, .19, (("#2b8fb8", "#e5533c", "#f0b531")[i % 3], .3, .4))
        tube(x, FRONT + .03, z, .0865, .07, ("#f1efe6", .5))
    for i in range(9):
        box(-.95 + i * .235, D / 2 - .27, 1.69, .17, .12, .24, (("#e5533c", "#f0b531", "#3b9d68", "#2b8fb8")[i % 4], .4, 0, 0, 0, .4), .02)


TRADES = {"bakery": bakery, "print": print_shop, "repair": repair, "tailor": tailor, "electric": electric, "store": store}


# ------------------------------------------------------------------ the photograph
def ground():
    bpy.ops.mesh.primitive_circle_add(radius=9, fill_type="NGON", vertices=96, location=(0, 0, FLOOR))
    o = bpy.context.object
    m = bpy.data.materials.new("ground")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = .82
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3
    noise.inputs["Detail"].default_value = 10
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = srgb("#3c4a41")
    ramp.color_ramp.elements[1].color = srgb("#5d6b60")
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    o.data.materials.append(m)
    return o


def setup(on):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                break
        except TypeError:
            continue
    scene.cycles.samples = 40 if FAST else 220
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = .75 if on else .5
    world = bpy.data.worlds.new("night")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.24, .52, .46, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .12 if on else .16
    # a soft moon from the left, so shapes stay readable in the dark
    bpy.ops.object.light_add(type="AREA", location=(-4, -5, 6))
    moon = bpy.context.object
    moon.data.energy = 130 if on else 170
    moon.data.size = 4
    moon.data.color = (.86, .96, .93)
    moon.rotation_euler = (Vector((0, 0, 1)) - moon.location).to_track_quat("-Z", "Y").to_euler()
    # The camera looks slightly down, as at a model on a table.
    bpy.ops.object.camera_add(location=(0, -11.9, 3.9))
    cam = bpy.context.object
    cam.data.lens = 104
    cam.rotation_euler = (Vector((0, 0, 1.36)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam


def build(trade, view, on):
    global ROOT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    CACHE.clear()
    STRIPES.clear()
    bpy.ops.object.empty_add(location=(0, 0, 0))
    ROOT = bpy.context.object
    frame()
    awning()
    lamps(on)
    TRADES[trade]()
    ROOT.rotation_euler[2] = math.radians(VIEWS[view])
    floor = ground()
    setup(on)
    return floor


def shoot(name):
    bpy.context.scene.render.filepath = str(OUT / f"{name}.png")
    bpy.ops.render.render(write_still=True)


def flat(colour):
    m = bpy.data.materials.new("flat")
    m.use_nodes = True
    m.node_tree.nodes.clear()
    e = m.node_tree.nodes.new("ShaderNodeEmission")
    e.inputs[0].default_value = colour
    out = m.node_tree.nodes.new("ShaderNodeOutputMaterial")
    m.node_tree.links.new(e.outputs[0], out.inputs[0])
    return m


def shapes(name, floor, stripes_only):
    """A black and white picture: the stall's outline, or only its coloured stripes."""
    scene = bpy.context.scene
    white, black = flat((1, 1, 1, 1)), flat((0, 0, 0, 1))
    floor.hide_render = True
    for o in bpy.data.objects:
        if o.type == "MESH" and o is not floor:
            o.data.materials.clear()
            o.data.materials.append(white if not stripes_only or o in STRIPES else black)
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.film_transparent = False
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0
    shoot(name)


if __name__ == "__main__":
    for view in VIEWS:
        for trade in TRADES:
            if ONLY and ONLY != f"{trade}-{view}":
                continue
            for on in (True, False):
                floor = build(trade, view, on)
                shoot(f"{trade}-{view}-{'on' if on else 'off'}")
            shapes(f"{trade}-{view}-shape", floor, False)
            if trade == "bakery":
                shapes(f"awning-{view}", floor, True)
            print("done", trade, view, flush=True)
