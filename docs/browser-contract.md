# Browser plugin contract 1.0

This specification defines the first interoperable profile. The package and transcript fixtures use synthetic identifiers and digests. They exercise shape and ordering only. They cannot be installed.

## Execution boundary

A package is one Java application for browser WebAssembly GC. At build time select exactly one public concrete implementation of the following Java SPI with a public no-argument constructor. Generate a direct constructor call and a static registry of named handlers and permitted resources. Fail generation on ambiguity, dynamic class discovery, unresolved services, server dependencies, arbitrary JS or Angular generation.

```java
public interface BrowserPlugin {
    void mount(RenderRoot root);
    void onEvent(Activation event);
    void suspend();
    void resume();
    void dispose();
}
```

RenderRoot accepts the Java JWebMP tree for this instance. Activation carries the target ID of a validated button activation. The application owns component objects, state, handlers, text, and updates. The Java renderer traverses real components and emits typed operations. The adapter implements browser primitives and never infers application behaviour. Exclude inline scripts and server AJAX adapters.

The generated guest exports one dispatcher named `jwebmpDispatch`. At the TeaVM adapter boundary it receives a UTF-8 JSON message represented as a string and returns no value. Its sole application import is `jwebmp.emit`, taking a JSON string and returning no value. Compiler support imports are a separate pinned, audited allowlist per runtime digest. The package must never supply its own implementation of these imports. Inspect the compiled module before instantiation. Reject unknown imports, ambient evaluation, raw DOM, storage and network access. The packaging implementation must record the actual compiler signatures and runtime imports rather than infer them from a manifest.

## Admission and package layout

The host obtains an authorised descriptor binding ID, version, exact ABI and manifest digest to an immutable package root. An ID is never authority. Check current rights before retrieval and before each privileged operation. Cached data cannot grant a capability.

1. Read at most 32 KiB of UTF-8 JSON from package.json. Reject duplicate members, malformed strings, unknown fields and anything outside [the schema](../contracts/v1/package.schema.json). Require exact ABI 1.0 and the approved ID and version. Only the two listed UI capabilities are supported, in canonical order.
2. Match lowercase SHA-256 digests of the exact decoded response bytes for plugin.wasm (module), host-approved plugin.wasm-runtime.js (runtime) and each named file under assets/. The runtime digest must identify an independently installed trusted adapter. Never evaluate package JavaScript. Restrict assets to the declared flat names, bound the whole decoded package to 16 MiB, and reject redirects or MIME mismatches. Require application/wasm for the module. Validate and instantiate the same bytes.
3. Use a new dedicated worker with a private channel, an isolated render root and a host-generated random 128-bit instance ID. Bind both endpoints to this instance. Do not trust an ID in a message to choose its recipient. Reject unsupported platforms before instantiating. No script or Angular fallback.

## Ordered exchange

[The transcript](../contracts/v1/counter.transcript.json) records the merged order of one session. The host assigns contiguous seq values from 1 when recording accepted messages. Live messages omit seq. The private channel preserves order within each direction. The adapter records the instance, checks the direction and serialises delivery. Never accept a guest-supplied host event. Limit each message to 32 KiB UTF-8 and queue at most 256 messages. The offline transcript limit of 256 entries applies to a single test trace only.

| Direction | Operation | Rule |
| --- | --- | --- |
| Host to guest | mount | First and only mount of a fresh instance. Create an empty root. |
| Guest to host | create | Append a new div, span or button to root or an existing text-free div. IDs are unique within the instance. |
| Guest to host | text | Set leaf text via textContent, never HTML. Limit to 4096 Unicode scalar values. |
| Host to guest | event | Send activate once for a native button click, including keyboard activation. Scope the target to the active root. |
| Host to guest | suspend | Stop input, clear queued events, revoke grants and detach private UI. Reject further renders while suspended. |
| Host to guest | resume | Resume only a non-sensitive instance after fresh admission. An identity, realm or connection change always disposes the previous instance. |
| Host to guest | dispose | Terminal from active or suspended. Revoke the channel immediately, clear nodes and callbacks and terminate the worker even if cleanup fails. |

Only active instances may render or receive events. Refuse invalid state, target, tag, parent, direction or size before any effect. On protocol error terminate the instance and expose a bounded host error. On launch failure discard partial state. No retries without a fresh authorised request. New capabilities, typed input, SVG, frame clocks and custom elements require a new negotiated profile with explicit fixtures. A 1.0 host rejects all other versions.

## Evidence and browser targets

[GuicedEE/WebAssembly at ea14005](https://github.com/GuicedEE/WebAssembly/tree/ea140059fea58a1987ea4f6dbe31996843b4827f/browser) provides the TeaVM 0.16.0 compiler baseline, paired loader and Wasm artifacts, explicit metadata policies and browser failure fixtures. Its renderer SPI and Bootstrap examples are useful output comparisons. Its Angular example requires a separate AOT host. None establishes this contract's Java tree traversal, worker isolation or Angular-free event loop.

| Target | Existing input | Required qualification |
| --- | --- | --- |
| Chromium and Firefox | core-components.json contains both engines | Exact stable versions, worker Wasm GC, Java activation, denial and teardown traces |
| WebKit | No result assumed | Same checks on the pinned engine, with unsupported capability reported explicitly |
| Missing GC, worker or trusted adapter | Negative fixture required | Safe unavailable state before any plugin execution |

No engine is qualified by these fixtures. WASI results are separate. Record versions, bundle sizes and test evidence on the implementation issues.

## Reproduce

From the repository root use an isolated Python environment and run

```sh
python -m pip install -r contracts/requirements.txt
python contracts/check.py -v
```

The checker validates Draft 2020-12 schemas, the counter trace and denial cases. It has no browser, loader, artifact verification or authentication role.
