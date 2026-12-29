(identifier) @variable

;; Methods

(method_declaration name: (identifier) @function)
(local_function_statement name: (identifier) @function)

;; Types

(interface_declaration name: (identifier) @type)
(class_declaration name: (identifier) @type)
(enum_declaration name: (identifier) @type)
(struct_declaration (identifier) @type)
(record_declaration (identifier) @type)
(union_declaration name: (identifier) @type)
(union_case_list (identifier) @type)

;; Namespaces
;
; `A.B.C` is a `qualified_name` nested in another. Queries can't match a
; descendant at any depth, so names are covered up to seven parts. Nesting the
; alternatives in one pattern loads much faster than a pattern for each depth.

(namespace_declaration name: [(identifier) @module (qualified_name
  [(identifier) @module (qualified_name
    [(identifier) @module (qualified_name
      [(identifier) @module (qualified_name
        [(identifier) @module (qualified_name
          [(identifier) @module (qualified_name
            (identifier) @module)])])])])])])

(file_scoped_namespace_declaration name: [(identifier) @module (qualified_name
  [(identifier) @module (qualified_name
    [(identifier) @module (qualified_name
      [(identifier) @module (qualified_name
        [(identifier) @module (qualified_name
          [(identifier) @module (qualified_name
            (identifier) @module)])])])])])])

; The last part of `using X = A.B` may be a type or a namespace, so it is left alone.
(using_directive !name [
  (identifier) @module
  (alias_qualified_name (identifier) @module)
  (qualified_name name: (identifier) @module)
])
(using_directive (qualified_name qualifier: [(identifier) @module (alias_qualified_name (identifier) @module) (qualified_name
  [(identifier) @module (alias_qualified_name (identifier) @module) (qualified_name
    [(identifier) @module (alias_qualified_name (identifier) @module) (qualified_name
      [(identifier) @module (alias_qualified_name (identifier) @module) (qualified_name
        [(identifier) @module (alias_qualified_name (identifier) @module) (qualified_name
          [(identifier) @module (alias_qualified_name (identifier) @module)])])])])])]))

; `using static System.Math;` ends in a type
(using_directive "static" (identifier) @type)
(using_directive "static" (qualified_name name: (identifier) @type))

;; Fields and properties

(field_declaration (variable_declaration (variable_declarator name: (identifier) @property)))
(property_declaration name: (identifier) @property)

(generic_name (identifier) @type)
(type_parameter name: (identifier) @type)
(parameter type: (identifier) @type)
(type_argument_list (identifier) @type)
(as_expression right: (identifier) @type)
(is_expression right: (identifier) @type)

(constructor_declaration name: (identifier) @constructor)
(destructor_declaration name: (identifier) @constructor)

(_ type: (identifier) @type)
(_ returns: (identifier) @type)

(base_list (identifier) @type)

(predefined_type) @type.builtin

;; Constants
;
; Where they are declared, and in patterns, where a dotted name such as
; `Color.Red` is nearly always a constant or an enum member. Elsewhere they can't be
; told apart from other names without knowing what the name refers to.

(enum_member_declaration name: (identifier) @constant)

(field_declaration
  (modifier "const")
  (variable_declaration (variable_declarator name: (identifier) @constant)))

(local_declaration_statement
  (modifier "const")
  (variable_declaration (variable_declarator name: (identifier) @constant)))

(constant_pattern (member_access_expression name: (identifier) @constant))
(constant_pattern
  (tuple_expression (argument (member_access_expression name: (identifier) @constant))))
(goto_statement "case" (member_access_expression name: (identifier) @constant))

;; Literals

[
  (real_literal)
  (integer_literal)
] @number

[
  (character_literal)
  (string_literal)
  (raw_string_literal)
  (verbatim_string_literal)
  (interpolation_start)
  (interpolation_quote)
 ] @string

; Only the text of an interpolated string, not the code inside its braces
(interpolated_string_expression ["\"" (string_content)] @string)
(interpolation_format_clause) @string

(escape_sequence) @string.escape

[
  (boolean_literal)
  (null_literal)
] @constant.builtin

;; Comments

(comment) @comment

(documentation_comment) @comment.documentation

;; Tokens

[
  ";"
  "."
  ","
  "::"
] @punctuation.delimiter

[
  "--"
  "-"
  "-="
  "&"
  "&="
  "&&"
  "+"
  "++"
  "+="
  "<"
  "<="
  "<<"
  "<<="
  "="
  "=="
  "!"
  "!="
  "=>"
  ">"
  ">="
  ">>"
  ">>="
  ">>>"
  ">>>="
  "|"
  "|="
  "||"
  "?"
  "??"
  "??="
  "^"
  "^="
  "~"
  "*"
  "*="
  "/"
  "/="
  "%"
  "%="
  ":"
  ".."
  "->"
] @operator

[
  "("
  ")"
  "["
  "]"
  "{"
  "}"
  (interpolation_brace)
]  @punctuation.bracket

;; Keywords

[
  (modifier)
  "this"
  (implicit_type)
] @keyword

[
  "add"
  "alias"
  "as"
  "base"
  "break"
  "case"
  "catch"
  "checked"
  "class"
  "continue"
  "default"
  "delegate"
  "do"
  "else"
  "enum"
  "event"
  "explicit"
  "extern"
  "finally"
  "for"
  "foreach"
  "global"
  "goto"
  "if"
  "implicit"
  "interface"
  "is"
  "lock"
  "namespace"
  "notnull"
  "operator"
  "params"
  "return"
  "remove"
  "sizeof"
  "stackalloc"
  "static"
  "struct"
  "switch"
  "throw"
  "try"
  "typeof"
  "unchecked"
  "using"
  "while"
  "new"
  "await"
  "in"
  "yield"
  "get"
  "set"
  "when"
  "out"
  "ref"
  "record"
  "union"
  "init"
  "with"
  "unsafe"
] @keyword

;; Contextual keywords, and keywords that are also a `modifier`. Each is matched only
;; inside its own construct, like the query keywords below.

(and_pattern "and" @keyword)
(or_pattern "or" @keyword)
(negated_pattern "not" @keyword)
(fixed_statement "fixed" @keyword)
(scoped_type "scoped" @keyword)
(ref_type "readonly" @keyword)
(function_pointer_parameter "readonly" @keyword)
(calling_convention ["managed" "unmanaged"] @keyword)
(extension_declaration "extension" @keyword)
(type_parameter_constraint "unmanaged" @keyword)

;; Query expressions (LINQ). Each keyword is matched only inside its own clause:
;; these words are ordinary identifiers elsewhere (`var from = 1;`), and an
;; identifier named `from` holds a "from" token too.

(from_clause "from" @keyword)
(let_clause "let" @keyword)
(where_clause "where" @keyword)
(join_clause ["join" "on" "equals"] @keyword)
(join_into_clause "into" @keyword)
(order_by_clause ["orderby" "ascending" "descending"] @keyword)
(group_clause ["group" "by"] @keyword)
(select_clause "select" @keyword)
(query_expression "into" @keyword)

(type_parameter_constraints_clause "where" @keyword)
(type_parameter_constraint "allows" @keyword)

;; Preprocessor directives. The `#` is its own token, matched below with the
;; file-based app directives; each directive's name and options are matched here.

(preproc_if "if" @keyword)
(preproc_endif "endif" @keyword)
(preproc_region "region" @keyword)
(preproc_endregion "endregion" @keyword)
(preproc_define "define" @keyword)
(preproc_undef "undef" @keyword)
(preproc_error "error" @keyword)
(preproc_warning "warning" @keyword)
(preproc_line ["line" "hidden"] @keyword)
(preproc_pragma ["pragma" "warning" "disable" "restore" "checksum"] @keyword)
(preproc_nullable ["nullable" "enable" "disable" "restore" "annotations" "warnings"] @keyword)

; Everything from `#elif` or `#else` up to the matching `#endif` is one token
; that is not parsed, so it reads as inactive code.
(preproc_else) @comment

; Conditional compilation symbols, as defined and as tested in `#if`.
; Queries can't match a descendant at any depth, so conditions are covered
; down to five levels of operators and parentheses.
(preproc_define (preproc_arg) @constant)
(preproc_undef (preproc_arg) @constant)
(preproc_if condition: (identifier) @constant)
(preproc_if condition: (_ (identifier) @constant))
(preproc_if condition: (_ (_ (identifier) @constant)))
(preproc_if condition: (_ (_ (_ (identifier) @constant))))
(preproc_if condition: (_ (_ (_ (_ (identifier) @constant)))))
(preproc_if condition: (_ (_ (_ (_ (_ (identifier) @constant))))))

; Warning IDs in `#pragma warning disable CS0168, 414`
(preproc_pragma (identifier) @constant)

; Free text: messages, region names, and text a pragma ignores.
(preproc_error (preproc_arg) @string)
(preproc_warning (preproc_arg) @string)
(preproc_region content: (preproc_arg) @comment)
(preproc_endregion content: (preproc_arg) @comment)
(preproc_pragma (preproc_arg) @comment)

;; File-based app directives (#!, #:package Name@Version, #:property Name=Value, ...)

(shebang_directive) @keyword
"#" @keyword
(ignored_directive ":" @keyword)
(directive_kind) @keyword
(directive_name) @variable
(directive_separator) @punctuation.delimiter
(directive_value) @string

;; Attribute

(attribute name: (identifier) @attribute)

;; Parameters

(parameter
  name: (identifier) @variable.parameter)

; `x => ...` and C# 14 `(ref x, out y) => ...`
(implicit_parameter) @variable.parameter

;; Type constraints

(type_parameter_constraints_clause (identifier) @type)

;; Method calls

; `Call()` and `Call<T>()`, on their own or after `.` or `?.`
(invocation_expression function: [(identifier) @function (generic_name (identifier) @function)])
(invocation_expression (member_access_expression
  name: [(identifier) @function (generic_name (identifier) @function)]))
(invocation_expression (member_binding_expression
  name: [(identifier) @function (generic_name (identifier) @function)]))
