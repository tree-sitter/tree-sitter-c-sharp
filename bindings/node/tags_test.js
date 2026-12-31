import assert from "node:assert/strict";
import { test } from "node:test";
import Parser from "tree-sitter";
import language from "./index.js";

test("tags methods named nameof and skips the nameof operator", () => {
  const parser = new Parser();
  parser.setLanguage(language);
  const tree = parser.parse([
    "var s = nameof(C);",
    "var t = nameof(/* type */ C);",
    "nameof();",
    "nameof(/* empty */);",
    "nameof(a, b);",
    "nameof(a, b, c);",
    "nameof<int>();",
    "obj.nameof(value);",
  ].join("\n"));
  assert.equal(tree.rootNode.hasError, false);

  const query = new Parser.Query(language, language.TAGS_QUERY);
  const calls = query.captures(tree.rootNode)
    .filter((capture) => capture.name === "reference.send")
    .map((capture) => capture.node.text);
  assert.deepEqual(calls, [
    "nameof()",
    "nameof(/* empty */)",
    "nameof(a, b)",
    "nameof(a, b, c)",
    "nameof<int>()",
    "obj.nameof(value)",
  ]);
});
