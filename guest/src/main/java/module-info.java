module com.jwebmp.wasm {
    requires static com.fasterxml.jackson.annotation;
    requires org.teavm.jso;
    requires org.teavm.jso.apis;
    requires teavm.interop;
    requires com.jwebmp.wasm.render;
    exports com.jwebmp.wasm;
}
