import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Parser from "tree-sitter";
import language from "./index.js";

function stringInjections(fixture) {
  const parser = new Parser();
  parser.setLanguage(language);
  const source = readFileSync(new URL(`../../test/${fixture}`, import.meta.url), "utf8");
  const tree = parser.parse(source);
  assert.equal(tree.rootNode.hasError, false);

  const query = new Parser.Query(language, language.INJECTIONS_QUERY);
  const injections = [];
  for (const match of query.matches(tree.rootNode)) {
    const name = match.setProperties["injection.language"];
    if (name === "comment") continue;
    for (const { name: capture, node } of match.captures) {
      if (capture === "injection.content") injections.push([name, node.text]);
    }
  }
  return injections;
}

test("language comments at the top level capture only eligible string contents", () => {
  assert.deepEqual(stringInjections("queries/injections.cs"), [
    ["json", '{"answer": 42}'],
    ["regex", "^test$"],
    ["sql", "SELECT 1"],
    ["xml", "<root/>"],
    ["html", "<p>ok</p>"],
    ["css", "p { color: red }"],
    ["javascript", "alert(1)"],
    ["json", "[1, 2]"],
    ["json", "true"],
  ]);
});

test("regex APIs and language comments in a method inject the expected content", () => {
  assert.deepEqual(stringInjections("highlight/injections.cs"), [
    ["regex", "^\\d+$"],
    ["regex", "^a.c$"],
    ["regex", "[a-z]+"],
    ["regex", "\\s+"],
    ["json", '{"a": 1}'],
    ["regex", "abc+"],
  ]);
});
