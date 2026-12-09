extends Node3D

class TacticalReticle extends Control:
	var aiming := false
	func _draw() -> void:
		var center := size * 0.5
		var gap := 3.0 if aiming else 7.0
		var arm := 8.0 if aiming else 10.0
		var color := Color(0.88, 0.92, 0.80, 0.92)
		draw_line(center + Vector2(-arm-gap,0), center + Vector2(-gap,0), color, 2.0, true)
		draw_line(center + Vector2(gap,0), center + Vector2(arm+gap,0), color, 2.0, true)
		draw_line(center + Vector2(0,-arm-gap), center + Vector2(0,-gap), color, 2.0, true)
		draw_line(center + Vector2(0,gap), center + Vector2(0,arm+gap), color, 2.0, true)
		draw_circle(center, 1.5, color)

class TacticalMap extends Control:
	var player_marker := Vector2(0.5,0.5)
	var extraction_marker := Vector2(0.85,0.15)
	var hostile_markers: Array[Vector2] = []
	func set_markers(player_pos: Vector2, hostiles: Array[Vector2]) -> void:
		player_marker = player_pos
		hostile_markers = hostiles
		queue_redraw()
	func _draw() -> void:
		var bounds := Rect2(Vector2.ZERO, size)
		draw_rect(bounds, Color(0.025,0.045,0.04,0.92), true)
		draw_rect(bounds, Color(0.68,0.72,0.55,0.9), false, 2.0)
		for i in range(1,4):
			var p := size.x * float(i) / 4.0
			draw_line(Vector2(p,3), Vector2(p,size.y-3), Color(0.35,0.43,0.36,0.42), 1.0)
			draw_line(Vector2(3,p), Vector2(size.x-3,p), Color(0.35,0.43,0.36,0.42), 1.0)
		var ex := Vector2(extraction_marker.x*size.x, extraction_marker.y*size.y)
		draw_circle(ex, 7.0, Color(0.12,0.9,0.52))
		draw_arc(ex, 11.0, 0.0, TAU, 32, Color(0.12,0.9,0.52,0.8), 1.5)
		for marker in hostile_markers:
			draw_circle(Vector2(marker.x*size.x,marker.y*size.y), 3.5, Color(0.95,0.28,0.18))
		draw_circle(Vector2(player_marker.x*size.x,player_marker.y*size.y), 5.0, Color(0.92,0.94,0.78))
		draw_circle(Vector2(player_marker.x*size.x,player_marker.y*size.y), 8.0, Color(0.92,0.94,0.78,0.28), false, 1.2)

const WORLD_SIZE := 72.0
const ENEMY_COUNT := 8
var player: CharacterBody3D
var camera: Camera3D
var camera_pivot: Node3D
var yaw := 0.0
var pitch := -0.18
var move_touch := Vector2.ZERO
var look_touch := -1
var move_touch_id := -1
var fire_held := false
var fire_cooldown := 0.0
var hp := 100.0
var ammo := 30
var reserve := 120
var kills := 0
var loot := 0
var raid_over := false
var menu_open := true
var menu_layer: CanvasLayer
var joystick_ring: Panel
var joystick_dot: Panel
var aiming := false
var tactical_map: TacticalMap
var reticle: TacticalReticle
var message := "CLEAR THE SECTOR  •  FIND LOOT  •  EXTRACT"
var enemies: Array[CharacterBody3D] = []
var crates: Array[Node3D] = []
var hud: CanvasLayer
var status_label: Label
var hp_bar: ProgressBar
var ammo_label: Label
var action_button: Button
var joystick_center := Vector2.ZERO
var joystick_knob := Vector2.ZERO
var screen_size := Vector2.ZERO
var rng := RandomNumberGenerator.new()
var animation_clock := 0.0
var weapon_recoil := 0.0

func _ready() -> void:
	rng.randomize()
	_build_environment()
	_build_environment_details()
	_build_city_landmarks()
	_build_player()
	_spawn_enemies()
	_spawn_loot()
	_build_hud()
	_build_menu()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _mat(color: Color, roughness := 0.85) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	return m

func _box(parent: Node3D, pos: Vector3, size: Vector3, color: Color, collision := true) -> MeshInstance3D:
	var body := StaticBody3D.new() if collision else Node3D.new()
	body.position = pos
	parent.add_child(body)
	var mesh := BoxMesh.new()
	mesh.size = size
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = _mat(color)
	body.add_child(mi)
	if collision:
		var shape := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = size
		shape.shape = box
		body.add_child(shape)
	return mi

func _build_environment() -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_SKY
	e.sky = Sky.new()
	var sky_material := ProceduralSkyMaterial.new()
	sky_material.sky_top_color = Color(0.12, 0.19, 0.22)
	sky_material.sky_horizon_color = Color(0.52, 0.57, 0.53)
	sky_material.ground_bottom_color = Color(0.10, 0.13, 0.12)
	sky_material.ground_horizon_color = Color(0.31, 0.35, 0.31)
	sky_material.sun_angle_max = 18.0
	e.sky.sky_material = sky_material
	e.fog_enabled = true
	e.fog_light_color = Color(0.48, 0.55, 0.52)
	e.fog_density = 0.006
	e.fog_sky_affect = 0.35
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.62, 0.69, 0.72)
	e.ambient_light_energy = 0.78
	e.reflected_light_source = Environment.REFLECTION_SOURCE_BG
	e.tonemap_exposure = 1.05
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.environment = e
	add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, -28, 0)
	sun.light_energy = 1.15
	sun.shadow_enabled = true
	add_child(sun)
	_box(self, Vector3(0, -0.55, 0), Vector3(WORLD_SIZE, 1, WORLD_SIZE), Color(0.22, 0.29, 0.25))
	# Roads, concrete pads and low-poly industrial cover.
	_box(self, Vector3(0, -0.015, 2), Vector3(9, 0.04, WORLD_SIZE), Color(0.28, 0.31, 0.29), false)
	for i in range(26):
		var x := rng.randf_range(-31, 31)
		var z := rng.randf_range(-31, 31)
		if Vector2(x, z).length() < 9.0:
			continue
		var h := rng.randf_range(1.2, 3.8)
		var w := rng.randf_range(2.0, 5.0)
		var d := rng.randf_range(2.0, 5.0)
		_box(self, Vector3(x, h * 0.5, z), Vector3(w, h, d), [Color(0.30,0.34,0.33),Color(0.38,0.35,0.29),Color(0.24,0.30,0.29)][i % 3])
		_box(self, Vector3(x, h + 0.08, z), Vector3(w + 0.25, 0.16, d + 0.25), Color(0.17,0.22,0.22))
	# Scattered barriers and light poles.
	for i in range(12):
		var x := rng.randf_range(-29, 29)
		var z := rng.randf_range(-29, 29)
		_box(self, Vector3(x, 0.55, z), Vector3(2.7, 1.1, 0.55), Color(0.45,0.43,0.32))
	# Extraction pad is marked by a bright ring and beacon.
	var pad := _box(self, Vector3(25, 0.025, 25), Vector3(12, 0.08, 12), Color(0.12,0.30,0.22), false)
	var ring := MeshInstance3D.new()
	var cylinder := CylinderMesh.new()
	cylinder.top_radius = 5.8
	cylinder.bottom_radius = 5.8
	cylinder.height = 0.05
	ring.mesh = cylinder
	ring.material_override = _mat(Color(0.12,0.85,0.45), 0.35)
	ring.position = Vector3(25, 0.12, 25)
	add_child(ring)
	_box(self, Vector3(25, 2.2, 25), Vector3(0.35, 4.4, 0.35), Color(0.12,0.9,0.46), false)

func _make_soldier(parent: Node3D, hostile := false) -> void:
	if hostile:
		var raider_model := _load_embedded_glb("raider_robot")
		if raider_model:
			raider_model.name = "ScrapRaider"
			raider_model.scale = Vector3(1.0, 1.0, 1.0)
			raider_model.position.y = 0.0
			parent.add_child(raider_model)
			return
	var uniform := Color(0.20,0.27,0.20) if not hostile else Color(0.34,0.12,0.10)
	var armor := Color(0.075,0.105,0.09) if not hostile else Color(0.19,0.075,0.065)
	var fabric := Color(0.31,0.34,0.24) if not hostile else Color(0.43,0.19,0.14)
	_detail_box(parent, Vector3(0,1.12,0), Vector3(0.72,0.82,0.42), uniform)
	_detail_box(parent, Vector3(0,1.18,-0.245), Vector3(0.57,0.52,0.10), armor)
	_detail_box(parent, Vector3(0,1.12,0.30), Vector3(0.42,0.55,0.16), armor)
	# Chest rig pouches, radio, backpack and shoulder armor break up the silhouette.
	for side in [-1.0,0.0,1.0]:
		_detail_box(parent, Vector3(side*0.17,1.12,-0.315), Vector3(0.13,0.17,0.055), fabric)
	_detail_box(parent, Vector3(-0.31,1.30,0.28), Vector3(0.22,0.42,0.16), armor)
	_detail_box(parent, Vector3(-0.31,1.48,0.28), Vector3(0.25,0.10,0.18), fabric)
	_detail_box(parent, Vector3(-0.44,1.50,0.02), Vector3(0.28,0.20,0.30), armor)
	_detail_box(parent, Vector3(0.44,1.50,0.02), Vector3(0.28,0.20,0.30), armor)
	_detail_box(parent, Vector3(0,1.46,0.36), Vector3(0.43,0.54,0.24), uniform)
	_detail_box(parent, Vector3(0,1.52,0.49), Vector3(0.28,0.20,0.08), armor)
	_detail_box(parent, Vector3(-0.40,1.12,0), Vector3(0.22,0.68,0.25), uniform)
	_detail_box(parent, Vector3(0.40,1.12,0), Vector3(0.22,0.68,0.25), uniform)
	var head := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = 0.245
	sphere.height = 0.49
	head.mesh = sphere
	head.material_override = _mat(Color(0.60,0.48,0.35))
	head.position = Vector3(0,1.86,0)
	parent.add_child(head)
	var helmet := MeshInstance3D.new()
	var helmet_mesh := SphereMesh.new()
	helmet_mesh.radius = 0.265
	helmet_mesh.height = 0.30
	helmet.mesh = helmet_mesh
	helmet.material_override = _mat(armor)
	helmet.position = Vector3(0,2.02,0.015)
	parent.add_child(helmet)
	_detail_box(parent, Vector3(0,1.83,-0.205), Vector3(0.34,0.10,0.08), fabric)
	_detail_box(parent, Vector3(0,1.88,-0.238), Vector3(0.31,0.07,0.035), Color(0.035,0.07,0.075))
	_detail_box(parent, Vector3(0,2.12,0.02), Vector3(0.12,0.08,0.25), fabric)
	for side in [-1.0,1.0]:
		var leg := MeshInstance3D.new()
		var leg_mesh := CapsuleMesh.new()
		leg_mesh.radius = 0.15
		leg_mesh.height = 0.76
		leg.mesh = leg_mesh
		leg.material_override = _mat(uniform)
		leg.position = Vector3(side*0.20,0.43,0.015)
		parent.add_child(leg)
		_detail_box(parent, Vector3(side*0.20,0.12,-0.045), Vector3(0.29,0.22,0.43), armor)
		_detail_box(parent, Vector3(side*0.43,1.28,-0.015), Vector3(0.20,0.42,0.22), fabric)


func _build_city_landmarks() -> void:
	# A readable extraction-shooter arena: industrial blocks, loading bays and cover lanes.
	for i in range(8):
		var x := -28.0 + float(i) * 8.0
		_box(self, Vector3(x, 2.1, -31), Vector3(6.8, 4.2, 3.2), Color(0.24,0.29,0.29))
		_box(self, Vector3(x, 4.25, -31), Vector3(7.0, 0.22, 3.4), Color(0.12,0.17,0.18))
		for j in range(3):
			_box(self, Vector3(x - 2.0 + float(j)*2.0, 2.1, -29.34), Vector3(1.15,1.55,0.08), Color(0.075,0.12,0.13), false)
	# Shipping containers on opposite sides of the central street.
	for i in range(6):
		var x := -25.0 + float(i)*10.0
		var z := 13.0 if i % 2 == 0 else -9.0
		_box(self, Vector3(x,1.25,z), Vector3(5.6,2.5,2.5), Color(0.25,0.34,0.31) if i%2==0 else Color(0.39,0.25,0.17))
		for rib in range(7):
			_box(self, Vector3(x-2.55+float(rib)*0.85,1.25,z-1.27), Vector3(0.055,2.28,0.055), Color(0.12,0.17,0.16), false)
	# Concrete jersey barriers, road lights and hazard stripes.
	for i in range(10):
		var x := -27.0 + float(i)*6.0
		_box(self, Vector3(x,0.58,3.0), Vector3(2.5,1.16,0.72), Color(0.42,0.43,0.38))
		_box(self, Vector3(x,1.08,2.62), Vector3(0.38,0.12,0.04), Color(0.85,0.61,0.20), false)
	for x in [-34.0,34.0]:
		for z in [-26.0,0.0,26.0]:
			_box(self, Vector3(x,3.8,z), Vector3(0.18,7.6,0.18), Color(0.10,0.13,0.13), false)
			_box(self, Vector3(x,7.55,z), Vector3(1.2,0.16,0.55), Color(0.78,0.72,0.52), false)
	# Imported CC0 industrial architecture creates a more distinctive skyline.
	var structure_a := _load_embedded_glb("industrial_building_a")
	if structure_a:
		structure_a.position = Vector3(-23,0,-22)
		structure_a.scale = Vector3(2.2,2.2,2.2)
		add_child(structure_a)
	var structure_c := _load_embedded_glb("industrial_building_c")
	if structure_c:
		structure_c.position = Vector3(22,0,-23)
		structure_c.scale = Vector3(2.0,2.0,2.0)
		add_child(structure_c)
	# A visible elevated radio mast gives the skyline a focal point.
	for y in [1.0,2.0,3.0,4.0,5.0,6.0,7.0]:
		_box(self, Vector3(-31,y,-5), Vector3(0.16,0.95,0.16), Color(0.15,0.19,0.18), false)
	_box(self, Vector3(-31,7.5,-5), Vector3(1.4,0.18,1.4), Color(0.55,0.39,0.19), false)

func _build_weapon_viewmodel() -> void:
	var weapon := Node3D.new()
	weapon.name = "RifleViewModel"
	weapon.position = Vector3(0.36,1.35,-0.20)
	weapon.rotation.y = PI * 0.5
	player.add_child(weapon)
	var imported_rifle := _load_embedded_glb("assault_rifle")
	if imported_rifle:
		imported_rifle.name = "DetailedAssaultRifle"
		imported_rifle.scale = Vector3(0.58,0.58,0.58)
		weapon.add_child(imported_rifle)
	else:
		_detail_box(weapon, Vector3(0,0,0), Vector3(0.13,0.15,0.66), Color(0.075,0.09,0.085))
		_detail_box(weapon, Vector3(0,0,-0.46), Vector3(0.075,0.075,0.43), Color(0.035,0.045,0.043))
		_detail_box(weapon, Vector3(0,-0.13,-0.02), Vector3(0.095,0.26,0.15), Color(0.12,0.13,0.11))
		_detail_box(weapon, Vector3(0,0.12,-0.06), Vector3(0.10,0.07,0.22), Color(0.025,0.03,0.028))
		_detail_box(weapon, Vector3(0,0.10,-0.28), Vector3(0.08,0.06,0.10), Color(0.16,0.19,0.17))
	var flash := OmniLight3D.new()
	flash.name = "MuzzleFlash"
	flash.light_color = Color(1.0,0.62,0.22)
	flash.light_energy = 0.0
	flash.omni_range = 5.0
	flash.position = Vector3(0.82,0,0)
	weapon.add_child(flash)
	weapon.set_meta("flash", flash)

func _muzzle_flash() -> void:
	if not is_instance_valid(camera):
		return
	var weapon := player.get_node_or_null("RifleViewModel") as Node3D
	if weapon == null:
		return
	var flash := weapon.get_meta("flash") as OmniLight3D
	if flash:
		flash.light_energy = 2.8
		get_tree().create_timer(0.055).timeout.connect(func():
			if is_instance_valid(flash):
				flash.light_energy = 0.0
		)
	weapon_recoil = 0.075

func _build_player() -> void:
	player = CharacterBody3D.new()
	player.position = Vector3(0, 0.1, 8)
	player.name = "Player"
	add_child(player)
	var shape := CollisionShape3D.new()
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.42
	capsule.height = 1.9
	shape.shape = capsule
	shape.position.y = 0.95
	player.add_child(shape)
	_make_soldier(player)
	camera_pivot = Node3D.new()
	camera_pivot.position = Vector3(0, 1.55, 0)
	camera_pivot.rotation.y = yaw
	player.add_child(camera_pivot)
	var spring := SpringArm3D.new()
	spring.spring_length = 5.2
	spring.margin = 0.2
	camera_pivot.add_child(spring)
	camera = Camera3D.new()
	camera.current = true
	camera.fov = 75
	spring.add_child(camera)
	camera.position = Vector3(0, 0.3, 0)
	_build_weapon_viewmodel()

func _spawn_enemies() -> void:
	for i in ENEMY_COUNT:
		var bot := CharacterBody3D.new()
		bot.name = "Raider_%02d" % i
		var angle := TAU * float(i) / ENEMY_COUNT
		bot.position = Vector3(cos(angle) * rng.randf_range(17, 28), 0.1, sin(angle) * rng.randf_range(17, 28))
		add_child(bot)
		var shape := CollisionShape3D.new()
		var capsule := CapsuleShape3D.new()
		capsule.radius = 0.43
		capsule.height = 1.8
		shape.shape = capsule
		shape.position.y = 0.9
		bot.add_child(shape)
		_make_soldier(bot, true)
		bot.set_meta("hp", 100.0)
		bot.set_meta("attack", 0.0)
		enemies.append(bot)

func _spawn_loot() -> void:
	for i in 10:
		var crate := StaticBody3D.new()
		crate.position = Vector3(rng.randf_range(-28, 28), 0.55, rng.randf_range(-28, 28))
		if Vector2(crate.position.x, crate.position.z).length() < 8:
			crate.position.x += 13
		add_child(crate)
		var mesh := MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = Vector3(1.2, 1.0, 1.0)
		mesh.mesh = box
		mesh.material_override = _mat(Color(0.55,0.37,0.18))
		crate.add_child(mesh)
		var lid := MeshInstance3D.new()
		var lid_mesh := BoxMesh.new()
		lid_mesh.size = Vector3(1.28,0.16,1.06)
		lid.mesh = lid_mesh
		lid.material_override = _mat(Color(0.78,0.57,0.28))
		lid.position.y = 0.55
		crate.add_child(lid)
		crates.append(crate)

func _build_hud() -> void:
	hud = CanvasLayer.new()
	add_child(hud)
	var panel := ColorRect.new()
	panel.color = Color(0.025,0.045,0.045,0.78)
	panel.position = Vector2(18,16)
	panel.size = Vector2(390,94)
	hud.add_child(panel)
	var title := Label.new()
	title.text = "IRON FRONTIER  /  BLOCK OPS"
	title.position = Vector2(32,20)
	title.add_theme_font_size_override("font_size", 22)
	title.add_theme_color_override("font_color", Color(0.92,0.94,0.87))
	hud.add_child(title)
	status_label = Label.new()
	status_label.position = Vector2(32,53)
	status_label.text = message
	status_label.add_theme_font_size_override("font_size", 15)
	status_label.add_theme_color_override("font_color", Color(0.95,0.68,0.34))
	hud.add_child(status_label)
	hp_bar = ProgressBar.new()
	hp_bar.position = Vector2(18,120)
	hp_bar.size = Vector2(240,20)
	hp_bar.max_value = 100
	hp_bar.value = hp
	hud.add_child(hp_bar)
	ammo_label = Label.new()
	ammo_label.position = Vector2(-190,22)
	ammo_label.anchor_left = 1.0
	ammo_label.anchor_right = 1.0
	ammo_label.add_theme_font_size_override("font_size", 25)
	ammo_label.add_theme_color_override("font_color", Color(1.0,0.82,0.48))
	hud.add_child(ammo_label)
	tactical_map = TacticalMap.new()
	tactical_map.position = Vector2(-170,60)
	tactical_map.size = Vector2(142,142)
	tactical_map.anchor_left = 1.0
	tactical_map.anchor_right = 1.0
	hud.add_child(tactical_map)
	# Keep the aiming reference centered and independent from touch-button hit areas.
	reticle = TacticalReticle.new()
	reticle.position = Vector2(-26, -26)
	reticle.size = Vector2(52, 52)
	reticle.anchor_left = 0.5
	reticle.anchor_top = 0.5
	reticle.anchor_right = 0.5
	reticle.anchor_bottom = 0.5
	reticle.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(reticle)
	var fire_btn := _button("FIRE", Vector2(-150,-170), Vector2(118,100))
	fire_btn.anchor_left = 1.0
	fire_btn.anchor_top = 1.0
	fire_btn.anchor_right = 1.0
	fire_btn.anchor_bottom = 1.0
	fire_btn.button_down.connect(func(): fire_held = true)
	fire_btn.button_up.connect(func(): fire_held = false)
	hud.add_child(fire_btn)
	var action := _button("LOOT / EXTRACT", Vector2(-285,-62), Vector2(240,48))
	action.anchor_left = 1.0
	action.anchor_top = 1.0
	action.anchor_right = 1.0
	action.anchor_bottom = 1.0
	action.pressed.connect(_interact)
	action_button = action
	hud.add_child(action)
	var aim_btn := _button("AIM", Vector2(-285,-120), Vector2(112,44))
	aim_btn.anchor_left = 1.0
	aim_btn.anchor_top = 1.0
	aim_btn.anchor_right = 1.0
	aim_btn.anchor_bottom = 1.0
	aim_btn.pressed.connect(_toggle_aim)
	hud.add_child(aim_btn)
	var reload_btn := _button("RELOAD", Vector2(-160,-220), Vector2(125,42))
	reload_btn.anchor_left = 1.0
	reload_btn.anchor_top = 1.0
	reload_btn.anchor_right = 1.0
	reload_btn.anchor_bottom = 1.0
	reload_btn.pressed.connect(_reload)
	hud.add_child(reload_btn)
	joystick_ring = Panel.new()
	joystick_ring.size = Vector2(132,132)
	joystick_ring.visible = false
	var ring_style := StyleBoxFlat.new()
	ring_style.bg_color = Color(0.06,0.11,0.10,0.36)
	ring_style.border_color = Color(0.78,0.80,0.70,0.62)
	ring_style.set_border_width_all(3)
	ring_style.set_corner_radius_all(66)
	joystick_ring.add_theme_stylebox_override("panel",ring_style)
	hud.add_child(joystick_ring)
	joystick_dot = Panel.new()
	joystick_dot.position = Vector2(45,45)
	joystick_dot.size = Vector2(42,42)
	var dot_style := StyleBoxFlat.new()
	dot_style.bg_color = Color(0.73,0.78,0.64,0.78)
	dot_style.border_color = Color(0.93,0.91,0.78,0.9)
	dot_style.set_border_width_all(2)
	dot_style.set_corner_radius_all(21)
	joystick_dot.add_theme_stylebox_override("panel",dot_style)
	joystick_ring.add_child(joystick_dot)
	var hint := Label.new()
	hint.text = "LEFT: MOVE     RIGHT: LOOK     WASD + MOUSE ON PC"
	hint.position = Vector2(22,-28)
	hint.anchor_top = 1.0
	hint.anchor_bottom = 1.0
	hint.add_theme_font_size_override("font_size", 13)
	hint.add_theme_color_override("font_color", Color(0.78,0.84,0.78,0.85))
	hud.add_child(hint)
	_update_hud()

func _button(caption: String, pos: Vector2, size: Vector2) -> Button:
	var b := Button.new()
	b.text = caption
	b.position = pos
	b.size = size
	b.add_theme_font_size_override("font_size", 18)
	b.add_theme_color_override("font_color", Color(0.95,0.94,0.86))
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.035,0.085,0.075,0.94)
	style.border_color = Color(0.68,0.72,0.54)
	style.set_border_width_all(2)
	style.set_corner_radius_all(12)
	style.set_shadow_color(Color(0,0,0,0.45))
	style.shadow_size = 5
	b.add_theme_stylebox_override("normal", style)
	var hover := style.duplicate()
	hover.bg_color = Color(0.13,0.23,0.17,0.98)
	b.add_theme_stylebox_override("hover", hover)
	b.add_theme_stylebox_override("pressed", hover)
	return b


func _menu_button(caption: String, pos: Vector2, size: Vector2, primary := false) -> Button:
	var b := Button.new()
	b.text = caption
	b.position = pos
	b.size = size
	b.add_theme_font_size_override("font_size", 21 if primary else 17)
	b.add_theme_color_override("font_color", Color(0.96,0.96,0.88))
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.32,0.49,0.30,0.97) if primary else Color(0.055,0.085,0.075,0.95)
	style.border_color = Color(0.76,0.70,0.43) if primary else Color(0.32,0.43,0.34)
	style.set_border_width_all(2)
	style.set_corner_radius_all(8)
	b.add_theme_stylebox_override("normal", style)
	var hover := style.duplicate()
	hover.bg_color = Color(0.40,0.58,0.34,1.0)
	b.add_theme_stylebox_override("hover", hover)
	b.add_theme_stylebox_override("pressed", hover)
	return b

func _build_menu() -> void:
	menu_layer = CanvasLayer.new()
	menu_layer.layer = 10
	add_child(menu_layer)
	var shade := ColorRect.new()
	shade.color = Color(0.015,0.025,0.023,0.84)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	menu_layer.add_child(shade)
	var panel := ColorRect.new()
	panel.color = Color(0.035,0.065,0.052,0.97)
	panel.position = Vector2(0,0)
	panel.size = Vector2(510,720)
	menu_layer.add_child(panel)
	var accent := ColorRect.new()
	accent.color = Color(0.72,0.58,0.30,1)
	accent.position = Vector2(500,0)
	accent.size = Vector2(5,720)
	menu_layer.add_child(accent)
	var eyebrow := Label.new()
	eyebrow.text = "TACTICAL EXTRACTION  /  SEASON 01"
	eyebrow.position = Vector2(54,112)
	eyebrow.add_theme_font_size_override("font_size",15)
	eyebrow.add_theme_color_override("font_color",Color(0.73,0.68,0.48))
	menu_layer.add_child(eyebrow)
	var title := Label.new()
	title.text = "IRON\nFRONTIER"
	title.position = Vector2(48,148)
	title.add_theme_font_size_override("font_size",64)
	title.add_theme_color_override("font_color",Color(0.93,0.94,0.85))
	menu_layer.add_child(title)
	var subtitle := Label.new()
	subtitle.text = "BLOCK OPS"
	subtitle.position = Vector2(56,292)
	subtitle.add_theme_font_size_override("font_size",24)
	subtitle.add_theme_color_override("font_color",Color(0.77,0.62,0.34))
	menu_layer.add_child(subtitle)
	var line := ColorRect.new()
	line.color = Color(0.34,0.43,0.31)
	line.position = Vector2(56,344)
	line.size = Vector2(350,2)
	menu_layer.add_child(line)
	var desc := Label.new()
	desc.text = "ENTER THE HOT ZONE.\nSECURE SUPPLIES. ELIMINATE RAIDERS.\nREACH EXTRACTION TO SURVIVE."
	desc.position = Vector2(56,370)
	desc.add_theme_font_size_override("font_size",16)
	desc.add_theme_color_override("font_color",Color(0.75,0.79,0.72))
	menu_layer.add_child(desc)
	var play := _menu_button("DEPLOY  >", Vector2(56,490), Vector2(350,68), true)
	play.pressed.connect(_start_game)
	menu_layer.add_child(play)
	var controls := _menu_button("HOW TO PLAY", Vector2(56,572), Vector2(350,48))
	controls.pressed.connect(func(): desc.text = "LEFT THUMB: MOVE\nRIGHT SIDE: LOOK AROUND\nFIRE: SHOOT  •  RELOAD: REFILL\nLOOT / EXTRACT: INTERACT")
	menu_layer.add_child(controls)
	var version := Label.new()
	version.text = "FIELD BUILD  •  MOBILE / PC"
	version.position = Vector2(56,666)
	version.add_theme_font_size_override("font_size",12)
	version.add_theme_color_override("font_color",Color(0.52,0.59,0.52))
	menu_layer.add_child(version)
	var op := Label.new()
	op.text = "OPERATION: IRON DISTRICT"
	op.position = Vector2(590,560)
	op.add_theme_font_size_override("font_size",21)
	op.add_theme_color_override("font_color",Color(0.91,0.91,0.82))
	menu_layer.add_child(op)
	var details := Label.new()
	details.text = "HOSTILE SECTOR  /  8 RAIDERS\nMISSION: LOOT AND EXTRACT"
	details.position = Vector2(592,600)
	details.add_theme_font_size_override("font_size",15)
	details.add_theme_color_override("font_color",Color(0.75,0.78,0.70))
	menu_layer.add_child(details)

func _start_game() -> void:
	menu_open = false
	if is_instance_valid(menu_layer):
		menu_layer.queue_free()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED if not OS.has_feature("android") else Input.MOUSE_MODE_VISIBLE

func _input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		yaw -= event.relative.x * 0.003
		pitch = clampf(pitch - event.relative.y * 0.002, -0.65, 0.2)
		_update_camera_rotation()
	elif event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		if event.pressed:
			if event.position.x < get_viewport().get_visible_rect().size.x * 0.42:
				move_touch_id = event.index
				joystick_center = event.position
				joystick_knob = event.position
				if is_instance_valid(joystick_ring):
					joystick_ring.position = event.position - Vector2(66,66)
					joystick_ring.visible = true
					joystick_dot.position = Vector2(45,45)
			else:
				look_touch = event.index
		else:
			if event.index == move_touch_id:
				move_touch_id = -1
				move_touch = Vector2.ZERO
				if is_instance_valid(joystick_ring):
					joystick_ring.visible = false
			if event.index == look_touch:
				look_touch = -1
	elif event is InputEventScreenDrag:
		if event.index == move_touch_id:
			var drag_delta: Vector2 = event.position - joystick_center
			move_touch = drag_delta.limit_length(65) / 65.0
			joystick_knob = joystick_center + move_touch * 65.0
			if is_instance_valid(joystick_dot):
				joystick_dot.position = Vector2(45,45) + move_touch * 35.0
		elif event.index == look_touch:
			yaw -= event.relative.x * 0.006
			pitch = clampf(pitch - event.relative.y * 0.004, -0.65, 0.2)
			_update_camera_rotation()

func _update_camera_rotation() -> void:
	if is_instance_valid(camera_pivot):
		camera_pivot.rotation = Vector3(pitch, yaw - player.rotation.y if is_instance_valid(player) else yaw, camera_pivot.rotation.z)


func _process(delta: float) -> void:
	animation_clock += delta
	weapon_recoil = move_toward(weapon_recoil, 0.0, delta * 3.8)
	if is_instance_valid(player):
		var weapon := player.get_node_or_null("RifleViewModel") as Node3D
		if weapon:
			var moving := Vector2(player.velocity.x, player.velocity.z).length() > 0.5
			var gait := sin(animation_clock * 10.5) if moving and not menu_open else 0.0
			weapon.position.y = 1.35 + absf(gait) * 0.025
			weapon.position.x = 0.36 + gait * 0.018
			weapon.position.z = -0.20 + weapon_recoil
		if is_instance_valid(camera_pivot) and not menu_open:
			var strafe := Input.get_action_strength("move_right") - Input.get_action_strength("move_left")
			camera_pivot.rotation.z = lerpf(camera_pivot.rotation.z, -strafe * 0.025, delta * 5.0)

func _physics_process(delta: float) -> void:
	if menu_open or raid_over or not is_instance_valid(player):
		return
	var input_vec := Vector2(
		Input.get_action_strength("move_right") - Input.get_action_strength("move_left"),
		Input.get_action_strength("move_back") - Input.get_action_strength("move_forward")
	)
	if move_touch.length() > 0.08:
		input_vec = move_touch
	input_vec = input_vec.limit_length(1.0)
	var forward := Vector3(sin(yaw), 0, -cos(yaw))
	var right := Vector3(cos(yaw), 0, sin(yaw))
	var direction := (right * input_vec.x + forward * input_vec.y).normalized()
	player.velocity.x = direction.x * 5.6
	player.velocity.z = direction.z * 5.6
	player.velocity.y -= 22.0 * delta
	player.move_and_slide()
	if direction.length() > 0.1:
		player.rotation.y = lerp_angle(player.rotation.y, atan2(-direction.x, -direction.z), delta * 10.0)
	_update_camera_rotation()
	_tick_enemies(delta)
	fire_cooldown = maxf(0, fire_cooldown - delta)
	if (fire_held or Input.is_action_pressed("fire")) and fire_cooldown <= 0:
		_shoot()
	if hp <= 0:
		_end_raid(false)
	if Vector2(player.position.x - 25, player.position.z - 25).length() < 5.5:
		message = "EXTRACTION ZONE — PRESS LOOT / EXTRACT"
	_update_hud()

func _tick_enemies(delta: float) -> void:
	for bot in enemies:
		if not is_instance_valid(bot):
			continue
		var to_player := player.global_position - bot.global_position
		var distance := to_player.length()
		var dir := to_player.normalized()
		if distance > 10.5:
			bot.velocity.x = dir.x * 2.15
			bot.velocity.z = dir.z * 2.15
		else:
			bot.velocity.x = 0.0
			bot.velocity.z = 0.0
			bot.rotation.y = atan2(dir.x, dir.z)
			var timer: float = float(bot.get_meta("attack")) - delta
			if timer <= 0.0 and distance < 19.0:
				var shot_from := bot.global_position + Vector3.UP * 1.45
				var shot_to := player.global_position + Vector3.UP * 1.15
				var query := PhysicsRayQueryParameters3D.create(shot_from, shot_to)
				query.exclude = [bot.get_rid()]
				var hit := get_world_3d().direct_space_state.intersect_ray(query)
				if hit and hit.collider == player:
					hp = maxf(0.0, hp - 8.0)
					message = "UNDER FIRE — BREAK LINE OF SIGHT!"
				timer = rng.randf_range(1.0, 1.7)
			bot.set_meta("attack", timer)
		bot.velocity.y -= 22.0 * delta
		bot.move_and_slide()

func _shoot() -> void:
	if ammo <= 0:
		message = "MAGAZINE EMPTY — RELOAD"
		return
	ammo -= 1
	fire_cooldown = 0.12
	_muzzle_flash()
	var origin := camera.global_position
	var direction := -camera.global_transform.basis.z
	var query := PhysicsRayQueryParameters3D.create(origin, origin + direction * 70.0)
	query.exclude = [player.get_rid()]
	var hit := get_world_3d().direct_space_state.intersect_ray(query)
	if hit and hit.collider is CharacterBody3D and hit.collider != player:
		var target := hit.collider as CharacterBody3D
		if enemies.has(target):
			target.set_meta("hp", float(target.get_meta("hp")) - 34.0)
			if float(target.get_meta("hp")) <= 0:
				enemies.erase(target)
				target.queue_free()
				kills += 1
				message = "HOSTILE DOWN — AREA CLEARING"
	_update_hud()

func _toggle_aim() -> void:
	aiming = not aiming
	if is_instance_valid(camera):
		camera.fov = 48.0 if aiming else 75.0
	if is_instance_valid(reticle):
		reticle.aiming = aiming
		reticle.queue_redraw()

func _reload() -> void:
	if ammo >= 30 or reserve <= 0:
		return
	var amount := mini(30 - ammo, reserve)
	ammo += amount
	reserve -= amount
	message = "MAGAZINE RELOADED"

func _interact() -> void:
	if raid_over:
		get_tree().reload_current_scene()
		return
	if Vector2(player.position.x - 25, player.position.z - 25).length() < 6.5:
		_end_raid(true)
		return
	var nearest: Node3D
	var nearest_dist := 3.2
	for crate in crates:
		if not is_instance_valid(crate):
			continue
		var d := player.global_position.distance_to(crate.global_position)
		if d < nearest_dist:
			nearest = crate
			nearest_dist = d
	if nearest:
		nearest.queue_free()
		crates.erase(nearest)
		var found := rng.randi_range(1, 4)
		loot += found
		reserve += rng.randi_range(8, 24)
		message = "SUPPLIES SECURED  +%d LOOT" % found
	else:
		message = "MOVE CLOSER TO A CRATE OR EXTRACTION"

func _end_raid(success: bool) -> void:
	raid_over = true
	message = "RAID SUCCESS — LOOT EXTRACTED" if success else "OPERATOR DOWN — RAID LOST"
	status_label.text = message + "   |   KILLS: %d   LOOT: %d" % [kills, loot]
	action_button.text = "DEPLOY AGAIN"
	action_button.pressed.disconnect(_interact)
	action_button.pressed.connect(func(): get_tree().reload_current_scene())

func _update_hud() -> void:
	if not is_instance_valid(status_label):
		return
	status_label.text = message
	hp_bar.value = hp
	if is_instance_valid(tactical_map) and is_instance_valid(player):
		var player_marker := Vector2((player.position.x + WORLD_SIZE*0.5) / WORLD_SIZE, (WORLD_SIZE*0.5 - player.position.z) / WORLD_SIZE)
		var hostile_markers: Array[Vector2] = []
		for bot in enemies:
			if is_instance_valid(bot):
				hostile_markers.append(Vector2((bot.position.x + WORLD_SIZE*0.5) / WORLD_SIZE, (WORLD_SIZE*0.5 - bot.position.z) / WORLD_SIZE))
		tactical_map.set_markers(player_marker, hostile_markers)
	ammo_label.text = "AMMO  %02d / %03d     KILLS %d     LOOT %d" % [ammo, reserve, kills, loot]
