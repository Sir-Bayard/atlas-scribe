# AtlasScribe guide

The full guide to AtlasScribe: Map Generator. For a quick start, see the [README](../README.md).

- [The window](#the-window)
- [Quick Start: villages and towns](#quick-start-villages-and-towns)
- [Cities](#cities)
- [Overland maps](#overland-maps)
- [Changing the map](#changing-the-map)
- [Features in detail](#features-in-detail)
- [Saving and making scenes](#saving-and-making-scenes)
- [Battle maps](#battle-maps)
- [Caves and dungeons](#caves-and-dungeons)
- [Imports and exports](#imports-and-exports)
- [Battle Map Rules](#battle-map-rules)
- [Art](#art)
- [Settings](#settings)
- [From a script](#from-a-script)

## The window

As the GM, open the Scenes tab and click **AtlasScribe**. The window shows the plan you're working on as a quick sketch in plain colors, with its districts and areas listed on the right. Above the list, the top row has Quick Start (the wand); open, import, save, download and copy the plan; Plan Settings (the gear); the Art window (the pictures); the Files window (the folders); and the summary. The row under it has Draw, the Battle Map tool (on a town map), Reroll All, Undo and Redo. Ctrl+Z undoes, Ctrl+Y redoes, and the Delete key removes the picked feature. The plan you had open comes back with the window, and a draft of your unsaved changes is kept as you work, so after a reload or a crash the window offers it back.

A plan is what you decided: the roads, the water, the districts and what they're like, the buildings and labels you placed. Everything else (side streets, plots, houses, gardens, trees, clutter) is filled in from it each time it's drawn. Every random choice is seeded, so the same plan always gives the same map in this version of AtlasScribe, and each district has its own seed: reroll one and the districts beside it don't move (only trees its new houses and streets crowd can change), and lock the ones you like so a reroll leaves them alone.

## Quick Start: villages and towns

Quick Start's Settlement tab writes a plan from a few choices:

- **Place:** a hamlet, village, town, city or metropolis (see [Cities](#cities)).
- **People** (optional): how many live there, from 20 to 1,000,000. The number picks the place (under 250 a hamlet, under 2,000 a village, under 5,700 a town, under 21,000 a city, 21,000 or more a metropolis) and scales its ground, so a town of 4,000 covers about twice the ground of one of 2,000 (a village's and a city's ground grow a little slower than their people, their buildings closer); a town of 4,000 or more is walled unless you clear Walled. A place comes to about six people a building (fewer in the smallest hamlets), so at each size's edge the buildings carry on much as they were, a step up from a hamlet to a village. Left empty, each place has its usual people (a hamlet about 110, a village 400, a town 2,000, a city 5,700, a metropolis 21,000) and is made exactly as before. **Density** turns people into ground: Crowded packs them into less, Open spreads them over more, and the place is sized by its ground (a crowded town of 7,000 is still a town). A city's wards, gates and cemeteries and a village's or town's farmsteads follow its people too (never fewer than its size's own), and the plan keeps the counts a place of that many has (markets, temples, guildhalls, bridges, wall rings, how far its fields reach) in its file. The Describe box reads a number of people ("a market town of 4,000 people"). A city of more than 250,000 people is drawn at **block level**: 50 feet a square (100 past half a million), its streets laid as usual and the ground between them drawn as blocks of roofs in its wards' tones, built around their edges with courts in the middle of the big ones, while its landmarks, squares, walls, water, institutions and precinct are drawn in full. A district's **Make This Ward** button (in its settings, on a block-level map) draws that ward house by house as a town map of its own at 25 feet a square, with a little of what's around it: its streets, roads, walls, water, squares and centerpiece are the block-level map's, where they stand there, and its plots, houses, temple, inn and trades are laid along them. From the ward map, the Battle Map tool goes on to a street.
- **Season**, **Water** (a river, a stream, a sea coast, a lake shore or none; a city can also have a river meeting the sea) and **Roads** (a crossroads, a road through or a fork). A village, hamlet or town on a sea coast or lake shore has its main road along the shore and a pier with boats at its landing.
- **Center:** a market square, a green, a well or none. A city's can also be a cathedral or a palace beside its square.
- **Around It:** farms and woods, farmland, woodland or open ground. Farmland is laid out in fields, hedged patchwork or open strips. Woods near the place are cleared toward it: scattered trees, stumps, logs and woodpiles, thickening farther off.
- **Ground:** gentle (the seed's, a little rise and fall), flat, rolling or hilly. The water lies lowest, in its valley or along its shore, and the land rises from it; the map is shaded from the northwest and its steep slopes hachured; its streets run along the slopes, the lanes between them down them. A city's garrison and its nobles prefer the heights, a watermill stands where the ground falls beside its stream, a city's roads out bend around the rises, and a river, stream or lake may have a marsh in the low ground beside it. Its hills are the same size on any map, so a kind of ground looks as steep in a village as in a great city. A plan with no Ground setting is flat. A battle map zoomed from a place on rising ground is drawn flat.
- **Out in the Country:** one to three things worth a visit, by the seed: a quarry (a pit with a rock face, boulders on its gravel floor), a windmill on the highest open ground (Windmill Hill), a wayside shrine at a fork of the roads, a ruined tower on a rise, a gallows hill beside a road out, or a hamlet across a bridge on the river. A windmill hill needs rising ground (not Flat) and isn't made in woodland; a hamlet needs a river or stream, and asking for one brings a river when the water's left to the seed. Pick one here, Nothing for none, or ask for several in the Describe box ("a quarry and a gallows hill"); one that can't be made says why. The fields run in bands out from the place: small hedged closes by it (a town's or city's), open strip fields beyond, then farms to the map's edge in farmland, or rough pasture and commons in drystone walls in mixed country, with woods past them. Now and then an avenue of trees lines a road in to a town or city. Farmsteads stand four ways: house and barn at a right angle, house and byre end to end, around a yard, or facing each other across it, now and then with a haystack, cart, well or trough in the yard (Quick Start picks one for each; a farm you draw is the first unless its Farmstead Form says otherwise).
- **Outside a Gate** (any place): None, or, when you ask, temporary ground beside a road just past the place: A Soldiers' Camp (rows of tents in one cloth, the commander's at the back, horses at a picket line and fires, in a palisade and ditch with its gate on the road), A Fair (a rough market of stalls on trodden ground, pavilions around it, carts and wagons, a maypole in spring and summer, braziers in winter) or A Pilgrims' Field (tents pitched around their fires, carts, a wayside shrine). Where no road has room beside it, a note says so. The Describe box reads it ("an army camp", "a fair", "pilgrims").
- **Gradient** (any place): something felt across part of the place, strongest where it starts and fading out: None, Warmth (warm springs at a city's bathhouse, else its temple quarter or its middle: in winter, the roofs around them have no snow) or A Scorched Ruin (a quarter out from the middle, away from a city's wealth, burned out: its houses roofless shells on scorched ground). A city also has its wealth, richest around its precinct (else its market), where thatch and shingle give way to slate and tile. Only the buildings its streets and farmsteads lay change (a ward's temple or inn among them, a house and its wings as one); the landmarks, compounds and precinct a plan has stand as they are, and a burned house's chimney no longer smokes. The Describe box reads it ("hot springs", "a burned quarter", "after a great fire"). Each is a gradient on the plan, a point with a reach and a strength, that you can move, widen or add with the Gradient tool.
- **High Ground** (a village or town): none, hills, or mountains with hills before them, along the edge with the most room, short of the houses, farms, fields and water.
- **Village Form** (a village): Along Its Street (strung out along its road, with crofts, hedged strips, behind its houses on either side), Around a Green (a big green at its heart, with a pond), At a Crossroads (clustered close where its roads cross, around a square or a well), or By Its Church and Manor (a manor house in its garden by the village, and a temple). On Any the seed picks one that suits its water and the roads and center you chose; Roads and Center left to the seed then follow the form.
- **It Has:** Temple, Inn, Smithy, Cemetery, Watermill, Windmill and Walled (a palisade around a village, a town wall around a town). A box you leave alone is as its size has it (half-checked: now and then, by the seed), and Reset puts them all back.
- **Name** and **Seed.**

Set a choice to Any (last in its list) and the seed picks; Place on Any is a hamlet, village or town. River and Land start on Any. Choices a size can't have are grayed out, with why.

Or type what you want in the **Describe** box ("a walled village called 'Edric's Cross' with a green, a watermill and an inn, in winter"). What it understood shows as chips and is set in the form, where you can change it; a chip's × takes it out, and words it doesn't know are listed and left out.

What you get: a river or stream bends through the country, often with a watermill on its own mill race by the houses; windmills stand among the fields; a town has a cemetery at its edge; and the market square is full of stalls. The square is paved in one of several pavings (cobbles, setts, flagstones, herringbone or plain brick, stone tiles) or, in a poorer place, left as bare ground, and it may be round, a rectangle, an irregular market place, a triangle at a fork or a long market street. Now and then an escarpment runs through the country. A river has gravel shallows on its bends and now and then an island or two; where two rivers meet in a city, the river below is as wide as the two together. Quick Start writes the plan and draws it in about a second.

A village or town grows from where its roads meet, as a city does from where it was founded. Its river is laid first, crossing its main road a little way out from the middle (the ford or bridge it grew up by), and it spreads from the middle over the ground its people need: readily along its roads (a village most of all, so it strings out along them), less readily up slopes and toward the map's edge, never into the sea or a lake, and only on the bank it was founded on. A town's core is the first part of that growth, around its square, with its outer districts the rest on either side. A walled town's wall goes around more than is built, with gardens, orchards and paddocks between its houses and its wall; a postern lets a lane out through the wall's longest stretch with no gate, and suburbs line the roads outside some of its gates. A walled village's palisade stands close around its houses. A hamlet is laid out in one piece along its road.

## Cities

A walled city or a metropolis is made the same way, with more water to choose from (a river through it, a sea coast with a harbor, a lake shore, or a river meeting the sea). A city's river takes one of four shapes, chosen with River or left to the seed: bending through, split around an island at the city's heart (its temple ward often on the island), looping around the city outside its wall all but across a narrow neck, or two rivers meeting inside the walls. A river meeting the sea bends through, splits or meets another, but doesn't loop.

A city grows over its land from where it was founded. **Land**, chosen or left to the seed (which picks one that suits the water), says what it stands on: Open Ground (founded on the highest ground near the middle), On a Hill (a hill raised under it, even on flat ground, founded on its crown), In a River Bend (founded inside its river's sharpest bend; the river bends through or loops), On a Headland (the land comes in from one edge of the map with the sea or a lake off the other three; founded at the tip, it grows back toward the neck, and its wall crosses the land behind it, often with fields between the wall and the neck, with one gate whatever the Roads choice), Along a Shore (long and narrow beside its sea, lake or river), or On a Cliff Edge (founded at the foot or the top of a cliff, its wall ending at the cliff on each side). From its founding place it spreads as far as its people need, readily over flat dry ground and along its water, less readily up slopes, across its river (so a river city lies mostly on the bank it was founded on, the far bank its newer quarter) or toward the map's edge, never into the sea or past its cliff; its wall follows the ground it covers, standing out in the water where the city meets it. A macro written for the older outline choice still works: compact or lobed reads as Open Ground, and promontory as On a Headland.

A wall rings the city with a gate for each main road (a road through gives two, a fork three, a crossroads four; a metropolis two more), the main roads meet at a market square in its old core (a grass square for a village green), a street runs inside the wall, and the inside is cut into wards, each an ordinary district bounded by streets, so you can reroll, lock and reshape any of them.

Each ward gets a character by the city's geography: the market and a temple ward at the center, docks on the water, the garrison (sometimes walled in as a citadel) by a gate against the wall, or on a headland, a hill, a cliff edge or in a river bend holding the ground the city was founded on, with the market a little way in from it, the nobles' High Ward on the quiet side upstream, craft and low wards by the wall and downstream, merchants along the main roads, and homes (named by their side of the city) in between.

**Institutions.** A city has its institutions, each a compound in the ward that suits it: a hospital, a bathhouse and a great inn in any city, an arsenal by a garrison, an exchange where there are merchants or docks, now and then a college; a metropolis (or a city of 12,000 people or more) an archive, a college and an arena too. A hospital, a college, an exchange, a great inn or an arsenal is ranges of buildings around a court behind a gatehouse (a garden court, a paved one or a trodden yard), a bathhouse or an archive a hall behind a paved forecourt, an arena an oval of stands around its floor. A mooring mast, a tall tower in an open yard, comes only when asked. **Institutions** sets them: Any (by its people), None or All of Them; the Describe box can ask for more besides those its size has ("a college and an arena"), and one asked for that finds no room says so. A district's own Institutions setting gives it more (each laid out on its plots as a building of its own, where they're deep enough).

**Precinct.** A metropolis, and now and then a city, has a precinct: a walled palace or sanctuary inside the city, on its high point when the ground rises enough, else as near the middle as it fits, wholly in one ward and clear of the roads and the ward's own landmark. A lane runs from the street through its gate to an outer court with offices along it, a second gate in an inner wall opens on the inner court before the palace (with a wing each side) or the sanctuary (a great temple between two chapels), and a formal garden lies behind. A walled citadel and a precinct can both stand; the citadel keeps the strong ground by its gate. **Precinct** sets it: Any (by its size), None, A Palace or A Sanctuary; one asked for that finds no room says so. The Describe box reads it ("a walled palace", "a temple precinct", "no precinct").

**Rings and walls.** A city grows in rings, oldest around where it was founded: one ring for a city of its usual people, a second from about 12,000 people and a third from about 36,000 (a metropolis of its usual people has two). **Walls** sets how many stand walled (left on Any, every ring has its wall): ask for more walls than it has rings and it gains rings to hold them; ask for fewer and its inner rings lose their walls first. Each inner wall stands where the city's wall stood at an earlier stage of its growth, around the ground it covered then (its founding place, a headland's tip, the bank of its first crossing), and now and then stands in pieces, its gaps made streets. A ring without its wall keeps a ring street where the wall stood. A ward's ring shows in how it's built: the old town's streets closer and more crooked, its plots narrow, its houses taller, more slate and red tile; the newest ring's streets straighter and farther apart, its plots wider, its houses lower and plainer.

A city's center can also be a cathedral or a palace beside its square (the temple's or the nobles' ward takes the square, its great building facing it, and that quarter can't be left out). Clear a quarter and the city has none (no poor quarter, say, and no shanties outside its gates either); ask for a citadel or leave it to the seed (a garrison ward too small for one says so); clear the suburbs, cemeteries or mills to leave them out.

Suburbs grow along the roads outside some gates, with one or two walled or hedged burial grounds by the roads (more in a city of many people), a watermill on the river, windmills, farms, fields and woods beyond. A city takes a few seconds to draw, a metropolis about 10 to 20 (up to a minute on a headland, where most of its wards meet the water).

## Overland maps

Quick Start's **Region** tab makes a map miles across. Its **Scale** says how much it covers:

| Scale | The map | A cell |
|---|---|---|
| Kingdom | 240 by 160 miles | 6 miles |
| Realm | 720 by 480 miles | 12 miles |
| Continent | 2,400 by 1,600 miles | 40 miles |
| World | 7,200 by 4,800 miles | 120 miles |
| Local | 40 to 80 miles | half a mile (see [Local regions](#local-regions)) |

From Kingdom to World, the land is generated by a simulation of how land forms:

- Ranges rise where the plates under the land meet.
- Rivers wear valleys into the land over a long age, and join (never split) on their way to the sea or a lake. A river crossing dry country loses water and can run out in a salt pan, a seasonal lake or a marsh, its bed drawn dashed where it runs dry.
- The sea rises a little over the worn land, so valleys flood into inlets, ridges become headlands and hilltops islands; rivers build deltas and estuaries, and low coasts grow spits and lagoons.
- Rain falls on the side of a range the wind comes from, and the far side is drier.
- How warm and wet each place is decides what grows there, and the rock under it (limestone, sandstone, granite, basalt) shows where it's bare.

It's painted like a hand-painted map: forests by kind, grassland, heath, deserts by their ground (sand seas with dunes, stony plains, banded badlands), snow by height and latitude, the sea's shelf with turquoise over warm shallows and reefs, pack ice in the cold, and a key, a compass, a scale bar in miles and a frame. The **Season** changes it: winter's snow and frozen lakes, autumn colors, spring floods. Then towns, villages, castles and ruins, the roads between them, bridges, points of interest, ports and sea lanes, and names are placed where people would put them: cities at river mouths, sheltered harbors and good farmland, roads through passes and along valleys, towns at crossings and crossroads. Fields and pasture spread out around the towns and along the roads, and the woods they leave are named forests.

### The Region tab

- **Land:** continents, one great continent, many islands, an island, an island arc, a coast, no sea, a peninsula or an inland sea. **Sea Side** places the sea for a coast or a peninsula.
- **Climate** (temperate, cold, warm, dry or tropical) and **Hemisphere**. A world takes **Latitudes** instead: pole to pole (the default), the northern or southern half, or across the equator.
- **Mountains:** none, few, some or many.
- **Towns:** how many towns, villages and castles. **Points of Interest:** none, few, some (the default) or many (see [Points of interest](#points-of-interest)). **Realms:** none (the default), few, some or many (see [Realms](#realms)).
- **Grid** (hexes or squares), **Size** (the picture's long side: 2,048, 4,096 or 8,192 px), **Names** (see [Names](#names)) and **Season**.
- Under **More:** Age (young land has sharp, high ranges; old land is worn down to hills), Plates, Coast (smooth, some inlets or rugged), Wind, Rain, Rivers, Lakes, Plateaus and Volcanoes.

A choice set to Any lets the seed pick. **Make the Plan** draws the land, then places the towns and roads: at the Medium size, a kingdom in a few seconds and a continent or a world in up to half a minute.

### The land's settings

Plan Settings (the gear) has a **Land** group:

- **Land**, **Sea Side** and **Land Share** (how much of the map is land, from 0.05 to 0.97).
- **Mountains** and **Coast**, each from 0 to 1 (Quick Start's few, some and many mountains are 0.25, 0.5 and 0.8; its smooth, some inlets and rugged coasts 0.2, 0.5 and 0.85).
- **Age**, **Plates**, **Plateaus**, **Volcanoes**, **Climate**, **Hemisphere**, **Wind**, **Rain**, **Rivers** and **Lakes**.
- **Land Seed:** the land's own seed. Left empty, the land follows the plan's Seed.

A change makes the land again, and the towns, roads and realms the generator placed are placed again on it; any you moved, renamed or changed stay as you left them. One Undo puts both back. **Reroll Land** makes a new land of the same kind from a new land seed. A world's Latitudes are chosen in Quick Start.

Plan Settings also has Scale (one of the four, or your own size, set with the map's Size and **Feet a Square**: 31,680 is 6 miles), Grid, Towns, Realms, Names, Key, Label Look (white with a black outline, or map ink), Places and Roads (shows or hides them), and Show Realms.

### Towns and roads

**Place Towns and Roads** (in Plan Settings) places towns, villages, castles, ruins, roads and bridges; once they're placed it's **Reroll Places**. **Towns** sets how many. They're ordinary features of the plan: click a place to rename it or change what it is, drag it to move it (the roads that end at it come along), or delete it, and draw your own places and roads from the Draw palette's Places and Lines (and points of interest from its Points of Interest group). Rerolling replaces only what the generator made and you haven't changed: a place you moved, renamed or edited stays, and the new roads join the roads you kept. A place on land that's now sea is warned about, not moved.

### Points of interest

With the towns come points of interest, as many as **Points of Interest** says (none, few, some or many): inns a day apart on the highways, mines where hard rock meets water, quarries, watchtowers on passes and borders, forts, shrines, monasteries in high valleys, lighthouses on capes, customs houses where a road crosses a border, battlefields on open border country, and out in the wilds standing stones, barrows, shipwrecks, lairs, caves, sacred groves, brigands, pirates and monsters. Each has a short note in its settings (what it is and a use for it) that you can keep, change or clear. The bigger ones are labeled; the wild ones are marks only. Landmarks come from the land itself: waterfalls, named passes, volcanoes, hot springs, sea stacks, oases and a great tree.

The secret kinds (lairs, monsters, brigands, pirates and caves) are drawn, with the trails that lead to them, on a scene tile of their own that players never see, and are left out of the key.

### Ports and routes

Coastal cities, and towns on a sheltered coast or at a river's mouth, are ports, with an anchor by their mark. Between them run **sea lanes** over open water, kept off the shore, the nearest first and no port with more than three. **Ferries** cross straits where places on two landmasses face each other. On a continent or a world, **caravan routes** join distant cities over open and dry country, away from the roads. On a kingdom or a realm, **trails** lead out to the points of interest and hamlets no road reaches. Each is a route in the plan: click it to rename it or change its kind, reshape it, or delete it; Reroll Places makes the generator's again and keeps yours.

### Realms

**Place Realms** (in Plan Settings, once the map has a city or town) rules realms from its biggest cities and towns: as many as Realms says, or some when it says none. Each grows outward from its capital over the land, so borders fall along ranges, big rivers and coasts, and land no capital reaches cheaply stays wild. A realm is drawn as a border with a band of its color just inside it, fading out a little way in (the ground's own shading shows through), with a crown on its capital and its name spaced across its land. Its rank follows its size and towns: a barony, a county, a duchy (a march on the edge of the wilds), a kingdom or an empire.

- **Kind:** from its capital's site, a sea realm (crosses water easily and holds islands), a river realm (spreads along its rivers), a highland realm (crosses hills easily), nomads (spread over open country) or a land realm.
- **Rule:** a monarchy, or a republic, league, horde or free city, which its name says.
- **Might:** how far it grows against its neighbors. **Realm Sizes** in Plan Settings gives each its own might (varied) or the same (even); **Realm Growth** (slow, normal, fast) sets how far realms reach, so slow leaves more wild land between them.
- **Neighbors:** allies, friends, rivals, enemies, or a vassal and its overlord (a small realm beside a great one of its own people). Borders are drawn by kind: along a river, along a crest, disputed between enemies, across open country, or a frontier facing the wilds.
- **Provinces:** a realm with three or more towns has provinces, seated at its towns and named for them, with faint lines between them.
- **Wild lands:** big stretches no realm holds are named.

Click a realm's name to change its name, color, capital (its borders grow again from the new one), kind, rule or might, or delete it. **Reroll Realms** rules them from other cities and towns, keeping any you changed; Reroll Places rules the generator's realms again from its new towns. **Keep the Realms** makes the generator's realms yours, so neither replaces them. Turn **Show Realms** off to hide them.

### Peoples

Placing towns also places the map's peoples: one or two on a kingdom, up to eight on a world, grown from the oldest good land along coasts and rivers and stopped by ranges, deserts and the sea. Each names the places, realms, provinces and land on its ground in its own way: on an invented map each has a tongue of its own, on an English map names of the same kind from a different hand. No two peoples give the same name. Pick a people in the window's list (the Everything view, under Cultures) to rename it, or give it one of your name sets (**Name Set**, or **The Map's Names** to name it as the rest of the map is named); **Keep the Cultures** keeps them as they are through Reroll Places.

### Names

Every place and the land's seas, bays, lakes, rivers, ranges, forests, islands, realms, provinces, peoples and wild lands get a made name (on a map with peoples, in the way of the people whose ground it's on). **Names** says how they sound: the English countryside, English places with older-sounding names for the land's rivers, hills and seas, or one invented tongue for the whole map. Made names change when the land is made again, so **Keep the Names** writes them into the plan; a name you type is always kept.

**Name Sets** (in Plan Settings) opens a window for naming rules of your own, kept in the world and copied into each map that uses one. A set is a short block of text:

```
name: Northern Coast
sounds:
  onsets: sk st br dr gr b d g h l m n r s t v
  vowels: a a e i o u
  codas: rn rk ld nd ng st
  syllables: 1-3
elements:
  river mouth: -os
  coast: -nes
kinds:
  castle: {name}borg | {name} Castle
  sea: The {name} Sea
avoid:
  letters: c q w
```

It gives the sounds of its names (or 30 or more `examples:` to learn them from), word parts used where the land shows them (a ford, a river's mouth, a coast, a pass), a pattern for each kind of place or feature, names to use as they are (`names:`), and what a name mustn't have. **New** shows every part with a line saying what it's for, the window shows names the set makes and says when it can make only a few, and **Use on This Map** puts it on the open map. When a set changes in the library, **Update From Library** in Plan Settings brings the change into the map. Quick Start's Names lists your sets too.

### Shaping the land

The Draw palette's **Shape the Land** tools draw what the generator should follow: a **Mountain Range**, point by point along its spine (its height, width in miles, hard rock, age and flanking ridges in its settings); a **Peak** (a lone mountain or, with A Volcano, a cone with a crater); and areas of **Plateau**, **Basin**, **Lowland**, **Make Land**, **Make Sea**, **Hard Rock**, **Climate** (wetter or warmer) and **Biome Zone**. The generator widens and blends them into the land around, so a range rises out of its foothills. A biome zone paints its biome there and changes nothing else; with **The World Reacts** on, it changes the rain and warmth there instead, so the rivers and the land nearby follow. A river drawn with the Water tools is followed too, flowing from its first point to its last: the land is cut to carry it that way, and past its last point it runs on to wherever the water goes. A river drawn up into high ground cuts a valley through it, and one drawn into a lake can lengthen the lake up its own valley. Drawing changes the land, so, as for a setting, the generator's towns, roads and realms are placed again; most of the land stays as it was.

### Keep This Land

The same plan gives the same land in this version of AtlasScribe, but a later version may make land differently. **Keep This Land** (in the Land group) saves the land's heights as a file in the output folder's `lands` folder, and from then on the map is drawn from that file: its coasts, ranges and the valleys its rivers run in stay as they are, whatever later versions do, and it draws faster. Towns, roads, realms and kept names are in the plan already. While a land is kept, the settings that shape it (Land, Mountains, Coast, Age and the rest) and the Shape the Land tools are grayed out; Rain, Rivers and Lakes still work. **Forget the Kept Land** lets the generator make it from its settings again (in this version, the same land); you can keep it again any time, and the old file stays. A plan whose land was made by an older version and wasn't kept says so when it's drawn. To use a kept map in another world, copy its plan, and its folder in `lands` into the `lands` folder of that world's output folder.

### Layer views

With the **Layer Views** setting on, a Layer View list sits beside Outlines, Shapes and Fit once an overland map is drawn: the land's Shading, Uplift (where the land was pushed up), Rain, Temperature, Water Flow, Biomes, Plates and Site Score (where towns score best), to see how the generator made it. **Map** goes back.

### The scene

**Make Scene** paints the map and makes a scene with a grid of hexes or squares in miles. Towns and roads, realms, the key and the map dressing are each a tile of their own over the land, shown to players; hide any of them from the Tiles controls. The map's name is on its own cartouche tile, hidden at first. The secret points of interest and the troubles are tiles only you see, and only on the scene (the window's picture leaves them out).

**Names.** The names are on AtlasScribe's own labels layer, hidden from players until you show them. Open the **AtlasScribe Labels and Views** control in the scene controls:

- Drag a name to move it. Double-click it to edit its text, size, turn, bend, spacing, color and whether players see it; the change shows as you make it, and **Put Back** lays it out as the map made it. This changes the name on this scene only: to rename a place or realm everywhere (the gazetteer and Make This Town included), rename it in the window.
- Right-click a name to show or hide it. **Show Every Label to Players** and **Hide Every Label From Players** do them all.
- With the keyboard: Tab picks a name (Shift+Tab the one before), the arrow keys move it (Shift for bigger steps), [ and ] bend it, Enter edits it and Esc lets it go.

Realm, province and wild-land names curve along their land and space out to span it, and river and range names bend with their course. A name you change stays as you left it when you make the scene again (with the map's new words unless you changed its words).

**Views.** The same control switches the map's **Physical**, **Political** (realms in flat color, borders, provinces and capitals) and **Cultural** (each people's land in its own color, with its name) views. Political comes with realms shown, Cultural with peoples; a map with neither has no view buttons. A view switches for players too, and the political map stays hidden from them while the realms' tile is.

Names you show to players are drawn above fog of war and token vision, so on a scene players explore, show a name once they've found what it names.

### Play

**Troubles** in Plan Settings (none, few, some or many) adds invasions across enemy borders, rebels in far provinces, floods on big rivers and plague in a busy port, hatched with their names on a scene tile only you see. Invasions need enemy realms and rebels need provinces, so a map without realms has only floods and plague.

**Make Gazetteer** (in Plan Settings) writes a journal entry only you see: a page for the map, a page per realm (its rule, people, capital, neighbors, provinces and towns), the towns with what the map decided of them, the points of interest and the secrets with their notes; and, when the map already has a scene, map notes on its cities and towns (make the scene first). Made again, it updates its own pages and moves its notes to the map's newest scene; pages you added and a name you gave the entry stay. Share it, or pages of it, when you like.

### Make This Town

Click a city, town, village or hamlet and **Make This Town** opens Quick Start's Settlement tab filled in with what the map shows of it: its size and name, its river, coast or lake and which side it's on, the roads and the way each leaves, its hills and the land around it, with **Follow the Map's Directions** checked. On an overland map it also hands over what the map decided: whether it's walled and has a temple (a city, its citadel), its people (which set its ground and can make it a size larger, never smaller: a region's city of few people is still a city), and in words whether it's a port, about how many live there, and the realm, province and people it belongs to. A castle's **Make This Castle** makes its battle map. Either one replaces the overland map in the window (you're asked first if it has unsaved changes), so save the map to come back to it.

### Local regions

The Local scale is the classic region from earlier versions: a map 40 to 80 miles across at half a mile a square, with a city and its towns, villages and hamlets, castles, ruins, towers, temples, inns and mines, the highways and roads between them, woods, hills, mountains and marsh, and the sea or a lake, placed by rule rather than generated. Places keep to dry, low ground and their names follow them when moved or renamed. It's drawn in a style of its own, and its scene has a grid in miles. Make This Town works here too. The Draw palette has the places (City to Mine), High Road, Road and Track, and the Land group (Woods, Fields, Hills, Mountains, Marsh).

## Changing the map

Each district and area in the list has a button to reroll it and one to lock it; Reroll All rerolls everything that isn't locked; Undo steps back (up to 50 changes). Click anything on the map (a district, wood, field system, farm, road, river, pond, lake, wall, quay, square, building, bridge, prop or label) or a district or area in the list to open its settings in the side panel; a district, area, pond, lake, sea, road, river, wall or dock can also be reshaped by dragging its corners or points (corners two districts share move together, and bridges follow a moved road or river); drag the dot in a side's middle to add a corner, and alt-click or right-click a corner to remove it; a circle's or ellipse's edge handle sets its size. Shapes shows every handle at once, and Outlines hides or shows the outlines. Scroll to zoom, drag to move, double-click (or Fit) to fit.

### A feature's settings

A feature's panel shows only the settings that thing uses, each showing in gray what applies when it's left empty; a change redraws the map at once (one made while it's still drawing waits its turn), and the arrow beside a setting puts it back to its default. A district's type, gardens, crofts, roofs and street surface; a wood's density (sparse, open, thick or dense) and leafy share; a field system's kind, field size, border and how much is farmed; a road's kind, width and surface; and so on. Less used ones are under More. Delete takes a feature out of the plan (Undo brings it back), and the back arrow returns to the list.

### Drawing

**Draw** adds something new: pick a tool (district, woods, fields, park, cemetery, farm, yard, square, hills, mountains, marsh, cave, dungeon; building, windmill, watermill; road, lane, track, wall, hedge, town wall, palisade, cliff; river, stream, pond, lake, sea, quay, pier, boat, ship; bridge, ford, tree, well, cart, fountain, market cross, gibbet, crane, label, gradient (not on a battle map); rise, hollow; campfire, brazier, torch, lamp post, cairn, standing stone, sledge; on a region, the places and high road), then click on the map. A district or area is drawn corner by corner (double-click, Enter or a click on the first corner finishes it) or by dragging a box; its corners snap onto other districts' and areas' corners and sides and onto the map's edge, and where it meets a neighbor along a side each takes the other's corners there, so the two share that side, their streets meet across it, and its corners move together. A road, river or wall is drawn point by point, and its points snap onto a road (water onto water, a wall onto a wall) or the map's edge. Where a new road crosses water, or a new river or stream crosses a road, a bridge is added (a ford where a track or path crosses a stream), unless one is already there; click it to change it or delete it. Bridges and lanes added this way are ordinary features you can change or delete. A district drawn with no road into it and no neighboring streets gets a lane from the nearest road it can reach without running through another district, square, building, yard, park, farm or pond, and a square drawn off the roads inside a district gets a street (a lane in a village or hamlet) from the nearest road into it, so houses line the way to it. Farms, yards, parks, squares and mills out in the country get a faint lane of their own to the nearest road when the map is drawn (none through water, and none where the only way is a long way around). A building is a box, or a click for one of the usual size; a bridge, ford, prop or label is one click (a bridge or ford moves onto the nearest place a road crosses the water). Finish (in the palette) ends a drawing too, Backspace or Delete takes the last point off and Esc cancels. The new feature's settings open when it's drawn.

### Pin

Click a house or a street the generator made (inside a district, away from the plan's own features) and its panel offers Pin. A pinned house becomes a fixed building group in the plan, drawn exactly as it was, which can be named, show its name on the map and have its roof changed; a pinned street or lane becomes a plan road along the same line. Rerolling the district keeps what's pinned and rebuilds around it (a pinned street changes how the district's other streets run). Delete gives the spot back to the generator.

### Underlay

An image under the sketch to trace over (a hand sketch, an old map). Underlay picks an image, fitted inside the map at half opacity; with its panel open, drag it to move it and drag a corner to scale it (it keeps its shape), or type where it sits. Opacity, Shown and Locked are in the panel. It's saved with the plan and never painted into the scene.

### Plan settings

The gear opens the plan's own settings: the name, style, map dressing, season, ground, the map's size, feet and pixels a square, the seed, the labels' color and font, the image file (WebP, or JPEG, which saves several times faster; the default picks JPEG past 24 megapixels) and its quality, and the scene's settings (its name, weather, time of day, darkness, light, fog, token vision, padding and grid). An overland map's also hold its land, towns, realms and names (see [Overland maps](#overland-maps)).

### Limits for now

An ellipse building is drawn as its bounding box (a polygon one is drawn under a gable, its ridge the way it's turned). A turned area can't be reshaped, and a circle or ellipse only changes size. Squares, buildings, bridges and props can't be dragged once drawn: delete one and draw it again. Places and painted peaks can: drag the point (with Shapes on, or once it's picked). A pinned house's buildings change together, not one by one. Drawing and reshaping need a mouse; everything else, including the feature list (its Everything view reaches every feature), works from the keyboard.

## Features in detail

### District character

A district's Character says what it's for, beside its Type (how built up it is): homes (the default), market, merchants, crafts, docks, nobles, temple, poor quarter or garrison. It shifts the odds rather than making the district uniform: the poor quarter has narrow, shallow plots packed tight, thatch and dark shingle, and narrow crooked streets; the nobles have big houses set back in walled grounds with a gravel drive, gardens and orchards; merchants have wide plots and courtyard houses with warehouses behind; the garrison has barracks in ranges around a yard and straight, wide streets; the docks have long warehouses; the market has shops along its streets; a crafts district has workshops and busy yards; a temple district has a big temple in its walled yard. Each also has its own ground (cobbles, bare dirt, trodden earth or lawns), street surface and roof colors, so the quarters read apart at a glance, and the dense ones (market, merchants, crafts, docks, poor quarter) build up the middles of their blocks. In a city, homes, market, crafts and poor quarters (and about half of a merchants' quarter) are built in rows: each house takes its plot's whole street front, the rows turning at the corners, with yards, sheds, gardens and small courts behind.

### Centerpieces

Each character has its great building on its own square, placed before the district's streets, which lead to it and run around it: a cathedral with its cloister before a paved square and fountain (temple), a palace in its walled grounds, entered by a gate, with a court of honor between two wings, pavilions at the corners and a domed one at the middle, and formal gardens behind (nobles), the market square and its hall (market), a guildhall (merchants and crafts), a customs house with cranes (docks), a keep on its parade ground (garrison), a shrine and well (poor quarter). They're drawn larger than life (the cathedral and the palace with green copper roofs). It stands in the middle of its district, off to one side or at its edge (often on a main road), so not every quarter is built around it: its Centerpiece Place setting picks, else the map's seed. Where it stands depends only on that and the district's shape and roads, so a reroll doesn't move it, and it can't be pinned; turn a district's Centerpiece off for none.

### What buildings are for

Every building the generator makes has a use (a house, a shop, an inn, a smithy, a warehouse and so on), shown when you click it, kept when you pin it, and settable on a building you draw. A village or bigger gets its notable buildings by itself: a temple near the green or square (one in a village, one in each town or city district; in a city of ten or more districts about a third get a temple and half an inn and a smithy), an inn where a road runs through, a smithy toward the edge; turn Notable Buildings off in a district for none. Five have a building of their own: a temple (nave, chancel and tower, with transepts when it's big) in a walled yard; a mansion set back in walled grounds; a long warehouse; barracks around a yard; an inn with a stable across its yard. The rest are houses whose yards show their work: crates, barrels, timber, hay, carts, tanning racks, colored dyeing pits, kilns, and smoke from forges, kilns and ovens, all drifting the same way.

A building's Ruin setting draws it roofless, its walls broken into stretches with rubble inside and about it (the ruined tower out in the country is one; on a battle map zoomed from it, it's drawn whole). A farm's Farmstead Form sets how its house and barns stand.

### Trades

A district's Trades lists the trades worked there, each placed by its own rule: smiths and farriers by the roads and gates, never under thatch; tanners, dyers and fullers by the water, downstream (a river flows from its first point to its last) and toward the edge; potters and brickmakers toward the edge, with kilns; carpenters, coopers and wheelwrights with timber in their yards; bakers, brewers and butchers near the market; and alchemists, magic shops, laboratories, gunsmiths and inventors. A crafts district given no trades picks a mix of its own.

### Town walls

Draw one with the Town Wall or Palisade tool (click its first point again to close it around), or open a district and click Wall In for a town wall around it, just outside its edge. Wherever a road crosses a wall there's a gate: a gatehouse over the road, or a tower each side of it; where a river or stream crosses, or the wall runs along its bank, the wall stops at a tower on each side; a moat runs on into the water, so a river close along the wall comes right up to it, and a dry ditch stops short of it. Towers stand at its corners and about every 120 feet between (90 for a palisade). Its settings: the thickness and height, the towers (roofed, open with battlements, or some of each), their shape (round, square, some of each, or round at the corners and square between) and spacing, and what runs along its outside (nothing, a dry ditch or a moat, with bridges where the roads cross it, and its width). Each wall picks its own look from its seed unless you set it. A strip of ground along the wall stays clear: houses keep off it, a district's streets stop at the wall, and only roads pass through, at the gates, so two districts with a wall between them don't share streets across it. An open run's outside is on its left going along it from its first point (its "Outside Is on the" setting, under More, turns it around); a closed wall's is outward.

### Water

A river, stream or canal is drawn point by point; its width is at its first point, and End Width (when set) at its last, widening or narrowing smoothly between. A pond, lake or sea is drawn corner by corner or as a box (a pond's or lake's box is the oval inside it; a sea's keeps its straight sides). A sea's corners near the map's edge go past it, so its outline is the coast. Each has a shore (sand, pebbles, rocks, grass, marsh or reeds) picked from its seed unless you set it; the water is lighter in the shallows, the sea has surf along its coast outside winter, and reedy or marshy shores grow reeds. Ponds and lakes freeze in winter unless their Frozen setting is off; the sea doesn't. A river that runs into a lake or the sea opens out there and flows in with no bank. A quay (stone) or wharf (timber) is drawn along the water's edge: its line moves onto the nearest edge of a river, lake or the sea, it's paved back from the water, and houses face it. A pier (stone) or jetty (timber) runs out into the water as drawn. Houses, streets, trees and fields keep off the water and its shore.

### Markets, cemeteries, mills and harbors

A square's Market Stalls setting fills it with stalls in rows (awnings in many colors, a little larger than life so they read on a map of a whole town), with lanes between and goods set out, clear of the roads through it; a market quarter's square has them too. A square's In Its Middle setting puts a fountain or a market cross near its middle, clear of the roads (else picked from its seed: a market square a cross or a fountain). A cemetery is drawn with the Cemetery tool: a gate where the nearest road meets it, a path across it (a cross path in a big one), graves in rows with open patches, yews, tombs beside the paths and a chapel at the far end of a big one, and a drystone wall or a hedge around it (its Border setting). A building whose use is windmill gets sails over its cap; one whose use is watermill gets a wheel on the side facing the nearest river or stream. Boats are moored along quays, wharves, piers and jetties, ships at the sea's, with cranes on stone quays, a few ships at anchor off a harbor and rowboats on a river by the houses; none on frozen water. Ships are drawn in plain shapes where you have no hull art.

A Quick Start city on the sea or a lake has a harbor's works beside its quay and piers: a mole, a broad stone breakwater curving out from one end of the quay around the basin, with a lighthouse at its head on the sea; a customs house behind the middle of the quay; and outside the wall on the shore a shipyard, a fenced yard with a slipway down into the water, a hull on it, a shipwright's shed and timber. Each is left out where there's no room. A ship from above is drawn by the style when it has no art for it: its hull pointed at the bow, its deck planked, its masts with their yards and furled sails across. In a plan a mole is a dock of its own class, a stone pier 35 feet wide unless its width is set.

### Parks and greens

A park area is a green or a formal garden (its Style). A green can have a feature (a pond, a well, a maypole or a market cross). A formal garden is built from parts, each picked by the seed unless you set it: its layout (quartered, saltire, goose foot, concentric, long canal or compartments), its center (a basin, fountain, statue, sundial or rond-point), its beds (lawn, knot parterres, kitchen beds or an orchard quarter), its edging (hedges, low walls or none) and its planting (an avenue, a quincunx, bosquets or none).

### Hills, mountains and marsh

Drawn as areas. Hills rise in rings of contours, shaded from the northwest, with rocky outcrops on their upper ground; houses can stand on them. Mountains are steep rock with close contours, crags and scree; nothing is built on them. A marsh is damp ground with reeds and pools; nothing is built in it either. On a battle map they're drawn at battle size, and zoomed maps keep them.

### Woods and rivers

A wood's **Cleared Near Town** setting thins it toward the town's nearest houses: scattered trees, stumps, logs and woodpiles close by, thick woods farther off (about 300 feet on a town map, at most 80 on a battle map). A river's or stream's **Shallows** puts gravel bars on the inside of its bends, and **Islands** (0 to 6) puts small islands where it runs wide and straight (on town maps), clear of its bridges, fords, docks, boats and mills.

### Cliffs

Draw one with the Cliff tool along its top edge; the drop is on its left as you draw it (its "Drop Is on the" setting turns it around). Its height sets how wide its face looks from above, and its rock is earthy brown stone or gray slate. An end inside the map dies away over a few squares; an end on the map's edge runs on. Houses, streets, fields and farm lanes keep off it, and the plan check warns about a road that runs over it (no road can climb a cliff).

### Labels

A label is drawn at its true size, in its color and font. Click one, then drag its box to move it or the dot beside it to turn it (hold Shift for steps of 15 degrees). Dropped on a road, river or stream, a label turns to run along it, never upside down (inside a square it stays level). Its settings: the text, Shown To (the GM only or everyone), and its size, turn, color, font and opacity (color and font left empty use the plan's). A district or area can show its name on the map (its "Name on the Map" setting): the label sits inside it, moves with it when it's reshaped and can be dragged off the middle.

### Style and map dressing

A map is drawn in the illustrated style unless the plan's Style says textured or ink. Illustrated draws everything itself: a light palette with ink lines, ground washed in soft layered mottling, a town's built-up ground as one pale mass, streets the palest thing on the map in the tone of their paving (cobbles and flagstones near white, tan dirt lanes, speckled gravel), squares paved through to their streets, fields marked by their crop (furrows, stubble, stippled grain, grass tufts) with their color pooled a little darker just inside the edge as a watercolor dries, clumped trees (bare in winter), water with its banks inked (a river with a dashed ripple down its middle, a lake or the sea with lines following its shore), and a faint paper grain. Lines are weighted by what they are: town walls heaviest, then building eaves, then street edges, plot and field lines faintest. Landmarks (a district's centerpiece, temples, halls, the institutions and any building you name) have darker roofs and heavier eaves, so they're found at a glance. In winter, fields keep their crop's tone and rows under the snow, greens a gray-green, and roads their earth, so each stays apart from open snow. Ink is the same drawing in black ink on pale paper. Textured paints the map from map art (see [Art](#art)); it's made for battle maps, where its art is at home. An overland map is painted in a style of its own (see [Overland maps](#overland-maps)), and so is a local region. Map dressing (a setting, on for every Quick Start place) adds a ruled frame, a compass rose and a scale bar in feet in the map's emptiest corners; the frame takes a narrow margin around the map's edge (about a sixtieth of its shorter side). The map's name goes on a cartouche in another corner, with a blank shield before it for arms you may add, as a tile of its own, hidden when the scene is made. A settlement's **key** to its notable buildings goes in the corner left, as another hidden tile: up to twelve, the buildings you name and the districts' centerpieces first, then temples, halls and institutions (no street-corner shrines), numbered across the map row by row from the top; the hidden GM labels on those buildings carry the same numbers ("3. Hospital"). Show the cartouche and the key to the players from the Tiles controls when you're ready.

## Saving and making scenes

**Save** keeps the plan in your world (in the output folder's `plans` folder), to open again later; it opens with the window next time. Plans can also be imported (pasted or from a file, see [Imports and exports](#imports-and-exports)) and downloaded. **Files** lists each saved plan's maps and backups, their sizes, and which one its scene shows; delete the old ones in Foundry's file browser.

**Make Scene** saves the plan, draws the map in its style (painting it with your art, for the textured style) and makes it a scene, with the plan's labels hidden from players (unless a label says otherwise) and a small hidden label on each notable building naming its use ("Inn", "Temple", "Smithy", "Market hall"), or the name you gave it when you pinned it (on a dressed map, with the key's number for those it lists). Where two would overlap, the more telling one stays (a district's centerpiece first, then buildings of their own, then trades, then street-corner shrines and watch posts). Cancel stops the painting. If some art couldn't be had, it says so: on a battle map those parts are drawn, in the textured style painted in plain colors. The scene is in the Scenes tab; the eye button beside Update Scene goes to it. After changes, **Update Scene** repaints that scene (backed up first, as the Scene Backups setting says), and the window says what changed since the last map. The notes from the last Make Scene stay in the window. The **summary** button gives the plan as built (its size, districts and what each holds, roads, water, walls, squares, parks and landmarks) to copy into your notes. A map bigger than the Largest Image setting is also saved in parts, shown in its scene as tiles. The art folders read and the art FA Nexus found are remembered until Foundry reloads or the Art window's **Read the Folders Again** button (the arrows at its top right) is clicked (the folders alone also when the folder list changes), so later scenes and updates don't wait for them again.

**Restoring a backup:** right-click the scene in the Scenes sidebar, choose Import Data, and pick the backup file from the backups folder (the Backup Folder setting, by default `backups` in the output folder). That puts the scene back exactly as it was.

## Battle maps

A battle map is a plan at 5 feet a square, made to fight on. It's painted from your map art (art folders, art you choose, or FA Nexus) and drawn where there's none (see [Art](#art)), and made a scene with its walls, doors, regions, lights and roof tiles. There are three ways to make one:

- **Quick Start's Battle Map tab:** pick a Site (Wilderness, Roadside Building, Village or Town Street, Camp, Castle, Cave, Dungeon; a castle can have roofed or open towers and a moat, which makes its map 12 squares wider each way, and stands on level ground, on a rise with a dry ditch around its wall, or on a crag with a ramp up to its gate, by the seed unless its Site says which; a moat keeps it on level ground. Its yard's buildings stand against the curtain between the towers where there's room), its size, the season, time of day, weather and ground, its features (a road, a sunken road, a stream, a pond, a cliff, a rise, a hollow), how much is scattered over it, and its Story Props. In the wilderness the features meet: the road climbs the cliff by a ramp or a gully, the stream falls over the cliff (into a pool where there's room) and crosses the road at a footbridge, and the road may run straight, on a diagonal, bend off the map, fork or cross another; scatter lies thicker where they meet. A sunken road runs straight or on a diagonal, doesn't climb the cliff, and has ways down into it every so far along both sides. Every cliff can be climbed somewhere, by a ramp or a gully (two ways up on a map 40 squares or wider, where there's room), unless you tick Sheer Cliff. Where open ground lies far from anything to stand behind, a few rocks, bushes or logs of the scatter you asked for are laid there. The map's notes say if part of it can't be reached on foot, and where a Large creature (two squares wide) can't get to, such as through a door a square wide. Each map is turned or mirrored by its seed, so it may come out tall rather than wide; another seed gives another way. Or type what you want in the Describe box ("a roadside inn at night in spring with a stage and a kitchen"): what it understood is set in the form, where you can change it, and words it doesn't know are listed and left out.
- **Light and shade:** a battle map has the same sun as a town map: shadows fall north and a little east, as long as things are tall, hard edged and dark blue, with a thin dark line where a wall meets the ground and soft shade around the walls, deepest in alleys and courts. Fires, hearths, ovens, forges, torches and candles are painted with a warm glow on the floor or ground around them, and after dark (dawn, dusk or night) so are lanterns, lamp posts and lit windows, as well as the scene's own lights; no glow passes through a wall. By day, light falls through each window onto the floor inside. Out of doors the map's colors fade a little toward its edges, its roofs and tree crowns with it.
- **Ground and materials:** where one ground meets another (grass and a dirt road, a yard, a worn path, a pond's shore) the edge is ragged, tufts of grass reaching in and bare patches reaching out, with pebbles along a track's edges. Grass is lusher and darker near water and in the shade north of a building, paler on a rise, and broad patches of lusher and drier ground keep a field from looking flat. In spring and summer a few clusters of wildflowers grow on open grass, in autumn fallen leaves; none in winter, and none on roads, yards or against buildings. The ground under undergrowth and loose rock is painted on the squares that slow a walker. Each roof is a shade of its own within its material, a house and its wing alike.
- **Time, weather and states:** at dawn and dusk the sun is low, so shadows are long and fall west at dawn and east at dusk, in a warm light; night is left to the scene's darkness. Rain wets the ground and leaves puddles on tracks, yards and paving, and Overcast (painted only) softens the shadows and dulls the colors. Quick Start's **State** makes a roadside building, a street or a castle Ruined (roofs fallen in, walls breached, rubble and weeds, its lamps gone and its fires cold) or Burned (wooden walls burned away, charred beams, scorched ground, the trees beside it burned bare); any map Flooded (water 2 ft deep outside the buildings, deeper over a hollow, its fires out) or in a Deep Flood (5 ft, deep enough to swim; a cave's or dungeon's floor floods, not its rock); and a roadside, street, camp or castle on Market Day (stalls along the ways and in the square) or Quiet (stalls, awnings and the carts selling at the curb taken in). Its ground, ways, worn paths, buildings and trees stay where they are, so make the same map with the same seed in two states and the two scenes line up exactly, each named for its state.
- **Street maps:** a Village or Town Street's houses fill the map. A town's or a city quarter's stand in rows, wall to wall along the streets, with yards and courts behind and now and then a narrow way through to them; a house is left out of a row where that's the only way into the ground behind it (the notes say so). A hamlet's or village's houses stand apart. The quarter's notable building (an inn, a guildhall, a temple, a warehouse, a mansion or barracks) is drawn in full, with its rooms, floors and roof tile. Its neighbors are roofs only unless Neighbors is set to Full Interiors: closed all around on the scene (their windows are wall), their roofs painted on the map, no tiles. The quarter is dressed by its character: stalls in the square (most in a market quarter), a cart or wagon at a street's curb, heaps of its goods behind the houses (planks and firewood where things are made, sacks by the docks), awnings over shop fronts, signs hung out beside working buildings, a step before the notable building's street door and a gutter down a paved street. After dark a roofed neighbor's lantern burns by its front and some of its street windows glow.
- **From a town map:** on a village, town or city, the Battle Map tool takes a box you drag (or a 30, 45 or 60 square one you click to place) and **Make Battle Map** makes that area a battle map, twice true size by default so there's room to fight, and opens it in the window ready for Make Scene. It keeps the town map's streets, water, squares, notable buildings, walls, palisades, cliffs and high ground where they are and builds the rest again at battle size.
- **By hand:** start from a Quick Start battle map (or import a plan with `"kind": "battle"`) and draw on it with the same tools as any map, plus Rise and Hollow for height; Campfire, Brazier, Torch, Lamp Post and Light for light; the story props (Cairn, Standing Stone, Sledge); Horse, Mule, Ox and Picket Line for a camp; Footprints, Hoofprints, Paw Prints and Wheel Ruts for a trail; and the Regions group (Difficult Terrain, Greater Difficult, Hazard, Cover, Squeeze, Note).

What you get:

- **Buildings to fight in:** walls, doors and windows as Foundry walls, rooms divided by what the building is for and furnished, and a roof tile over each that fades when a token walks in. An inn, a mansion, a keep or a tower can have floors above and a cellar, each a level of the scene, joined by stairs.
- **Castles:** a stone town wall is built as a castle's, with a wall walk at 20 feet, towers with a room on every floor, and gatehouses with a portcullis.
- **Height:** rises, hollows, cliffs, banks, sunken roads and stream beds, each a region at its elevation, their faces painted in tiers with a shadow at the foot. With the Battle Map Heights setting a token's elevation follows the ground, and a walker can't go up or down a cliff.
- **Smooth hills:** a rise or hollow whose Edge is a slope all the way around is smooth ground: it rises gently from the foot of its slope to its top, hills that meet run into each other, and the ground is shaded as it turns toward the sun or away from it. Its elevation goes up in 5 ft steps, each a region (Hill (5 ft), Hill (10 ft), named for the rise when it has a name) with a thin line on the map where one step meets the next. Gentle ground isn't difficult terrain. Quick Start's Hills ground lays several low hills over the map, some running off its sides. A height with a cliff or bank anywhere on its edge, a straight one, one standing on a height with a cliff or bank, and a hollow a stream runs into (it fills as a pool) keep their edges as before.
- **Ways up:** where a ramp leads up a cliff, the cliff turns at the ramp's top and runs down beside it, its rock stepping down as the ramp comes down, so the ramp stands out as a way up; a path is worn down its middle (unless a road already climbs it). At each way down into a sunken road, the cut's cliff turns back into the ground beside it, a notch with a worn path down through it. These flanks and notches are painted only: they don't block movement or sight.
- **The land:** woods at battle size, streams and rivers that wander in their beds, ponds and loose rock, fields in rows, farmyards and docks; in winter, snow, drifts and ice along the streams. Fallen logs, stumps, roots and branches lie near the trees they came from, and ferns in their shade. From Quick Start, stumps and logs gather by the woods, rocks under the cliff, and bushes and ferns by the water and the woods' edge.
- **Trees:** each tree's trunk and roots are painted under its crown, seen when the crown opens for a token. A large trunk (3 ft across or more) is a wall that stops movement and sight, so a token can hide behind it; a smaller one stops movement only. Crowns come in two heights: the tall trees' at 30 ft, the rest at 20 ft, each tile of its own.
- **Worn paths:** the ground is worn bare from each building's outside doors and each campfire to the nearest road, and from a well to the nearest door, by the easiest way around buildings, walls and fences, trunks, cliffs, water and wagons, and in a ring around each fire. A road from Quick Start has two wheel ruts down it, with mud in them now and then, most in spring and autumn (a road's Cart Ruts setting).
- **Yards and camps:** a roadside inn has a woodpile, a trough and hay against its end walls (a farmstead hay, sacks and a woodpile; a smithy a woodpile, a quench trough and sacks; a watchtower a woodpile and stores); a campsite or caravan has logs to sit on around its fire, a cooking pot and packs by the tents; soldiers have firewood by the fire pit and stores by the commander's tent. Firewood, hay, sacks, a cauldron, a trough and planks are props of their own.
- **Stories:** Quick Start's Story Props (None, One or Two; One unless you change it) lays something that happened there on a wilderness, roadside or camp map: an overturned cart, a tree felled across the road, a cold camp, a fresh cairn, abandoned crates, or heavy tracks across the map. Each has a line for the GM, in the map's notes and on a pin only the GM sees, which opens the map's "Stories" journal entry (only the GM can see it until it's shared). The Story tool in a battle map's Draw palette places one of your own: its name goes on the pin and its note in the entry. A new map or an Update replaces the scene's story pins and brings the entry's pages up to date (a scene made from the same plan keeps its pins; a name you give the entry is kept).
- **Water:** clear in the shallows, its bed of stones showing through, darker toward its deep middle, with a wet line along the shore; ripples drift down a stream, white water breaks around stones now and then, and reeds grow in clumps along a stream's banks. A pond from Quick Start has bays and points rather than a round shore. At a ford the water runs over the road, with white water spilling off its downstream side and stepping stones along the other.
- **Waterfalls:** where a stream falls over a cliff, the cliff breaks for it the way it does for a ramp, turning and stepping down both sides of the gap, and the stream runs down through the gap as a cascade painted into the map: over wet rock, glassy at each step and white below it, with boulders it breaks around, into foam heaped at the foot, trails of it carried downstream, rings and spray. A cascade is water like the rest of the stream; a frozen one is ice.
- **Light:** a fire at each hearth, lamps and torches, the plan's own lights, and the plan's Time of Day (day, dawn, dusk, a moonlit night, or a dark night).
- **Props you can move:** carts, wagons, sledges, boats, barrels, crates, bedrolls and tents are tiles the GM can move, turn and resize, as furniture is, and horses, mules and oxen are tokens (the Movable Props on Battle Maps setting; with it off they're painted into the map). An animal's token shows a Forgotten Adventures token through FA Nexus when it has one (with Art From FA Nexus on and whole maps not drawn), else the creature's own token art, else the animal drawn from above at its painted size; it's visible to everyone and neutral, and made from a creature in your compendiums when one matches (the game system's packs first, then modules', then the world's; imported once into the actors' "AtlasScribe animals" folder, where deleting it has it looked for again), else from a plain actor with no stats; an Update leaves a token you've put in a combat or linked to an actor, and doesn't make that animal again. A new map or an Update replaces them, as it does furniture (a scene published from a map's path keeps the ones it had). A wagon is only a tile: it gets no walls.

### Battle map features

- **Sunken roads:** a road's Sunken setting (in feet) cuts it below the ground around it, with a bank or cliff each side and a short slope down into it every 16 squares or so along both sides, and a region in the cut at its depth; through a rise or a hollow its floor goes up or down with the ground, with a slope between. A stream that crosses it runs under the road. A road at the ground's level that meets it stops at its bank, with no way down: a ramp into the cut is for a later version. Quick Start's Sunken Road feature, or "a sunken road" in the Describe box, makes one.
- **Rises and hollows that touch** are one piece of ground when they're the same height: no edge between them.
- **Part of an edge:** a rise's or hollow's Edge is one kind all the way around; in a plan, `edges` makes a stretch of it another kind, by its corners: `"edges": [{ "from": 3, "to": 5, "edge": "slope" }]` turns the edge from the fourth corner to the sixth into a walkable slope (a ramp in a cliff, a collapse, a breach). Moving or removing a corner keeps the stretches on the corners they were on.
- **Night:** Night is moonlit: a blue darkness with enough light to see by, and fires and lamps warm against it. Dark night is near black, with only the lights you place.
- **Lights:** the Light tool places a light of its own: its bright and dim reach in feet, its color, strength and flicker (torch, flame, pulse, wave, fog), and whether it's lit only in the dark.
- **Regions:** drawn by you, never guessed. Difficult Terrain and Greater Difficult cost a walker double and triple movement; Squeeze costs double; Hazard, Cover and Note are named, colored regions. Each can carry a note, shown to the GM when a token enters. Cover and squeezing have no automation of their own in PF2e, so those carry their name and note.
- **Trails and picket lines:** a trail is a path of prints (footprints, hoofprints, paw prints or wheel ruts) from one end to the other; a picket line is a rope from stake to stake for tying animals to.
- **A prop's turn and size:** at a Turn of 0 a cart, wagon, boat, bedroll or animal runs down the map (a wagon's shafts and an animal's head to the south) and a sledge lies across it; a Turn turns it clockwise. Size is its whole length in feet along its longest side, a wagon's with its shafts: a 25 ft wagon is five squares long.
- **Plan check:** warns when a cart, wagon, tent, animal or other movable prop sits on a rise's or hollow's bank or cliff or on a sunken road's bank (a walkable slope or smooth hill is fine), or reaches into a building, at the size its art draws it unless its Size says otherwise.
- **The summary** lists the plan's regions with their notes, its lights, trails and picket lines, and its stories.

Limits for now: a big battle map is slow to paint, so the Battle Map tool's box turns amber past 60 squares a side.

## Caves and dungeons

Two of the Battle Map tab's sites, and two Draw tools for areas on any battle map:

- **A cave:** rock carved out by cellular automata. **Open Ground** sets how much is open, from tight twisting passages to wide caverns.
- **A dungeon:** rooms in solid rock joined by corridors, with doors where they meet. **Corridors** (narrow or wide) and **Doors** (none, some or all) set it.
  - **Design** decides how it's laid out. The Battle Map tab's dungeon is designed **from what it's for**. It has an entrance and a goal at the two ends of a main way. The goal is behind a locked door, and its key lies in a room off the way that you reach first.
  - On a medium or large map it also has a trapped short way between two rooms beside the long safe one, and a secret door on a hidden passage that cuts back toward the entrance. Each is laid only where it's truly the shorter way and stays clear of the other ways; the map's notes say when one isn't there. A small map's main way is too short for them.
  - A pit in a side room drops one way to a room further on. There are two or three side rooms (one on a small map).
  - Rooms are then laid out to fit. Each is named and furnished by what it's for and by the dungeon's **Theme**: Crypt, Prison, Temple, Sewer, Mine or Vault, by the seed unless you pick one. A shrine may have an apse or be round, the goal may be a cross or have alcoves, and some big halls are held up by pillars of rock. The goal is the biggest room.
  - A prison's or vault's locked way is a portcullis. A mine's, crypt's or sewer's may have a passage where the roof has fallen in (rubble, Difficult Terrain).
  - Each room has a GM map note saying what it is. The pit and the trapped passage are marked as zones, and the map's notes say where the key is and where the secret door leads.
  - **Size** sets how big a dungeon designed from what it's for is. A **Lair** has 4 to 6 rooms and a **Complex** 8 to 12 (the default). A **Sprawling** dungeon is three wings off a central hub, 15 to 25 rooms: each wing has its own locked far room, the last wing's the goal and the others' lairs worth guarding, and each wing's key lies in another wing, so a party goes out and comes back. Its rooms are named for where their wing lies from the hub (the East Ossuary, the West Ossuary). A **Megadungeon** is a sprawling level on each of three levels. A size that won't fit its map is laid out one size smaller, with a note.
  - **Levels** (1 to 5; three for a megadungeon unless you set them) stacks the dungeon. Each level is laid out below the one above, its theme changing going down (a temple above a crypt above a vault), and a stair joins them: from the end of a level's main way, behind its locked door, down to the room you arrive in on the level below. A pit over the level below drops there instead, a second way down. Each level is a level of the scene, with its own picture, walls, doors, furniture, zones and map notes, and the stairs are Foundry's Change Level regions.
  - **Secrets** (some, none or many) sets how much is hidden. Some is the secret passage above; None leaves it out; Many also hides every side room behind a secret door.
  - A **maze** is the other design: twisting passages a square or two wide (by **Corridors**) on a grid, with a lair at its heart in the middle, the entrance at an edge, and a few small rooms off the passages (by its Size: 1, 3, 5 or 7, so it has fewer rooms than a graph dungeon of that Size). Some of its dead ends open into loops, so there's more than one way through. Up to eight of its passages have **shifting doors** in two groups: one group is shut while the other is open, and every room can be reached either way. In Foundry they're secret doors (players see wall); the window's **Shift the Maze** button, or `shiftMaze`, opens the shut group and shuts the open one. Secrets Some hides one small room's doors, Many every small room's. A maze is one level.
  - On the Battle Map tab the Size above names the dungeon (Lair, Complex, Sprawling, Megadungeon), and its map is sized to fit it (a lair's small, a complex's medium, a sprawling dungeon's or a megadungeon's huge, 80 by 60) unless you pick a **Map Size**. A huge map is a dungeon's only. **Layout** picks the design (Graph, from what it's for; Maze; or Rooms, split from its ground), and **Theme** and **Secrets** are set there too. Describe reads "a megadungeon", "three levels deep", "a labyrinth", "a sewer" and "full of secrets".
  - A dungeon drawn with the Draw tool, or made before, is split into rooms from its ground, as it always was, unless you set its Design. One designed from what it's for in an area that isn't a plain box is laid out in the biggest box inside it. Where no design fits (a small map with wide corridors, a narrow shape), it's split into rooms, with a note.
- **Wear** on both (some or none): cracks, rubble, moss and puddles across the floor.

Their rock walls become Foundry walls that block movement and sight, and a dungeon's doors are Foundry doors: a locked door is locked, a secret door is a Foundry secret door that players see as wall (the passage behind it is drawn as rock in the picture), and a portcullis stops movement but not sight, rising when it's opened. Underground, no road, stream, pond, cliff or weather is drawn. The Describe box knows "a damp cave", "a dungeon with narrow corridors" and the like.

## Imports and exports

**Import** (in the window) reads:

- an AtlasScribe plan (JSON, or text with a fenced `mapplan` block);
- a Watabou city or village export (its JSON): its walls, roads, water and districts as a starting plan, built again by AtlasScribe (a script can keep its buildings);
- a Universal VTT file (.dd2vtt, .uvtt, .df2vtt): its walls and doors as stone walls with gaps, its lights, and its image under the sketch.

A scene's menu in the Scenes sidebar has **Export as Universal VTT** (its ground floor's walls, doors and lights, and its map as a PNG) and **Open Its Plan in AtlasScribe**.

## Battle Map Rules

A battle map works in any game system with Foundry's own region behaviors: banks, slopes, shallow water, undergrowth and loose rock slow walkers and stairs change level. Whatever slows a walker is laid on whole squares, so a square is plainly difficult terrain or not. With the Battle Map Heights setting (on by default) deep water is swum, a token's elevation follows the ground and a walker can't go up or down a cliff; with it off, deep water is greater difficult terrain. The Battle Map Rules setting adds the game system's own rules (set it to Foundry's own to leave them out):

- **Pathfinder Second Edition:** the scene's environment (underground for a cave or dungeon, else urban, forest or plains) and the places in it of another kind (a wood, deep water, a cellar), so terrain-based abilities see the terrain a token stands in; a scene's environment you set yourself is kept. With PF2E Visioner, fences, low walls and parapets give standard cover.
- **D&D Fifth Edition:** banks, slopes, shallows, ice, undergrowth and loose rock are the system's own difficult terrain, of its kinds (slope, liquid, ice, plants, rubble); the ground is laid as floors so the system's falling knows where a token stands and doesn't take a token on a rise for falling (laid even with Battle Map Rules on Foundry's own, and not for the ground with Battle Map Heights off). A token that jumps off a cliff lands below without the system's falling damage: roll it yourself.
- **Climbing:** a walker stopped at a cliff gets a card, whispered to them and the GM, with an Athletics check at the cliff's Climb DC (15, or 20 for a cut or built face, unless a cliff's own Climb DC setting says otherwise): a button in Pathfinder Second Edition and D&D Fifth Edition, plain words in other systems.
- **Other systems:** Foundry's own rules. A system that automates falling may mark a token standing on raised ground as falling: turn off its falling setting, or AtlasScribe's Battle Map Heights setting, to avoid that.

Another module can add the rules for its system with `registerRules` (see [From a script](#from-a-script)).

## Art

AtlasScribe ships no art. The illustrated style needs none: everything on it is drawn. The textured style and battle maps paint with art you already have: from art folders on your server first, then through FA Nexus when it's installed and the Art From FA Nexus setting is on. Where a battle map has no art for something, AtlasScribe draws it: grass, paving, floors, roofs, water, trees, props and furniture, so a battle map needs no art at all (the textured style paints a plain color instead). The drawn art comes in two looks, set in Configure Settings, AtlasScribe, Drawn Battle Art: Painted (shaded, in natural colors, sitting closest to Forgotten Adventures art) or Inked (pale colors with ink lines, like a town map). Draw Whole Battle Maps draws every battle map entirely, even where you have art, so a map has one look. A map painted from someone's art is for your own table under that art's license.

The Art window (Configure Settings, AtlasScribe, Art, or the pictures button in the AtlasScribe window) has three tabs.

### The Folders tab

The folders AtlasScribe looks in, from any file source Foundry can browse. Until you set your own, it's FA Nexus's download folder (`fa-nexus-assets`) when that exists, so art FA Nexus has downloaded works with FA Nexus turned off. Forgotten Adventures files are found by their file names anywhere in a folder, so a folder of FA's downloaded packs works as it is; FA Nexus fetches only what the folders lack. A folder listed first wins when two have the same file. Click **Add a Folder**, browse to it, then **Save and Read**; **Default** goes back to FA Nexus's folder.

For other art, put an `atlas-scribe.json` manifest in its folder saying which images fill which of AtlasScribe's art roles (the roles are listed in [data/roles/fa-nexus.json](../data/roles/fa-nexus.json), and each role's name shows under it in the Art tab), and how many pixels a square the art is drawn at (left out, 200, Forgotten Adventures' scale):

```json
{
  "atlasScribe": 1,
  "gridPx": 140,
  "roles": {
    "roof.slate": ["roofs/slate-*.webp"],
    "tree.deciduous": ["trees/oaks/"],
    "ground.grass": "ground/grass.jpg"
  }
}
```

Each entry is a path from the manifest's folder (webp, png, jpg and avif images are read): a file, a file name with `*` in it, or a folder ending in `/` (every image under it). Several images for one role are variants (at most 32 are used). Where two manifests name the same role, the first folder in the list wins, and within a folder the manifest nearer its top.

### The Art tab

Every kind of art AtlasScribe paints (its roles, grouped as roofs, trees, props, furniture and so on), each with a picture of what it's painted with now and where that comes from: your art chosen by hand, a rule, a manifest, a folder (Forgotten Adventures files found by name), FA Nexus, or none (drawn on a battle map, a plain color in the textured style). Search it, or show only one kind of source. For any role, choose an image or a folder of images to use instead (several are variants; at most 32 are used), and set the pixels a square your art is drawn at. Each image or folder you chose can be taken off again, or the whole role cleared. A role with seasons or sizes under it (Slate roof, with Slate roof in winter) can use your art for all of them too; otherwise a season's own art is used before yours.

### The Rules tab

Filename rules for a pack with no manifest. A rule gives a role every image in your folders whose name matches its pattern, where `*` stands for anything (`*slate*roof*`), or, when the pattern has a `/`, whose path inside its folder does (`roofs/*slate*`); with the art's pixels a square. Each rule shows how many files it matched; an earlier rule wins a role two rules both name. **Save and Read** applies them.

Which art a role gets: the most specific name first (a season's before the plain role's), and at each name your art chosen by hand, then a rule's, then a manifest's, then Forgotten Adventures files, from your folders or FA Nexus (the Art Order setting can put Forgotten Adventures files before rules and manifests). A name with no art to be had passes on to the next.

## Settings

In Configure Settings, AtlasScribe:

- **Art** (a button): opens the Art window.
- **Output Folder:** where plans, maps, thumbnails and scene backups are saved, under the Data folder. Leave it empty for this world's own `atlas-scribe` folder.
- **Backup Folder** and **Cache Folder:** where scene backups go, and what AtlasScribe remembers between renders to say what changed. Left empty, folders in the output folder.
- **Scene Backups:** every update, the first update in a session, or never. A scene AtlasScribe didn't make is always backed up first.
- **Art From FA Nexus:** let AtlasScribe ask FA Nexus for the Forgotten Adventures files your folders lack. It uses your FA Nexus Patreon connection, downloads into FA Nexus's folder, and may open and close FA Nexus's window during a render.
- **Art Order:** whether a folder's own art (a manifest or rule) or a Forgotten Adventures file comes first for a role.
- **Batch Tag:** a word every scene, tile, wall, light and region AtlasScribe makes is marked with (else each plan's id), for `api.batch`.
- **Largest Image:** a map wider or taller than this is also saved in parts and shown as tiles.
- **Layer Views** (each user's own): a view switch over overland maps in the window, to see how the generator made the land (see [Layer views](#layer-views)).
- **Render in a Worker:** lay out and paint off Foundry's page (the default). Turn it off only if maps fail to render in your browser.
- **Battle Map Zoom** (each user's own): how big a battle map made from an area of a town map is drawn: true size, or bigger so there's room to fight.
- **Drawn Battle Art:** Painted or Inked, for whatever a battle map has no art for.
- **Draw Whole Battle Maps:** draws every battle map entirely, even where you have art, so it has one look.
- **Movable Props on Battle Maps:** carts, wagons, sledges, boats, barrels, crates, bedrolls and tents as tiles to move, as furniture is, and horses, mules and oxen as tokens (the default), or all painted into the map.
- **Battle Map Heights:** a token's elevation follows the ground on battle maps, and walkers are kept off cliffs and out of deep water.
- **Battle Map Rules:** the game system's rules on battle maps, or Foundry's own.

## From a script

The window edits an ordinary plan, a JSON object, so anything it does can also be written into a plan by hand; these calls, from the browser console (F12) or a script macro as a GM, read, check, reroll, preview, render and publish one. Positions are in grid squares from the top left, sizes in feet. Every setting a plan can have, with its range, is listed in `TYPES` in `scripts/core/plan.mjs`. The API is ready from Foundry's `ready` hook (and fires `atlas-scribe.ready` with it).

```js
const as = game.modules.get("atlas-scribe").api;
const plan = { atlasScribe: 1, id: "vance-crossing", name: "Vance's Crossing", size: { squares: [40, 30], ftPerSquare: 25 },
  season: "winter", ground: "snow",
  features: [
    { id: "road", type: "road", class: "street", path: [[0, 15], [40, 15]] },
    { id: "town", type: "district", name: "Kestrel", shape: { rect: [8, 8, 32, 22] } },
    { id: "wood", type: "area", class: "woods", shape: { circle: [6, 5, 5] } },
    { id: "town-name", type: "label", of: "town", size: "large", show: "all" } ] }; // the town's name, over it
as.checkPlan(plan);                    // { plan, problems, ok }: every problem in plain words
await as.preview(plan);                // a quick sketch in a window: reroll and lock there
await as.render(plan, { publish: true }); // paints it, saves it, and makes a new scene
```

- Pass your own `seed` or `id` in a plan a script makes: otherwise every unnamed village gets the same id, and making a second one updates the first one's scene.
- `open()`: opens the AtlasScribe window. `quickPlan({ size, season, water, roads, center, surroundings, river, shape, high, name, seed, has, quarters, outside })` gives `{ plan, choices }` without the window (`has: { inn: true, temple: false }` for a village or town, `quarters: ["market", "docks"]` to keep only those, `outside: { citadel: true, suburbs: false }` for a city); `quickChoices` lists the choices.
- `briefPlan(brief)`: a battle map's plan from Quick Start's Battle Map choices (`{ site, size, season, time, weather, ground, features, trees, litter, rocks, brush, building, street, camp, castle: { towers, moat }, underground: { openness, corridors, doors }, name, seed }`; any left out has a default), giving `{ plan, brief, notes }` (notes say what couldn't be made as asked, and any key or value the brief doesn't know, such as `place` given at the top instead of under `street`). `briefChoices` lists the choices and their labels, and `readDescription(text)` reads words as the Describe box does.
- `landPlan(options)`: an overland plan from Quick Start's Region tab choices (`{ scale, type, seaSide, climate, hemisphere, span, mountains, towns, sites, realms, grid, size, names, nameSet, season, age, plates, coast, wind, rain, rivers, lakes, plateaus, volcanic, name, seed }`; any left out has its default, and `nameSet` is a name set's id or name in the world's library, or `{ name, text }`), giving `{ plan, choices, notes }`. The plan has its land but no towns yet. `sites` (none, few, some or many) is the Points of Interest choice.
- `placeTowns(plan, { seed, density })`: places towns, villages, castles, ruins, roads and bridges on an overland plan, replacing those the generator made that you haven't changed (`density`: few, some or many, else the plan's Towns), and rules its realms again when it has some. `placeRealms(plan, { seed, count })` does the same for realms (`count`: few, some or many, else the plan's Realms). Each gives `{ plan, added, removed, notes }`. A new seed moves them. `const { plan } = as.landPlan({ scale: "realm", type: "coastal", realms: "some", seed: 7 }); const placed = await as.placeTowns(plan, { seed: 7 }); await as.render(placed.plan, { publish: true });`
- `keepLand(plan)`: Keep This Land, giving `{ plan, path }` (the plan with `land.keep`). `keepNames(plan)`: Keep the Names, giving `{ plan, places, features }`.
- `nameSets()` lists the world's name sets (`[{ id, name, text }]`); `checkNameSet(text)` reads one (`{ ok, problems, samples }`); `saveNameSet({ id, text })` saves one (its name from its `name:` line) and gives its id; `deleteNameSet(id)` takes one out of the library (maps keep their copies); `useNameSet(plan, set, { rename })` copies one into a plan (with `rename`, the names it kept are made again by the set); `openNameSets()` opens the Name Sets window.
- `checkPlan(plan)`: reads a plan (an object, JSON text, or text with a fenced `mapplan` block) and lists its problems, errors first. Errors stop a render; warnings don't.
- `render(plan, options)`: lays the plan out and paints it in the background (Foundry stays responsive, with a progress bar), then saves the image to the output folder's `maps` folder. It never writes over a file. `publish: true` also makes a scene; `save: false` paints without saving. It gives `{ path, width, height, tiles, parts, ms, layout, overheads, furniture, mist, levels, drawn, missingArt, artFrom, artNotes, notes, warnings, changed }` (and `scene` when published).
- `publish(plan, { image })`: makes a scene from a rendered map (render's result, or the image's path): the background, the grid, lighting, fog, weather and navigation from the plan's `output.scene`, a thumbnail, and the plan's labels as locked text drawings, hidden from players unless the label says `show: "all"`. Given only an image path, it lays the plan out again for the buildings' use labels, which takes a moment for a big city; if that fails, the scene is made without them and a warning says so.
- To update a scene instead of making a new one, give its id: `publish(plan, { image, scene: "<scene id>" })` (or the same options to `render`). AtlasScribe only changes scenes it made; for any other scene add `force: true`. Before anything changes, the whole scene is saved to the backups folder (as the Scene Backups setting says; always for a scene AtlasScribe didn't make). The scene keeps its name, your own drawings, tokens, walls and lights stay, and the labels AtlasScribe added before (from any plan) are replaced. If the map's size or padding changes, things you placed by hand may no longer line up with it.
- `reroll(plan, ids)`: gives `{ plan, rerolled, skipped }`, the plan a copy with new seeds for those districts or areas (one id or a list), so they're drawn again and nothing else moves. Leave out `ids` to reroll every district and area that isn't locked. `const { plan: next } = as.reroll(plan, "town"); await as.render(next);`
- `lock(plan, ids)` and `unlock(plan, ids)`: a copy of the plan with those features locked or unlocked; a reroll leaves locked ones alone. Seeds and locks are kept in the plan (`seeds`, `locked`), so a plan always draws the same map.
- `openArt()`: opens the Art window. `openFiles()`: opens the Files window. `openPlan(scene)`: opens a scene's plan (or `{ path }` a plan file's) in the window.
- `build(plan)`: lays a plan out without painting: `{ layout, roles, notes }`. `art(plan or roles)`: the art each role would be painted with: `{ art, missing, notes, from }`. `summary(plan or { scene })`: the plan as built, as text.
- `importPlan(input)`: imports a plan, a Watabou export or a Universal VTT file (text or object), its image saved under the output folder: `{ plan, notes, from }`. `exportUVTT(scene, { download })`: a scene as a Universal VTT object.
- `snapshot(scene, { side, tokens, lighting, save })`: a picture of a scene without viewing it: its background, tiles and tokens under its darkness and lights, saved to the output folder's `snapshots` folder (`save: false` gives a data URL instead): `{ path or url, width, height }`. side is its longest side in pixels (2000 unless given, from 64 to 6000, never bigger than the scene itself). Its lighting is AtlasScribe's own, close to Foundry's but not the same: walls don't stop light and there's no vision or fog. It's for comparing maps, not for what players see.
- `shiftMaze(scene)`: on a scene with a maze's shifting doors (the viewed scene unless given), opens the shut group and shuts the open one, for the GM: `{ shut, doors }` (shut is the group now shut, A or B), or null when the scene has none.
- `planOf(scene)`: the plan a scene was made from; publishing keeps it in the plans folder under its id. `savePlan(plan, { file })`: saves a plan there (by its id unless `file` is given).
- `batch(tag)`: what AtlasScribe made with a batch tag: `[{ id, name, scene, documents }]`.
- `rescanArt()`: reads the art folders again and gives what each holds: `[{ folder, files, dirs, manifests, roles, cut, error, errors }]`.
- `preview(plan, { px })`: opens the plan in the AtlasScribe window (px: the sketch's pixels a square) (see [Changing the map](#changing-the-map)) and gives the window. Copy the Plan puts the plan, with its new seeds and locks, on the clipboard, and the window's `plan` holds it too: `const app = await as.preview(plan); /* reroll until you like it */ await as.render(app.plan, { publish: true });`
- If the window holds a plan you haven't saved, `preview` shows it and asks before replacing it, and throws if you keep it.
- `registerRules(systemId, adapter)`: adds the battle map rules for a game system; what an adapter can give (region behaviors, more regions, the scene's own settings, walls, the climb check, falling) is described at the top of `scripts/foundry/rules.mjs`. A module can also add its adapter on the `atlas-scribe.rules` hook, fired at setup with this function. `rules` names the rules battle maps follow now.
- `cancel()`: stops the job that's running; its promise rejects with an error whose `canceled` is true. One job runs at a time; `busy` says whether one is, and `version` is the module's version.

