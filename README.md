# Optical Bench

Optical Bench runs in a browser with a local static server and uses millimetres for position and degrees for rotation. The app has no package dependencies.

## Open the app

[Open Optical Bench on GitHub Pages](https://jdm2425.github.io/optical-bench/). To carry a project between the hosted app and a local copy, use **Save project** and then **Open**.

On Windows, double-click [start-optical-bench.cmd](start-optical-bench.cmd). It uses Python 3 and opens your default browser. Keep the terminal open while using the app.

From a terminal in this folder, run `python3 serve.py` (or `py -3 serve.py` on Windows) and visit [http://127.0.0.1:8765/](http://127.0.0.1:8765/). Use the same browser profile and address to reopen its autosaved project. Each browser origin has its own IndexedDB store.

## Work with the bench

- Drag a library component onto the canvas, or click it to add it near the centre. Select and drag optics to move them. Shift-click to add or remove components from the selection, or turn on Select multiple in the toolbar. Arrow keys and the group inspector’s arrow buttons move the selection by one snap interval, or by 0.01 mm when Snap is off. Drag the round handle to rotate in 5° steps, or hold Shift for free rotation. The inspector accepts exact X, Y and rotation values. The canvas uses X rightward, Y downward and positive rotation clockwise.
- Scroll to zoom around the pointer. Use the hand tool or hold Space to pan. Press F to fit the layout. The Grid and Snap controls work independently. Under **Project notes → Bench grid**, choose **1-inch bolt holes** (25.4 mm pitch) and snap to **½ inch** (12.7 mm) or **¼ inch** (6.35 mm). New projects use the 1-inch grid with half-inch spacing when Snap is enabled. Existing projects retain their metric grid until switched. Component positions stay in millimetres. Figure bounds use inches on the 1-inch grid and millimetres on the metric grid. Undo or redo a drag as one edit with Ctrl/Cmd+Z or Ctrl/Cmd+Shift+Z. Duplicate with Ctrl/Cmd+D and delete with Delete.
- Open **Lab record** on a selected optic to edit its notes, dated measurements and attachments. The crystal also has fields for material, cut, orientation and thickness. Add a measured spectrum as an image or as a two-column CSV or TSV with an optional header such as `Wavelength (nm),Intensity (a.u.)`. Edit axis names and units under the chart. Image uploads support PNG, JPEG, WebP, GIF and AVIF up to 15 MB each.
- Open **Project notes** from the project title or inspector toolbar. Use the pin tool to place a location note. Each pin has an **Include in publication figure** checkbox.
- **Save project** downloads editable JSON with the layout, styles, notes, measurements and attachments. Use **Open** to import it. Browser-local autosave also includes attachments. Use a portable project file to transfer the setup to another browser or machine.
- **Figure** sets the style, background, ray colour, stroke, arrows, label placement and crop in bench coordinates. Switching style packages applies the package’s default ray colour. Use **Fit to content** to fit optics, labels and included pins. **Export figure** previews and downloads an editable SVG. The SVG uses groups for rays, beam arrows, optics, component labels and included annotations.

## Optical fibre

Add **Fibre link** from Steering & shaping. Drag either filled endpoint or the white bend handles to route the cable. **Add bend** splits the longest section, and **Remove last bend** removes the bend closest to the output in route order. Drag the cable itself to move the whole link. Rotation sets the input direction and rotates the cable. Set the output direction relative to the input in **Optical parameters**.

The cable is saved with the project and included in the SVG figure. New links start with **Trace ideal transmission** enabled. If an existing link has tracing off, enable it under **Fibre routing**. Aim a beam at the input, from the left when the fibre rotation is 0°. The tracer captures forward rays within the input opening and emit them from the output with the specified transmission and their original wavelengths. When light passes through, the cable shows a coloured trace and the inspector reports the output power. This model uses the transmission you enter for the entire link.

## Reflective optics and wavelength conversion

- **Roof retroreflector** models a hollow roof in the bench plane. At 0°, its opening faces left. Aim an incoming beam above or below the ridge to see a return on the opposite side. For head-on incidence the return is offset by twice the input ray’s distance from the ridge. Reflectivity applies at each bounce. [Thorlabs HRS1015-P01](https://www.thorlabs.com/item/HRS1015-P01)
- **Right-angle mirror prism** models the two externally coated legs of a knife-edge prism. At its default rotation, an incoming beam from the left folds up or down depending on which side of the knife edge it hits. The model terminates rays at the uncoated back or exact ridge and treats the faces as ideal, without a bevel or wavelength-dependent coating response. [Thorlabs MRAK25-P01](https://www.thorlabs.com/item/MRAK25-P01)
- **Curved mirror** traces a spherical surface. Set a positive focal length for a concave mirror and a negative one for a convex mirror. The signed curvature radius is twice the focal length. The clear aperture is the width along the centre tangent. The reflective face points opposite the rotation axis. [Spherical mirrors](https://openstax.org/books/university-physics-volume-3/pages/2-2-spherical-mirrors)
- **OAP mirror** takes the reflected focal length, measured from the mirror centre to the focus, and a signed off-axis angle. The mirror rotation is the direction of the centre normal in bench coordinates. To focus a collimated beam, set rotation to the beam direction plus half the signed off-axis angle. For a beam travelling right, a rotation of 45° and an off-axis angle of 90° focus upward. A negative off-axis angle folds to the other side when the rotation is adjusted to match. [Off-axis parabolic mirror geometry](https://www.edmundoptics.com/knowledge-center/application-notes/optics/off-axis-parabolic-mirror-selection-guide)
- **Crystal → Optics → Wavelength outputs** adds up to eight collinear output channels. Each can match a specific input wavelength in nm or any input when left blank. Conversion applies to the transmitted power, with the remaining share continuing at its original wavelength. If the matching shares exceed 100%, the model scales them proportionally. Enter your own conversion fractions. The model uses those fractions directly, while the lab record holds measured values and crystal specifications.
- **Dichroic mirror** reflects within the reflection centre ± half the bandwidth, including the endpoints. The in-band and out-of-band reflection percentages control how much power reflects. The balance transmits. With zero bandwidth, the selected centre wavelength is matched exactly.
- Load **Frequency doubling and separation** to see a 1064 nm pump, a 532 nm conversion channel, a dichroic and an OAP focus. Read simulated power by wavelength on each detector. Use **Figure → Colour rays by wavelength** to distinguish the channels on the bench and in SVG exports. UV and IR use false colours.

## ComponentLibrary 2D skin

In **Figure → Style package**, select **ComponentLibrary 2D**. Select **Colour (default)** to switch back. The skin uses the built-in symbols where it has no mapped artwork. The [artwork credits and licences](dist/component-library-credits.html) apply to the imported symbols.

## Extend the libraries

### Components

1. Add a stable key in [library.js](dist/js/library.js). Give the definition a display name, prefix, category, symbol ID, behavior ID, inspector description and a parameter schema. Numeric fields specify defaults, units and ranges. Optional `recordFields` specify component-specific lab fields.
2. Reuse an existing behavior or add one in [trace.js](dist/js/trace.js). A behavior receives the ray, optic, normal, tangent, signed incident normal velocity, local hit offset and parameters. Return outgoing direction vectors and power fractions, and provide a wavelength in nm when a branch changes it. The engine handles finite surface intersection, branch propagation and spectral power. The default surface span uses `params.diameter`. Curved surface intersections are defined in [reflectors.js](dist/js/reflectors.js).
3. Reuse an SVG symbol or add one to the `symbols` map in [render.js](dist/js/render.js). The renderer calls it with the optic and its half-aperture. Draw around the origin in local millimetres, with the normal along +X and the surface along Y.

Keep type IDs and parameter keys stable so existing portable projects remain readable. When a format change requires migration, extend `normalizeProject` in [project.js](dist/js/project.js). Editable example layouts are in [presets.js](dist/js/presets.js).

### Styles

Add a package with a stable key in [styles.js](dist/js/styles.js). Set the display name, default ray, ink, label and pin colours, and optional stroke/fill palette entries keyed by symbol ID. An optional `symbols` map can override the vector drawing for individual symbol IDs with the same drawing contract. The new package appears in Figure settings. Style changes operate only on the renderer and figure settings.

## Ray models

The tracer propagates geometric rays and power in 2D. Mirror and splitter surfaces have finite apertures. Lenses apply the paraxial thin-lens slope change. Lasers assign the starting wavelength. Filters attenuate all wavelengths by a fixed percentage. Crystal conversion and dichroic splitting use the user-entered parameters. The Michelson preset traces each arm as a separate geometric branch. Screen and detector readouts report intercepted simulated power and ray hits. A depth and segment limit bounds repeated reflections.

The editor controller is in [editor.js](dist/js/editor.js), with viewport logic in [canvas.js](dist/js/canvas.js), inspector views in [inspector.js](dist/js/inspector.js), and browser storage and project import in [project.js](dist/js/project.js).

## GitHub Pages deployment

An open hosted tab checks for new releases and shows **Update available** when there is a newer build. Finish autosaving before reloading.

Run `python3 prepare_pages.py /path/to/gh-pages-checkout` against a checkout of the deployment branch. Commit and push that checkout to `gh-pages`. The script gives each set of JavaScript and CSS assets a content-based URL and retains earlier URLs for browsers that still have their HTML cached.
