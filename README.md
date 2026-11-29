# AtlasScribe: Map Generator

Maps for Foundry VTT, made in the game: villages, towns and walled cities, kingdoms, continents and whole worlds with their towns and roads, and battle maps to fight on, from a roadside inn to dungeons of many levels, towers, ships, mines, a tree village and an arena.

You say what matters (the roads, the river, the square, the walls, what each district is like, an inn with a stage and a cellar of casks) and AtlasScribe fills in the rest: side streets, plots, houses, gardens, trees, rooms and furniture. Change anything on the map, reroll a district you don't like, lock the ones you do, and make it a scene. It needs no art: town maps are drawn in an illustrated style, overland maps are painted like a hand-painted atlas, and battle maps paint with the map art you have and draw whatever you don't.

It's system agnostic and for the GM. On battle maps it also follows the rules of Pathfinder Second Edition and D&D Fifth Edition.

## What it looks like

A town from Quick Start, drawn with no art, grown from where its roads meet, with its fields in bands, hedges, farmsteads and a watermill around it:

![A Quick Start town on a river, drawn in the illustrated style, with fields in bands, hedges, farmsteads and a watermill on its mill race](docs/images/town.jpg)

A city of 30,000 people grown over its land, the old wall around its first town inside the town wall:

![An invented walled city in a bend of a river, with wards, an old inner wall, institutions, suburbs at its gates and fields beyond](docs/images/city.jpg)

A battle map made with no art at all, with its roofs on, as players see it from outside, and off, as a token inside sees it:

![A roadside inn and stable, roofs on and roofs off, showing tables, a bar, a kitchen and a stable](docs/images/battle-map.jpg)

The inked look, on a village street in autumn with its market place:

![A village street in autumn drawn in the inked look, with slate roofs, fenced yards and stalls around a market place at the crossing](docs/images/battle-inked.jpg)

A wilderness in autumn at dusk, where a stream falls over a cliff, with a road and a footbridge:

![A wilderness battle map in autumn at dusk: woods in red and gold, a stream falling over a cliff into a pool, a footbridge and a road](docs/images/battle-wild.jpg)

A dungeon of two levels, and the GM's Reference Map of it, its rooms numbered as the key in its journal numbers them:

![A dungeon level of stone rooms joined by passages, beside its Reference Map: both levels in plain colors, the rooms numbered, traps in red, and arrows from each stair to where it comes down](docs/images/dungeon.jpg)

A ship at the quay, a tree village's platforms and an arena:

![A warship moored at a stone quay, a tree village's platforms and rope bridges in the canopy, and an arena with its sand and stands](docs/images/sites.jpg)

A kingdom 240 miles across from Quick Start's Region tab, its land generated, with its towns, fields, roads, bridges, points of interest and names:

![A generated coastal kingdom: forested hills and snowy peaks inland, drowned inlets and islands on the coast, fields around the towns, roads in red, and a key](docs/images/kingdom.jpg)

A map at realm scale, 720 miles across, divided among realms whose borders follow its ranges and rivers, with ports and sea lanes:

![A generated realm map with several realms, a band of color inside each border, a crown on each capital, their names curved across their land, and sea lanes between the ports](docs/images/realms.jpg)

The same realm in its political view, each realm in flat color with its provinces:

![The realm map's political view: realms in flat colors, faint province lines, capitals and realm names](docs/images/realms-political.jpg)

Quick Start, for a town or a battle map, from a few choices or a few words:

![The Quick Start window, a town described in words and read into choices](docs/images/quick-start.png) ![The Battle Map tab, a roadside inn described in words](docs/images/quick-start-battle.png)

## Install

In Foundry's Setup screen: Add-on Modules, Install Module, and paste this manifest URL:

```
https://github.com/Sir-Bayard/atlas-scribe/releases/latest/download/module.json
```

Enable AtlasScribe in your world. It needs Foundry 14 and works with any game system. No other module is needed. Its window and notes are in English only.

## Your first town

1. As the GM, open the Scenes tab and click **AtlasScribe**.
2. Click **Quick Start** (the magic wand). Pick a Place (a hamlet up to a metropolis) or a number of People, a season, the water and roads, or type what you want in the Describe box: "a walled market town called 'Kestrel's Rest' on a river, with a temple and an inn, in autumn". What it understood is set in the form, where you can change it. Set a choice to Any and the seed picks.
3. **Make the Plan.** The map appears in the window in a second or two (a city takes a few seconds, a metropolis 10 to 20, and a city of many people a minute or more). Click a district to reroll it, lock it or change its settings; drag its corners to reshape it; Draw adds roads, rivers, woods, walls, buildings and labels. Drawing and reshaping need a mouse; everything else works from the keyboard.
4. **Make Scene.** AtlasScribe draws the map and makes it a scene, with hidden labels for the GM on the notable buildings. The scene takes its name from the plan's name, or from the place named in Quick Start. It's in the Scenes tab; the eye button beside Update Scene goes to it.

## Your first battle map

1. In Quick Start, open the **Battle Map** tab.
2. Pick a Site (Wilderness, Roadside Building, Village or Town Street, Camp, Castle, Cave, Dungeon, Tower, Ship, Mine, Tree Village, Cliff Dwellings, Arena), the season, the time of day and what's scattered about, or describe it: "a roadside inn at night in spring with a stage, a cellar of casks and rooms upstairs".
3. **Make the Plan**, look it over in the window, then **Make Scene**.
4. The scene has walls, doors and windows, rooms with furniture you can move, wagons and tents you can move too, horses and oxen as tokens, roofs that fade as a token walks in, floors above and cellars as levels, lights and regions for height and water, and a moonlit night when it's set at night.

On a battle map you can also sink a road between its banks, draw your own lights, regions for difficult terrain, hazards, cover and notes, and trails of prints and picket lines. `api.snapshot` takes a picture of a scene without opening it, for comparing maps.

- **Dungeons** are designed from what each room is for, up to five levels, with traps, secret doors, set pieces and a GM key: a Key page and a Reference Map in a journal entry only you see, named for the map ("Old Crypt Key").
- **Linked places:** a wilderness, roadside or camp map can have a Way Down (a cave mouth, a mine's entrance tunnel or a stair); click it in the window and **Make the Place Behind** makes the map it leads to, in place of the first (save the first one: an unsaved map can't be linked). Once both are scenes, a pin at each end links them.
- **Sets:** on the Battle Map tab, a Wilderness, Roadside Building or Camp can have a **Set** of two to six maps along one road. Every scene is made at once (a few minutes for six), each linked to the next, in one scene folder.
- **Sound:** add your own sound folders in the Art window's Sounds tab, and a battle map plays running water, fires, an inn's common room, wind and the rest where they are. AtlasScribe has no sounds of its own, so nothing plays until you add a folder.

You can also drag a box on a town map with the **Battle Map** tool, then click **Make Battle Map**: that corner of town opens in the window as a battle map, its streets and notable buildings where they were, ready for Make Scene.

## Your first overland map

1. In Quick Start, open the **Region** tab and pick a Scale: Kingdom (240 by 160 miles), Realm (720 by 480), Continent (2,400 by 1,600) or World.

   ![The Region tab of Quick Start, set to a coastal realm with some realms](docs/images/quick-start-region.png)

2. Pick the Land (a coast, an island, many islands, continents, an inland sea and more), the climate, how many mountains, towns, points of interest and realms, and how names sound. A choice on Any lets the seed pick.
3. **Make the Plan.** The land is simulated: ranges rise where plates meet, rivers wear their valleys and join on their way to the sea, the sea floods the valleys into inlets and leaves hilltops as islands, rivers crossing dry country run out in salt pans and marshes, the far side of a range from the wind is drier, and warmth, rain and the rock underneath decide what grows. Towns, villages, castles and the roads between them go where people would build them, with fields around them, inns, mines, shrines and lairs where they'd be, ports and sea lanes on the coast, and peoples who name the land in their own way.
4. Plan Settings (the gear) has **Reroll Places** (it places the towns again) and, once there's a city or town, **Place Realms** (**Reroll Realms** once there are realms): realms of their own kind and rule, with neighbors, provinces and named wild lands between them. Its **Land** group has the land's own settings, **Reroll Land** and **Keep This Land**. Click a place to rename it, or drag it to move it; click a realm's name to rename or recolor it, change its rule or give it another capital. What you change stays when you reroll. The Draw palette's **Shape the Land** tools draw a range, a peak, a sea or a biome for the land to follow.
5. **Make Scene.** The scene has a grid of hexes (or squares) in miles, and its towns, realms and key are tiles you can hide. The map's name and its names are hidden from players until you show them: show the name's cartouche from the Tiles controls, and the names from the **AtlasScribe Labels and Views** control in the scene controls (**Show Every Label to Players**, or right-click one name). There, drag a name to move it, or double-click it to change its words, size, bend or color on this scene (rename a place or realm in the window to change it everywhere). The same control switches the physical, political and cultural views, when the map has realms or peoples.

**Make Gazetteer** (in Plan Settings) writes a journal entry only you see, with a page per realm, the towns and what the map decided of them, and the points of interest and secrets with a note on each; once the map has a scene, it also puts map notes on its cities and towns. **Troubles** (in Plan Settings) marks invasions, rebels, floods and plague on a scene tile only you see.

**Keep This Land** (in the Land group) saves a land you like, so a later version of AtlasScribe won't move its coasts, ranges or rivers. **Name Sets** let you write how your world's names sound. Click a city, town, village or hamlet and **Make This Town**: Quick Start opens filled in with what the map shows of it (its size, name, river, coast or lake, roads and the way each runs, its hills and the land around it, its walls and temple), for you to change before making it. A castle's **Make This Castle** makes its battle map. Either one replaces the overland map in the window, so save the map first.

## Local regions and imports

- **A local region:** the Region tab's Local scale makes the classic region map, 40 to 80 miles across, with towns, villages, castles and the roads between them, woods, hills and mountains.
- **Other tools' maps:** **Import** opens a Watabou city or village (its JSON) as a starting plan, or a Universal VTT file (.dd2vtt, .uvtt, .df2vtt) with its walls and image. A scene's menu in the sidebar has **Export as Universal VTT**.
- **Examples:** [a village](examples/village-edrics-cross.json), [a city](examples/city-kestrelmouth.json) and [an inn](examples/inn-lantern-and-oar.json) to download and open with **Import**.

## Art

AtlasScribe ships no art and needs none.

- **Town and city maps** are drawn in the illustrated style: ink lines, one light palette, streets by their paving, fields by their crop. Nothing to set up.
- **Battle maps** paint with your map art where you have it and draw the rest. With no art at all, the whole map is drawn, in one of two looks (Configure Settings, AtlasScribe, Drawn Battle Art): Painted or Inked.
- **Your own art:** Configure Settings, AtlasScribe, **Art** opens the Art window. List folders of map art on your server on its Folders tab (then **Save and Read**); Forgotten Adventures files are found by their names, and any other pack can say which image is which with a small manifest or with filename rules. You can also choose an image for any kind of art by hand. If you use FA Nexus (Forgotten Adventures' own Foundry module), AtlasScribe fetches the Forgotten Adventures art you have through it: it uses your FA Nexus Patreon connection, downloads into FA Nexus's own folder, and may open and close FA Nexus's window during a render. Without a Patreon connection it uses FA's free art where there is some, and draws the rest. Configure Settings turns that off.

![The Art window, showing art from a pack chosen by a manifest, rules and by hand](docs/images/art-window.png)

A map painted from someone's art is for your own table under that art's license.

## Game rules

- **Any system:** Foundry's own region rules. Banks and shallow water slow walkers, and stairs change level.
- **With Battle Map Heights on (the default):** deep water is swum, a token's elevation follows the ground, and a walker can't step off a cliff.
- **Pathfinder Second Edition:** scenes and regions get their environment (underground, urban, forest, plains), a walker stopped at a cliff gets an Athletics check at its Climb DC, and with PF2E Visioner fences and low walls give cover.
- **D&D Fifth Edition:** banks, slopes, shallows and ice are its own kinds of difficult terrain, the ground is laid as floors for its falling, and a walker stopped at a cliff gets an Athletics check.

## What it saves

Maps, thumbnails, backups, kept lands, snapshots and dungeon keys go into the folders set in Configure Settings (by default an `atlas-scribe` folder inside your world's folder). They build up as you remake scenes; the window's **Files** button shows each plan's files and which one its scene uses, and Foundry's file browser can delete the rest. Anyone logged in can fetch a file under Data if they know its path, so don't keep secrets in a map's name. A dungeon's GM reference map (its rooms numbered, its traps and secret doors marked) is saved in the keys folder and shown only in your journal, but a player who knows the path could find it from the browser console.

AtlasScribe won't change a scene it didn't make unless a script publishes with `force: true`. That replaces the scene's grid, padding, fog, vision and environment as well as its picture (it's backed up first).

## Learn more

The [guide](docs/guide.md) covers everything: the window and every tool, cities and their wards, battle maps, overland maps and name sets, art folders and manifests, and the API for scripts. A script should pass its own `seed` or `id`: otherwise every unnamed village gets the same id, and making a second one updates the first one's scene.

## Changes

See [CHANGELOG.md](CHANGELOG.md).

## How it was made

Written with Claude and tested in Foundry 14.

## Problems and suggestions

[Open an issue](https://github.com/Sir-Bayard/atlas-scribe/issues).

## License

MIT. See [LICENSE](LICENSE). AtlasScribe isn't affiliated with Forgotten Adventures; FA Nexus is named only to say what AtlasScribe works with.

## Pathfinder

AtlasScribe is an unofficial, free module for Foundry VTT. It is not published, endorsed or specifically approved by Paizo Inc. Pathfinder is a trademark of Paizo Inc., used here only to say which game its battle map rules work with. The module follows the game's rules, which Paizo publishes under the ORC License, and refers to them by name; it doesn't reproduce Paizo's rules text, art or setting material. D&D Fifth Edition (Dungeons & Dragons is a trademark of Wizards of the Coast) is named only to say which game its battle map rules also work with; the module isn't affiliated with or endorsed by Wizards of the Coast.
