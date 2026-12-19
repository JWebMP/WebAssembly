package com.jwebmp.wasm.test;

import org.junit.jupiter.api.Test;

import java.lang.classfile.ClassFile;
import java.lang.classfile.constantpool.ClassEntry;
import java.lang.classfile.constantpool.Utf8Entry;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/** Keep the fixture's Java dependencies explicit, including classes TeaVM might optimise away. */
class GuestBoundaryTest {
    private static final Set<String> TYPES = Set.of(
            "com/jwebmp/core/base/servlets/enumarations/ComponentTypes", "com/jwebmp/core/base/ComponentBase",
            "java/lang/Enum", "[Lcom/jwebmp/wasm/render/Gesture;", "[Lcom/jwebmp/wasm/render/Element$SvgTag;",
            "java/lang/Math", "java/lang/Character", "java/lang/NoSuchFieldError", "java/lang/StringBuilder",
            "java/util/ArrayList", "java/util/Collection", "java/util/Iterator", "java/util/LinkedHashMap",
            "java/util/List", "java/util/Map", "java/util/Objects", "java/util/Set",
            "java/lang/Object", "java/lang/String", "[Ljava/lang/String;",
            "java/lang/IllegalStateException", "java/lang/IllegalArgumentException",
            "java/lang/invoke/StringConcatFactory", "java/lang/invoke/MethodHandles",
            "java/lang/invoke/MethodHandles$Lookup", "org/teavm/jso/core/JSString");

    @Test
    void onlyReviewedTypesAndNoEmbeddedScripts() throws Exception {
        checkClasses(Path.of("target/classes"));
        checkClasses(Path.of("../renderer/target/classes/com/jwebmp/wasm"));
    }

    private void checkClasses(Path classes) throws Exception {
        try (var paths = Files.walk(classes)) {
            for (var path : paths.filter(Files::isRegularFile).toList()) {
                if (path.equals(classes.resolve("module-info.class"))) continue;
                assertTrue(path.toString().endsWith(".class"), path.toString());
                for (var entry : ClassFile.of().parse(path).constantPool()) {
                    if (entry instanceof ClassEntry type) {
                        String name = type.asInternalName();
                        assertTrue(name.startsWith("com/jwebmp/wasm/") || TYPES.contains(name), name);
                    }
                    if (entry instanceof Utf8Entry text) {
                        assertFalse(text.stringValue().contains("org/teavm/jso/JSBody"), path.toString());
                    }
                }
            }
        }
    }
}
