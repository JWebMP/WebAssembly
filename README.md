# JWebMP WebAssembly

Build Java-authored browser plugins with JWebMP and WebAssembly GC. The target is a supported alternative rendering backend with a versioned host contract. The runtime, renderer and packaging tools are planned. This initial commit establishes ownership and delivery rules only.

## Runtime boundary

* Java compiled to browser Wasm owns the component tree, application state, event handlers and updates. No Angular generation, Angular runtime or application-specific JavaScript.
* A small, audited host adapter supplies browser APIs, DOM operations and Web Components. Treat every plugin message as untrusted. Expose a scoped render root, never ambient document access, secrets or unrestricted JavaScript execution.
* Load an immutable compatible package only on authorised use. Mount, suspend and dispose must invalidate stale callbacks, revoke access and allow the worker to terminate.
* Keep application policy, business logic and server authority outside this repository. A fresh host must run different packages without rebuilding its shell.

## Acceptance

Use [GuicedEE WebAssembly browser evidence](https://github.com/GuicedEE/WebAssembly/tree/HEAD/browser) as a baseline. Prove the browser path separately from WASI. Compare JVM and Wasm tree output, exercise real browser input and teardown, inspect dependencies and network traces, and report compressed transfer size, cold and warm launch, update latency and retained resources. A compile or static HTML snapshot alone cannot qualify a plugin.

Track progress in [repository issues](https://github.com/JWebMP/WebAssembly/issues). No binaries, published coordinates or browser support claims are included yet.

See the [v1 browser contract and executable fixtures](docs/browser-contract.md) for the current specification and local checks.
