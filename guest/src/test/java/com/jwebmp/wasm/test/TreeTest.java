package com.jwebmp.wasm.test;

import com.jwebmp.wasm.Tree;
import com.jwebmp.wasm.render.Element;
import com.jwebmp.wasm.render.Renderer;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

import static com.jwebmp.core.base.servlets.enumarations.ComponentTypes.*;
import static org.junit.jupiter.api.Assertions.*;

class TreeTest {
    private static final String ID = "00000000000000000000000000000001";

    @Test
    void writeJvmReference() throws Exception {
        Tree app = new Tree();
        String header = "{\"abi\":\"1.1\",\"instance\":\"" + ID + "\",\"op\":\"";
        String[] mount = app.dispatch(header + "mount\"}");
        String[] update = app.dispatch(header + "update\"}");
        assertEquals(11, mount.length);
        assertEquals(4, update.length);
        assertEquals(0, app.dispatch(header + "update\"}").length);
        Files.writeString(Path.of("target/tree.json"), "{\"mount\":[" + String.join(",", mount)
                + "],\"update\":[" + String.join(",", update) + "]}");
    }

    @Test
    void rejectUnsafeOrAmbiguousTreesWithoutChangingLastFrame() {
        Renderer renderer = new Renderer(ID);
        Element root = new Element(Div, "n1");
        assertEquals(1, renderer.render(root).length);
        assertThrows(IllegalArgumentException.class, () -> root.attribute("href", "javascript:alert(1)"));
        assertThrows(IllegalArgumentException.class, () -> root.attribute("onload", "alert(1)"));
        assertThrows(IllegalArgumentException.class, () -> root.style("color", "url(x)"));
        assertThrows(IllegalArgumentException.class, () -> renderer.render(new Element(Body, "n2")));
        assertThrows(IllegalArgumentException.class, () -> new Element(Div, "root"));
        assertThrows(IllegalArgumentException.class, () -> renderer.render(new Element(Div, "n1").add(root)));
        assertThrows(IllegalArgumentException.class, () -> renderer.render(new Element(Div, "n2").add(root)));
        assertThrows(IllegalArgumentException.class, () -> renderer.render(new Element(Span, "n1")));
        assertEquals(0, renderer.render(root).length);
    }

    @Test
    void snapshotMutationsAndRemoveSubtrees() {
        Renderer renderer = new Renderer(ID);
        Element node = new Element(Span, "n2").setText("A");
        Element root = new Element(Div, "n1").add(node);
        renderer.render(root);
        node.setText("\n\"\\");
        String[] patch = renderer.render(root);
        assertEquals(1, patch.length);
        assertTrue(patch[0].contains("\\u000a\\\"\\\\"));
        String[] remove = renderer.render(new Element(Div, "n1"));
        assertEquals(1, remove.length);
        assertTrue(remove[0].contains("\"op\":\"remove\""));
    }
}
