package com.jwebmp.wasm.test;

import com.jwebmp.wasm.Editor;
import com.jwebmp.wasm.render.Element;
import com.jwebmp.wasm.render.Gesture;
import com.jwebmp.wasm.render.Renderer;
import org.junit.jupiter.api.Test;

import static com.jwebmp.core.base.servlets.enumarations.ComponentTypes.*;
import static org.junit.jupiter.api.Assertions.*;

class EventTest {
    private static final String ID = "0123456789abcdef0123456789abcdef";

    private static final class Recorder implements Gesture.Handler {
        int calls;
        String last;
        public void handle(String value) {
            calls++;
            last = value;
        }
    }

    private static Element panel(Recorder handler) {
        return new Element(Div, "n1").add(new Element(Button, "n2").on(Gesture.ACTIVATE, handler));
    }

    @Test
    void registrationsExpireOnReplacementRemovalAndDispose() {
        Renderer renderer = Renderer.interactive(ID);
        Recorder old = new Recorder();
        Recorder current = new Recorder();
        assertTrue(String.join("", renderer.render(panel(old))).contains("\"token\":\"1\""));
        assertEquals(0, renderer.render(panel(old)).length);
        assertFalse(renderer.dispatch(ID, "n2", "input", "1", ""));
        assertFalse(renderer.dispatch(ID, "n2", "activate", "1", "unexpected"));
        assertFalse(renderer.dispatch("another", "n2", "activate", "1", ""));
        assertFalse(renderer.dispatch(ID, "n3", "activate", "1", ""));
        assertTrue(renderer.dispatch(ID, "n2", "activate", "1", ""));
        assertEquals(1, old.calls);
        renderer.render(panel(current));
        assertFalse(renderer.dispatch(ID, "n2", "activate", "1", ""));
        assertTrue(renderer.dispatch(ID, "n2", "activate", "2", ""));
        renderer.render(new Element(Div, "n1"));
        assertFalse(renderer.dispatch(ID, "n2", "activate", "2", ""));
        renderer.render(panel(current));
        assertFalse(renderer.dispatch(ID, "n2", "activate", "2", ""));
        assertTrue(renderer.dispatch(ID, "n2", "activate", "3", ""));
        renderer.dispose();
        assertFalse(renderer.dispatch(ID, "n2", "activate", "3", ""));
        assertThrows(IllegalStateException.class, () -> renderer.render(panel(current)));
        assertEquals(2, current.calls);
        assertEquals(1, old.calls);
    }

    @Test
    void boundedInputAndRemovalOfLastListener() {
        Renderer renderer = Renderer.interactive(ID);
        Recorder recorder = new Recorder();
        Element input = new Element(Input, "n1").on(Gesture.INPUT, recorder);
        assertThrows(IllegalArgumentException.class, () -> input.on(Gesture.ACTIVATE, recorder));
        assertThrows(IllegalArgumentException.class, () -> input.on(Gesture.INPUT, recorder));
        renderer.render(input);
        String limit = "🌍".repeat(128);
        assertFalse(renderer.dispatch(ID, "n1", "input", "1", limit + "x"));
        assertFalse(renderer.dispatch(ID, "n1", "input", "1", "\udfff"));
        assertFalse(renderer.dispatch(ID, "n1", "input", "1", "a\nb"));
        assertTrue(renderer.dispatch(ID, "n1", "input", "1", limit));
        assertEquals(1, recorder.calls);
        assertEquals(limit, recorder.last);
        assertEquals(0, renderer.render(input.value(limit)).length);
        String[] removed = renderer.render(new Element(Input, "n1").value(limit));
        assertEquals(1, removed.length);
        assertTrue(removed[0].contains("\"token\":null"));
        assertFalse(renderer.dispatch(ID, "n1", "input", "1", "stale"));
    }

    @Test
    void editSubmitAndReverseProduceBoundedPatches() {
        Editor editor = new Editor();
        editor.dispatch("{\"abi\":\"1.3\",\"instance\":\"" + ID + "\",\"op\":\"mount\"}");
        assertEquals(0, editor.event(ID, "n7", "input", "1", "Ada").length);
        String[] add = editor.event(ID, "n8", "activate", "3", "");
        assertEquals(5, add.length);
        assertTrue(String.join("", add).contains("\"value\":\"Ada\""));
        assertTrue(add[4].contains("\"op\":\"focus\""));
        assertEquals(0, editor.event(ID, "n8", "activate", "3", "").length);
        // A second Enter can arrive while the browser is still painting the clear.
        assertEquals(0, editor.event(ID, "n7", "submit", "2", "Ada").length);
        String reverse = String.join("", editor.event(ID, "n9", "activate", "4", ""));
        assertTrue(reverse.contains("\"op\":\"move\""));
        assertFalse(reverse.contains("\"op\":\"create\""));
    }
}
