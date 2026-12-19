package com.jwebmp.wasm;

import org.teavm.interop.Import;
import org.teavm.jso.JSExport;
import org.teavm.jso.core.JSString;

/** Package conformance fixture. The host serialises a validated envelope in canonical order. */
public final class Counter {
    private static final Editor EDITOR = new Editor();
    private static final Tree TREE = new Tree();
    private static final Counter APPLICATION = new Counter();
    private static final String PREFIX = "{\"abi\":\"1.0\",\"instance\":\"";
    private String header;
    private int count;
    private boolean suspended;
    private boolean disposed;

    public static void main(String[] args) {}

    @Import(module = "jwebmp", name = "emit")
    private static native void emit(JSString message);

    @JSExport
    public static void jwebmpDispatch(String message) {
        if (message.startsWith("{\"abi\":\"1.3\",") || message.startsWith("projection|")) {
            publish(EDITOR.dispatch(message));
            return;
        }
        String[] operations = message.startsWith("{\"abi\":\"1.1\",")
                ? TREE.dispatch(message) : APPLICATION.dispatch(message);
        publish(operations);
    }

    @JSExport
    public static void jwebmpEvent(String instance, String target, String type, String token, String value) {
        publish(EDITOR.event(instance, target, type, token, value));
        String intent = EDITOR.takeIntent();
        if (intent != null) emit(JSString.valueOf(intent));
    }

    @JSExport
    public static void jwebmpEnvironment(int timestamp, int reducedMotion, String direction) {
        EDITOR.environment(timestamp, reducedMotion != 0, direction);
    }

    @JSExport
    public static int jwebmpNeedsFrame() {
        return EDITOR.needsFrame() ? 1 : 0;
    }

    private static void publish(String[] operations) {
        for (String operation : operations) {
            emit(JSString.valueOf(operation));
        }
    }

    public String[] dispatch(String message) {
        if (disposed || message == null) throw new IllegalStateException();
        if (header == null) {
            int end = PREFIX.length() + 32;
            if (!message.startsWith(PREFIX) || message.length() <= end) throw new IllegalArgumentException();
            for (int i = PREFIX.length(); i < end; i++) {
                char c = message.charAt(i);
                if (!(c >= '0' && c <= '9' || c >= 'a' && c <= 'f')) throw new IllegalArgumentException();
            }
            String candidate = message.substring(0, end) + "\",\"op\":\"";
            if (!message.equals(candidate + "mount\"}")) throw new IllegalArgumentException();
            header = candidate;
            return new String[]{header + "create\",\"target\":\"n1\",\"parent\":\"root\",\"tag\":\"button\"}", text()};
        }
        if (message.equals(header + "dispose\"}")) {
            disposed = true;
            header = null;
            count = 0;
        } else if (!suspended && message.equals(header + "suspend\"}")) {
            suspended = true;
        } else if (suspended && message.equals(header + "resume\"}")) {
            suspended = false;
        } else if (!suspended && message.equals(header + "event\",\"target\":\"n1\",\"type\":\"activate\"}")) {
            count++;
            return new String[]{text()};
        } else {
            throw new IllegalArgumentException();
        }
        return new String[0];
    }

    private String text() {
        return header + "text\",\"target\":\"n1\",\"value\":\"Count " + count + "\"}";
    }
}
