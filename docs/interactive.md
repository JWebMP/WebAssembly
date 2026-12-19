# Interactive browser profile 1.3

The [package schema](../contracts/v1.3/package.schema.json) selects the interactive profile. The worker accepts this profile only. The direct browser checks exercise the earlier 1.0 counter and 1.1 tree fixtures in separate instances. The worker uses the same pinned TeaVM runtime and import list. Java receives gestures via jwebmpEvent. The [visual profile](visual.md) describes environment samples and frame requests. Neither requires new browser imports.

## Authoring

Create an interactive renderer for one host instance. Keep the handler objects stable while their registrations should stay active. A replacement handler or a removed and recreated node receives a fresh registration. Use named Java handlers and explicit keys. For example, a class implementing Gesture.Handler receives the edited string through handle.

```java
Element input = new Element(ComponentTypes.Input, "n7")
        .attribute("aria-label", "Name")
        .value(draft)
        .on(Gesture.INPUT, edit)
        .on(Gesture.SUBMIT, submit);
Element button = new Element(ComponentTypes.Button, "n8")
        .setText("Add")
        .on(Gesture.ACTIVATE, add);
String[] patches = renderer.render(new Element(ComponentTypes.Div, "n1")
        .add(input).add(button), "n7");
```

The optional second render argument requests focus after patching. Use null or the one-argument overload to leave focus alone. See [Editor](../guest/src/main/java/com/jwebmp/wasm/Editor.java) for the complete Java application. Its draft, list, count, ordering and focus decisions live in Java. The fixture caps the list at 128 rows. Enter submits the current draft only, so a duplicate submission arriving after the draft was consumed adds nothing.

## Host exchange

The [tree operations](tree-rendering.md) now also support a single-line input and three operations. Every operation carries abi, instance, op and target.

| Operation | Additional fields | Meaning |
| --- | --- | --- |
| listen | type, token | Bind input or submit on a text field, or activate on a button. A null token removes the binding. |
| value | value | Set the text field value without firing an input event. |
| focus | none | Focus a live button or input within the mount. |

Tokens are positive decimal strings of at most nine digits, local to one renderer. They identify a registration and convey no authority. The adapter forwards trusted input and non-repeating Enter outside composition. It uses native button click for pointer, Enter and Space. An input value must be well-formed single-line Unicode of at most 256 UTF-16 code units. Invalid edits restore the previous accepted value.

A worker receives one ordered request at a time. Each event has target, type, token and value. Activation carries an empty value. The worker supplies the instance itself when invoking jwebmpEvent(instance, target, type, token, value). Java resolves the registration in the current frame. A stale, foreign, removed or disposed registration cannot invoke a handler. The host checks reply sequence and instance before applying the bounded patch batch.

Up to 64 events may wait behind the current exchange. Only adjacent unsent input samples for the same target and registration can replace each other. Submit and activation preserve their positions. Overflow terminates the instance. An older value patch cannot overwrite a newer queued edit on the same registration. The adapter validates the patch before suppressing that write. Each frame is limited to 256 operations and the [worker byte limits](worker-host.md).

Aborting or disposing a mount drops queued callbacks, unregisters listeners and terminates the worker. A mutation observer watches the container and ancestor chain for lost mount ownership. It does not poll. Explicit disposal is still the host's responsibility on identity, admission or lifecycle changes.

## Checks and limits

Run the wrapper verify command in the README. The JVM tests cover token replacement, node removal, stale submissions, input limits, teardown and patch bounds. Chromium and Firefox use real input, Enter, Space and pointer clicks against two concurrent workers. They check list content, ordering, literal text, focus, remount and lack of page reload. This profile covers text editing and button activation. SVG animation, Web Awesome-specific events, App Place admission and the Wheel game remain separate work.
