package com.jwebmp.wasm;

import org.teavm.interop.Import;
import org.teavm.jso.JSExport;
import org.teavm.jso.core.JSString;

/** Package conformance fixture. The host serialises a validated envelope in canonical order. */
public final class Counter {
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
        String[] operations = message.startsWith("{\"abi\":\"1.1\",")
                ? TREE.dispatch(message) : APPLICATION.dispatch(message);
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
