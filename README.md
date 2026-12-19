# JWebMP WebAssembly

Build Java-authored browser plugins with JWebMP and WebAssembly GC. The target is a supported alternative rendering backend with a versioned host contract. The Maven build renders a keyed JWebMP tree in browser Wasm GC. Java constructs the components and decides which DOM operations to emit. A host-owned adapter applies those operations. The [worker host](docs/worker-host.md) verifies package bytes, isolates instances and revokes their handles on disposal.

The [standalone consumer guide](docs/standalone.md) covers two separately compiled plugins, replacement in a running host, browser support and failure recovery.

## Edit a list in browser Wasm

The [interactive profile](docs/interactive.md) routes real keyboard and pointer input through a dedicated worker to named Java handlers. The sample editor adds names and reverses a keyed list without a page reload. The browser applies the Java patches and manages the native listeners. Worker teardown clears pending input. The [visual profile](docs/visual.md) adds a native Web Awesome button and a labelled SVG dial. Java running in Wasm owns the geometry, animation and reduced-motion behavior.

## Render a tree

```java
var renderer = new Renderer(instanceId);
var panel = new Element(ComponentTypes.Div, "n1").attribute("title", "Example");
panel.add(new Element(ComponentTypes.Span, "n2").setText("Hello 🌍"));
String[] mount = renderer.render(panel);
String[] update = renderer.render(panel.style("color", "#123456"));
```

[Element](renderer/src/main/java/com/jwebmp/wasm/render/Element.java) extends the published JWebMP ComponentBase. It uses JWebMP IDs, text and ComponentTypes and provides browser-specific children, attributes and styles. See [the 1.1 rendering profile](docs/tree-rendering.md) for the supported subset and limits.

## Build and exercise the renderer

Use JDK 25, Node 24 and the included Maven 4 wrapper. From the repository root run

```sh
npm ci --ignore-scripts
npx --no-install playwright install chromium firefox webkit
./mvnw -B -ntp verify
```

Use `mvnw.cmd` on Windows. The first build requires access to Maven Central and the timestamped Guiced BOM. The verify phase serves the output on a temporary loopback port. Chromium and Firefox each compare the Wasm mount and keyed update with the JVM reference and the [checked-in fixture](contracts/v1.1/tree.json). In a separate counter instance each browser checks the manifest and file digests, mounts a button, clicks it and compares the full lifecycle with [the expected exchange](contracts/v1/counter.transcript.json). The Java handler changes Count 0 to Count 1. The browser harness supplies the DOM and records the exchange.

The worker checks run two interactive 1.3 packages concurrently and exercise lifecycle, integrity and timeout denials. The generated host worker is separate from the plugin files.

Find the editor in `compiler/target/package/` and the tally in `compiler/target/tally-package/`. Each contains package.json, plugin.wasm, plugin.wasm-runtime.js and assets/en.json. Use only output from a successful verify. To check reproducibility run the same commands in two fresh checkouts of the same revision and compare relative paths and SHA-256 values for all four files. The manifest binds the other three files.

## Compiler and trust boundary

* The renderer and guest use JPMS. The guest module has separate JPMS production and test descriptors. The compiler project consumes its JAR. TeaVM core and interop contain split packages and stay off the guest test module path together. The interop JAR has a filename-derived module name.
* The [compiler lock](tools/teavm-0.16.0.json) records TeaVM 0.16.0 compile dependencies, runtime digest and the exact import inventory including kinds. The only application import is jwebmp.emit. The generated glue exposes main, jwebmpDispatch, jwebmpEvent, jwebmpEnvironment and jwebmpNeedsFrame as callable wrappers over WebAssembly globals. The dispatch input is a string with canonical field order as in the fixture, omitting seq. Java returns operations via emit. The counter fixture accepts one activation shape. The tree fixture accepts mount and update in separate calls.
* The build rejects unreviewed compiler dependencies, guest class references, embedded JSBody, unexpected package files, missing assets, mismatched glue and foreign Wasm imports. On a failure compare the reported input against the pinned source, restore the matching toolchain or use a fresh checkout. Review compiler upgrades and their import changes explicitly. Never regenerate the lock from untrusted input.
* This is a local conformance host for trusted build output. TeaVM uses general-purpose JSO helpers. Import checks alone cannot isolate arbitrary code. The isolated worker profile uses trusted builds. Neither harness provides onboarding, remote admission or a permission broker. Browser results cover these fixtures only. No Wheel application, server integration or WASI execution is implied.

## Runtime boundary

* Java compiled to browser Wasm owns the component tree, application state, event handlers and updates. No Angular generation, Angular runtime or application-specific JavaScript.
* A small, audited host adapter supplies browser APIs, DOM operations and Web Components. Treat every plugin message as untrusted. Expose a scoped render root, never ambient document access, secrets or unrestricted JavaScript execution.
* Load an immutable compatible package only on authorised use. Mount, suspend and dispose must invalidate stale callbacks, revoke access and allow the worker to terminate.
* Keep application policy, business logic and server authority outside this repository. A fresh host must run different packages without rebuilding its shell.

## Acceptance

Use [GuicedEE WebAssembly browser evidence](https://github.com/GuicedEE/WebAssembly/tree/HEAD/browser) as a baseline. Prove the browser path separately from WASI. Compare JVM and Wasm tree output, exercise real browser input and teardown, inspect dependencies and network traces, and report compressed transfer size, cold and warm launch, update latency and retained resources. A compile or static HTML snapshot alone cannot qualify a plugin.

Track progress in [repository issues](https://github.com/JWebMP/WebAssembly/issues). No binaries, published coordinates or browser support claims are included yet.

See the [v1 browser contract and executable fixtures](docs/browser-contract.md) for the current specification and local checks.
