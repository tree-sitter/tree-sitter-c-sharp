/**
 * @file C# grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Damien Guard <damieng@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  NAME_INVOCATION_PATTERN: 22,
  GENERIC: 19,
  CONDITIONAL_BINDING: 19,
  DOT: 18,
  INVOCATION: 18,
  POSTFIX: 18,
  PREFIX: 17,
  UNARY: 17,
  CAST: 17,
  RANGE: 16,
  SWITCH: 15,
  WITH: 14,
  MULT: 13,
  ADD: 12,
  SHIFT: 11,
  REL: 10,
  EQUAL: 9,
  AND: 8,
  XOR: 7,
  OR: 6,
  LOGICAL_AND: 5,
  LOGICAL_OR: 4,
  COALESCING: 3,
  CONDITIONAL: 2,
  ASSIGN: 1,
  SELECT: 0,
};

const decimalDigitSequence = /([0-9][0-9_]*[0-9]|[0-9])/;

const stringEncoding = /(u|U)8/;

export default grammar({
  name: 'c_sharp',

  conflicts: $ => [
    [$._simple_name, $.generic_name],
    [$._simple_name, $._generic_cast_type],
    [$._simple_name, $.type_parameter],
    [$._simple_name, $.subpattern],
    // A conditional in parentheses can be a tuple element or a positional subpattern.
    [$._conditional_constant_pattern, $.non_lvalue_expression],

    // `x is (A a, B b)` is a positional pattern, but `x is (A a, B b)[] c` has a tuple type.
    [$.tuple_element, $.type_pattern],
    [$.parameter, $.tuple_element, $._variable_designation, $.declaration_expression],
    [$.parameter, $._variable_designation],
    [$.parameter, $._simple_name, $._variable_designation],
    [$._variable_designation, $.declaration_expression],

    [$.tuple_element, $.using_variable_declarator],
    [$.tuple_element, $.declaration_expression],
    [$.type, $._var_deconstruction],

    [$.lvalue_expression, $._name],
    [$.parameter, $.lvalue_expression],
    // C# 14 null-conditional assignment: `obj?.x = v` requires
    // `conditional_access_expression` to appear in both lvalue and
    // non-lvalue contexts. Tree-sitter needs GLR for the decision.
    [$.lvalue_expression, $.non_lvalue_expression],
    // After `*(T*)p++`, an access extends the operand (`->q`) and anything else ends it (`+ 1`).
    [$.non_lvalue_expression, $._pointer_cast_postfix_operand],
    // C# 15: `union` is contextual — `union Pet(...)` vs. an identifier named `union`.
    [$._union_head, $.identifier],
    // C# 15: `unsafe (int, int) Local()` (modifier) vs. `unsafe(expr)`.
    [$.modifier, $.unsafe_expression],
    // Both `extern unsafe` and `unsafe extern` can also introduce ordinary members.
    [$.modifier, $.destructor_declaration],
    // C# 15: `[with(...), ...]` (with_element) vs. an identifier named `with`.
    [$.with_element, $.identifier],

    // After `a?.b`, a `?` either continues the access (`a?.b?[0]`) or starts
    // the branches of a conditional expression (`a?.b ? [0] : c`).
    [$.conditional_access_expression, $._conditional_binding_conditional_access],
    [$._conditional_binding_conditional_access],
    // After `a?.b`, a `!` stays in the chain only if another access follows it.
    [$.conditional_access_expression, $._conditional_binding_null_forgiving],
    [$._conditional_binding_conditional_access, $._conditional_binding_null_forgiving],

    [$.type, $.attribute],
    [$.type, $.nullable_type],
    [$.type, $.nullable_type, $.array_creation_expression],
    [$.type, $._array_base_type],
    [$.type, $._array_base_type, $.array_creation_expression],
    [$.type, $.array_creation_expression],
    [$.type, $._pointer_base_type],
    [$.type, $._pointer_base_type, $.array_creation_expression],
    [$._pointer_base_type, $.stackalloc_expression],

    [$.qualified_name, $.member_access_expression],
    [$.qualified_name, $.explicit_interface_specifier],

    [$._array_base_type, $.stackalloc_expression],

    [$.binary_expression, $.constant_pattern],
    [$.constant_pattern, $.non_lvalue_expression],
    [$.constant_pattern, $.lvalue_expression],
    [$.constant_pattern, $._name],
    [$.constant_pattern, $.lvalue_expression, $._name],
    [$.constant_pattern, $.non_lvalue_expression, $.lvalue_expression],

    [$.type, $._name_invocation_pattern, $.recursive_pattern],
    [$.attribute, $.type, $._name_invocation_pattern, $.recursive_pattern],

    [$.parenthesized_pattern, $._parenthesized_pattern_with_designation],

    [$.expression_element, $.argument],
    [$.spread_element, $._range_tail],
    [$._list_pattern_body, $.collection_expression],

    [$.identifier, $.modifier],
    [$.identifier, $.scoped_type],
    [$.identifier, $.implicit_type],
    [$.identifier, $.from_clause],
    [$.identifier, $.implicit_type, $.var_pattern],
    [$.identifier, $.type_parameter_constraint],
    [$.identifier, $.parameter, $.scoped_type],
    [$.identifier, $._conditional_parameter, $.scoped_type],
    [$.identifier, $.parameter],
    [$._record_declaration_initializer, $.identifier],
    [$._simple_name, $.parameter],
    [$.tuple_element, $.parameter, $.declaration_expression],
    [$.parameter, $.tuple_element],

    [$.event_declaration, $.variable_declarator],

    [$.base_list],
    [$.using_directive, $.modifier],
    [$.using_directive],

    // For C# 14 extension declarations: `extension(scoped X x)` —
    // `scoped` can be a parameter modifier, a scoped_type, or a
    // reserved identifier (when there's no further type). Keep all
    // three alive until later tokens disambiguate.
    [$.receiver_parameter, $.scoped_type, $.identifier],
  ],

  externals: $ => [
    $._optional_semi,
    $.interpolation_regular_start,
    $.interpolation_verbatim_start,
    $.interpolation_raw_start,
    $._interpolation_quote,
    $.interpolation_brace,
    $.interpolation_string_content,
    $.raw_string_start,
    $.raw_string_end,
    $.raw_string_content,
    // C# 14: emitted by the scanner at '(' when forward-scanning shows a
    // simple-lambda parameter list (at least one element has a parameter
    // modifier) closed by ')=>'.
    $._lambda_paren_open,
    $._conditional_member_question,
    // From an `#elif` or `#else` line up to the matching `#endif`, unparsed.
    $.preproc_else,
    // Each external token adds a column to every dense row, so the tokens of directive lines are
    // shared. The scanner tells their uses apart by the other tokens valid in the same state. Where
    // those do not differ, the grammar adds `_never`, `_destructor_endif` or
    // `preproc_arg` as a marker.
    //
    // The line break that ends a directive line, or the last line of a `documentation_comment`.
    // The scanner counts the `#if` blocks it is inside from the ends of `#if` and `#endif` lines.
    $._line_end,
    // The start of text that hides a branch-ending directive, which can never complete.
    // Inside the first branch of an `#if`, that is a `/* */` comment, a verbatim or raw string, or
    // the content of an interpolated verbatim or raw string that holds an `#else`, `#elif` or
    // `#endif` line it did not open, or leaves an `#if` open. When the compiler skips that branch
    // it reads only directive lines, so that line ends the branch and the text after it is code:
    // no single tree is right, and the text is always an ERROR.
    $._skipped_text_hazard,
    // The rest of a directive line, where `/*` is plain text and cannot start a comment.
    $.preproc_arg,
    // Other text the grammar does not parse:
    // - after a complete `#pragma`, when it cannot start the warning list (not a word, number
    //   or `,`), and unexpected text after an `#if` condition or `#endif`;
    // - in place of a `#pragma` kind, when it does not start with `warning` or `checksum`;
    // - in place of a `#pragma warning` action, when it does not start with `disable` or `restore`;
    // - the rest of a directive line whose name is not a directive, from that name on;
    // - the rest of a `///` line, up to but not including its line break;
    // - an interpolation's format clause, up to its `}`. Read by the scanner because only it knows
    //   whether a `"` is escaped, and so that `//` does not start a comment.
    $._line_text,
    // Never returned. Keeps a production from completing while exposing its
    // context to the scanner without adding separate tokens for each use.
    $._never,
    // A `<` that can only be less-than. Where `<` could also start type arguments, the scanner
    // reads ahead (C# spec, "Grammar ambiguities"): when the list is well-formed but is followed
    // by another `>` or by the start of an operand the spec does not let follow a type argument
    // list (a literal, unary `+`, `-`, `!`, `~` or `*`), the compiler reads `<` and `>` as
    // operators. So `A < X >> B` is `A < (X >> B)`, not `(A<X>) > B`.
    $._less_than,
    // In a `documentation_comment`, the line break between two `///` lines, given only when the next
    // line starts with `///` and not `////`. In an `#if` condition, nothing, at the end of the line,
    // where it still needs an operand or `)`. In `_declaration_end`, a zero-width marker before
    // comments or directives known to precede a semicolon. In an unsafe finalizer,
    // it marks the opening `#if`. After a prefix operator, it can stand for a bare
    // identifier just before a block during recovery. After a foreach collection,
    // it marks the boundary before a misplaced `into`.
    $._line_continue,
    // Zero-width marker before `#endif` in an unsafe finalizer parameter list.
    $._destructor_endif,
  ],

  extras: $ => [
    /[\s\p{Zs}\uFEFF\u0085\u2028\u2029]+/,
    $.comment,
    $.documentation_comment,
    $.preproc_directive,
    $.preproc_else,
  ],

  inline: $ => [
    // Each helper adds a column to every dense row. Inlining these saves
    // more space in those rows than the additional states cost.
    $._ordering,
    $._union_body,
    $._join_header,
    $._out_argument,
    $._switch_expression_arm_tail,
    $._for_update,
    $._using_alias_type,
    $._struct_keyword,
    $._conversion_operator_tail,
    $._declaration_end,
    $._extension_tail,
    $._event_body,
    $._indexer_body,
    $._property_tail,
    $._method_body,
    $._jump_statement_tail,
    $._reserved_identifier,
    $._expression_statement_expression,
    $._join_body,
    $._preproc_expression,
    $._interpolated_string_content,
    $._interpolated_unescaped_string_content,
    $._extension_member_declaration,
    $._query_clause,
    $._top_level_item,
    $._switch_expression_body,
    $._scoped_base_type,
    $._query_body,
    $._lambda_parameters,
    $._implicit_parameter_list_with_modifiers,
    $._select_or_group_clause,
    $._with_body,
    $._namespace_member_declaration,
    $._object_creation_type,
    $._nullable_base_type,
    $._parameter_type_with_modifiers,
    $._top_level_item_no_statement,
    $._conditional_binding_operand,
    $._conditional_binding,
    $._property_default,
  ],

  precedences: $ => [
    [$._anonymous_object_member_declarator, $._simple_name],
    [$.block, $.initializer_expression],
  ],

  supertypes: $ => [
    $.declaration,
    $.expression,
    $.non_lvalue_expression,
    $.lvalue_expression,
    $.literal,
    $.statement,
    $.type,
    $.type_declaration,
    $.pattern,
  ],

  reserved: {
    global: _ => [],
    // Only the recovery path in _foreach_target needs this restriction.
    after_into: _ => ['in'],
  },

  word: $ => $._identifier_token,

  rules: {
    compilation_unit: $ => seq(
      optional($.shebang_directive),
      repeat($._top_level_item),
      optional($.file_scoped_namespace_declaration),
    ),

    _top_level_item: $ => prec(2, choice(
      $._top_level_item_no_statement,
      $.global_statement,
    )),

    _top_level_item_no_statement: $ => choice(
      $.extern_alias_directive,
      $.using_directive,
      $.global_attribute,
      $._namespace_member_declaration,
    ),

    global_statement: $ => prec(1, $.statement),

    extern_alias_directive: $ => prec(1, seq('extern', 'alias', field('name', $.identifier), ';')),

    _using_alias_type: $ => seq('=', $.type),

    using_directive: $ => seq(
      optional('global'),
      'using',
      choice(
        seq(
          optional('unsafe'),
          field('name', $.identifier),
          $._using_alias_type,
        ),
        seq(
          repeat(choice('static', 'unsafe')),
          $._name,
        ),
      ),
      ';',
    ),

    global_attribute: $ => seq(
      '[',
      choice('assembly', 'module'),
      ':',
      $._attributes,
      ']',
    ),

    _attributes: $ => seq(
      commaSep1($.attribute),
      optional(','),
    ),

    attribute: $ => seq(
      field('name', $._name),
      optional($.attribute_argument_list),
    ),

    attribute_argument_list: $ => prec(-1, seq(
      '(',
      commaSep($.attribute_argument),
      ')',
    )),

    attribute_argument: $ => prec(-1, seq(
      optional(prec(1, seq(field('name', $.identifier), choice(':', '=')))),
      $.expression,
    )),

    attribute_list: $ => seq(
      '[',
      optional($.attribute_target_specifier),
      $._attributes,
      ']',
    ),

    // Higher precedence than `_reserved_identifier`: when both interpretations
    // are valid (e.g. `[field :` could be `_reserved_identifier` followed by
    // bogus `:`, or `attribute_target_specifier`), prefer the target-specifier
    // reading. `_reserved_identifier` still wins when no `:` follows, so
    // `[field]` continues to parse as collection_expression with identifier.
    attribute_target_specifier: _ => prec(1, seq(
      choice('field', 'event', 'method', 'param', 'property', 'return', 'type', 'typevar'),
      ':',
    )),

    _namespace_member_declaration: $ => choice(
      $.namespace_declaration,
      $.type_declaration,
    ),

    namespace_declaration: $ => seq(
      'namespace',
      field('name', $._name),
      field('body', alias($._namespace_body, $.declaration_list)),
      $._declaration_end,
    ),

    // A namespace body may start with `extern alias` directives. In a type body
    // `extern alias A();` is a method returning a type named `alias`, so the
    // directive is not a `declaration`.
    _namespace_body: $ => seq(
      '{',
      repeat($.extern_alias_directive),
      repeat($.declaration),
      '}',
    ),

    // Like Roslyn, the namespace holds every member that follows it, so its
    // range covers the types it declares.
    file_scoped_namespace_declaration: $ => seq(
      'namespace',
      field('name', $._name),
      ';',
      repeat($._top_level_item_no_statement),
    ),

    type_declaration: $ => choice(
      $.class_declaration,
      $.struct_declaration,
      $.enum_declaration,
      $.interface_declaration,
      $.delegate_declaration,
      $.record_declaration,
      $.union_declaration,
    ),

    class_declaration: $ => seq(
      $._class_declaration_initializer,
      $._declaration_list_body,
    ),

    _class_declaration_initializer: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      'class',
      field('name', $.identifier),
      repeat(choice($.type_parameter_list, $.parameter_list, $.base_list)),
      repeat($.type_parameter_constraints_clause),
    ),

    struct_declaration: $ => seq(
      $._struct_declaration_initializer,
      $._declaration_list_body,
    ),

    _struct_keyword: $ => seq(
      // C# requires `partial` to be the LAST modifier before the type keyword,
      // so the legal order is `ref partial struct`. A modifier after `ref` is a
      // `modifier` node, like the ones before it.
      optional(seq('ref', repeat($.modifier))),
      'struct',
    ),

    _struct_declaration_initializer: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      $._struct_keyword,
      field('name', $.identifier),
      repeat(choice($.type_parameter_list, $.parameter_list, $.base_list)),
      repeat($.type_parameter_constraints_clause),
    ),

    enum_declaration: $ => seq(
      $._enum_declaration_initializer,
      choice(
        seq(field('body', $.enum_member_declaration_list), $._declaration_end),
        ';',
      ),
    ),

    _enum_declaration_initializer: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      'enum',
      field('name', $.identifier),
      optional($.base_list),
    ),

    enum_member_declaration_list: $ => seq(
      '{',
      commaSep($.enum_member_declaration),
      optional(','),
      '}',
    ),

    enum_member_declaration: $ => seq(
      repeat($.attribute_list),
      field('name', $.identifier),
      optional(seq('=', field('value', $.expression))),
    ),

    interface_declaration: $ => seq(
      $._interface_declaration_initializer,
      $._declaration_list_body,
    ),

    _interface_declaration_initializer: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      'interface',
      field('name', $.identifier),
      field('type_parameters', optional($.type_parameter_list)),
      optional($.base_list),
      repeat($.type_parameter_constraints_clause),
    ),

    delegate_declaration: $ => seq(
      $._delegate_declaration_initializer,
      repeat($.type_parameter_constraints_clause),
      ';',
    ),

    _delegate_declaration_initializer: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      'delegate',
      field('type', $.type),
      $._method_signature,
    ),

    record_declaration: $ => seq(
      $._record_declaration_initializer,
      $._declaration_list_body,
    ),

    _record_declaration_initializer: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      'record',
      optional(choice('class', 'struct')),
      field('name', $.identifier),
      repeat(choice($.type_parameter_list, $.parameter_list)),
      optional(alias($.record_base, $.base_list)),
      repeat($.type_parameter_constraints_clause),
    ),

    // C# 15 union types.
    // https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/proposals/csharp-15.0/unions
    // Unlike the proposal's grammar, Roslyn permits an omitted case list.
    // See UnionParsingTests.Union_10; partial declarations can also omit repeated cases.
    //
    //   union_declaration
    //     : attributes? struct_modifier* 'partial'? 'union' identifier type_parameter_list?
    //       ('(' case_types ')')? struct_interfaces? type_parameter_constraints_clause*
    //       ('{' struct_member_declaration* '}' | ';')
    _union_start: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      $._union_head,
    ),

    union_declaration: $ => prec.dynamic(1, seq(
      $._union_start,
      $._union_body,
    )),

    // Keep the optional parts on either side of the case list in separate
    // rules so the parser does not need a state for every combination.
    _union_head: $ => seq(
      'union',
      field('name', $.identifier),
      optional(field('type_parameters', $.type_parameter_list)),
      optional(field('cases', $.union_case_list)),
    ),

    _union_body: $ => seq(
      optional($.base_list),
      repeat($.type_parameter_constraints_clause),
      $._declaration_list_body,
    ),

    union_case_list: $ => seq('(', commaSep1($.type), ')'),

    record_base: $ => choice(
      seq(':', commaSep1($._name)),
      seq(':', $.primary_constructor_base_type, optional(seq(',', commaSep1($._name)))),
    ),

    _declaration_list_body: $ => choice(
      seq(field('body', $.declaration_list), $._declaration_end),
      ';',
    ),

    primary_constructor_base_type: $ => seq(
      field('type', $._name),
      $.argument_list,
    ),

    modifier: _ => choice(
      // Keep both orders ambiguous until `~`; `unsafe (` also starts an unsafe_expression.
      'extern',
      'unsafe',
      prec.right(choice(
        'abstract',
        'async',
        'closed', // C# 15 closed hierarchies (contextual)
        'const',
        'file',
        'fixed',
        'internal',
        'new',
        'override',
        'partial',
        'private',
        'protected',
        'public',
        'readonly',
        'required',
        'safe', // C# 15 memory safety (preview, contextual)
        // 'ref',     // `ref` as a modifier can only be used on struct declarations. Other than that it's a ref type or a ref parameter in a declaration.
        // 'scoped',  // `scoped` is either part of a scoped type or a scoped parameter. Both of which are handled outside of `modifier`.
        'sealed',
        'static',
        'virtual',
        'volatile',
      )),
    ),

    type_parameter_list: $ => seq('<', commaSep1($.type_parameter), '>'),

    type_parameter: $ => seq(
      repeat($.attribute_list),
      optional(choice('in', 'out')),
      field('name', $.identifier),
    ),

    base_list: $ => seq(':', commaSep1(seq($.type, optional($.argument_list)))),

    type_parameter_constraints_clause: $ => seq(
      'where',
      $.identifier,
      ':',
      commaSep1($.type_parameter_constraint),
    ),

    type_parameter_constraint: $ => choice(
      seq('class', optional('?')),
      'struct',
      'notnull',
      'unmanaged',
      'default',
      $.constructor_constraint,
      // C# 13 anti-constraint: `where T : allows ref struct`.
      // https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/where-generic-type-constraint
      seq('allows', 'ref', 'struct'),
      field('type', $.type),
    ),

    constructor_constraint: _ => seq('new', '(', ')'),

    operator_declaration: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      field('type', $.type),
      $._operator_declaration_tail,
    ),

    _operator_declaration_tail: $ => seq(
      optional($.explicit_interface_specifier),
      'operator',
      optional('checked'),
      field('operator', choice(
        '!',
        '~',
        '++',
        '--',
        'true',
        'false',
        '+', '-',
        '*', '/',
        '%', '^',
        '|', '&',
        '<<', '>>', '>>>',
        '==', '!=',
        '>', '<',
        '>=', '<=',
        // C# 14: user-defined compound assignment operators.
        // https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14#user-defined-compound-assignment-operators
        '+=', '-=',
        '*=', '/=',
        '%=', '^=',
        '|=', '&=',
        '<<=', '>>=', '>>>=',
      )),
      field('parameters', $.parameter_list),
      $._function_body,
    ),

    conversion_operator_declaration: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      choice(
        'implicit',
        'explicit',
      ),
      $._conversion_operator_tail,
    ),

    _conversion_operator_tail: $ => seq(
      repeat1(choice( // Intentionally structured this way for grammar size
        $.explicit_interface_specifier,
        'operator',
        'checked',
      )),
      field('type', $.type),
      field('parameters', $.parameter_list),
      $._function_body,
    ),

    // The marker settles that a `;` follows, so that the scanner looks past the comments and
    // directives before it once, and not again after each of them.
    _declaration_end: $ => choice(
      $._optional_semi,
      seq($._line_continue, $._optional_semi),
    ),

    declaration_list: $ => seq(
      '{',
      repeat($.declaration),
      '}',
    ),

    declaration: $ => choice(
      $.class_declaration,
      $.struct_declaration,
      $.enum_declaration,
      $.delegate_declaration,
      $.field_declaration,
      $.method_declaration,
      $.event_declaration,
      $.event_field_declaration,
      $.record_declaration,
      $.union_declaration,
      $.constructor_declaration,
      $.destructor_declaration,
      $.indexer_declaration,
      $.interface_declaration,
      $.namespace_declaration,
      $.operator_declaration,
      $.conversion_operator_declaration,
      $.property_declaration,
      $.using_directive,
      $.extension_declaration,
    ),

    // C# 14: extension declarations introduce extension methods, properties,
    // and operators with a shared receiver inside a non-generic static class.
    // https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/proposals/csharp-14.0/extensions
    //
    //   extension_declaration:
    //     'extension' type_parameter_list? '(' receiver_parameter ')'
    //         type_parameter_constraints_clause* extension_body
    //   extension_body: '{' extension_member_declaration* '}' ';'?
    //   extension_member_declaration:
    //     method_declaration | property_declaration | operator_declaration
    //   receiver_parameter: attributes? parameter_modifiers? type identifier?
    //
    // `extension` is contextual; it is recognized as the start of an
    // extension declaration when followed by `<` or `(` in declaration
    // position. Use prec.dynamic so an identifier named `extension` in
    // other positions still parses.
    extension_declaration: $ => prec.dynamic(1, seq(
      repeat($.attribute_list),
      'extension',
      optional($.type_parameter_list),
      $._extension_tail,
    )),

    _extension_tail: $ => seq(
      '(',
      $.receiver_parameter,
      ')',
      repeat($.type_parameter_constraints_clause),
      $.extension_body,
    ),

    receiver_parameter: $ => seq(
      repeat($.attribute_list),
      $._parameter_type_with_modifiers,
      optional(field('name', $.identifier)),
    ),

    extension_body: $ => seq(
      '{',
      repeat($._extension_member_declaration),
      '}',
      optional(';'),
    ),

    _extension_member_declaration: $ => choice(
      $.method_declaration,
      $.property_declaration,
      $.operator_declaration,
      // C# 15 extension indexers.
      // https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/proposals/csharp-15.0/extension-indexers
      $.indexer_declaration,
    ),

    field_declaration: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      $.variable_declaration,
      ';',
    ),

    constructor_declaration: $ => seq(
      $._constructor_declaration_initializer,
      $._function_body,
    ),

    _constructor_declaration_initializer: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      field('name', $.identifier),
      field('parameters', $.parameter_list),
      optional($.constructor_initializer),
    ),

    destructor_declaration: $ => seq(
      repeat($.attribute_list),
      choice(
        seq(
          optional('extern'),
          '~',
          field('name', $.identifier),
          field('parameters', $.parameter_list),
        ),
        seq(
          choice(
            seq('extern', alias('unsafe', $.modifier)),
            seq(alias('unsafe', $.modifier), optional('extern')),
          ),
          '~',
          field('name', $.identifier),
          field('parameters', alias($._unsafe_destructor_parameters, $.parameter_list)),
        ),
      ),
      $._function_body,
    ),

    _explicit_method_signature: $ => seq(
      optional($.explicit_interface_specifier),
      $._method_signature,
    ),

    method_declaration: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      field('returns', $.type),
      $._explicit_method_signature,
      $._method_body,
    ),

    _event_body: $ => choice(
      field('accessors', $.accessor_list),
      ';',
    ),

    _event_start: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      'event',
    ),

    event_declaration: $ => seq(
      $._event_start,
      field('type', $.type),
      optional($.explicit_interface_specifier),
      field('name', $.identifier),
      $._event_body,
    ),

    event_field_declaration: $ => prec.dynamic(1, seq(
      $._event_start,
      $.variable_declaration,
      ';',
    )),

    accessor_list: $ => seq(
      '{',
      repeat($.accessor_declaration),
      '}',
    ),

    accessor_declaration: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      field('name', choice('get', 'set', 'add', 'remove', 'init', $.identifier)),
      $._function_body,
    ),

    _indexer_this: $ => seq(optional($.explicit_interface_specifier), 'this'),

    _indexer_body: $ => choice(
      field('accessors', $.accessor_list),
      seq(field('value', $.arrow_expression_clause), ';'),
    ),

    indexer_declaration: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      field('type', $.type),
      $._indexer_this,
      field('parameters', $.bracketed_parameter_list),
      $._indexer_body,
    ),

    bracketed_parameter_list: $ => seq(
      '[',
      sep(choice($.parameter, $._parameter_array), ','),
      ']',
    ),

    property_declaration: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      field('type', $.type),
      $._property_tail,
    ),

    _property_tail: $ => seq(
      optional($.explicit_interface_specifier),
      field('name', $.identifier),
      $._property_body,
    ),

    _property_body: $ => choice(
      seq(
        field('accessors', $.accessor_list),
        optional($._property_default),
      ),
      seq(field('value', $.arrow_expression_clause), ';'),
    ),

    _property_default: $ => seq('=', field('value', $.expression), ';'),

    explicit_interface_specifier: $ => prec(PREC.DOT, seq(
      $._name,
      '.',
    )),

    // Unsafe finalizers require empty parentheses. A conditional branch can
    // contain parameters that the compiler skips. Limit their defaults to
    // common forms: a full expression before _destructor_endif duplicates
    // hundreds of expression states.
    _unsafe_destructor_parameters: $ => seq(
      '(',
      repeat(seq(
        // The _never alternative distinguishes this use from a missing #if operand.
        choice($._line_continue, $._never),
        sep(choice(alias($._conditional_parameter, $.parameter), $._parameter_array), ','),
        $._destructor_endif,
      )),
      ')',
    ),

    parameter_list: $ => seq(
      '(',
      sep(choice($.parameter, $._parameter_array), ','),
      ')',
    ),

    _parameter_type_with_modifiers: $ => seq(
      repeat(choice(
        prec.left(alias(choice('this', 'scoped', 'ref', 'readonly'), $.modifier)),
        // `in`/`out` also start an `argument` (prec 1), which won the shift/reduce
        // against this reduction and sent `(in T x) => ...` to ERROR.
        prec.left(1, alias(choice('out', 'in'), $.modifier)),
      )),
      field('type', $.type),
    ),

    _conditional_parameter: $ => seq(
      parameterDeclaration($),
      optional($._conditional_parameter_default),
    ),

    _conditional_parameter_default: $ => seq('=', choice(
      $.literal,
      $.identifier,
      $.default_expression,
      $.member_access_expression,
      $.invocation_expression,
      $.parenthesized_expression,
    )),

    parameter: $ => seq(parameterDeclaration($), optional($._variable_initializer)),

    _parameter_array: $ => seq(
      repeat($.attribute_list),
      'params',
      field('type', $.type),
      field('name', $.identifier),
    ),

    constructor_initializer: $ => seq(
      ':',
      choice('base', 'this'),
      $.argument_list,
    ),

    _out_argument: $ => seq('out', choice($.expression, $.declaration_expression)),

    argument_list: $ => seq('(', commaSep($.argument), ')'),

    // Keywords elsewhere, but names before the `:` of an argument or subpattern.
    // A rule of their own adds far fewer parser states than listing them inline.
    _keyword_argument_name: _ => choice('async', 'await'),

    // A declaration is only valid after `out`, so `M(t * x)` multiplies and
    // `M(a < b, c > d)` compares. Without `out` it stays available for error
    // tolerance, below every expression, including a `generic_name`.
    argument: $ => argumentRule($, -(PREC.GENERIC + 2)),

    // `(A<B> a, C b) = t` declares variables, so a generic type still wins here,
    // while `(a * b, c)` and `(a * *b, c)` remain multiplications.
    _tuple_argument: $ => argumentRule($, -15),

    _parenthesized_operand: $ => seq(
      '(',
      $.expression,
      ')',
    ),

    _method_signature: $ => seq(
      field('name', $.identifier),
      field('type_parameters', optional($.type_parameter_list)),
      field('parameters', $.parameter_list),
    ),

    _method_body: $ => seq(
      repeat($.type_parameter_constraints_clause),
      $._function_body,
    ),

    block: $ => seq('{', repeat($.statement), '}'),

    arrow_expression_clause: $ => seq('=>', $.expression),

    _function_body: $ => choice(
      field('body', $.block),
      seq(field('body', $.arrow_expression_clause), ';'),
      ';',
    ),

    variable_declaration: $ => seq(
      field('type', $.type),
      commaSep1($.variable_declarator),
    ),

    using_variable_declaration: $ => seq(
      field('type', $.type),
      commaSep1(alias($.using_variable_declarator, $.variable_declarator)),
    ),

    variable_declarator: $ => seq(
      field('name', $.identifier),
      optional($.bracketed_argument_list),
      optional($._variable_initializer),
    ),

    using_variable_declarator: $ => seq(
      field('name', $.identifier),
      optional($._variable_initializer),
    ),

    _variable_initializer: $ => seq('=', $.expression),

    bracketed_argument_list: $ => seq(
      '[',
      commaSep1($.argument),
      optional(','),
      ']',
    ),

    qualified_identifier: $ => sep1($.identifier, '.'),

    _name: $ => choice(
      $.alias_qualified_name,
      $.qualified_name,
      $._simple_name,
    ),

    alias_qualified_name: $ => seq(
      field('alias', $.identifier),
      '::',
      field('name', $._simple_name),
    ),

    _simple_name: $ => choice(
      $.identifier,
      $.generic_name,
    ),

    qualified_name: $ => prec(PREC.DOT, seq(
      field('qualifier', $._name),
      '.',
      field('name', $._simple_name),
    )),

    generic_name: $ => prec.dynamic(PREC.GENERIC, seq($.identifier, $.type_argument_list)),

    type_argument_list: $ => seq(
      '<',
      choice(
        repeat(','),
        commaSep1($.type),
      ),
      '>',
    ),

    type: $ => choice(
      $.implicit_type,
      $.array_type,
      $._name,
      $.nullable_type,
      $.pointer_type,
      $.function_pointer_type,
      $.predefined_type,
      $.tuple_type,
      $.ref_type,
      $.scoped_type,
    ),

    implicit_type: _ => prec.dynamic(1, 'var'),

    array_type: $ => seq(
      field('type', $._array_base_type),
      field('rank', $.array_rank_specifier),
    ),

    _array_base_type: $ => choice(
      $.array_type,
      $._name,
      $.nullable_type,
      $.pointer_type,
      $.function_pointer_type,
      $.predefined_type,
      $.tuple_type,
    ),

    array_rank_specifier: $ => seq(
      '[',
      commaSep(optional($.expression)),
      ']',
    ),

    nullable_type: $ => seq(field('type', $._nullable_base_type), '?'),

    _nullable_base_type: $ => choice(
      $.array_type,
      $._name,
      $.predefined_type,
      $.tuple_type,
    ),

    pointer_type: $ => seq(field('type', $._pointer_base_type), '*'),

    _pointer_base_type: $ => choice(
      // Keeps `(a[i] * *b, c)` a multiplication, not a declaration of type `a[i]**`.
      prec.dynamic(-20, $.array_type),
      $._name,
      $.nullable_type,
      $.pointer_type,
      $.function_pointer_type,
      $.predefined_type,
      $.tuple_type,
    ),

    function_pointer_type: $ => seq(
      'delegate',
      '*',
      optional($.calling_convention),
      $._function_pointer_parameters,
    ),

    _function_pointer_parameters: $ => seq(
      '<',
      repeat(seq($.function_pointer_parameter, ',')),
      field('returns', $.type),
      '>',
    ),

    calling_convention: $ => choice(
      'managed',
      seq(
        'unmanaged',
        optional(seq(
          '[',
          commaSep1(choice(
            'Cdecl',
            'Stdcall',
            'Thiscall',
            'Fastcall',
            $.identifier,
          )),
          ']',
        )),
      ),
    ),

    function_pointer_parameter: $ => seq(
      optional(choice('ref', 'out', 'in', seq('ref', 'readonly'))),
      // Keep names, arrays and nested function pointers separate until the comma.
      // Reducing them early can discard the parameter when the comma is missing.
      field('type', choice($._ref_base_type, $._name, $.array_type, $.function_pointer_type)),
    ),

    predefined_type: _ => token(choice(
      'bool',
      'byte',
      'char',
      'decimal',
      'double',
      'float',
      'int',
      'long',
      'object',
      'sbyte',
      'short',
      'string',
      'uint',
      'ulong',
      'ushort',
      'nint',
      'nuint',
      'void',
    )),

    ref_type: $ => seq(
      'ref',
      optional('readonly'),
      field('type', $.type),
    ),

    _ref_base_type: $ => choice(
      $.implicit_type,
      $.nullable_type,
      $.pointer_type,
      $.predefined_type,
      $.tuple_type,
    ),

    scoped_type: $ => seq(
      'scoped',
      field('type', $._scoped_base_type),
    ),

    _scoped_base_type: $ => choice(
      $._name,
      $.ref_type,
    ),

    tuple_type: $ => seq(
      '(',
      commaSep2($.tuple_element),
      ')',
    ),

    tuple_element: $ => choice(
      // The same precedence as `type_pattern`, so that neither is dropped too early.
      prec.right(2, field('type', $.type)),
      seq(field('type', $.type), field('name', $.identifier)),
    ),

    statement: $ => prec(1, choice(
      $.block,
      $.break_statement,
      $.checked_statement,
      $.continue_statement,
      $.do_statement,
      $.empty_statement,
      $.expression_statement,
      $.fixed_statement,
      $.for_statement,
      $.return_statement,
      $.lock_statement,
      $.yield_statement,
      $.switch_statement,
      $.throw_statement,
      $.try_statement,
      $.unsafe_statement,
      $.using_statement,
      $.foreach_statement,
      $.goto_statement,
      $.labeled_statement,
      $.if_statement,
      $.while_statement,
      $.local_declaration_statement,
      $.local_function_statement,
    )),

    // C# 15: `break label;` / `continue label;` target a labeled loop or switch.
    // https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/proposals/csharp-15.0/labeled-break-continue
    break_statement: $ => seq('break', optional(field('label', $.identifier)), ';'),

    checked_statement: $ => seq(choice('checked', 'unchecked'), $.block),

    continue_statement: $ => seq('continue', optional(field('label', $.identifier)), ';'),

    do_statement: $ => seq(
      'do',
      field('body', $.statement),
      'while',
      $._parenthesized_condition,
      ';',
    ),

    empty_statement: _ => ';',

    expression_statement: $ => seq(
      choice(
        $._expression_statement_expression,
        $.invocation_expression,
        alias($._var_deconstruction_assignment, $.assignment_expression),
        // `a?.b();` is a call statement, with the call inside the access.
        $.conditional_access_expression,
        // The grammar treats `new T[n];` as object creation in a statement.
        // This unreachable path keeps its state separate from array creation
        // in a query, preserving the missing `]` in `[from x in xs select x;`.
        seq($.object_creation_expression, 'in', $._never),
      ),
      ';',
    ),

    fixed_statement: $ => seq('fixed', '(', $.variable_declaration, ')', $.statement),

    for_statement: $ => seq(
      'for',
      $._for_statement_conditions,
      field('body', $.statement),
    ),

    _for_statement_conditions: $ => seq(
      '(',
      field('initializer', optional($._for_statement_initializer)),
      $._for_statement_tail,
    ),

    _for_statement_tail: $ => seq(
      ';',
      field('condition', optional($.expression)),
      ';',
      $._for_update,
    ),

    _for_update: $ => seq(
      field('update', optional(commaSep1($.expression))),
      ')',
    ),

    _for_statement_initializer: $ => choice(
      // `for (A* p = x; ...)` declares a pointer rather than multiplying.
      prec.dynamic(10, $.variable_declaration),
      alias($._var_deconstruction_assignment, $.assignment_expression),
      commaSep1($.expression),
    ),

    return_statement: $ => seq('return', $._jump_statement_tail),

    _jump_statement_tail: $ => seq(optional($.expression), ';'),

    lock_statement: $ => seq('lock', $._parenthesized_operand, $.statement),

    yield_statement: $ => seq(
      'yield',
      choice(
        seq('return', $.expression),
        'break',
      ),
      ';',
    ),

    switch_statement: $ => seq(
      'switch',
      choice(
        seq(
          '(',
          field('value', $.expression),
          ')',
        ),
        field('value', $.tuple_expression),
      ),
      field('body', $.switch_body),
    ),

    switch_body: $ => seq('{', repeat($.switch_section), '}'),

    switch_section: $ => prec.left(seq(
      choice(
        seq(
          'case',
          choice(
            $._case_expression,
            seq($.pattern, optional($.when_clause)),
          ),
        ),
        'default',
      ),
      ':',
      repeat($.statement),
    )),

    // Only for what a pattern cannot express: `case A | B:` is a pattern. A rule
    // of its own settles this at the `:` rather than at the end of the section.
    _case_expression: $ => prec.dynamic(-2, $.expression),

    throw_statement: $ => seq('throw', $._jump_statement_tail),

    try_statement: $ => seq(
      'try',
      field('body', $.block),
      repeat($.catch_clause),
      optional($.finally_clause),
    ),

    catch_clause: $ => seq(
      'catch',
      repeat(choice($.catch_declaration, $.catch_filter_clause)),
      field('body', $.block),
    ),

    catch_declaration: $ => seq(
      '(',
      field('type', $.type),
      optional(field('name', $.identifier)),
      ')',
    ),

    catch_filter_clause: $ => seq('when', $._parenthesized_operand),

    finally_clause: $ => seq('finally', $.block),

    unsafe_statement: $ => seq('unsafe', $.block),

    // C# 15 memory safety (preview): `unsafe(expression)`.
    // https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/proposals/unsafe-evolution
    unsafe_expression: $ => seq('unsafe', $._parenthesized_operand),

    using_statement: $ => seq(
      optional('await'),
      'using',
      '(',
      choice(
        alias($.using_variable_declaration, $.variable_declaration),
        $.expression,
      ),
      ')',
      field('body', $.statement),
    ),

    foreach_statement: $ => seq(
      $._foreach_statement_initializer,
      field('body', $.statement),
    ),

    _foreach_statement_initializer: $ => seq(
      optional('await'),
      'foreach',
      '(',
      // With the element type missing in `foreach ([] into in xs)`, finish
      // the collection before `into` so recovery can skip just the name.
      choice(
        $._foreach_target,
        seq(field('left', $.collection_expression), $._line_continue),
      ),
      'in',
      field('right', $.expression),
      ')',
    ),

    _foreach_target: $ => choice(
      // `foreach (A* p in x)` declares a pointer rather than multiplying.
      prec.dynamic(10, seq(
        field('type', $.type),
        field('left', $.identifier),
      )),
      // `foreach (var (k, v) in d)` declares, unlike the call `var(k, v)`.
      field('left', prec.dynamic(2, alias($._var_deconstruction, $.declaration_expression))),
      field('left', $.expression),
      // These paths never complete. The in/into and or/orderby conflicts otherwise
      // duplicate expression states between foreach targets and queries. Leave bare
      // names out so a missing `from` doesn't turn `x in xs` into a typed lambda.
      seq(
        field('left', choice($.non_lvalue_expression, $.member_access_expression)),
        'into',
        // Keep `in` available for recovery after a misplaced `into`.
        reserved('after_into', $._identifier_token),
        $._never,
      ),
      prec(-1, seq(field('left', $.query_expression), 'or', $._never)),
    ),

    goto_statement: $ => seq(
      'goto',
      optional(choice('case', 'default')),
      $._jump_statement_tail,
    ),

    labeled_statement: $ => seq(
      $.identifier,
      ':',
      $.statement,
    ),

    if_statement: $ => prec.right(seq(
      'if',
      $._parenthesized_condition,
      field('consequence', $.statement),
      optional(choice(
        seq(
          'else',
          field('alternative', $.statement),
        ),
      )),
    )),

    _parenthesized_condition: $ => seq(
      '(',
      field('condition', $.expression),
      ')',
    ),

    while_statement: $ => seq(
      'while',
      $._parenthesized_condition,
      field('body', $.statement),
    ),

    local_declaration_statement: $ => seq(
      optional('await'),
      optional('using'),
      repeat($.modifier),
      $.variable_declaration,
      ';',
    ),

    local_function_statement: $ => seq(
      $._local_function_declaration,
      repeat($.type_parameter_constraints_clause),
      $._function_body,
    ),

    _local_function_declaration: $ => seq(
      repeat($.attribute_list),
      repeat($.modifier),
      field('type', $.type),
      $._method_signature,
    ),

    pattern: $ => choice(
      $.constant_pattern,
      $.declaration_pattern,
      // `var (a, b)` is always a designation here, never a call to `var`.
      prec.dynamic(100, alias($._var_deconstruction, $.declaration_pattern)),
      prec.dynamic(2, $.discard),
      $.recursive_pattern,
      $.var_pattern,
      $.negated_pattern,
      // This must come before plain parenthesized_pattern to create GLR conflict
      // As in Roslyn, `(A) B` is a cast, so this stays below `cast_expression`.
      alias($._parenthesized_pattern_with_designation, $.recursive_pattern),
      $.parenthesized_pattern,
      $.relational_pattern,
      $.or_pattern,
      $.and_pattern,
      $.list_pattern,
      $.type_pattern,
    ),

    // Uses '(' pattern ')' to create direct conflict with parenthesized_pattern
    _parenthesized_pattern_with_designation: $ => seq(
      '(',
      $.pattern,
      ')',
      $._variable_designation,
    ),

    // `x is (A) { B: 1 }`: one positional item, then properties. Only the `{` tells these
    // brackets apart from those of a parenthesized pattern.
    _single_positional_pattern_clause: $ => seq(
      '(',
      alias($.pattern, $.subpattern),
      ')',
    ),

    // After `is`, a bare name is read as a type (see `is_expression`). Anything
    // binding tighter than `is` keeps the name inside the constant, so these
    // alternatives outrank `is_expression`: `x is A + 1`, `x is A.B()`, `x is A!`,
    // `x is a?.B()`.
    // `type_pattern` comes just below, so a name that could be either is a constant, as
    // in Roslyn.
    // A tuple is not a constant: `(1, 2)` is a positional pattern.
    // A looser operator is only part of the constant when it cannot apply to the
    // whole `is` expression: `case A | B:`, but `(x is null) || y`.
    constant_pattern: $ => choice(
      prec.dynamic(-1, alias($._loose_binary_expression, $.binary_expression)),
      // High enough to outweigh the unary operators in `x is a * -b`.
      prec.dynamic(17, alias($._tight_binary_expression, $.binary_expression)),
      prec.dynamic(5, $.postfix_unary_expression),
      prec.dynamic(5, $.conditional_access_expression),
      // Far above `recursive_pattern`, whose subpatterns can add to its own precedence, but
      // below one that declares a variable of a generic type: `x is A(B<C> d)`.
      prec.dynamic(PREC.NAME_INVOCATION_PATTERN,
        alias($._name_invocation_pattern, $.invocation_expression)),
      prec.dynamic(5, alias($._complex_invocation_expression, $.invocation_expression)),
      prec.dynamic(2, choice(
        $.checked_expression,
        $.default_expression,
        $.interpolated_string_expression,
        $.parenthesized_expression,
        $.prefix_unary_expression,
        $.sizeof_expression,
        $.typeof_expression,
        $.member_access_expression,
        $.cast_expression,
        $._simple_name,
        $.literal,
      )),
    ),

    // The binary operators that bind tighter than `is`.
    _tight_binary_expression: $ => choice(
      ...[
        ['>>', PREC.SHIFT],
        ['>>>', PREC.SHIFT],
        ['<<', PREC.SHIFT],
        ['+', PREC.ADD],
        ['-', PREC.ADD],
        ['*', PREC.MULT],
        ['/', PREC.MULT],
        ['%', PREC.MULT],
      ].map(([operator, precedence]) =>
        prec.left(precedence, seq(
          field('left', $.expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $.expression),
        )),
      ),
    ),

    // Invocation with name - creates conflict with recursive_pattern's Name(positional_pattern_clause)
    _name_invocation_pattern: $ => seq(
      field('function', $._name),
      field('arguments', $.argument_list),
    ),

    // Invocation where function is not a simple name
    _complex_invocation_expression: $ => prec(PREC.INVOCATION, seq(
      field('function', choice(
        $.member_access_expression,
        $.element_access_expression,
        $.invocation_expression,
        $.parenthesized_expression,
        $.cast_expression,
      )),
      field('arguments', $.argument_list),
    )),

    discard: _ => '_',

    parenthesized_pattern: $ => seq('(', $.pattern, ')'),

    var_pattern: $ => seq('var', $._variable_designation),

    // Precedence above _variable_designation so `case int when x:` reduces
    // to a type pattern before `when` instead of using `when` as a name.
    type_pattern: $ => prec.dynamic(1, prec.right(2, field('type', $.type))),

    // The designation-less form outranks the one with a designation so that, on
    // `when`, the parser reduces here and lets `when_clause` take it instead of
    // reading `when` as the designation: `[var a] when Is(a) => ...`.
    list_pattern: $ => choice(
      prec.right(2, $._list_pattern_body),
      prec.right(1, seq($._list_pattern_body, $._variable_designation)),
    ),

    _list_pattern_body: $ => seq(
      '[',
      optional(seq(
        commaSep1(choice($.pattern, $.slice_pattern)),
        optional(','),
      )),
      ']',
    ),

    // C# 11 slice pattern: `..` optionally followed by a subpattern that
    // binds the captured slice. `[a, .. var rest, z]`, `[..]` (bare),
    // `[.. List<int> rest]` (declaration_pattern), etc.
    slice_pattern: $ => choice(
      prec(PREC.RANGE + 1, '..'),
      prec.right(seq('..', $.pattern)),
    ),

    recursive_pattern: $ => prec.left(choice(
      // name followed by positional pattern WITH variable designation
      prec.dynamic(1, seq(
        field('type', $._name),
        $.positional_pattern_clause,
        optional($.property_pattern_clause),
        $._variable_designation,
      )),
      // name followed by positional pattern WITHOUT variable designation. Below an
      // invocation, so `x is A(1)` stays a constant, but above `is_expression`, so
      // that `x is A()` does not call the result of `x is A`.
      prec.dynamic(4, seq(
        field('type', $._name),
        $.positional_pattern_clause,
        optional($.property_pattern_clause),
      )),
      // pattern clauses, with an optional type before them
      seq(
        optional(field('type', $.type)),
        $._recursive_pattern_clauses,
      ),
    )),

    _recursive_pattern_clauses: $ => prec.left(choice(
      prec.dynamic(1, seq(
        $.positional_pattern_clause,
        $._variable_designation,
      )),
      // Prefer the positional pattern in `x is (int, int)` without penalizing tuple types
      // in casts or generic type arguments.
      prec.dynamic(2, $.positional_pattern_clause),
      seq(
        optional(choice(
          $.positional_pattern_clause,
          alias($._single_positional_pattern_clause, $.positional_pattern_clause),
        )),
        $.property_pattern_clause,
        optional($._variable_designation),
      ),
    )),

    positional_pattern_clause: $ => prec(1, seq(
      '(',
      optional(commaSep($.subpattern)),
      ')',
    )),

    property_pattern_clause: $ => prec(1, seq(
      '{',
      commaSep($.subpattern),
      optional(','),
      '}',
    )),

    subpattern: $ => prec.right(seq(
      // Prefer a named subpattern over an invocation in `x is A(async: 1)`.
      optional(prec.dynamic(PREC.NAME_INVOCATION_PATTERN, seq(
        choice($.expression, $.identifier, alias($._keyword_argument_name, $.identifier)),
        ':',
      ))),
      choice($.pattern, alias($._conditional_constant_pattern, $.constant_pattern)),
    )),

    // In `x is (a ? 1 : 2, 3)`, the conditional is a constant pattern. Keep it here so
    // `x is A ? 1 : 2` still tests a type and `case a ? 1 : 2:` keeps its expression.
    _conditional_constant_pattern: $ => $.conditional_expression,

    // The operand ends at the first operator that does not bind tighter than a
    // comparison: `x is > 1 && y` is `(x is > 1) && y`.
    relational_pattern: $ => prec.left(PREC.REL, choice(
      seq('<', $.expression),
      seq('<=', $.expression),
      seq('>', $.expression),
      seq('>=', $.expression),
    )),

    // Binds tighter than `and` and `or`: `not A and B` is `(not A) and B`.
    negated_pattern: $ => prec.right(PREC.UNARY, seq('not', $.pattern)),

    and_pattern: $ => prec.left(PREC.AND, seq(
      field('left', $.pattern),
      field('operator', 'and'),
      field('right', $.pattern),
    )),

    or_pattern: $ => prec.left(PREC.OR, seq(
      field('left', $.pattern),
      field('operator', 'or'),
      field('right', $.pattern),
    )),

    declaration_pattern: $ => prec.dynamic(2, seq(
      field('type', $.type),
      $._variable_designation,
    )),

    // A name has no precedence here, because it may also be the name of a tuple element.
    _variable_designation: $ => choice(
      prec(1, $.discard),
      prec(1, $.parenthesized_variable_designation),
      field('name', $.identifier),
    ),

    parenthesized_variable_designation: $ => seq(
      '(',
      commaSep($._variable_designation),
      ')',
    ),

    expression: $ => choice(
      $.non_lvalue_expression,
      $.lvalue_expression,
    ),

    non_lvalue_expression: $ => choice(
      'base',
      $.binary_expression,
      $.interpolated_string_expression,
      $.conditional_expression,
      $.conditional_access_expression,
      $.literal,
      $._expression_statement_expression,
      $.is_expression,
      $.is_pattern_expression,
      $.as_expression,
      $.cast_expression,
      $.unsafe_expression,
      $.collection_expression,
      $.switch_expression,
      $.throw_expression,
      $.default_expression,
      $.lambda_expression,
      $.with_expression,
      $.sizeof_expression,
      $.typeof_expression,
      $.makeref_expression,
      $.ref_expression,
      // Address-of (see `_address_of_expression` below): aliased to
      // `prefix_unary_expression` to preserve the public AST shape.
      // Parallels `_pointer_indirection_expression` (the `*` operator),
      // which is similarly aliased back into `lvalue_expression`.
      alias($._address_of_expression, $.prefix_unary_expression),
      $.reftype_expression,
      $.stackalloc_expression,
      $.range_expression,
      $.array_creation_expression,
      $.anonymous_method_expression,
      $.anonymous_object_creation_expression,
      $.implicit_array_creation_expression,
      $.implicit_object_creation_expression,
      $.implicit_stackalloc_expression,
      $.initializer_expression,
      $.query_expression,
    ),

    lvalue_expression: $ => choice(
      // Let the lambda and anonymous method modifiers win before a parameter list.
      prec(-2, alias('async', $.identifier)),
      'this',
      $.member_access_expression,
      $.tuple_expression,
      $._simple_name,
      $.element_access_expression,
      // `unchecked(x) = v` and `__refvalue(r, int) = v`.
      $.checked_expression,
      $.refvalue_expression,
      // Yields to a collection expression: `a ? [1] : [2]`.
      prec.dynamic(-5, alias($.bracketed_argument_list, $.element_binding_expression)),
      alias($._pointer_indirection_expression, $.prefix_unary_expression),
      alias($._parenthesized_lvalue_expression, $.parenthesized_expression),
      // A method that returns by reference can be assigned to: `Unsafe.Add(ref x, i) = v`.
      $.invocation_expression,
      // C# 14 null-conditional assignment: `obj?.x = v`, `obj?[i] = v`.
      // https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14#null-conditional-assignment
      $.conditional_access_expression,
    ),

    // Covers error CS0201: Only assignment, call, increment, decrement, await, and new object expressions can be used as a statement
    _expression_statement_expression: $ => choice(
      $.assignment_expression,
      $.postfix_unary_expression,
      $.prefix_unary_expression,
      $.await_expression,
      $.object_creation_expression,
      $.parenthesized_expression,
    ),

    assignment_expression: $ => seq(
      field('left', $.lvalue_expression),
      field('operator',
        choice(
          '=',
          '+=',
          '-=',
          '*=',
          '/=',
          '%=',
          '&=',
          '^=',
          '|=',
          '<<=',
          '>>=',
          '>>>=',
          '??=',
        ),
      ),
      field('right', $.expression),
    ),

    binary_expression: $ => choice(
      $._tight_binary_expression,
      $._loose_binary_expression,
    ),

    // The binary operators that do not bind tighter than `is`.
    _loose_binary_expression: $ => choice(
      ...[
        ['&&', PREC.LOGICAL_AND],
        ['||', PREC.LOGICAL_OR],
        ['&', PREC.AND],
        ['^', PREC.XOR],
        ['|', PREC.OR],
        [choice('<', alias($._less_than, '<')), PREC.REL],
        ['<=', PREC.REL],
        ['==', PREC.EQUAL],
        ['!=', PREC.EQUAL],
        ['>=', PREC.REL],
        ['>', PREC.REL],
      ].map(([operator, precedence]) =>
        prec.left(precedence, seq(
          field('left', $.expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $.expression),
        )),
      ),
      prec.right(PREC.COALESCING, seq(
        field('left', $.expression),
        field('operator', '??'),
        field('right', $.expression),
      )),
    ),

    postfix_unary_expression: $ => prec(PREC.POSTFIX, seq(
      // An lvalue operand continues the access after `*`: `*p++` is `*(p++)`.
      choice($.expression, $.lvalue_expression),
      choice('++', '--', '!'),
    )),

    _prefix_operator: _ => choice(
      // `&` and `*` are intentionally NOT in this choice list:
      //   * `&` → `_address_of_expression` (operand restricted to lvalue
      //           — see comment on that rule for the #413 rationale)
      //   * `*` → `_pointer_indirection_expression` (same shape,
      //           restricted to lvalue, surfaced in `lvalue_expression`)
      // Both are aliased back to `prefix_unary_expression` so the
      // public AST is unaffected.
      //
      // `+`, `-` and `^` are also binary operators. As in Roslyn, they are binary
      // after a name in parentheses: `(a) - 1` subtracts. A type that cannot be an
      // expression is still a cast: `(int) - 1`.
      prec.dynamic(-6, choice('+', '-', '^')), '!', '~',
    ),

    prefix_unary_expression: $ => prec(PREC.UNARY, seq(
      // Keep step operators explicit so an incomplete operand after a pointer
      // cast can recover without consuming the following statement.
      choice('++', '--', $._prefix_operator),
      // In `for (...; ++i {}`, finish the operand before the block so recovery
      // can insert `)` instead of taking `{}` as an initializer expression.
      choice(
        $.expression,
        alias($._line_continue, $.identifier),
      ),
    )),

    // The negative dynamic precedence keeps `(a) * b` a multiplication rather than
    // a cast of a dereference.
    _pointer_indirection_expression: $ => prec.dynamic(-6, prec.right(PREC.UNARY, seq(
      '*',
      choice(
        $.lvalue_expression,
        // `*(p + 1)`, `*(T*)p` and `*p++`. The operand is not an lvalue, so the
        // #413 restriction above shut them out.
        $.parenthesized_expression,
        $.postfix_unary_expression,
        alias($._pointer_step_expression, $.prefix_unary_expression),
        alias($._pointer_cast_expression, $.cast_expression),
        alias($._address_of_expression, $.prefix_unary_expression),
      ),
    ))),

    // `*++p`. The operand is an lvalue, so that `*++p = x` assigns to the dereference.
    _pointer_step_expression: $ => prec.right(PREC.UNARY, seq(
      choice('++', '--'),
      $.lvalue_expression,
    )),

    // Share the cast prefix across operands. Keeping ')' in the outer rule lets
    // recovery retain the operand when a nested cast is missing its opening '('.
    _pointer_cast_prefix: $ => prec(PREC.CAST, seq(
      '(',
      field('type', $.pointer_type),
    )),

    _pointer_cast_expression: $ => prec(PREC.CAST, seq(
      $._pointer_cast_prefix,
      ')',
      // Not a full `expression`: `*(T*)p = 1` must stay an assignment to the
      // dereference, not a cast of `p = 1`.
      field('value', choice(
        $.lvalue_expression,
        $.parenthesized_expression,
        $._pointer_cast_postfix_operand,
        alias($._pointer_cast_expression, $.cast_expression),
        alias($._pointer_step_expression, $.prefix_unary_expression),
        alias($._address_of_expression, $.prefix_unary_expression),
      )),
    )),

    // `*(T*)p++` is `*((T*)(p++))`. An access after it extends the operand instead, so that
    // `*(T*)p++->q` is `*((T*)(p++->q))`.
    _pointer_cast_postfix_operand: $ => prec.dynamic(-1, $.postfix_unary_expression),

    // Address-of is split out from `prefix_unary_expression` so that
    // `&` can't act as a fallback when the lexer would otherwise
    // emit `&&`. Its operand is restricted to an lvalue (same shape
    // as the spec's `address-of-expression`). This is the fix for
    // tree-sitter#413: `(a) && (b > 0)` was misparsed as
    // `cast(a, &(&(b > 0)))` because the cast state accepted `&` as
    // a unary start and the lexer split `&&` into two `&` tokens.
    // With this split, `&` is only valid before an lvalue, which
    // `(b > 0)` is not — so the cast interpretation can no longer
    // consume the trailing parenthesized expression and `&&` must
    // be emitted as a single token for the binary path to succeed.
    //
    // Member access, element access and invocation bind tighter than `&`:
    // `&a[0]` is `&(a[0])`, not `(&a)[0]`. After `& a`, ending the operand and
    // continuing the access both need a reduction, and the `&` reduction
    // would win on precedence. So those accesses also take an lvalue operand
    // directly, which makes `.`, `[` and `(` a shift that outranks `&`.
    //
    // The negative dynamic precedence keeps `(a) & b` a binary expression.
    _address_of_expression: $ => prec.dynamic(-6, prec.right(PREC.UNARY, seq(
      '&',
      // `&a++` is not valid C#, but the compiler parses it as `&(a++)`.
      choice($.lvalue_expression, $.postfix_unary_expression),
    ))),

    query_expression: $ => seq($.from_clause, $._query_body),

    from_clause: $ => seq(
      'from',
      optional(field('type', $.type)),
      // `_` is a token of its own in patterns; here it is an ordinary name.
      field('name', choice($.identifier, alias($.discard, $.identifier))),
      'in',
      $.expression,
    ),

    _query_body: $ => prec.right(sep1(
      seq(
        repeat($._query_clause),
        $._select_or_group_clause,
      ),
      seq('into', field('name', $.identifier)),
    )),

    _query_clause: $ => choice(
      $.from_clause,
      $.join_clause,
      $.let_clause,
      $.order_by_clause,
      $.where_clause,
    ),

    join_clause: $ => seq(
      'join',
      $._join_header,
      $._join_body,
      optional($.join_into_clause),
    ),

    _join_header: $ => seq(optional(field('type', $.type)), field('name', $.identifier), 'in', $.expression),

    _join_body: $ => seq('on', $.expression, 'equals', $.expression),

    join_into_clause: $ => seq('into', field('name', $.identifier)),

    let_clause: $ => seq(
      'let',
      field('name', $.identifier),
      '=',
      $.expression,
    ),

    order_by_clause: $ => seq(
      'orderby',
      commaSep1($._ordering),
    ),

    _ordering: $ => seq(
      $.expression,
      optional(choice('ascending', 'descending')),
    ),

    where_clause: $ => seq('where', $.expression),

    _select_or_group_clause: $ => choice(
      $.group_clause,
      $.select_clause,
    ),

    group_clause: $ => seq($._group_element, 'by', $.expression),

    _group_element: $ => seq('group', $.expression),

    select_clause: $ => seq('select', choice(
      $.expression,
      // Keep the reductions after `select new T()` separate from those of the
      // enclosing assignment. If recovery merges the two stacks at EOF, it
      // loses the assignment instead of inserting a missing semicolon.
      // Normal reductions win on a real `into` continuation.
      prec(-1, seq(
        choice(
          $.non_lvalue_expression,
          $.initializer_expression,
          $.object_creation_expression,
          $.anonymous_object_creation_expression,
        ),
        'into',
        $._never,
      )),
    )),

    conditional_expression: $ => prec.right(PREC.CONDITIONAL, seq(
      field('condition', $.expression),
      '?',
      field('consequence', $._conditional_consequence),
      ':',
      field('alternative', $.expression),
    )),

    _conditional_consequence: $ => $.expression,

    conditional_access_expression: $ => conditionalAccessRule(
      $,
      $.expression,
      PREC.DOT,
      PREC.CONDITIONAL,
    ),

    // Everything after the `?` is skipped when the condition is null, so the
    // whole chain belongs to the conditional access: `a?.b.c()` applies `.c()`
    // to the binding `.b`, not to the result of `a?.b`.
    // A further `?` nests to the right, so a conditional access is only ever the
    // last part of a chain: `a?[0]?[1].c()` is `a?([0]?([1].c()))`.
    _conditional_binding: $ => choice(
      $._conditional_binding_chain,
      alias($._conditional_binding_conditional_access, $.conditional_access_expression),
    ),

    _conditional_binding_chain: $ => choice(
      $.member_binding_expression,
      prec(PREC.DOT, alias($.bracketed_argument_list, $.element_binding_expression)),
      alias($._conditional_binding_member_access, $.member_access_expression),
      alias($._conditional_binding_invocation, $.invocation_expression),
      alias($._conditional_binding_element_access, $.element_access_expression),
    ),

    // A `!` is only part of the chain when the chain continues after it:
    // `a?.b!.c` keeps it inside, while `a?.b!` applies it to the whole access.
    _conditional_binding_operand: $ => choice(
      $._conditional_binding_chain,
      alias($._conditional_binding_null_forgiving, $.postfix_unary_expression),
    ),

    _conditional_binding_member_access: $ => prec(PREC.CONDITIONAL_BINDING, seq(
      field('expression', $._conditional_binding_operand),
      '.',
      field('name', $._simple_name),
    )),

    _conditional_binding_invocation: $ => prec(PREC.CONDITIONAL_BINDING, seq(
      field('function', $._conditional_binding_operand),
      field('arguments', $.argument_list),
    )),

    _conditional_binding_element_access: $ => prec(PREC.CONDITIONAL_BINDING, seq(
      field('expression', $._conditional_binding_operand),
      field('subscript', $.bracketed_argument_list),
    )),

    _conditional_binding_null_forgiving: $ => prec.dynamic(1, prec(PREC.DOT, seq(
      $._conditional_binding_operand,
      '!',
    ))),

    // `a?[0]?[1]` could also end the access after `[0]` and use it as the
    // condition of the next one. Continuing the chain wins.
    _conditional_binding_conditional_access: $ => prec.dynamic(1, conditionalAccessRule(
      $,
      $._conditional_binding_operand,
      PREC.CONDITIONAL_BINDING,
      PREC.DOT,
    )),

    // After `as` or `is`, the marker after a name tells the scanner to leave
    // type arguments to the grammar even before another operator.
    as_expression: $ => prec(PREC.REL, seq(
      field('left', $.expression),
      field('operator', 'as'),
      choice(
        field('right', $.type),
        seq(field('right', $._name), $._never),
      ),
    )),

    // Outranks a constant pattern so that `x is A`, `x is A.B` and `x is A<T>` are
    // type tests. As in Roslyn, a name that is really a constant parses this way too.
    is_expression: $ => prec(PREC.REL, prec.dynamic(3, seq(
      field('left', $.expression),
      field('operator', 'is'),
      choice(
        field('right', $.type),
        seq(field('right', $._name), $._never),
      ),
    ))),

    // A `.` after the pattern always belongs to a name inside it: `x is A.B or C.D || y`
    // must not read `.D` from the result of `x is A.B or C`. The second alternative takes
    // that `.` and can never complete, so only the reading with the longer name is left.
    is_pattern_expression: $ => choice(
      prec(PREC.REL, seq(
        field('expression', $.expression),
        'is',
        field('pattern', $.pattern),
      )),
      prec(PREC.REL, seq(
        field('expression', $.expression),
        'is',
        prec(PREC.DOT + 1, seq(field('pattern', $.pattern), '.')),
        $._never,
      )),
    ),

    cast_expression: $ => prec(PREC.CAST, prec.dynamic(1, seq( // higher than invocation, lower than binary
      '(',
      choice(
        field('type', $.type),
        // As in Roslyn, `(A<B>)[0]` casts a collection expression although `(a)[0]` is an
        // element access. `(A<B>) - 1` is still a subtraction.
        field('type', $._generic_cast_type),
      ),
      ')',
      field('value', $.expression),
    ))),

    _generic_cast_type: $ => prec.dynamic(4, choice(
      $.generic_name,
      alias($._qualified_generic_name, $.qualified_name),
    )),

    _qualified_generic_name: $ => prec(PREC.DOT, seq(
      field('qualifier', $._name),
      '.',
      field('name', $.generic_name),
    )),

    checked_expression: $ => seq(
      choice('checked', 'unchecked'),
      // Not `_parenthesized_operand`, which would add parser states here.
      '(',
      $.expression,
      ')',
    ),

    invocation_expression: $ => prec(PREC.INVOCATION, seq(
      // An lvalue operand continues the access after `&`: see `_address_of_expression`.
      field('function', choice($.expression, $.lvalue_expression)),
      field('arguments', $.argument_list),
    )),

    switch_expression: $ => prec(PREC.SWITCH, seq(
      $.expression,
      'switch',
      $._switch_expression_body,
    )),
    _switch_expression_body: $ => seq(
      '{',
      commaSep($.switch_expression_arm),
      optional(','),
      '}',
    ),


    switch_expression_arm: $ => seq(
      $.pattern,
      optional($.when_clause),
      $._switch_expression_arm_tail,
    ),

    _switch_expression_arm_tail: $ => seq(
      '=>',
      $.expression,
    ),

    when_clause: $ => seq('when', $.expression),

    await_expression: $ => prec.right(PREC.UNARY, seq(
      'await',
      $.expression,
    )),

    throw_expression: $ => seq('throw', $.expression),

    element_access_expression: $ => prec(PREC.POSTFIX, seq(
      // An lvalue operand continues the access after `&`: see `_address_of_expression`.
      field('expression', choice($.expression, $.lvalue_expression)),
      field('subscript', $.bracketed_argument_list),
    )),

    interpolated_string_expression: $ => choice(
      seq(
        alias($.interpolation_regular_start, $.interpolation_start),
        alias($._interpolation_quote, '"'),
        repeat($._interpolated_string_content),
        alias($._interpolation_quote, '"'),
      ),
      seq(
        alias($.interpolation_verbatim_start, $.interpolation_start),
        alias($._interpolation_quote, '"'),
        repeat($._interpolated_unescaped_string_content),
        alias($._interpolation_quote, '"'),
      ),
      seq(
        alias($.interpolation_raw_start, $.interpolation_start),
        alias($._interpolation_quote, $.interpolation_quote),
        repeat($._interpolated_unescaped_string_content),
        alias($._interpolation_quote, $.interpolation_quote),
      ),
    ),

    _interpolated_string_content: $ => choice(
      alias($.interpolation_string_content, $.string_content),
      $.escape_sequence,
      $.interpolation,
    ),

    _interpolated_unescaped_string_content: $ => choice(
      alias($.interpolation_string_content, $.string_content),
      $.interpolation,
    ),

    interpolation: $ => seq(
      $.interpolation_brace,
      $.expression,
      optional($.interpolation_alignment_clause),
      optional($.interpolation_format_clause),
      $.interpolation_brace,
    ),

    interpolation_alignment_clause: $ => seq(',', $.expression),

    // The scanner handles well-formed format text. Keep the fallback greedy
    // so recovery consumes the full format after a malformed line break.
    interpolation_format_clause: $ => seq(
      ':',
      optional(choice($._line_text, /[^}"]+/)),
    ),

    member_access_expression: $ => prec(PREC.DOT, seq(
      // An lvalue operand continues the access after `&`: see `_address_of_expression`.
      field('expression', choice($.expression, $.lvalue_expression, $.predefined_type, $._name)),
      choice('.', '->'),
      field('name', $._simple_name),
    )),

    member_binding_expression: $ => seq(
      '.',
      field('name', $._simple_name),
    ),

    object_creation_expression: $ => prec.right(seq(
      'new',
      field('type', $.type),
      field('arguments', optional($.argument_list)),
      field('initializer', optional($.initializer_expression)),
    )),

    // inline
    _object_creation_type: $ => choice(
      $._name,
      $.nullable_type,
      $.predefined_type,
    ),

    parenthesized_expression: $ => seq(
      '(',
      $.non_lvalue_expression,
      ')',
    ),

    _parenthesized_lvalue_expression: $ => seq(
      '(',
      choice(
        $.lvalue_expression,
        // A ref conditional is a variable, so it can be assigned to:
        // `(b ? ref x : ref y) = 1`.
        alias($._ref_conditional_expression, $.conditional_expression),
      ),
      ')',
    ),

    _ref_conditional_expression: $ => prec.right(PREC.CONDITIONAL, seq(
      field('condition', $.expression),
      '?',
      field('consequence', $.ref_expression),
      ':',
      field('alternative', $.ref_expression),
    )),

    lambda_expression: $ => prec(-1, seq(
      $._lambda_expression_init,
      '=>',
      field('body', choice($.block, $.expression)),
    )),

    _lambda_expression_init: $ => prec(-1, seq(
      repeat($.attribute_list),
      repeat(prec(-1, alias(choice('static', 'async'), $.modifier))),
      optional(field('type', $.type)),
      field('parameters', $._lambda_parameters),
    ),
    ),

    _lambda_parameters: $ => prec(-1, choice(
      $.parameter_list,
      alias($.identifier, $.implicit_parameter),
      // C# 14: `(ref x) => x`, `(out y) => ...`, `(text, out result) => ...`
      // The opening '(' is recognized via the external _lambda_paren_open
      // token, which the scanner only emits when it can confirm a closing
      // ')=>' follows a parameter list containing at least one modifier.
      $._implicit_parameter_list_with_modifiers,
    )),

    // C# 14 simple-lambda parameter list with modifiers. Each element is
    // either a bare identifier or one or more modifiers (scoped/ref/out/in/
    // readonly) followed by an identifier. Either can have attributes, as in
    // `(text, [A] out result) => ...`. The opening token is the
    // external _lambda_paren_open; the closing ')' is the regular literal.
    _implicit_parameter_list_with_modifiers: $ => seq(
      $._lambda_paren_open,
      commaSep1(seq(
        repeat($.attribute_list),
        repeat(alias(
          choice('scoped', 'ref', 'out', 'in', 'readonly'),
          $.modifier,
        )),
        alias($.identifier, $.implicit_parameter),
      )),
      ')',
    ),

    array_creation_expression: $ => prec.dynamic(PREC.UNARY, seq(
      'new',
      field('type', $.array_type),
      optional($.initializer_expression),
    )),

    anonymous_method_expression: $ => seq(
      repeat(prec(-1, alias(choice('static', 'async'), $.modifier))),
      'delegate',
      optional(field('parameters', $.parameter_list)),
      $.block,
    ),

    anonymous_object_creation_expression: $ => seq(
      'new',
      '{',
      commaSep($._anonymous_object_member_declarator),
      optional(','),
      '}',
    ),

    _anonymous_object_member_declarator: $ => choice(
      seq($.identifier, '=', $.expression),
      $.expression,
    ),

    implicit_array_creation_expression: $ => seq(
      'new',
      '[',
      repeat(','),
      ']',
      $.initializer_expression,
    ),

    implicit_object_creation_expression: $ => prec.right(seq(
      'new',
      $.argument_list,
      optional($.initializer_expression),
    )),

    implicit_stackalloc_expression: $ => seq(
      'stackalloc',
      '[',
      ']',
      $.initializer_expression,
    ),

    // The negative dynamic precedence keeps `(a)[0]` an element access rather than a cast
    // (see `cast_expression`).
    collection_expression: $ => prec.dynamic(-4, seq(
      '[',
      optional(choice(
        // C# 15 collection expression arguments: `with(...)` is only valid
        // as the first element.
        // https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/proposals/csharp-15.0/collection-expression-arguments
        seq($.with_element, optional(seq(',', optional($._collection_items)))),
        $._collection_items,
      )),
      ']',
    )),

    with_element: $ => prec.dynamic(2, seq('with', field('arguments', $.argument_list))),

    _collection_items: $ => choice(
      seq(
        repeat1(seq($.collection_element, ',')),
        optional($.collection_element),
      ),
      $.collection_element,
    ),

    collection_element: $ => choice(
      $.expression_element,
      $.spread_element,
    ),

    expression_element: $ => prec(1, $.expression),

    spread_element: $ => prec.dynamic(1, prec(PREC.RANGE, seq('..', $.expression))),

    initializer_expression: $ => seq(
      '{',
      optional($._initializer_items),
      '}',
    ),

    _initializer_items: $ => choice(
      seq(
        repeat1(seq($.expression, ',')),
        optional($.expression),
      ),
      $.expression,
    ),

    declaration_expression: $ => prec.dynamic(1, seq(
      field('type', $.type),
      field('name', $.identifier),
    )),

    // Roslyn reads `var (a, b)` as a declaration expression whose designation
    // lists the new variables.
    // `var (a, b) = t` declares new variables. It is only read this way as a
    // whole statement, a `for` initializer or a `foreach` target, so in any
    // other expression `var(a, b)` stays a call to a method named `var`.
    _var_deconstruction_assignment: $ => prec.dynamic(3, seq(
      field('left', alias($._var_deconstruction, $.declaration_expression)),
      field('operator', '='),
      field('right', $.expression),
    )),

    _var_deconstruction: $ => seq(
      field('type', $.implicit_type),
      $.parenthesized_variable_designation,
    ),

    default_expression: $ => prec.right(seq(
      'default',
      optional(seq(
        '(',
        field('type', $.type),
        ')',
      )),
    )),

    with_expression: $ => prec.left(PREC.WITH, seq(
      $.expression,
      'with',
      $._with_body,
    )),
    _with_body: $ => seq(
      '{',
      commaSep($.with_initializer),
      optional(','),
      '}',
    ),

    with_initializer: $ => seq($.identifier, $._variable_initializer),

    sizeof_expression: $ => seq(
      'sizeof',
      '(',
      field('type', $.type),
      ')',
    ),

    typeof_expression: $ => seq(
      'typeof',
      '(',
      field('type', $.type),
      ')',
    ),

    makeref_expression: $ => seq(
      '__makeref',
      $._parenthesized_operand,
    ),

    ref_expression: $ => seq('ref', $.expression),

    reftype_expression: $ => seq(
      '__reftype',
      $._parenthesized_operand,
    ),

    refvalue_expression: $ => seq(
      '__refvalue',
      '(',
      field('value', $.expression),
      ',',
      field('type', $.type),
      ')',
    ),

    stackalloc_expression: $ => prec.left(seq(
      'stackalloc',
      field('type', $.array_type),
      optional($.initializer_expression),
    )),

    range_expression: $ => choice(
      prec.right(PREC.RANGE, seq($.expression, $._range_tail)),
      // Keeps `(a) .. b` a range from `a` rather than a cast of `.. b`.
      prec.dynamic(-6, prec.right(PREC.RANGE, $._range_tail)),
    ),

    _range_tail: $ => prec.right(PREC.RANGE, seq(
      '..',
      optional($.expression),
    )),

    tuple_expression: $ => seq(
      '(',
      commaSep2(alias($._tuple_argument, $.argument)),
      ')',
    ),

    literal: $ => choice(
      $.null_literal,
      $.character_literal,
      $.integer_literal,
      $.real_literal,
      $.boolean_literal,
      $.string_literal,
      $.verbatim_string_literal,
      $.raw_string_literal,
    ),

    null_literal: _ => 'null',

    character_literal: $ => seq(
      '\'',
      choice($.character_literal_content, $.escape_sequence),
      '\'',
    ),

    character_literal_content: $ => token.immediate(/[^'\\]/),

    integer_literal: _ => token(seq(
      choice(
        decimalDigitSequence, // Decimal
        (/0[xX][0-9a-fA-F_]*[0-9a-fA-F]+/), // Hex
        (/0[bB][01_]*[01]+/), // Binary
      ),
      optional(/([uU][lL]?|[lL][uU]?)/),
    )),

    real_literal: _ => {
      const suffix = /[fFdDmM]/;
      const exponent = /[eE][+-]?[0-9][0-9_]*/;
      return token(choice(
        seq(
          decimalDigitSequence,
          '.',
          decimalDigitSequence,
          optional(exponent),
          optional(suffix),
        ),
        seq(
          '.',
          decimalDigitSequence,
          optional(exponent),
          optional(suffix),
        ),
        seq(
          decimalDigitSequence,
          exponent,
          optional(suffix),
        ),
        seq(
          decimalDigitSequence,
          suffix,
        ),
      ));
    },

    string_literal: $ => seq(
      '"',
      repeat(choice(
        $.string_literal_content,
        $.escape_sequence,
        // The scanner uses this marker to leave `/*` inside the string alone.
        $._never,
      )),
      '"',
      optional($.string_literal_encoding),
    ),

    string_literal_content: _ => token.immediate(prec(1, /[^"\\\n]+/)),

    escape_sequence: _ => token(choice(
      /\\x[0-9a-fA-F]{1,4}/,
      /\\u[0-9a-fA-F]{4}/,
      /\\U[0-9a-fA-F]{8}/,
      /\\[abefnrtv'\"\\\?0]/,
    )),

    string_literal_encoding: _ => token.immediate(stringEncoding),

    // Split like `string_literal`, so a query can take the text between the quotes. A `""`
    // (an escaped quote) is an `escape_sequence`.
    verbatim_string_literal: $ => seq(
      '@"',
      repeat(choice(
        alias(token.immediate(prec(1, /[^"]+/)), $.string_literal_content),
        alias(token.immediate('""'), $.escape_sequence),
        // Never returned: tells the scanner it is inside a string, as in `string_literal`.
        $._never,
      )),
      token.immediate('"'),
      optional($.string_literal_encoding),
    ),

    raw_string_literal: $ => seq(
      $.raw_string_start,
      $.raw_string_content,
      $.raw_string_end,
      optional(stringEncoding),
    ),

    boolean_literal: _ => choice('true', 'false'),

    _identifier_token: _ => token(seq(optional('@'), /(\p{XID_Start}|_|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})(\p{XID_Continue}|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})*/)),
    identifier: $ => choice(
      $._identifier_token,
      $._reserved_identifier,
    ),

    _reserved_identifier: _ => choice(
      'alias',
      'allows',
      'ascending',
      'by',
      'closed',
      'descending',
      'equals',
      // attribute_target_specifier keywords — contextual only when followed
      // by `:` in `[target: Attr]` position. Anywhere else they're
      // identifiers. Without listing them here the LR table preferred the
      // literal-keyword interpretation, breaking `[type]`, `[field]`, etc.
      // as collection_expression elements. Excludes `'event'` and `'return'`
      // from the attribute_target_specifier choice — those are real C#
      // keywords and must not be accepted as identifiers anywhere else.
      'field',
      'file',
      'from',
      'global',
      'group',
      'into',
      'join',
      'let',
      'method',
      'notnull',
      'on',
      'orderby',
      'param',
      // Contextual keywords that are ordinary names outside their construct:
      // `var with = ...` (with-expressions), `var partial = ...` (partial types),
      // `required = 0;` (required members) and `record r = new record();`
      // (records). Where both readings parse, as in `public partial C(int x);`,
      // the modifier or declaration reading wins.
      prec.dynamic(-1, 'partial'),
      'property',
      prec.dynamic(-1, 'record'),
      prec.dynamic(-1, 'required'),
      'safe',
      'scoped',
      'select',
      'type',
      'typevar',
      'union',
      'unmanaged',
      'var',
      'when',
      'where',
      'with',
      'yield',
    ),

    // Preprocessor
    //
    // Every directive line is an extra. tree-sitter gives each extra symbol an entry
    // in every parse state, so all directive rules sit under this one extra, which
    // starts with a shared `#`. It is visible because tree-sitter marks only the extra
    // itself as extra, not its children: under a hidden one, `is_extra` is false for
    // every directive node in the tree (#543). The low precedence of `#` lets character
    // and string content such as `'#'` win. The external scanner ends each directive
    // line (`_line_end`) and emits everything from an `#elif` or `#else` up to
    // the matching `#endif` as one `preproc_else` token, so only the first branch of a
    // conditional is parsed as code.

    preproc_directive: $ => choice(
      seq(alias(token(prec(-1, '#')), '#'), choice(
        $.preproc_region,
        $.preproc_endregion,
        $.preproc_line,
        $.preproc_pragma,
        $.preproc_nullable,
        $.preproc_error,
        $.preproc_warning,
        $.preproc_define,
        $.preproc_undef,
        $.ignored_directive,
        $.preproc_if,
        $.preproc_endif,
        $.preproc_invalid,
      )),
      // Text that hides a branch-ending directive line: see `_skipped_text_hazard`.
      // Under this extra rather than an extra of its own, which would add an entry to
      // every parse state; it can never complete, so it is always an ERROR.
      seq($._skipped_text_hazard, $._never),
    ),

    // The `#if` line. The code after it is parsed as ordinary code.
    // Text after the condition or after `endif` (the compiler's CS1025) is kept as
    // `unexpected` rather than an ERROR: see `preproc_invalid`. It is mostly the next
    // line, joined on when a line break is deleted.
    preproc_if: $ => seq(
      'if',
      field('condition', $._preproc_expression),
      optional(field('unexpected', alias($._line_text, $.preproc_arg))),
      choice($._line_end, $._never),
    ),

    preproc_endif: $ => seq(
      'endif',
      optional(field('unexpected', alias($._line_text, $.preproc_arg))),
      choice($._line_end, seq($._destructor_endif, $._never)),
    ),

    // A directive line without a directive name, such as `#` or `#endrgion` while
    // it is being typed (the compiler's CS1024). As an ERROR it would stop part way
    // through the directive extra, and an incremental reparse can then recover from
    // it differently than a fresh parse (#495). So the scanner takes the rest of
    // the line, and the extra always completes.
    preproc_invalid: $ => choice(
      seq(optional(field('content', alias($._line_text, $.preproc_arg))), $._line_end),
      // Both markers: the line has no directive name.
      $._never,
      seq($._destructor_endif, $._never),
    ),

    // An operand or `)` missing at the end of the line is `_line_continue`, so an
    // unfinished condition such as `#if A &&` ends with its line instead of taking
    // the next line's code: see `preproc_invalid`.
    _preproc_expression: $ => choice(
      $._line_continue,
      $.identifier,
      $.boolean_literal,
      $.integer_literal,
      $.character_literal,
      alias($.preproc_unary_expression, $.unary_expression),
      alias($.preproc_binary_expression, $.binary_expression),
      alias($.preproc_parenthesized_expression, $.parenthesized_expression),
    ),

    preproc_parenthesized_expression: $ => seq(
      '(',
      $._preproc_expression,
      choice(')', $._line_continue),
    ),

    preproc_unary_expression: $ => prec.left(PREC.UNARY, seq(
      field('operator', '!'),
      field('argument', $._preproc_expression),
    )),

    preproc_binary_expression: $ => {
      const table = [
        ['||', PREC.LOGICAL_OR],
        ['&&', PREC.LOGICAL_AND],
        ['==', PREC.EQUAL],
        ['!=', PREC.EQUAL],
      ];

      return choice(...table.map(([operator, precedence]) => {
        return prec.left(precedence, seq(
          field('left', $._preproc_expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $._preproc_expression),
        ));
      }));
    },

    preproc_region: $ => seq(
      'region',
      optional(field('content', $.preproc_arg)),
      $._line_end,
    ),

    preproc_endregion: $ => seq(
      'endregion',
      optional(field('content', $.preproc_arg)),
      $._line_end,
    ),

    // A string in `#line` or `#pragma checksum` has no escape sequences: `"C:\dir\"` is complete.
    _preproc_file_name: $ => seq(
      '"',
      // `_never` tells the scanner it is inside a string: see `string_literal`.
      optional(choice(alias(token.immediate(prec(1, /[^"\r\n]+/)), $.string_literal_content), $._never)),
      token.immediate('"'),
    ),

    preproc_line: $ => seq(
      'line',
      choice(
        'default',
        'hidden',
        seq($.integer_literal, optional(alias($._preproc_file_name, $.string_literal))),
        seq(
          '(', $.integer_literal, ',', $.integer_literal, ')',
          '-',
          '(', $.integer_literal, ',', $.integer_literal, ')',
          optional($.integer_literal),
          alias($._preproc_file_name, $.string_literal),
        ),
      ),
      $._line_end,
    ),

    // The compiler warns about, and skips, a pragma it does not know (CS1633),
    // a `warning` without `disable` or `restore` (CS1634) and trailing text
    // (CS1696). That text is kept as `preproc_arg`.
    preproc_pragma: $ => seq(
      'pragma',
      optional(choice(
        seq('warning', optional(choice(
          seq(
            choice('disable', 'restore'),
            commaSep(
              choice(
                $.identifier,
                $.integer_literal,
              )),
            optional(alias($._line_text, $.preproc_arg)),
          ),
          alias($._line_text, $.preproc_arg),
          // Markers for the text in place of an action.
          seq($.preproc_arg, $._never),
          $._never,
        ))),
        seq(
          'checksum',
          alias($._preproc_file_name, $.string_literal),
          alias($._preproc_file_name, $.string_literal),
          alias($._preproc_file_name, $.string_literal),
          optional(alias($._line_text, $.preproc_arg)),
        ),
        alias($._line_text, $.preproc_arg),
        // Marker for the text in place of a kind.
        seq($.preproc_arg, $._never),
      )),
      $._line_end,
    ),

    preproc_nullable: $ => seq(
      'nullable',
      choice('enable', 'disable', 'restore'),
      optional(choice('annotations', 'warnings')),
      $._line_end,
    ),

    preproc_error: $ => seq(
      'error',
      optional($.preproc_arg),
      $._line_end,
    ),

    preproc_warning: $ => seq(
      'warning',
      optional($.preproc_arg),
      $._line_end,
    ),

    preproc_define: $ => seq(
      'define',
      $.preproc_arg,
      $._line_end,
    ),

    preproc_undef: $ => seq(
      'undef',
      $.preproc_arg,
      $._line_end,
    ),

    shebang_directive: _ => token(seq('#!', /.*/)),

    // C# 14 / .NET 10 file-based apps directives. The compiler ignores them;
    // the .NET SDK reads them. Structure follows the SDK spec:
    // https://github.com/dotnet/sdk/blob/main/documentation/general/dotnet-run-file.md
    //
    //   #:package Name@Version     #:sdk Name@Version     #:property Name=Value
    //   #:project path             #:ref path             #:include glob    ...
    //
    // `package`, `sdk` and `property` split into name, separator and value.
    // Any other kind (including unknown ones) takes the rest of the line as
    // its value. Kinds are immediate tokens only valid right after `#:`, so
    // they never reserve these words elsewhere.
    ignored_directive: $ => seq(
      ':',
      optional(choice(
        seq(
          field('kind', choice(
            alias(token.immediate(choice('package', 'sdk')), $.directive_kind),
            alias(token.immediate('property'), $.directive_kind),
          )),
          optional(seq(
            field('name', $.directive_name),
            optional(field('separator', $.directive_separator)),
            optional(field('value', $.directive_value)),
          )),
        ),
        seq(
          field('kind', alias(token.immediate(/[A-Za-z_][A-Za-z0-9_-]*/), $.directive_kind)),
          optional(field('value', $.directive_value)),
        ),
        // Not a well-formed directive (e.g. `#: package X`): still ignored by
        // the compiler, so keep the rest of the line as an unstructured value.
        field('value', alias(token.immediate(/[ \t]+[^\s\u0085\u2028\u2029]([^\r\n\u0085\u2028\u2029]*[^\s\u0085\u2028\u2029])?/), $.directive_value)),
      )),
      // Like every directive line, it ends at any C# line break, not only `\n`.
      $._line_end,
    ),

    directive_name: _ => token(choice(
      /[^\s@="\u0085\u2028\u2029]+/,
      /"([^"\\\n\u0085\u2028\u2029]|\\.)*"/,
    )),

    // `@` for package/sdk versions, `=` for property values. A dedicated
    // token (rather than reusing the C# `@`/`=` literals) keeps these
    // directives from perturbing GLR tie-breaks elsewhere in the grammar.
    directive_separator: _ => token(/[@=]/),

    directive_value: _ => token(/[^\s@=\u0085\u2028\u2029]([^\r\n\u0085\u2028\u2029]*[^\s\u0085\u2028\u2029])?/),

    // Consecutive `///` lines as one node. Only the `///` markers are child nodes, so an
    // injection of the node (without `injection.include-children`) sees just the XML between them.
    documentation_comment: $ => seq(
      '///',
      optional($._line_text),
      repeat(seq(
        $._line_continue,
        '///',
        optional($._line_text),
      )),
      $._line_end,
    ),

    // `///` followed by anything but another `/` starts a `documentation_comment` instead.
    comment: _ => token(choice(
      seq('//', optional(seq(/[^/\n\r\u0085\u2028\u2029]/, /[^\n\r\u0085\u2028\u2029]*/))),
      seq('////', /[^\n\r\u0085\u2028\u2029]*/),
      seq(
        '/*',
        /[^*]*\*+([^/*][^*]*\*+)*/,
        '/',
      ),
    )),
  },
});

/**
 * @param {GrammarSymbols<string>} $
 *
 * @returns {SeqRule}
 */
function parameterDeclaration($) {
  return seq(
    repeat($.attribute_list),
    optional($._parameter_type_with_modifiers),
    field('name', $.identifier),
  );
}

/**
 * Creates an argument, which may declare a variable after `out`
 *
 * @param {GrammarSymbols<string>} $
 *
 * @param {number} declarationPrecedence dynamic precedence of a declaration
 * that does not follow `out`
 *
 * @returns {PrecRule}
 */
function argumentRule($, declarationPrecedence) {
  return prec(1, seq(
    optional(seq(
      field('name', choice($.identifier, alias($._keyword_argument_name, $.identifier))),
      ':',
    )),
    choice(
      $._out_argument,
      seq(
        optional(choice('ref', 'in')),
        choice($.expression, prec.dynamic(declarationPrecedence, $.declaration_expression)),
      ),
    ),
  ));
}

/**
 * Creates a conditional access on `condition`
 *
 * @param {GrammarSymbols<string>} $
 *
 * @param {Rule} condition
 *
 * @param {number} memberQuestionPrecedence precedence of a `?` that can only
 * start a member binding
 *
 * @param {number} questionPrecedence precedence of a `?` that could also start
 * the branches of a conditional expression
 *
 * @returns {ChoiceRule}
 */
function conditionalAccessRule($, condition, memberQuestionPrecedence, questionPrecedence) {
  return choice(
    seq(
      prec(memberQuestionPrecedence, seq(
        field('condition', condition),
        alias($._conditional_member_question, '?'),
      )),
      prec(PREC.DOT, $._conditional_binding),
    ),
    seq(
      prec(questionPrecedence, seq(field('condition', condition), '?')),
      prec(PREC.DOT, $._conditional_binding),
    ),
  );
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

/**
 * Creates a rule to match two or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {SeqRule}
 */
function commaSep2(rule) {
  return seq(rule, repeat1(seq(',', rule)));
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

/**
 * Creates a rule to match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {SeqRule}
 */
function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}

/**
 * Creates a rule to optionally match one or more of the rules separated by `separator`
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {ChoiceRule}
 */
function sep(rule, separator) {
  return optional(sep1(rule, separator));
}
