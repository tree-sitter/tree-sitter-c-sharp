;; Definitions

(class_declaration name: (identifier) @name) @definition.class

(struct_declaration name: (identifier) @name) @definition.class

(record_declaration name: (identifier) @name) @definition.class

(enum_declaration name: (identifier) @name) @definition.class

(union_declaration name: (identifier) @name) @definition.class

(interface_declaration name: (identifier) @name) @definition.interface

(method_declaration name: (identifier) @name) @definition.method

(namespace_declaration name: (identifier) @name) @definition.module

(file_scoped_namespace_declaration name: (identifier) @name) @definition.module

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
    (primary_constructor_base_type type: (identifier) @name)
    (primary_constructor_base_type type: (generic_name (identifier) @name))
    (primary_constructor_base_type type: (qualified_name name: (identifier) @name))
    (primary_constructor_base_type type: (qualified_name name: (generic_name (identifier) @name)))
    (primary_constructor_base_type type: (alias_qualified_name name: (identifier) @name))
    (primary_constructor_base_type type: (alias_qualified_name name: (generic_name (identifier) @name)))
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

; `where T : Base`. The `T` is a type parameter, not a class.
(type_parameter_constraint type:
  [
    (identifier) @name
    (generic_name (identifier) @name)
    (qualified_name name: (identifier) @name)
    (qualified_name name: (generic_name (identifier) @name))
    (alias_qualified_name name: (identifier) @name)
    (alias_qualified_name name: (generic_name (identifier) @name))
  ]) @reference.class

(object_creation_expression type: (identifier) @name) @reference.class

(variable_declaration type: (identifier) @name) @reference.class

(invocation_expression function: (member_access_expression name: (identifier) @name)) @reference.send

(invocation_expression function: (member_binding_expression name: (identifier) @name)) @reference.send
