# Visual profile 1.3

The synthetic editor includes a Spin button and a Direction dial. The Java Dial handler sets the angle, text and SVG geometry in the Wasm worker. This fixture demonstrates a fixed rotation. Selection, randomness and Wheel gameplay belong to the application.

## Host and renderer

For this fixture, load the default theme CSS and register the native wa-button before mounting. The HTTP harness serves styles/themes/default.css, components/button/button.js and their dependencies from the locked Web Awesome 3.16.0 dist-cdn directory on the same origin. These are trusted host assets. The plugin supplies no scripts, CSS files or Angular code. Set wa-light or wa-dark and the appropriate direction on the mount. The host samples computed direction on dispatch. Set the language in the embedding document. Fixture labels are in English.

Element.waButton(key, brand) emits the variant property and supports Gesture.ACTIVATE through the native click event. The browser handles keyboard activation. The renderer confines writes to owned nodes. HTML styling is limited to the permitted color values. The host owns theme tokens. Element.svg creates svg, g, circle, line and text in the SVG namespace. The adapter validates each attribute against its tag. The fixture uses a 100 by 100 view box, integer coordinates from 0 through 100, rotation from 0 through 360 around (50, 50), and paint from currentColor, none or six-digit hex. No external references, arbitrary transforms, style strings or foreign elements are admitted.

## Clock and recovery

Before dispatch the worker calls jwebmpEnvironment with integer milliseconds since mount, the reduced-motion preference and ltr or rtl. Java ignores backwards time and requests another frame through jwebmpNeedsFrame. Only a true frame flag in a valid reply can schedule requestAnimationFrame. The host prioritizes queued input and permits one outstanding exchange. No timer drives rendering. After 2,147,483,647 milliseconds the next dispatch closes the instance. Use a fresh approved mount.

The dial eases to 270 degrees over 600 ms. Skipped frames advance directly to the sampled position. Reduced motion completes on activation or on the next animation frame after a preference change. The handle's suspend() cancels the scheduled callback and makes the container inert. An already dispatched exchange may finish. resume() drains queued input and schedules any requested frame using elapsed time including the gap. These methods only pause presentation. For session suspension, revocation or disconnect, abort and follow the [worker recovery rules](worker-host.md).

## Verification

Run npm ci --ignore-scripts and install the Playwright Chromium and Firefox binaries as described in the README. Run ./mvnw -B -ntp verify or mvnw.cmd -B -ntp verify on Windows. JVM tests cover stale time, late delivery, preference changes and invalid attributes. Browser tests use the compiled worker and control frame delivery to compare light LTR animation with dark RTL reduced motion. They verify theme colors, accessible names, Tab and Enter, the transformed tip at (17, 50), the 270° label, suspension, disposal and rejected SVG operations. This measures correctness at selected timestamps, without claiming a frame rate or assistive technology certification.
