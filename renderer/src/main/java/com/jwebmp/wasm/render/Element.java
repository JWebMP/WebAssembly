package com.jwebmp.wasm.render;

import com.jwebmp.core.base.ComponentBase;
import com.jwebmp.core.base.servlets.enumarations.ComponentTypes;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Browser component with ordered children and declarative DOM properties. */
public final class Element extends ComponentBase<Element> {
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
        super(type);
        setID(Renderer.key(key));
    }

    public Element add(Element child) {
        children.add(child);
        return this;
    }

    public Element attribute(String name, String value) {
        if (!"title".equals(name) && !"aria-label".equals(name)) throw new IllegalArgumentException("attribute");
        attributes.put(name, Renderer.text(value));
        return this;
    }

    public Element style(String name, String value) {
        if (!"color".equals(name) || value == null || value.length() != 7 || value.charAt(0) != '#')
            throw new IllegalArgumentException("style");
        for (int i = 1; i < value.length(); ++i) {
            if ("0123456789abcdefABCDEF".indexOf(value.charAt(i)) < 0) throw new IllegalArgumentException("color");
        }
        styles.put(name, value);
        return this;
    }

    List<Element> children() { return children; }
    Map<String, String> attributes() { return attributes; }
    Map<String, String> styles() { return styles; }
}
