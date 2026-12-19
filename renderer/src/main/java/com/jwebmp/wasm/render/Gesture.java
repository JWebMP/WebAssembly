package com.jwebmp.wasm.render;

import com.jwebmp.core.base.servlets.enumarations.ComponentTypes;

/** Supported browser gestures. A physical button activation always uses the native click. */
public enum Gesture {
    INPUT("input", ComponentTypes.Input),
    SUBMIT("submit", ComponentTypes.Input),
    ACTIVATE("activate", ComponentTypes.Button);

    final String wire;
    final ComponentTypes element;

    Gesture(String wire, ComponentTypes element) {
        this.wire = wire;
        this.element = element;
    }

    public interface Handler {
        void handle(String value);
    }
}
