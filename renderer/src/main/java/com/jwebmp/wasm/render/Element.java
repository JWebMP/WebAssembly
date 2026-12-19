package com.jwebmp.wasm.render;

import com.jwebmp.core.base.ComponentBase;
import com.jwebmp.core.base.servlets.enumarations.ComponentTypes;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Browser component with ordered children and declarative DOM properties. */
public final class Element extends ComponentBase<Element> {
    /** Explicit wire spellings avoid case conversion under the user's locale. */
    public enum SvgTag {
        SVG("svg"), G("g"), CIRCLE("circle"), LINE("line"), TEXT("text");

        final String wire;

        SvgTag(String wire) { this.wire = wire; }

        boolean permits(String name, String value) {
            if ("fill".equals(name) || "stroke".equals(name))
                return "none".equals(value) || "currentColor".equals(value) || color(value);
            return switch (this) {
                case SVG -> ("viewBox".equals(name) && "0 0 100 100".equals(value))
                        || ("role".equals(name) && "img".equals(value)) || "aria-label".equals(name);
                case G -> "transform".equals(name) && value.startsWith("rotate(") && value.endsWith(" 50 50)")
                        && value.length() >= 15 && number(value.substring(7, value.length() - 7), 360);
                case CIRCLE -> ("cx".equals(name) || "cy".equals(name) || "r".equals(name)) && number(value, 100);
                case LINE -> ("x1".equals(name) || "x2".equals(name) || "y1".equals(name)
                        || "y2".equals(name) || "stroke-width".equals(name)) && number(value, 100);
                case TEXT -> ("text-anchor".equals(name) && "middle".equals(value))
                        || (("x".equals(name) || "y".equals(name)) && number(value, 100));
                default -> false;
            };
        }

        private static boolean number(String value, int maximum) {
            if (value.isEmpty() || value.length() > 3 || (value.length() > 1 && value.charAt(0) == '0'))
                return false;
            int result = 0;
            for (int i = 0; i < value.length(); i++) {
                int digit = value.charAt(i) - '0';
                if (digit < 0 || digit > 9) return false;
                result = result * 10 + digit;
            }
            return result <= maximum;
        }
    }

    private final SvgTag svgTag;
    private final String variant;
    private final List<Element> children = new ArrayList<>();
    private final Map<String, String> attributes = new LinkedHashMap<>();
    private final Map<String, String> styles = new LinkedHashMap<>();

    private final Map<String, Gesture.Handler> listeners = new LinkedHashMap<>();
    private String inputValue = "";

    public Element on(Gesture gesture, Gesture.Handler handler) {
        if (gesture.element != getComponentType() || handler == null || listeners.containsKey(gesture.wire))
            throw new IllegalArgumentException("listener");
        listeners.put(gesture.wire, handler);
        return this;
    }

    public Element value(String value) {
        if (getComponentType() != ComponentTypes.Input || !Renderer.validInput(value))
            throw new IllegalArgumentException("input");
        inputValue = value;
        return this;
    }

    String inputValue() { return inputValue; }
    Map<String, Gesture.Handler> listeners() { return listeners; }

    public Element(ComponentTypes type, String key) {
        this(type, key, null, null);
    }

    private Element(ComponentTypes type, String key, SvgTag svgTag, String variant) {
        super(type);
        setID(Renderer.key(key));
        this.svgTag = svgTag;
        this.variant = variant;
    }

    /** Prevent a type change from invalidating existing namespace and listener checks. */
    @Override
    public Element setComponentType(ComponentTypes type) {
        if (type != getComponentType()) throw new IllegalArgumentException("immutable component type");
        return this;
    }

    public static Element waButton(String key, boolean brand) {
        return new Element(ComponentTypes.Button, key, null, brand ? "brand" : "neutral");
    }

    public static Element svg(String key, SvgTag tag) {
        if (tag == null) throw new IllegalArgumentException("SVG tag");
        return new Element(ComponentTypes.Div, key, tag, null);
    }

    SvgTag svgTag() { return svgTag; }
    String variant() { return variant; }

    public Element add(Element child) {
        children.add(child);
        return this;
    }

    public Element attribute(String name, String value) {
        Renderer.text(value);
        boolean allowed = svgTag != null ? svgTag.permits(name, value)
                : "title".equals(name) || "aria-label".equals(name)
                || (getComponentType() == ComponentTypes.Div && "dir".equals(name)
                && ("ltr".equals(value) || "rtl".equals(value)));
        if (!allowed) throw new IllegalArgumentException("attribute");
        attributes.put(name, value);
        return this;
    }

    private static boolean color(String value) {
        if (value == null || value.length() != 7 || value.charAt(0) != '#') return false;
        for (int i = 1; i < value.length(); ++i) {
            if ("0123456789abcdefABCDEF".indexOf(value.charAt(i)) < 0) return false;
        }
        return true;
    }

    public Element style(String name, String value) {
        if (svgTag != null || !"color".equals(name) || !color(value))
            throw new IllegalArgumentException("style");
        styles.put(name, value);
        return this;
    }

    List<Element> children() { return children; }
    Map<String, String> attributes() { return attributes; }
    Map<String, String> styles() { return styles; }
}
