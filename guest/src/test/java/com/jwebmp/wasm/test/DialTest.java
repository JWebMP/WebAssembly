package com.jwebmp.wasm.test;

import com.jwebmp.wasm.Editor;
import com.jwebmp.wasm.render.Element;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class DialTest {
    private static final String ID = "0123456789abcdef0123456789abcdef";
    private static final String HEADER = "{\"abi\":\"1.3\",\"instance\":\"" + ID + "\",\"op\":\"";

    private Editor mount(boolean reduced) {
        Editor editor = new Editor();
        editor.environment(0, reduced, "rtl");
        String tree = String.join("", editor.dispatch(HEADER + "mount\"}"));
        assertTrue(tree.contains("rtl") && tree.contains("wa-button") && tree.contains("Direction dial"));
        assertFalse(editor.needsFrame());
        return editor;
    }

    private String step(Editor editor, int time, boolean reduced) {
        editor.environment(time, reduced, "rtl");
        return String.join("", editor.dispatch(HEADER + "frame\"}"));
    }

    @Test
    void elapsedTimeDeterminesAngleEvenAcrossStaleOrMissingFrames() {
        Editor editor = mount(false);
        editor.event(ID, "n201", "activate", "5", "");
        assertTrue(editor.needsFrame());
        assertTrue(step(editor, 300, false).contains("rotate(202 50 50)"));
        assertEquals("", step(editor, 100, false));
        assertTrue(step(editor, 2000, false).contains("rotate(270 50 50)"));
        assertFalse(editor.needsFrame());
        assertEquals("", step(editor, 2100, false));
    }

    @Test
    void motionPreferenceAppliesAtStartAndDuringAnimation() {
        Editor editor = mount(true);
        assertTrue(String.join("", editor.event(ID, "n201", "activate", "5", "")).contains("270°"));
        assertFalse(editor.needsFrame());
        editor.environment(50, false, "ltr");
        editor.event(ID, "n201", "activate", "5", "");
        assertTrue(editor.needsFrame());
        assertTrue(step(editor, 51, true).contains("270°"));
        assertFalse(editor.needsFrame());
    }

    @Test
    void rejectUnsafePresentationAndInvalidSamples() {
        Editor editor = mount(false);
        assertThrows(IllegalArgumentException.class, () -> editor.environment(-1, false, "ltr"));
        assertThrows(IllegalArgumentException.class, () -> editor.environment(1, false, "auto"));
        Element circle = Element.svg("n1", Element.SvgTag.CIRCLE);
        assertThrows(IllegalArgumentException.class, () -> circle.attribute("fill", "url(#other)"));
        assertThrows(IllegalArgumentException.class, () -> circle.attribute("href", "https://invalid.example"));
        assertThrows(IllegalArgumentException.class, () -> circle.attribute("style", "position:fixed"));
    }
}
