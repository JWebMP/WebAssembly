package com.jwebmp.wasm.test;

import com.jwebmp.wasm.Tally;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class TallyTest {
    private static final String ID = "0123456789abcdef0123456789abcdef";
    private static final String HEADER = "{\"abi\":\"1.3\",\"instance\":\"" + ID + "\",\"op\":\"";
    private static final String MOUNT = HEADER + "mount\"}";

    @Test
    void onlyRegisteredActivationsChangeThisWorker() {
        Tally tally = new Tally();
        String initial = String.join("", tally.dispatch(MOUNT));
        assertTrue(initial.contains("Increment") && initial.contains("Tally 0"));
        assertEquals(0, tally.event("foreign", "n2", "activate", "1", "").length);
        assertEquals(0, tally.event(ID, "n2", "activate", "2", "").length);
        assertEquals(0, tally.event(ID, "n2", "activate", "1", "forged").length);
        for (int count = 1; count <= 2; count++) {
            String[] patches = tally.event(ID, "n2", "activate", "1", "");
            assertEquals(1, patches.length);
            assertTrue(patches[0].contains("Tally " + count));
        }
        assertEquals(0, tally.dispatch(HEADER + "update\"}").length);
        assertEquals(initial, String.join("", new Tally().dispatch(MOUNT)));
    }

    @Test
    void rejectIncompatibleOrDuplicateMount() {
        Tally tally = new Tally();
        assertThrows(IllegalArgumentException.class, () -> tally.dispatch(MOUNT.replace("1.3", "1.2")));
        tally.dispatch(MOUNT);
        assertThrows(IllegalArgumentException.class, () -> tally.dispatch(MOUNT));
        assertEquals(0, Tally.jwebmpNeedsFrame());
    }
}
