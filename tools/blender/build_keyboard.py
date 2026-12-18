"""딸깍 키보드 3D 모델을 만들어 public/models/keyboard.glb 로 내보낸다.

실행: python -I tools/blender/build_keyboard.py   (pip 패키지 bpy 필요)
단위는 cm. Blender는 Z가 위, 앞(사용자 쪽)이 -Y. glTF로 내보내면 three.js에서 Y가 위, 앞이 +Z가 된다.
치수는 src/keyboard/keycapGeometry.ts, keyboard.ts 와 맞춘다.
"""
import math
import os
import sys

import bpy  # bmesh 보다 먼저 불러와야 한다
import bmesh

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'models', 'keyboard.glb')

U = 1.905
GAP = 0.09
# SA 프로파일 근사: 키캡이 높고 둥글며 윗면이 구형으로 파였다. src/keyboard/keycapGeometry.ts 의 SA 와 같은 값.
TOP_INSET = 0.27
DISH = 0.075
ROWS = [(1.3, 9), (1.3, 9), (1.15, 4), (1.1, 0), (1.15, -6), (1.15, -6)]  # (높이, 기울기°) 양수면 뒤가 높다
CAPS = [(1, 0), (1, 1), (2, 1), (1.5, 2), (1, 2), (1.75, 3), (1, 3), (2.25, 3), (2.25, 4), (1, 4), (1.75, 4), (1.25, 5), (6.25, 5), (1, 5)]

LAYOUT_W, LAYOUT_H = 16, 6.25
BEZEL = 1.1
CASE_H = 2.0
PLATE_Y = 1.05


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    return m


def finish(obj, smooth_angle=35):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    for mod in list(obj.modifiers):  # shade_smooth_by_angle 가 모디파이어를 붙이는 버전 대비
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)


def new_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def keycap(width_u, row):
    h, tilt_deg = ROWS[row]
    tan_t = math.tan(math.radians(tilt_deg))
    w_bot, d_bot = width_u * U - GAP * 2, U - GAP * 2
    w_top, d_top = w_bot - TOP_INSET * 2, d_bot - TOP_INSET * 2 - 0.06
    y_shift = 0.06  # 윗면이 뒤로 살짝 치우침
    dish = DISH * (min(1, 1.2 / width_u + 0.3) if width_u > 2 else 1)

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    # 위 / 아래 면 나누기
    for v in bm.verts:
        top = v.co.z > 0
        if top:
            v.co.x *= w_top
            v.co.y = v.co.y * d_top + y_shift
            v.co.z = 0
        else:
            v.co.x *= w_bot
            v.co.y *= d_bot
            v.co.z = -h
    # 윗면을 격자로 쪼개 오목하게 만든다
    bm.faces.ensure_lookup_table()
    top_face = max(bm.faces, key=lambda f: f.calc_center_median().z)
    edges = list(top_face.edges)
    nx = max(6, int(round(width_u * 6)))
    long_edges = [e for e in edges if abs(e.verts[0].co.x - e.verts[1].co.x) > 1e-4]
    short_edges = [e for e in edges if e not in long_edges]
    bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=nx, use_grid_fill=False)
    bm.faces.ensure_lookup_table()
    top_face = max(bm.faces, key=lambda f: f.calc_center_median().z)
    bmesh.ops.subdivide_edges(bm, edges=[e for e in top_face.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > 1e-4], cuts=6, use_grid_fill=True)
    for v in bm.verts:
        if abs(v.co.z) < 1e-5:
            xn = min(1, abs(v.co.x) / (w_top / 2))
            yn = min(1, abs(v.co.y - y_shift) / (d_top / 2))
            # 구형 오목면: 가운데가 가장 깊고 네 변으로 갈수록 얕다
            v.co.z -= dish * max(0.0, 1 - (xn * xn + yn * yn) * 0.5) * (1 - xn ** 8) * (1 - yn ** 8)
            v.co.z += tan_t * (v.co.y - y_shift)
    # 옆면 기울기를 윗면에 맞춘다(위쪽 꼭짓점만 이미 움직였으므로 그대로 둔다)
    obj = new_obj(f'cap_{width_u:g}_{row}'.replace('.', 'p'), bm)  # glTF 이름에 점을 쓰면 three가 지운다
    obj.data.materials.append(material('keycap'))

    bev = obj.modifiers.new('bevel', 'BEVEL')
    bev.width = 0.2
    bev.segments = 6
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(40)
    bev.profile = 0.68
    wn = obj.modifiers.new('wn', 'WEIGHTED_NORMAL')
    wn.keep_sharp = False
    finish(obj, 50)
    return obj


def rounded_box(name, w, d, z0, z1, r, seg=10):
    """세로 모서리를 반지름 r로 둥글린 상자"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= w
        v.co.y *= d
        v.co.z = z1 if v.co.z > 0 else z0
    vert_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1e-4]
    bmesh.ops.bevel(bm, geom=vert_edges, offset=r, segments=seg, affect='EDGES', profile=0.5)
    return new_obj(name, bm)


def boolean_diff(obj, cutter):
    mod = obj.modifiers.new('cut', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = cutter
    mod.solver = 'EXACT'
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter)


def edge_bevel(obj, width, seg, angle=30):
    bev = obj.modifiers.new('bevel', 'BEVEL')
    bev.width = width
    bev.segments = seg
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(angle)
    bev.harden_normals = True
    return bev


def case():
    w = LAYOUT_W * U + BEZEL * 2
    d = LAYOUT_H * U + BEZEL * 2
    inner_w, inner_d = LAYOUT_W * U + 0.3, LAYOUT_H * U + 0.3
    split = 0.62  # 위·아래 케이스가 나뉘는 높이

    # 위 케이스: 바닥은 split, 윗면은 CASE_H, 안쪽은 보강판까지 파인 우물
    top = rounded_box('case_top', w, d, split, CASE_H, 0.9, 12)
    top.data.materials.append(material('case'))
    top.data.materials.append(material('chamfer'))
    # 윗면 바깥 테두리를 45도로 깎아 반짝이는 띠(다이아몬드 컷)를 만든다
    bm = bmesh.new()
    bm.from_mesh(top.data)
    rim = [e for e in bm.edges if all(abs(v.co.z - CASE_H) < 1e-4 for v in e.verts) and all(len(f.verts) > 4 or abs(f.normal.z) < 0.5 for f in e.link_faces)]
    res = bmesh.ops.bevel(bm, geom=rim, offset=0.22, segments=1, affect='EDGES', profile=0.5)
    for f in res['faces']:
        f.material_index = 1
    bm.to_mesh(top.data)
    bm.free()
    well = rounded_box('well', inner_w, inner_d, PLATE_Y - 0.4, CASE_H + 1, 0.25, 6)
    boolean_diff(top, well)
    edge_bevel(top, 0.12, 4)
    finish(top, 30)

    # 아래 케이스: 살짝 안으로 들어가 있어 두 조각 사이에 가는 홈이 보인다
    bottom = rounded_box('case_bottom', w - 0.1, d - 0.1, 0.0, split - 0.03, 0.86, 12)
    bottom.data.materials.append(material('case_bottom'))
    edge_bevel(bottom, 0.1, 3)
    finish(bottom, 30)

    # 보강판
    plate = rounded_box('plate', inner_w - 0.05, inner_d - 0.05, PLATE_Y, PLATE_Y + 0.15, 0.2, 4)
    plate.data.materials.append(material('plate'))
    edge_bevel(plate, 0.03, 1)
    finish(plate, 30)

    # 고무 받침 4개
    for i, (sx, sy) in enumerate([(-1, -1), (1, -1), (-1, 1), (1, 1)]):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.55, depth=0.12, vertices=32, location=(sx * (w / 2 - 1.6), sy * (d / 2 - 1.4), -0.06))
        foot = bpy.context.active_object
        foot.name = f'foot_{i}'
        foot.data.materials.append(material('foot'))
        edge_bevel(foot, 0.04, 2)
        finish(foot, 30)


def main():
    reset()
    for wu, row in CAPS:
        o = keycap(wu, row)
        o.location = (0, 0, 0)
    case()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(OUT), export_format='GLB', export_apply=True, export_yup=True,
                              export_normals=True, export_texcoords=False, export_materials='PLACEHOLDER')
    print('exported', os.path.abspath(OUT), os.path.getsize(OUT))


main()
