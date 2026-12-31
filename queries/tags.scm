;; Definitions

(class_declaration name: (identifier) @name) @definition.class

(struct_declaration name: (identifier) @name) @definition.class

(record_declaration name: (identifier) @name) @definition.class

(enum_declaration name: (identifier) @name) @definition.class

(union_declaration name: (identifier) @name) @definition.class

(interface_declaration name: (identifier) @name) @definition.interface

(delegate_declaration name: (identifier) @name) @definition.class

(method_declaration name: (identifier) @name) @definition.method

(constructor_declaration name: (identifier) @name) @definition.method

(local_function_statement name: (identifier) @name) @definition.function

(property_declaration name: (identifier) @name) @definition.property

(event_declaration name: (identifier) @name) @definition.event

(event_field_declaration
  (variable_declaration (variable_declarator name: (identifier) @name))) @definition.event

(field_declaration
  (variable_declaration (variable_declarator name: (identifier) @name))) @definition.field

(enum_member_declaration name: (identifier) @name) @definition.constant

; The name of a namespace is the full dotted name: `A.B` in `namespace A.B`.
(namespace_declaration name: [(identifier) (qualified_name)] @name) @definition.module

(file_scoped_namespace_declaration name: [(identifier) (qualified_name)] @name) @definition.module

;; References

; Base types. The name is the last part without its type arguments: `C` in
; `A.B.C<int>`. A base list also holds constructor arguments, which are not types.
(class_declaration (base_list
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ])) @reference.class

(struct_declaration (base_list
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ])) @reference.class

(union_declaration (base_list
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ])) @reference.class

(record_declaration (base_list
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ])) @reference.class

(interface_declaration (base_list
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ])) @reference.interface

; Every node with a `type` field: variables, parameters, properties, casts, `new`,
; `typeof`, patterns, constraints, `record E() : F()` and so on. Nullable, array,
; pointer, ref and tuple element types have the field too, so this also finds the
; `C` in `C?[]`.
(_ type:
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ] @reference.class)

; Return types of methods and function pointers.
(_ returns:
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ] @reference.class)

; `x as C` and `x is C`. The syntax does not say whether the name after `is` is a type
; or a constant. Directly after `is` it is most often a type, so it is tagged. In other
; patterns, such as `case C:` and `is not C`, a plain name is not.
(as_expression right:
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ] @reference.class)

(is_expression right:
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ] @reference.class)

; A generic name is never a constant.
(constant_pattern (generic_name (identifier) @name) @reference.class)

(attribute name:
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ] @reference.class)

(type_argument_list
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ] @reference.class)

(union_case_list
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ] @reference.class)

; `void IFoo.M()`
(explicit_interface_specifier
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ] @reference.interface)

; Calls

; Only the bare name can be the nameof operator. `nameof<T>()` calls a method.
((invocation_expression function: (identifier) @name) @reference.send
  (#not-eq? @name "nameof"))

; With no arguments or more than one, even a bare nameof must be a call.
((invocation_expression
  function: (identifier) @name
  arguments: [
    (argument_list "(" . (comment)* . ")")
    (argument_list ",")
  ]) @reference.send
  (#eq? @name "nameof"))

(invocation_expression function: (generic_name (identifier) @name)) @reference.send

(invocation_expression function:
  (member_access_expression name:
    [
      (identifier) @name
      (generic_name (identifier) @name)
    ])) @reference.send

(invocation_expression function:
  (member_binding_expression name:
    [
      (identifier) @name
      (generic_name (identifier) @name)
    ])) @reference.send
