package com.jwebmp.wasm;

import com.jwebmp.wasm.render.Element;
import com.jwebmp.wasm.render.Gesture;
import com.jwebmp.wasm.render.Renderer;
import org.teavm.interop.Import;
import org.teavm.jso.JSExport;
import org.teavm.jso.core.JSString;

import static com.jwebmp.core.base.servlets.enumarations.ComponentTypes.*;

/** Independent interactive guest. Each worker owns its tally and registration. */
public final class Tally {
    private static final Tally APPLICATION = new Tally();
    private static final String PREFIX = "{\"abi\":\"1.3\",\"instance\":\"";
    private final Increment increment = new Increment();
    private Renderer renderer;
    private String header;
    private int count;

    public static void main(String[] args) {}

    @Import(module = "jwebmp", name = "emit")
    private static native void emit(JSString message);

    @JSExport
    public static void jwebmpDispatch(String message) {
        publish(APPLICATION.dispatch(message));
    }

    @JSExport
    public static void jwebmpEvent(String instance, String target, String type, String token, String value) {
        publish(APPLICATION.event(instance, target, type, token, value));
    }

    @JSExport
    public static void jwebmpEnvironment(int timestamp, int reducedMotion, String direction) {
        // This guest inherits direction and never animates.
    }

    @JSExport
    public static int jwebmpNeedsFrame() {
        return 0;
    }

    private static void publish(String[] operations) {
        for (String operation : operations) emit(JSString.valueOf(operation));
    }

    public String[] dispatch(String message) {
        if (renderer == null) {
            int end = PREFIX.length() + 32;
            if (!message.startsWith(PREFIX) || message.length() <= end) throw new IllegalArgumentException();
            String candidate = message.substring(0, end) + "\",\"op\":\"";
            if (!message.equals(candidate + "mount\"}")) throw new IllegalArgumentException();
            renderer = Renderer.interactive(message.substring(PREFIX.length(), end));
            header = candidate;
        } else if (!message.equals(header + "update\"}")) {
            throw new IllegalArgumentException();
        }
        return render();
    }

    public String[] event(String instance, String target, String type, String token, String value) {
        if (renderer == null || !renderer.dispatch(instance, target, type, token, value)) return new String[0];
        return render();
    }

    private String[] render() {
        return renderer.render(new Element(Div, "n1")
                .add(new Element(Button, "n2").setText("Increment").on(Gesture.ACTIVATE, increment))
                .add(new Element(Span, "n3").setText("Tally " + count)));
    }

    private final class Increment implements Gesture.Handler {
        public void handle(String value) {
            if (count < 2_147_483_647) count++;
        }
    }
}
