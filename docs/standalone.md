# Run two plugins in one host

The [standalone page](../host/standalone.html) imports the browser adapter and native Web Awesome button. It has two empty slots and no Angular dependency. Opening the page downloads no plugin. The [qualification harness](../tools/standalone.mjs) supplies synthetic approvals and operates the page through Playwright.

## Build and inspect

With JDK 25 and Node 24, run these commands at the repository root on Windows. On Unix use ./mvnw for the last line.

```powershell
npm ci --ignore-scripts
npx --no-install playwright install chromium firefox webkit
.\mvnw.cmd -B -ntp verify
```

The compiler runs TeaVM 0.16.0 separately on Counter and Tally from the same Maven reactor. They share the renderer and compiler lock. Each has its own reachable Java code, descriptor, assets, Wasm binary and manifest. Verify checks distinct module digests, validates both packages and builds the worker once. Use a successful run's outputs together.

| Plugin | Descriptor directory | Verified output |
| --- | --- | --- |
| Editor and dial | src/plugin | compiler/target/package |
| Tally | src/tally | compiler/target/tally-package |

## Load on explicit demand

1. Serve the adapter, DOM bridge and compiled worker according to the [worker guide](worker-host.md). Serve the [trusted theme and control](visual.md) separately. See the loopback routes in the harness. Use a secure context with a same-origin worker.
2. Map each /packages/{id}/ to its manifest, Wasm module and declared assets. Use application/json for JSON and application/wasm for the module. Keep package JavaScript inaccessible. The host supplies the pinned runtime. Ensure an upgrade invalidates stale catalog and package cache entries.
3. Obtain a current approval from a trusted authority, including id, version and the manifest, module and runtime SHA-256 digests. The qualification harness takes these from locally verified build output. A real service must authorize the installation and user independently. Never use the package's own assertions as approval.
4. Pass an empty connected element and the approval to mount. Retain the controller while ownership is current.

```js
import {mount} from '/host/plugin.mjs';

export async function openSlot(root, approval) {
  const controller = new AbortController();
  try {
    const handle = await mount(root, approval, {signal:controller.signal});
    return {handle, close:() => controller.abort()};
  } catch {
    controller.abort();
    throw new Error('Plugin unavailable');
  }
}
```

## Replace or remove

Call close() on the returned session before reusing its root. Abort also cancels pending loads when the controller is retained by the caller as in the standalone page. Discard old handles and obtain fresh approval before opening the replacement. A failed load leaves the slot empty. The example uses a separate status element for the error. No state or subscriptions transfer. On identity change, revocation or disconnect abort all affected sessions.

The first cycle replaces the editor with a new Tally while the adjacent Tally retains its count. The second serves the Tally binary under the editor ID with a synthetic 2.0.0 manifest and fresh hashes. Both cycles keep the same page, host code and worker build. Changing the ABI or compiler import contract requires a separately qualified host.

## Browser results and limits

Playwright 1.65.2 on Windows exercised Chromium 159.0.8154.6, Firefox 159.0 and WebKit 27.2. These exact builds passed the standalone suite. WebKit coverage here does not certify Safari or iOS. The older full editor, animation and worker fault suites run in Chromium and Firefox.

The loader checks a Wasm GC struct type before package fetch. Missing GC support, offline first load, altered module bytes and an incompatible ABI all produce Plugin unavailable without launching a guest. The tests simulate a failed feature probe, use an offline browser context, and intercept the module or manifest. They count fetches, scripts and workers for 250 ms after rejection, including after connectivity returns. Recovery requires an explicit new request following correction. Never retry in the background or load alternative executable code.

Each verify run writes chromium.json, firefox.json and webkit.json under compiler/target. Each report records host and package hashes, byte sizes, request paths, active worker counts, denial results and elapsed milliseconds. Mount timings include local HTTP, validation, worker startup and rendering. Action timings include Playwright interaction and observation of the Java update. They describe a local run and carry no performance guarantee. Preserve the reports alongside the tested commit when comparing runs.
