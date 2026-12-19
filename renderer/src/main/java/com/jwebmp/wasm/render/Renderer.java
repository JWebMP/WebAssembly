package com.jwebmp.wasm.render;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** One renderer per mount. Snapshot before diffing so callers may reuse component objects. */
public final class Renderer {
    private final String prefix;
    private Map<String, Node> previous = new LinkedHashMap<>();

    private final String instance;
    private final boolean interactive;
    private int token;
    private boolean disposed;

    public Renderer(String instance) {
        this(instance, false);
    }

    public static Renderer interactive(String instance) {
        return new Renderer(instance, true);
    }

    private Renderer(String instance, boolean interactive) {
        this.instance = instance;
        this.interactive = interactive;
        if (instance == null || instance.length() != 32) throw new IllegalArgumentException("instance");
        for (int i = 0; i < instance.length(); i++) {
            if ("0123456789abcdef".indexOf(instance.charAt(i)) < 0) throw new IllegalArgumentException("instance");
        }
        prefix = "{\"abi\":\"" + (interactive ? "1.3" : "1.1") + "\",\"instance\":\"" + instance + "\",\"op\":\"";
    }

    static String key(String id) {
        if (id == null || id.length() < 2 || id.length() > 7 || id.charAt(0) != 'n' || id.charAt(1) == '0')
            throw new IllegalArgumentException("key");
        for (int i = 1; i < id.length(); ++i)
            if (id.charAt(i) < '0' || id.charAt(i) > '9') throw new IllegalArgumentException("key");
        return id;
    }

    static String text(String value) {
        if (value == null || value.length() > 8192) throw new IllegalArgumentException("text");
        int size = 0;
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (++size > 4096 || Character.isLowSurrogate(c)) throw new IllegalArgumentException("text");
            if (Character.isHighSurrogate(c) && (++i == value.length() || !Character.isLowSurrogate(value.charAt(i))))
                throw new IllegalArgumentException("text");
        }
        return value;
    }

    static boolean validInput(String value) {
        if (value == null || value.length() > 256 || value.indexOf('\n') >= 0 || value.indexOf('\r') >= 0)
            return false;
        try {
            text(value);
            return true;
        } catch (IllegalArgumentException malformed) {
            return false;
        }
    }

    /** Resolve only registrations from the most recent successful frame. */
    public boolean dispatch(String source, String target, String type, String registration, String value) {
        if (disposed || !interactive || !instance.equals(source) || !validInput(value)) return false;
        Node node = previous.get(target);
        if (node == null || registration == null || !registration.equals(node.tokens.get(type))) return false;
        if ("activate".equals(type) && !value.isEmpty()) return false;
        // Acknowledge the browser value without echoing it over a newer keystroke.
        if ("input".equals(type)) node.inputValue = value;
        node.handlers.get(type).handle(value);
        return true;
    }

    public void dispose() {
        disposed = true;
        previous.clear();
    }

    private static String quote(String value) {
        if (value == null) return "null";
        StringBuilder out = new StringBuilder("\"");
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c < 32) out.append("\\u00").append("01".charAt(c >> 4)).append("0123456789abcdef".charAt(c & 15));
            else {
                if (c == '"' || c == '\\') out.append('\\');
                out.append(c);
            }
        }
        return out.append('"').toString();
    }

    private static final class Node {
        final String id, parent, tag, value, variant;
        String inputValue;
        final Map<String, Gesture.Handler> handlers;
        final Map<String, String> tokens = new LinkedHashMap<>();
        final List<String> children = new ArrayList<>();
        final Map<String, String> attributes, styles;

        Node(Element el, String parent) {
            this.parent = parent;
            id = key(el.getID());
            variant = el.variant();
            if (el.svgTag() != null) tag = el.svgTag().wire;
            else if (variant != null) tag = "wa-button";
            else tag = switch (el.getComponentType()) {
                case Div, Span, Button, Input, UnorderedList, ListItem -> el.getComponentType().getComponentTag();
                default -> throw new IllegalArgumentException("unsupported component");
            };
            value = el.getText() == null ? "" : text(el.getText());
            handlers = new LinkedHashMap<>(el.listeners());
            inputValue = el.inputValue();
            if (tag.equals("input") && (!value.isEmpty() || !el.children().isEmpty()))
                throw new IllegalArgumentException("input cannot contain children");
            attributes = new LinkedHashMap<>(el.attributes());
            styles = new LinkedHashMap<>(el.styles());
            if (el.svgTag() != null && el.svgTag() != Element.SvgTag.TEXT && !value.isEmpty())
                throw new IllegalArgumentException("SVG text outside text element");
            if (!el.children().isEmpty() && (!value.isEmpty() || !(tag.equals("div") || tag.equals("ul")
                    || tag.equals("li") || tag.equals("svg") || tag.equals("g"))))
                throw new IllegalArgumentException("invalid children");
        }
    }

    private String visit(Element element, String parent, int depth, Map<String, Node> nodes) {
        if (depth > 64 || nodes.size() >= 1024) throw new IllegalArgumentException("tree limit");
        Node node = new Node(element, parent);
        Node owner = nodes.get(parent);
        boolean svgParent = owner != null && (owner.tag.equals("svg") || owner.tag.equals("g"));
        boolean svgChild = element.svgTag() != null && element.svgTag() != Element.SvgTag.SVG;
        if (svgParent != svgChild) throw new IllegalArgumentException("invalid SVG parent");
        if (!interactive && (node.tag.equals("input") || !node.handlers.isEmpty() || node.variant != null
                || element.svgTag() != null || node.attributes.containsKey("dir")))
            throw new IllegalArgumentException("interactive renderer required");
        if (nodes.put(node.id, node) != null) throw new IllegalArgumentException("duplicate key");
        Node old = previous.get(node.id);
        if (old != null && (!old.parent.equals(parent) || !old.tag.equals(node.tag)))
            throw new IllegalArgumentException("key changed parent or type");
        for (Element child : element.children()) node.children.add(visit(child, node.id, depth + 1, nodes));
        return node.id;
    }

    private String op(String type, String id) {
        return prefix + type + "\",\"target\":" + quote(id);
    }

    private void properties(List<String> out, Node node, String type, Map<String,String> before, Map<String,String> after) {
        for (String name : before.keySet()) {
            if (!after.containsKey(name)) out.add(op(type, node.id) + ",\"name\":" + quote(name) + ",\"value\":null}");
        }
        for (String name : after.keySet()) {
            if (!Objects.equals(before.get(name), after.get(name)))
                out.add(op(type, node.id) + ",\"name\":" + quote(name) + ",\"value\":" + quote(after.get(name)) + "}");
        }
    }

    private void listeners(List<String> out, Node node, Node old) {
        for (String type : node.handlers.keySet()) {
            String id;
            if (old != null && node.handlers.get(type) == old.handlers.get(type)) id = old.tokens.get(type);
            else {
                if (token >= 999999999) throw new IllegalStateException("registration limit");
                id = "" + ++token;
            }
            node.tokens.put(type, id);
        }
        Map<String, String> before = old == null ? Map.of() : old.tokens;
        for (String type : before.keySet()) {
            if (!node.tokens.containsKey(type)) out.add(op("listen", node.id) + ",\"type\":" + quote(type) + ",\"token\":null}");
        }
        for (String type : node.tokens.keySet()) {
            String id = node.tokens.get(type);
            if (!id.equals(before.get(type)))
                out.add(op("listen", node.id) + ",\"type\":" + quote(type) + ",\"token\":" + quote(id) + "}");
        }
    }

    public String[] render(Element root) {
        return render(root, null);
    }

    public String[] render(Element root, String focus) {
        if (disposed) throw new IllegalStateException("disposed");
        Map<String, Node> next = new LinkedHashMap<>();
        visit(root, "root", 1, next);
        List<String> out = new ArrayList<>();
        for (Node old : previous.values()) {
            if (!next.containsKey(old.id) && (old.parent.equals("root") || next.containsKey(old.parent)))
                out.add(op("remove", old.id) + "}");
        }
        for (Node node : next.values()) {
            Node old = previous.get(node.id);
            if (old == null)
                out.add(op("create", node.id) + ",\"parent\":" + quote(node.parent) + ",\"tag\":" + quote(node.tag) + "}");
            if (!node.value.equals(old == null ? "" : old.value))
                out.add(op("text", node.id) + ",\"value\":" + quote(node.value) + "}");
            if (node.variant != null && (old == null || !node.variant.equals(old.variant)))
                out.add(op("prop", node.id) + ",\"name\":\"variant\",\"value\":" + quote(node.variant) + "}");
            if (interactive) listeners(out, node, old);
            if (node.tag.equals("input") && (old == null || !node.inputValue.equals(old.inputValue)))
                out.add(op("value", node.id) + ",\"value\":" + quote(node.inputValue) + "}");
            properties(out, node, "attr", old == null ? Map.of() : old.attributes, node.attributes);
            properties(out, node, "style", old == null ? Map.of() : old.styles, node.styles);
        }
        // Existing children retain order after removals. Newly created children were appended.
        for (Node node : next.values()) {
            Node old = previous.get(node.id);
            if (old == null || node.children.size() < 2) continue;
            List<String> order = new ArrayList<>();
            for (String id : old.children) if (next.containsKey(id)) order.add(id);
            for (String id : node.children) if (!previous.containsKey(id)) order.add(id);
            for (int i = 0; i < order.size(); i++) {
                String id = node.children.get(i);
                if (id.equals(order.get(i))) continue;
                out.add(op("move", id) + ",\"parent\":" + quote(node.id) + ",\"before\":" + quote(order.get(i)) + "}");
                order.remove(id);
                order.add(i, id);
            }
        }
        if (focus != null) {
            Node node = next.get(focus);
            if (!interactive || node == null || !(node.tag.equals("input") || node.tag.equals("button") || node.variant != null))
                throw new IllegalArgumentException("focus");
            out.add(op("focus", focus) + "}");
        }
        if (out.size() > 256) throw new IllegalArgumentException("patch limit");
        previous = next;
        return out.toArray(new String[0]);
    }
}
