package com.jwebmp.wasm.test;

import com.jwebmp.wasm.Counter;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class CounterTest {
    private static final String HEADER = "{\"abi\":\"1.0\",\"instance\":\"0123456789abcdef0123456789abcdef\",\"op\":\"";
    private static final String EVENT = HEADER + "event\",\"target\":\"n1\",\"type\":\"activate\"}";

    @Test
    void rejectsInvalidLifecycleAndForeignTargets() {
        Counter counter = new Counter();
        assertThrows(IllegalArgumentException.class, () -> counter.dispatch(EVENT));
        assertEquals(2, counter.dispatch(HEADER + "mount\"}").length);
        assertThrows(IllegalArgumentException.class, () -> counter.dispatch(EVENT.replace("0123", "abcd")));
        assertThrows(IllegalArgumentException.class, () -> counter.dispatch(EVENT.replace("n1", "n2")));
        counter.dispatch(HEADER + "suspend\"}");
        assertThrows(IllegalArgumentException.class, () -> counter.dispatch(EVENT));
        counter.dispatch(HEADER + "resume\"}");
        assertTrue(counter.dispatch(EVENT)[0].contains("Count 1"));
        counter.dispatch(HEADER + "dispose\"}");
        assertThrows(IllegalStateException.class, () -> counter.dispatch(EVENT));
    }
}
