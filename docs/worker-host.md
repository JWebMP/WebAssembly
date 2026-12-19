# Worker host for the 1.3 interactive profile

Use a dedicated worker for each mounted plugin. The host must already trust the approved build and obtain current authority for the actor and installation. The descriptor is a trusted input to the loader. Never accept approval from a URL, a package, a DOM attribute or a guest.

```js
import {mount} from '/host/plugin.mjs';
const controller = new AbortController();
const handle = await mount(emptyRoot, approved, {signal:controller.signal});
await handle.update();
controller.abort();
```

The descriptor contains id, version, manifest, module and runtime. The last three are lowercase SHA-256 values. The package manifest is the exact byte sequence from the build or compact JSON produced by JSON.stringify. The example loader resolves same-origin /packages/{id}/ files on demand, with no credentials or redirects. It verifies the manifest and each file before transferring ownership of the Wasm buffer. Assets are verified and discarded in this profile. A separate admission service and authenticated asset transport are still needed for private applications.

Load the trusted [Web Awesome dependencies](visual.md) before mounting the dial. The handle also supports visual suspension and resumption within a continuously authorized session.

## Trusted inputs

Serve host/plugin.mjs, tools/dom.mjs and the generated compiler/target/host/worker.js as trusted host assets at /host/plugin.mjs, /tools/dom.mjs and /host/worker.js. Never serve the unassembled worker source. The build checks the compiler's runtime digest and incorporates that adapter and the approved import list into the worker independently of the package. The worker verifies actual import names and kinds before running the guest. No package JS is requested on this path. Automatic module loading is disabled. The application can emit rendering messages only. See [interactive events](interactive.md) for typed event registration and ordered input delivery. The worker restricts compiler helpers for function construction, property access and class exports to the shapes used by the reviewed fixture.

The conformance server sets the following CSP on the worker response.

```text
default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'none'
```

TeaVM 0.16.0 uses dynamic function construction internally. Keep this exception confined to the worker. Do not relax the page policy for this purpose. The embedding page needs permission to load the same-origin worker and fetch package resources. Treat the approved Wasm digest and reviewed compiler/runtime pair as part of the trust boundary. This is not a general sandbox for third-party binaries.

## Limits and recovery

* One active handle per empty connected root and one pending exchange per handle. The opaque handle is bound to its receiver. Each mount has its own channel, random instance ID and increasing sequence. Disposing or aborting revokes the handle and removes only the owned container. Remounts always start over.
* 32 KiB manifest, at most 64 assets, 16 MiB decoded input including the manifest, module and assets. The compiler runtime is a separate host asset. Each response permits 256 operations, 32 KiB per operation and 1 MiB total. The [DOM limits](tree-rendering.md) also apply.
* Default deadlines are 10 seconds for retrieval and 10 seconds per dispatch, configurable from 1 to 30000 milliseconds. The host terminates a failed or stalled worker. The timer is a per-operation deadline. It performs no periodic application requests. No hard heap or browser-process CPU quota is asserted.
* On sign-out, session suspension, disconnection, revocation or identity change the integrating host must abort and obtain new approval before mounting again. No implicit retries or subscription restoration.

Run the repository wrapper verify command. The worker checks use two independently hashed manifests with different package IDs and the same synthetic tree module. They record file requests and import counts, exercise independent updates and termination, reject mismatched bytes, missing assets, foreign imports, forged and expired handles, invalid replies and stalled workers, and recover with fresh instances. The separate direct browser regression still uses the compiler-pinned fixture glue for comparison. Neither harness exercises App Place or live user data.
