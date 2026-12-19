# Tree rendering profile 1.1

The [manifest](../contracts/v1.1/package.schema.json) selects the 1.1 tree fixture. The earlier 1.0 counter runs as a separate regression instance. A 1.0 host must reject a 1.1 package. The test entry dispatches by exact envelope prefix. It is not a general JSON parser or a remote admission service.

## Component boundary

The renderer builds against five unmodified classes extracted from timestamped upstream Maven artifacts. The [POM](../renderer/pom.xml) lists the artifacts and class paths. The [lock](../tools/teavm-0.16.0.json) pins each class digest. ComponentBase, IComponentBase, ComponentTypes and GUIDGenerator come from JWebMP Core and Client. The JVM also resolves JsonRenderException from GuicedEE. Jackson annotations are provided only for compilation. Keep this browser module separate from full server modules that own the same packages. No upstream classes are checked into source control. Inspect upstream notices before any release.

Element extends ComponentBase and adds ordered children, attributes and styles. Use explicit keys n1 through n999999. JWebMP generates a temporary ID in its constructor, bringing in TeaVM math random and floor. The constructor replaces that ID before rendering. No random identifier is used for routing, authority or reconciliation.

## Exchange

The host supplies a fresh 32-character lowercase hexadecimal instance and sends canonical JSON through jwebmpDispatch. Mount first, then update. The update command is the fixture trigger for a second Java render. The host never receives a prebuilt HTML tree.

```json
{"abi":"1.1","instance":"00000000000000000000000000000001","op":"mount"}
```

The Java renderer validates and snapshots the full tree before emitting a diff. Reusing a key with a different parent or tag fails the frame. Use new keys when replacing components. Each operation sent through jwebmp.emit contains abi, instance, op, target and only the following additional fields.

| Operation | Additional fields | Effect |
| --- | --- | --- |
| create | parent, tag | Append div, span, button, ul or li under root or an owned container |
| text | value | Set literal leaf text, including Unicode and markup characters |
| attr | name, value | Set title or aria-label, or remove with null |
| style | name, value | Set color to a six-digit hex value, or remove with null |
| move | parent, before | Move within the same parent before a sibling, or append with null |
| remove | none | Detach the subtree and forget its handles |

A frame permits at most 1024 nodes, 64 levels and 4096 Unicode scalar values per text or attribute. No raw HTML, URLs, inline handlers, arbitrary styles or global selectors. The host owns an empty connected mount and checks the entire path to each node before mutation. Dispose the instance and discard the root on any protocol error. The adapter does not roll back already applied DOM operations.

## Reproduce

Run the [wrapper verification](../README.md). The JVM writes guest/target/tree.json from the Java application. The browser loads the compiled guest and calls the same entry with no access to the reference. The Node test compares the captured operations with both the JVM output and [the fixed trace](../contracts/v1.1/tree.json). It also checks the rendered hierarchy, literal text, styles, preserved focus, unchanged text node identity and rejection of foreign or detached writes. This profile does not yet support the full JWebMP hierarchy, general input handlers or arbitrary Web Components.
