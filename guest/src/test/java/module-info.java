module com.jwebmp.wasm.test {
    requires com.jwebmp.wasm;
    requires org.junit.jupiter.api;
    opens com.jwebmp.wasm.test to org.junit.platform.commons;
}
