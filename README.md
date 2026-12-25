# tree-sitter-c-sharp

[![CI][ci]](https://github.com/tree-sitter/tree-sitter-c-sharp/actions/workflows/ci.yml)
[![discord][discord]](https://discord.gg/w7nTvsVJhm)
[![matrix][matrix]](https://matrix.to/#/#tree-sitter-chat:matrix.org)
[![crates][crates]](https://crates.io/crates/tree-sitter-c-sharp)
[![npm][npm]](https://www.npmjs.com/package/tree-sitter-c-sharp)
[![pypi][pypi]](https://pypi.org/project/tree-sitter-c-sharp)

C# grammar for [tree-sitter](https://github.com/tree-sitter/tree-sitter) based upon the Roslyn grammar with changes in order to:

- Deal with differences between the parsing technologies
- Work around some bugs in that grammar
- Handle `#if`, `#else`, `#elif`, `#endif` blocks
- Support syntax highlighting/parsing of fragments
- Simplify the output tree
- Reduce parser state count and complexity
- Be in-line with tree-sitter's convention where applicable

### Status

Supports C# 1 through 15.0, apart from the known limits below.

### Known limits

These are deliberate trade-offs, not a to-do list. Roslyn settles these cases with unlimited lookahead or by knowing the context. Here they would need a much larger parser, or would break more common code, so rarely used forms are left out:

- **Contextual keywords as names.** `async` is accepted as a name in most places, but not in `async()`, `async => 1` or `x is async`. `await` can be declared and assigned, but is not accepted in `F(await)` or `await.X`. `and` and `or` are not accepted in some declarations, such as `foreach (var and in x)` and `out var or`.
- **Pointers to generic types.** `A<B>* p = q;` works, but `A<B>* p, q;`, `F(out A<B>* p)`, and lambda parameters and local function return types of type `A<B>*` do not.
- **Some dereferences.** `*(int*)p` works, but `*(int*)0x1000`, `*(int*)(long)p` and `*p++->q` do not.
- **Some patterns.** `x is A(1)` is read as a constant that calls `A`, not as a positional pattern. A conditional expression inside a positional pattern, as in `x is (a ? 1 : 2, 3)`, is not supported.

Some of these give an error and others a different tree from Roslyn's. Many are recorded in [`known-limits.txt`](test/corpus/known-limits.txt).

### References

- [Official C# 8 Draft Language Spec](https://github.com/dotnet/csharpstandard/tree/draft-v8/standard) provides chapters that formally define the language grammar.
- [Roslyn C# language grammar export](https://github.com/dotnet/roslyn/blob/master/src/Compilers/CSharp/Portable/Generated/CSharp.Generated.g4)
- [SharpLab](https://sharplab.io) (web-based syntax tree playground based on Roslyn)

[ci]: https://img.shields.io/github/actions/workflow/status/tree-sitter/tree-sitter-c-sharp/ci.yml?logo=github&label=CI
[discord]: https://img.shields.io/discord/1063097320771698699?logo=discord&label=discord
[matrix]: https://img.shields.io/matrix/tree-sitter-chat%3Amatrix.org?logo=matrix&label=matrix
[npm]: https://img.shields.io/npm/v/tree-sitter-c-sharp?logo=npm
[crates]: https://img.shields.io/crates/v/tree-sitter-c-sharp?logo=rust
[pypi]: https://img.shields.io/pypi/v/tree-sitter-c-sharp?logo=pypi&logoColor=ffd242
