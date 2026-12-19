"""Offline conformance checks for the v1 package and lifecycle fixtures."""
import json
import unittest
from copy import deepcopy
from pathlib import Path

from jsonschema import Draft202012Validator, ValidationError

ROOT = Path(__file__).parent / "v1"


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate member")
        result[key] = value
    return result


def load(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"), object_pairs_hook=unique)


def validator(name):
    schema = load(name + ".schema.json")
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


PACKAGE = validator("package")
TRANSCRIPT = validator("transcript")


def replay(package, messages):
    PACKAGE.validate(package)
    TRANSCRIPT.validate(messages)
    state = "new"
    instance = messages[0]["instance"]
    nodes = {}
    parents = set()
    labels = {}
    transitions = {
        ("new", "mount"): "active",
        ("active", "suspend"): "suspended",
        ("suspended", "resume"): "active",
        ("suspended", "dispose"): "disposed",
        ("active", "dispose"): "disposed",
    }
    for seq, msg in enumerate(messages, 1):
        if msg["instance"] != instance or msg["seq"] != seq:
            raise ValueError("stale or foreign message")
        op = msg["op"]
        if (state, op) in transitions:
            state = transitions[state, op]
            continue
        if state != "active" or op not in {"create", "text", "event"}:
            raise ValueError("invalid lifecycle transition")
        target = msg["target"]
        if op == "create":
            parent = msg["parent"]
            if target in nodes or parent in labels:
                raise ValueError("duplicate target or nonempty text parent")
            if parent != "root" and nodes.get(parent) != "div":
                raise ValueError("invalid parent")
            parents.add(parent)
            nodes[target] = msg["tag"]
        elif target not in nodes:
            raise ValueError("unknown target")
        elif op == "text":
            if target in parents:
                raise ValueError("text would replace children")
            labels[target] = msg["value"]
        elif nodes[target] != "button":
            raise ValueError("invalid event target")
    if state != "disposed":
        raise ValueError("missing disposal")
    return labels  # Final text observation in the trace, never a live DOM handle.


class Contract(unittest.TestCase):
    def setUp(self):
        self.package = load("counter.package.json")
        self.messages = load("counter.transcript.json")

    def test_counter(self):
        self.assertEqual({"n1": "Count 1"}, replay(self.package, self.messages))

    def test_manifest_denials(self):
        for field, value in [
            ("abi", "2.0"), ("abi", "1.1"), ("imports", ["jwebmp.emit", "eval"]),
            ("imports", ["fetch"]), ("capabilities", ["ui.render", "network"]),
            ("module", "https://invalid.example"), ("runtime", "a" * 63),
            ("assets", {"../counter.json": "a" * 64}),
            ("assets", {"extra.js": "a" * 64}), ("entry", "run"),
            ("id", "example.counter\n"), ("version", "1.0.0\n"),
        ]:
            with self.subTest(field=field, value=value), self.assertRaises(ValidationError):
                replay({**self.package, field: value}, self.messages)

    def test_message_denials(self):
        for index, patch in [
            (0, {"op": "resume"}), (1, {"parent": "n99"}), (1, {"tag": "script"}),
            (1, {"onclick": "eval"}), (1, {"tag": "div"}), (2, {"target": "n99"}),
            (2, {"value": "x" * 4097}), (3, {"instance": "f" * 32}),
            (3, {"seq": 3}), (3, {"abi": "2.0"}), (3, {"op": "fetch"}),
            (4, {"op": "create", "parent": "root", "tag": "button"}),
            (5, {"op": "dispose"}), (6, {"op": "event", "type": "activate", "target": "n1"}),
            (7, {"op": "suspend"}),
        ]:
            with self.subTest(index=index, keys=list(patch)), self.assertRaises((ValueError, ValidationError)):
                trace = deepcopy(self.messages)
                if index == 4 and patch.get("op") == "create":
                    del trace[index]["value"]
                trace[index].update(patch)
                replay(self.package, trace)

    def test_duplicate_keys(self):
        with self.assertRaises(ValueError):
            json.loads('{"abi":"2.0","abi":"1.0"}', object_pairs_hook=unique)


if __name__ == "__main__":
    unittest.main()
