package com.jwebmp.wasm;

import com.jwebmp.wasm.render.Element;
import com.jwebmp.wasm.render.Gesture;
import com.jwebmp.wasm.render.Renderer;

import java.util.ArrayList;
import java.util.List;

import static com.jwebmp.core.base.servlets.enumarations.ComponentTypes.*;

/** The same handlers run in JVM tests and in a single Wasm worker. */
public final class Editor {
    private static final String PREFIX = "{\"abi\":\"1.3\",\"instance\":\"";
    private final List<Element> rows = new ArrayList<>();
    private final Dial dial = new Dial();
    private final Edit edit = new Edit();
    private final Submit submit = new Submit();
    private final Add add = new Add();
    private final Reverse reverse = new Reverse();
    private final Element first = new Element(Button, "n6").setText("One");
    private Renderer renderer;
    private String header;
    private String projectionPrefix;
    private String projected;
    private String intent;

    String takeIntent() {
        String result = intent;
        intent = null;
        return result;
    }

    private String draft = "";
    private String focus;
    private int changes;

    public void environment(int now, boolean reducedMotion, String direction) {
        dial.environment(now, reducedMotion, direction);
    }

    public boolean needsFrame() {
        return dial.running();
    }

    public String[] dispatch(String message) {
        if (renderer == null) {
            int end = PREFIX.length() + 32;
            if (!message.startsWith(PREFIX) || message.length() <= end) throw new IllegalArgumentException();
            String candidate = message.substring(0, end) + "\",\"op\":\"";
            if (!message.equals(candidate + "mount\"}")) throw new IllegalArgumentException();
            renderer = Renderer.interactive(message.substring(PREFIX.length(), end));
            projectionPrefix = "projection|" + message.substring(PREFIX.length(), end) + "|";
            header = candidate;
            rows.add(new Element(ListItem, "n4").add(first));
            rows.add(new Element(ListItem, "n5").setText("Two"));
        } else if (message.equals(header + "update\"}")) {
            first.setText("First");
        } else if (message.startsWith(projectionPrefix)) {
            projected = message.substring(projectionPrefix.length());
            first.setText(projected);
        } else if (message.equals(header + "frame\"}")) {
            if (!dial.running()) return new String[0];
            dial.advance();
        } else {
            throw new IllegalArgumentException();
        }
        return frame();
    }

    public String[] event(String instance, String target, String type, String token, String value) {
        if (renderer == null || !renderer.dispatch(instance, target, type, token, value)) return new String[0];
        return frame();
    }

    private String[] frame() {
        Element list = new Element(UnorderedList, "n3");
        for (Element row : rows) list.add(row);
        Element panel = new Element(Div, "n1")
                .add(list)
                .add(new Element(Input, "n7").attribute("aria-label", "Name").value(draft)
                        .on(Gesture.INPUT, edit).on(Gesture.SUBMIT, submit))
                .add(new Element(Button, "n8").setText("Add").on(Gesture.ACTIVATE, add))
                .add(new Element(Button, "n9").setText("Reverse").on(Gesture.ACTIVATE, reverse))
                .add(new Element(Span, "n10").setText("Changes " + changes))
                .add(dial.view());
        String[] operations = renderer.render(panel, focus);
        focus = null;
        return operations;
    }

    private final class Edit implements Gesture.Handler {
        public void handle(String value) { draft = value; }
    }

    private final class Submit implements Gesture.Handler {
        public void handle(String value) {
            if (!draft.equals(value) || value.isBlank() || rows.size() >= 128) return;
            rows.add(new Element(ListItem, "n" + (rows.size() + 9)).setText(value));
            changes++;
            draft = "";
            focus = "n7";
        }
    }

    private final class Add implements Gesture.Handler {
        public void handle(String ignored) { submit.handle(draft); }
    }

    private final class Reverse implements Gesture.Handler {
        public void handle(String ignored) {
            for (int i = 0, j = rows.size() - 1; i < j; i++, j--) {
                Element left = rows.get(i);
                rows.set(i, rows.get(j));
                rows.set(j, left);
            }
            changes++;
            focus = "n9";
            if (projected != null) intent = "intent|reverse|" + projected;
        }
    }
}
