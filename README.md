# Tesla Card for Home Assistant

A dashboard card for a Tesla Model 3 tracked by [TeslaMate](https://github.com/teslamate-org/teslamate)
(its MQTT entities). Instead of a picture it shows a **3D model you can orbit** that follows the car:

- doors, windows, frunk, trunk and charge port open and close as they do on the car,
- the wheels turn while driving (backwards in reverse), the lights are on while driving,
- when plugged in, a plug sits in the charge port with a cable that fades away; while charging,
  blue waves run along the cable towards the car,
- the body colour is yours to pick (Model 3 paint presets or any custom colour).

![Tesla card: charging with the plug in, and with doors, frunk and trunk open (demo values)](docs/card.png)

Below the car: battery with the charge limit marker and range, the charging line (power, current,
time to full, energy added), lock / doors / windows / frunk / trunk / port / plug / sentry / climate,
location and odometer, inside and outside temperature, and tire pressures with low-pressure warnings.
Clicking any value opens the entity's history.

## Install

1. Copy `custom_components/tesla_card` into your Home Assistant `custom_components` folder
   (or add this repository to HACS as a custom integration) and restart Home Assistant.
2. Settings → Devices & services → Add integration → **Tesla Card**. This loads the card and adds a
   *Body color* text entity, so the colour you pick is the same on every device.
3. Put the 3D model at `/config/www/tesla_card/model3.glb` (see below).
4. Add the card:

```yaml
type: custom:tesla-card
```

### The 3D model

The model is **not included** (it is not ours to distribute). The card is made for the
*Tesla Model 3 2019* glTF model whose nodes are named `Door_LF_Spatial`, `Window_LF_Spatial`,
`Hood_Spatial`, `Trunk_Spatial`, `Charge_Cap_Spatial` … and that carries an open/close animation.
Prepare it once with Blender 4.2 or newer:

```sh
blender -b --python tools/prepare_model.py -- Tesla_Model_3_2019.glb model3.glb
```

and copy `model3.glb` to `/config/www/tesla_card/`.

## Options

| Option | Default | |
|---|---|---|
| `title` | the car's name | Card title |
| `prefix` | found automatically | TeslaMate entity prefix, e.g. `my_car` for `sensor.my_car_battery` |
| `model` | `/local/tesla_card/model3.glb` | URL of the prepared model |
| `range` | `rated` | `rated`, `ideal` or `estimated` |
| `rhd` | `false` | Right-hand drive (driver doors on the right) |
| `height` | `260` | Height of the 3D view in px |
| `color` | | Body colour when the *Body color* entity is not set up, e.g. `"#4a4f55"` |
| `wheels` | `silver` | Rim finish: `silver`, `graphite`, `original` or a colour like `"#b0b4b8"` |
| `scale` | `1.1` | Size factor |
| `language` | Home Assistant's | `en` or `pl` |

Drag to orbit, Ctrl + mouse wheel or pinch to zoom, double-click to return to the default view.
The view renders only while something moves, so an idle card costs nothing.

## Credits

[three.js](https://threejs.org) r188 (MIT, `frontend/vendor/three-LICENSE.txt`), bundled with
`tools/three-entry.js` and esbuild.
