package com.jwebmp.wasm;

import com.jwebmp.wasm.render.Element;
import com.jwebmp.wasm.render.Gesture;

import static com.jwebmp.core.base.servlets.enumarations.ComponentTypes.Div;
import static com.jwebmp.wasm.render.Element.SvgTag.*;

/** Application-owned geometry and timeline. The host only supplies a monotonic time sample. */
final class Dial implements Gesture.Handler {
    private static final int DURATION = 600;
    private int now;
    private int start;
    private int angle;
    private boolean running;
    private boolean reduced;
    private String direction = "ltr";

    void environment(int timestamp, boolean reducedMotion, String dir) {
        if (timestamp < 0 || !("rtl".equals(dir) || "ltr".equals(dir))) throw new IllegalArgumentException();
        now = Math.max(timestamp, now);
        reduced = reducedMotion;
        direction = dir;
    }

    @Override
    public void handle(String ignored) {
        start = now;
        angle = 0;
        running = true;
        advance();
    }

    void advance() {
        if (!running) return;
        int elapsed = now - start;
        if (reduced || elapsed >= DURATION) {
            angle = 270;
            running = false;
        } else {
            // Ease out with bounded integer arithmetic. The result is independent of frame count.
            int remaining = DURATION - elapsed;
            angle = 270 * (DURATION * DURATION - remaining * remaining) / (DURATION * DURATION);
        }
    }

    boolean running() { return running; }

    Element view() {
        Element dial = Element.svg("n202", SVG)
                .attribute("viewBox", "0 0 100 100")
                .attribute("role", "img").attribute("aria-label", "Direction dial");
        dial.add(Element.svg("n204", CIRCLE)
                .attribute("cx", "50").attribute("cy", "50").attribute("r", "47")
                .attribute("stroke", "currentColor").attribute("fill", "none"));
        dial.add(Element.svg("n203", G).attribute("transform", "rotate(" + angle + " 50 50)")
                .add(Element.svg("n205", LINE)
                        .attribute("x1", "50").attribute("y1", "50")
                        .attribute("x2", "50").attribute("y2", "17")
                        .attribute("stroke-width", "4").attribute("stroke", "currentColor")));
        dial.add(Element.svg("n206", TEXT).attribute("x", "50").attribute("y", "73")
                .attribute("text-anchor", "middle").attribute("fill", "currentColor")
                .setText(angle + "°"));
        return new Element(Div, "n200").attribute("dir", direction)
                .add(Element.waButton("n201", true).setText("Spin").on(Gesture.ACTIVATE, this))
                .add(dial);
    }
}
