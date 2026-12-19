package com.jwebmp.wasm;

import com.jwebmp.wasm.render.Element;
import com.jwebmp.wasm.render.Renderer;

import static com.jwebmp.core.base.servlets.enumarations.ComponentTypes.*;

/** Synthetic application shared by the JVM reference and the compiled guest. */
public final class Tree {
    private static final String PREFIX = "{\"abi\":\"1.1\",\"instance\":\"";
    private Renderer renderer;
    private String header;

    public String[] dispatch(String message) {
        if (renderer == null) {
            int end = PREFIX.length() + 32;
            if (!message.startsWith(PREFIX) || message.length() <= end) throw new IllegalArgumentException();
            String candidate = message.substring(0, end) + "\",\"op\":\"";
            if (!message.equals(candidate + "mount\"}")) throw new IllegalArgumentException();
            renderer = new Renderer(message.substring(PREFIX.length(), end));
            header = candidate;
            return renderer.render(panel(false));
        }
        if (!message.equals(header + "update\"}")) throw new IllegalArgumentException();
        return renderer.render(panel(true));
    }

    private static Element panel(boolean updated) {
        Element root = new Element(Div, "n1").style("color", updated ? "#654321" : "#123456");
        if (!updated) root.attribute("title", "Example");
        root.add(new Element(Span, "n2").setText("Hello <&> \"世界\" 🌍"));
        Element one = new Element(ListItem, "n4").add(new Element(Button, "n6").setText(updated ? "First" : "One"));
        Element two = new Element(ListItem, "n5").setText("Two");
        Element list = new Element(UnorderedList, "n3");
        return root.add(updated ? list.add(two).add(one) : list.add(one).add(two));
    }
}
