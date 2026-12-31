import assert from "node:assert/strict";
import { test } from "node:test";
import Parser from "tree-sitter";
import language from "./index.js";

function captured(source, name) {
  const parser = new Parser();
  parser.setLanguage(language);
  const tree = parser.parse(source);
  assert.equal(tree.rootNode.hasError, false);
  const query = new Parser.Query(language, language.HIGHLIGHTS_QUERY);
  return query.captures(tree.rootNode).filter((c) => c.name === name).map((c) => c.node.text);
}

// The highlight tests only see the innermost capture. Some editors apply every
// capture, so one around the whole string would color the code inside it too.
test("an interpolated string is captured without the code in its braces", () => {
  for (const [source, expected] of [
    ['var s = $"a {x} b {y:N2}";', ["$", '"', "a ", " b ", ":N2", '"']],
    ['var s = $@"a {x} b";', ["$@", '"', "a ", " b", '"']],
    ['var s = $"""a {x} b""";', ["$", '"""', "a ", " b", '"""']],
  ]) {
    assert.deepEqual(captured(source, "string"), expected);
  }
});
