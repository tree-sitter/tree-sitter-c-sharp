import assert from "node:assert/strict";
import { test } from "node:test";
import Parser from "tree-sitter";
import language from "./index.js";

const parser = new Parser();
parser.setLanguage(language);

// Corpus tests can't show whether a node is an extra, so that is checked here (#543).
test("every directive line is an extra", () => {
  const directives = {
    "#region Name": "preproc_region",
    "#endregion": "preproc_endregion",
    "#line 1": "preproc_line",
    "#pragma warning disable CS0618": "preproc_pragma",
    "#nullable enable": "preproc_nullable",
    "#error Message": "preproc_error",
    "#warning Message": "preproc_warning",
    "#define A": "preproc_define",
    "#undef A": "preproc_undef",
    "#:sdk Name": "ignored_directive",
    "#if A": "preproc_if",
    "#endif": "preproc_endif",
    "#": "preproc_invalid",
  };
  for (const [line, type] of Object.entries(directives)) {
    const { rootNode } = parser.parse(`${line}\nclass C { }\n`);
    const directive = rootNode.child(0);
    assert.equal(directive.type, "preproc_directive", line);
    assert.equal(directive.isExtra, true, line);
    assert.deepEqual(directive.children.map((child) => child.type), ["#", type], line);
  }
});

test("skipping extras leaves only the code around a directive", () => {
  const { rootNode } = parser.parse([
    "class C {",
    "  const int Limit =",
    "#pragma warning disable CS0618",
    "    100;",
    "  const int Wrapped = (",
    "#if A",
    "    7",
    "#else",
    "    8",
    "#endif",
    "  );",
    "}",
  ].join("\n"));
  assert.equal(rootNode.hasError, false);

  const code = (node) => node.children.filter((child) => !child.isExtra).map((child) => child.type);
  const [limit] = rootNode.descendantsOfType("variable_declarator");
  const [wrapped] = rootNode.descendantsOfType("parenthesized_expression");
  assert.deepEqual(code(limit), ["identifier", "=", "integer_literal"]);
  assert.deepEqual(code(wrapped), ["(", "integer_literal", ")"]);
});

test("directive names stop at punctuation but not inside identifiers", () => {
  for (const name of ["region", "endregion", "error"]) {
    const source = `#${name}…text\nclass C {}`;
    const directive = parser.parse(source).rootNode.child(0).namedChild(0);
    assert.equal(directive.type, `preproc_${name}`);
    assert.equal(directive.child(0).text, name);
    assert.equal(directive.namedChild(0).text, "…text");

    for (const suffix of ["x", "é", "\\u0061"]) {
      const root = parser.parse(`#${name}${suffix}\nclass C {}`).rootNode;
      assert.equal(root.descendantsOfType(`preproc_${name}`).length, 0);
      assert.equal(root.lastNamedChild.type, "class_declaration");
    }
  }
});
