# 3D-модели (.glb)

Здесь лежат оптимизированные `.glb` модели, которые заменяют или дополняют процедурные 3D-объекты в движке через `src/engine/glbAssets.ts` (`loadNormalizedGlbModel`). Источники: Meshy/T3 для hero-объектов игры и проверенные free/CC0 online asset libraries для экспериментальной трассы Expedition.

## Рекомендуемые слоты

- `sled_hero.glb` — текущие hero-сани Aurora из Meshy T3 Preview: 5 671 треугольник, один baseColor 512×512, без водителя; исходная длина по оси `X`, в игре поворачиваются носом вдоль `+Z`.
- `alpine_chalet.glb` — старая приютная хижина вдали на плато (высота ~5.2 м, вне playable width).
- `canyon_gate.glb` — ледяная/кристаллическая sculptural wall formation для 2-й зоны (высота ~11 м, встроена в стену каньона вне playable corridor).
- `finish_arch.glb` — парадная финишная арка курорта (высота ~15.2 м, широкий проём над трассой).
- `snowy_pine_hero.glb` — снежная low-poly ель для акцентных деревьев у трассы (высота ~7 м).
- `hero_rider.glb` — rigged персонаж в посадке для активного управления санями (рост исходной модели ~1.3 м, содержит анимацию сидячей позы).
- `frozen_waterfall.glb` — замёрзший водопад для стены каньона (высота ~18 м, размещается вне playable width).
- `clock_tower.glb` — башня-маяк альпийской деревни (высота ~11.5 м, размещается вне playable width).
- `ice_bridge.glb` — широкий природный ледяной мост над каньоном (высота ~12 м, проём высоко над трассой).
- `cocoa_fire.glb` — тёплая деревенская сценка костра/какао у края трассы (высота ~2 м, вне playable width).
- `finish_podium.glb` — праздничный деревянный подиум у финиша (высота ~3.2 м, вне playable width).
- `crystal_cluster.glb` — hero-кластер магических ледяных кристаллов каньона (высота ~3.1 м, instanced вне playable width).
- `ice_guardian.glb` — добрый монументальный ледяной страж каньона (высота ~6.4 м, вне playable width).
- `village_spectator.glb` — rigged житель деревни с cheer/wave/victory анимациями для финиша и тёплой точки какао (высота ~1.35 м).
- `snow_fox_mascot.glb` — rigged снежная лиса-маскот у тёплой точки какао (высота ~0.72 м, quadruped idle/sit/sniff/run анимации).
- `village_lantern.glb` — low-poly винтажный фонарь деревни для ключевых точек у входа, какао и финиша (высота ~3.3 м, instanced вне playable width).
- `snowman.glb` — low-poly житель-снеговик у тёплой зоны/финиша (высота ~1.35 м, instanced вне playable width).
- `snow_barricade.glb` — low-poly деревянное снежное укрытие/барьер у обочины плато и деревни (высота ~1.15 м, instanced вне playable width).
- `market_stall.glb` — low-poly деревенская рыночная лавка с тёплыми фонарями и полосатым навесом (высота ~2.75 м, instanced вне playable width).
- `village_tree.glb` — low-poly наряженная снежная деревенская ёлка (высота ~3.7 м, instanced вне playable width).
- `ski_lift_tower.glb` — low-poly старая опора канатного подъёмника с роликами и тросом (высота ~8.4 м, instanced как фоновая опора с частично скрытым основанием вне playable width).
- `tree_grove.glb` — low-poly снежный островок с двумя ёлками и камнями (высота ~4.8 м, instanced вне playable width как цельная сценическая рощица).
- `village_clutter.glb` — low-poly деревенский clutter-кластер: стойка с санями, дрова, бочки и подарочные ящики (высота ~2.1 м, instanced вне playable width).

## Требования под Telegram WebView (60 FPS)

- Формат: binary `.glb` (встроенные текстуры).
- Полигонаж: `3 000 – 8 000` треугольников для саней и арок, до `5 000` для зданий.
- Текстуры: `256x256` для мелких scenic/props и `512x512` для hero/focal assets (PBR BaseColor + Roughness + Normal); 1024 допускается только после отдельной проверки VRAM.
- Ориентация: `Y-up`, передняя часть направлена вдоль `+Z`.

## Экспериментальная трасса Expedition: источники ассетов

Для Expedition используются только выбранные и адаптированные под сцену модели, а не исходные asset pack'и целиком. Все файлы прошли уменьшение геометрии/текстур и meshopt compression; зелёные летние участки Grab3D дополнительно перекрашены в снежную палитру перед экспортом.

### Shuriken Studio Winter Wonderland

`expedition_ice_bridge.glb` — выбранная адаптированная модель из бесплатного набора Shuriken Studio **Winter Wonderland** (`https://shuriken.studio/kits/winter-wonderland`). Источник и условия сохранены в `winter_wonderland_LICENSE.txt`. Лицензия разрешает использование и изменение моделей внутри проектов, включая коммерческие, без обязательного кредита; при этом модели нельзя распространять отдельно как пакет/библиотеку ассетов, выдавать за собственные или утверждать endorsement Shuriken Studio.

### Grab3D Cozy Terrain Kit

Файлы `expedition_grab_*.glb` — выбранные модели из **Grab3D Cozy Terrain Kit** (`https://grab3d.com/kits/cozy-terrain/`), CC0 1.0, direct download без аккаунта. По metadata Grab3D это procedural geometry/textures: генеративный AI не создавал саму геометрию или текстуры напрямую, хотя generator scripts написаны с помощью AI coding assistant. Условия и origin disclosure сохранены в `grab3d_LICENSE.txt`.

Используемые слоты:

- `expedition_grab_glacier.glb` — крупный ледник с трещинами и meltwater lake у открытого ледяного участка.
- `expedition_grab_mountain_range.glb` — дальняя горная цепь для визуальной перспективы.
- `expedition_grab_canyon_wall.glb` и `expedition_grab_cliff_face.glb` — террасированные стены скального коридора.
- `expedition_grab_cave_entrance.glb` — вход/выход ледяной пещеры.
- `expedition_grab_rock_arch.glb` — природная каменная арка над трассой.
- `expedition_grab_iceberg.glb` — icebergs на замёрзшем озере.
- `expedition_grab_waterfall.glb` — крупный stylized waterfall/cascade в ущелье.
- `expedition_grab_snow_drift.glb` — ветровые снежные наметы у кромки трассы.

### 3DAssets.dev Alpine Snow Village

Файлы `expedition_alpine_*.glb` — выбранные модели из **Alpine Snow Village** (`https://3dassets.dev/packs/alpine-snow-village`), CC0 1.0. Примечание по AI-assisted origin сохранено в `3dassets_CC0_LICENSE.txt`.

Используются grand alpine fir, windswept pine, sculpted snowbank, snowy rock outcrop, ice crystal cluster, arched timber footbridge, mountain guesthouse и chalet для более плотного тимберлайна и отличного от базовых карт вершинного лагеря.
