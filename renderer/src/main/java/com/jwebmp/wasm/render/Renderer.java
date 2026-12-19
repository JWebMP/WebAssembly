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

    public Renderer(String instance) {
        if (instance == null || instance.length() != 32) throw new IllegalArgumentException("instance");
        for (int i = 0; i < instance.length(); i++) {
            if ("0123456789abcdef".indexOf(instance.charAt(i)) < 0) throw new IllegalArgumentException("instance");
        }
        prefix = "{\"abi\":\"1.1\",\"instance\":\"" + instance + "\",\"op\":\"";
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
        final String id, parent, tag, value;
        final List<String> children = new ArrayList<>();
        final Map<String, String> attributes, styles;

        Node(Element el, String parent) {
            this.parent = parent;
            id = key(el.getID());
            tag = switch (el.getComponentType()) {
                case Div, Span, Button, UnorderedList, ListItem -> el.getComponentType().getComponentTag();
                default -> throw new IllegalArgumentException("unsupported component");
            };
            value = el.getText() == null ? "" : text(el.getText());
            attributes = new LinkedHashMap<>(el.attributes());
            styles = new LinkedHashMap<>(el.styles());
            if (!el.children().isEmpty() && (!value.isEmpty() || tag.equals("button") || tag.equals("span")))
                throw new IllegalArgumentException("invalid children");
        }
    }

    private String visit(Element element, String parent, int depth, Map<String, Node> nodes) {
        if (depth > 64 || nodes.size() >= 1024) throw new IllegalArgumentException("tree limit");
        Node node = new Node(element, parent);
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

    public String[] render(Element root) {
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
        previous = next;
        return out.toArray(new String[0]);
    }
}
