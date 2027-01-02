#include "tree_sitter/alloc.h"
#include "tree_sitter/array.h"
#include "tree_sitter/parser.h"

#include <string.h>
#include <wctype.h>

enum TokenType {
    OPT_SEMI,
    INTERPOLATION_REGULAR_START,
    INTERPOLATION_VERBATIM_START,
    INTERPOLATION_RAW_START,
    INTERPOLATION_QUOTE,
    INTERPOLATION_BRACE,
    INTERPOLATION_STRING_CONTENT,
    RAW_STRING_START,
    RAW_STRING_END,
    RAW_STRING_CONTENT,
    LAMBDA_PAREN_OPEN,
    CONDITIONAL_MEMBER_QUESTION,
    PREPROC_ELSE,
    LINE_END,
    SKIPPED_TEXT_HAZARD,
    PREPROC_ARG,
    LINE_TEXT,
    NEVER,
    LESS_THAN,
    LINE_CONTINUE,
    DESTRUCTOR_ENDIF,
};

typedef enum {
    REGULAR = 1 << 0,
    VERBATIM = 1 << 1,
    RAW = 1 << 2,
} StringType;

typedef struct {
    uint8_t dollar_count;
    uint8_t open_brace_count;
    uint8_t quote_count;
    StringType string_type;
    // The `DirectiveLines` state of the string's verbatim or raw content, carried across its
    // content tokens: a hole splits the content, not the lines the compiler would read.
    uint8_t directive_depth;
    bool directive_line_start;
} Interpolation;

static inline bool is_regular(Interpolation *interpolation) { return interpolation->string_type & REGULAR; }

static inline bool is_verbatim(Interpolation *interpolation) { return interpolation->string_type & VERBATIM; }

static inline bool is_raw(Interpolation *interpolation) { return interpolation->string_type & RAW; }

typedef struct {
    uint8_t quote_count;
    // How many `#if` blocks the scan position is inside, counted from the newlines that end the
    // grammar's own `#if` and `#endif` lines, saturating at 255. An `#elif` or `#else` branch is
    // one PREPROC_ELSE token, so above 0 the position is in the first branch of an `#if`, which
    // the compiler may skip. At 0 nothing can be skipped.
    uint8_t if_depth;
    Array(Interpolation) interpolation_stack;
} Scanner;

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// C# line terminators, and the whitespace that may come before a directive's `#`.
static inline bool is_line_break(int32_t c) {
    return c == '\n' || c == '\r' || c == 0x85 || c == 0x2028 || c == 0x2029;
}

static inline bool is_line_space(int32_t c) {
    return c == ' ' || c == '\t' || c == '\v' || c == '\f' || c == 0xA0 || c == 0x1680 ||
           (c >= 0x2000 && c <= 0x200A) || c == 0x202F || c == 0x205F || c == 0x3000;
}

// Match the grammar extras independently of the process locale.
static inline bool is_extras_space(int32_t c) {
    return is_line_space(c) || is_line_break(c) || c == 0xFEFF;
}

// ---- Helpers for LAMBDA_PAREN_OPEN scanning ---------------------------

static inline bool is_id_start(int32_t c) {
    return c == '_' || iswalpha(c);
}

static inline bool is_id_continue(int32_t c) {
    return c == '_' || iswalnum(c);
}

// Consume an identifier into a fixed-size buffer. Returns the actual
// length consumed (may exceed `max`, in which case `buf` is only filled
// up to `max` bytes — useful for "too long to be a keyword" detection).
static size_t consume_identifier_into(TSLexer *lexer, char *buf, size_t max) {
    size_t n = 0;
    while (is_id_continue(lexer->lookahead)) {
        if (n < max) {
            buf[n] = (char)lexer->lookahead;
        }
        n++;
        advance(lexer);
    }
    return n;
}

// True iff the first `n` bytes of `buf` equal the C string `kw`.
static bool buf_equals(const char *buf, size_t n, const char *kw) {
    size_t klen = strlen(kw);
    return n == klen && memcmp(buf, kw, klen) == 0;
}

// Reads a directive name after `#` and optional whitespace. Returns its length or zero.
static size_t read_directive_word(TSLexer *lexer, char *buf, size_t max) {
    if (lexer->lookahead != '#') return 0;
    advance(lexer);
    while (is_line_space(lexer->lookahead)) advance(lexer);
    size_t n = 0;
    while (lexer->lookahead >= 'a' && lexer->lookahead <= 'z') {
        if (n < max) buf[n] = (char)lexer->lookahead;
        n++;
        advance(lexer);
    }
    if (is_id_continue(lexer->lookahead)) return 0;
    return n;
}

// Consume one line break, treating CRLF as a unit. Only LF resets
// tree-sitter's column, so report whether we consumed one.
static bool advance_line_break(TSLexer *lexer) {
    if (lexer->lookahead == '\r') {
        advance(lexer);
        if (lexer->lookahead != '\n') return false;
    }
    bool lf = lexer->lookahead == '\n';
    advance(lexer);
    return lf;
}

// Advances past the rest of the line, newline included. A NUL is ordinary text:
// only `eof` ends the input, so the skipped-section loop always moves forward.
static void advance_line(TSLexer *lexer) {
    while (!lexer->eof(lexer) && !is_line_break(lexer->lookahead)) advance(lexer);
    if (!lexer->eof(lexer)) advance_line_break(lexer);
}

// After an `#elif` or `#else` line: advances past the lines up to the matching `#endif`, and past
// that `#endif` itself. With `mark`, the token ends at the start of the `#endif` line.
static void skip_to_endif(TSLexer *lexer, bool mark) {
    unsigned depth = 0;
    for (;;) {
        if (mark) lexer->mark_end(lexer);
        if (lexer->eof(lexer)) return;
        while (is_line_space(lexer->lookahead)) advance(lexer);
        if (lexer->lookahead == '#') {
            char word[8];
            size_t n = read_directive_word(lexer, word, sizeof word);
            if (buf_equals(word, n, "if")) {
                depth++;
            } else if (buf_equals(word, n, "endif")) {
                if (depth == 0) return;
                depth--;
            }
        }
        advance_line(lexer);
    }
}

// Reads ahead past what the grammar takes as extras: whitespace, comments and directive lines,
// with all but the first branch of an `#if`. `line_start` is true if only whitespace comes before
// the position on its line, where a `#` starts a directive. Only attribute arguments allow a
// division operator where we look for a comment.
static bool skip_extras_or_division(TSLexer *lexer, bool line_start, bool allow_division) {
    for (;;) {
        while (is_extras_space(lexer->lookahead)) {
            if (is_line_break(lexer->lookahead)) line_start = true;
            advance(lexer);
        }
        if (lexer->lookahead == '#') {
            if (!line_start) return false;
            char word[8];
            size_t n = read_directive_word(lexer, word, sizeof word);
            advance_line(lexer);
            if (buf_equals(word, n, "elif") || buf_equals(word, n, "else")) {
                skip_to_endif(lexer, false);
                advance_line(lexer);
            }
            continue;
        }
        if (lexer->lookahead != '/') return true;
        advance(lexer);
        if (lexer->lookahead == '/') {
            while (!lexer->eof(lexer) && !is_line_break(lexer->lookahead)) advance(lexer);
        } else if (lexer->lookahead == '*') {
            advance(lexer);
            bool star = false;
            while (!(star && lexer->lookahead == '/')) {
                if (lexer->eof(lexer)) return false;
                star = lexer->lookahead == '*';
                advance(lexer);
            }
            advance(lexer);
        } else if (allow_division) {
            // We already consumed the slash when checking for a comment.
            line_start = false;
        } else {
            return false;
        }
    }
}

static bool skip_extras(TSLexer *lexer, bool line_start) {
    return skip_extras_or_division(lexer, line_start, false);
}

// ---- Text that hides a branch-ending directive line ----
//
// The lines of a token that can span lines (a `/* */` comment, a verbatim or raw string, the
// content of an interpolated verbatim or raw string), checked for a conditional directive. When
// the compiler skips the first branch of an `#if`, such a token is not a token at all: skipped
// text is read only for directive lines, so an `#else`, `#elif` or `#endif` line inside it ends
// the branch and what follows is code, and an `#if` it leaves open makes the branch run on past
// the `#endif` the tree pairs with it. The grammar cannot tell whether the branch is skipped, so
// such a token has no single right tree when it starts inside an `#if` block (`if_depth` > 0),
// and the scanner returns SKIPPED_TEXT_HAZARD for it, which is always an ERROR. At depth 0 nothing
// is skipped and the token is what it looks like. `#if`/`#endif` pairs inside the token are
// balanced, as the compiler balances them in skipped text, so commented-out code holding a whole
// `#if` block is still one token anywhere.
typedef struct {
    unsigned depth;
    bool line_start;
} DirectiveLines;

// Called for every character of the token's body, before it is consumed. Consumes a line break,
// the leading whitespace of a line, and a directive's `#` and name; returns true once a line ends
// a branch.
static bool directive_lines_step(TSLexer *lexer, DirectiveLines *lines, bool *consumed) {
    *consumed = false;
    int32_t c = lexer->lookahead;
    if (is_line_break(c)) {
        advance(lexer);
        lines->line_start = true;
        *consumed = true;
        return false;
    }
    if (!lines->line_start) return false;
    if (is_line_space(c)) {
        advance(lexer);
        *consumed = true;
        return false;
    }
    lines->line_start = false;
    if (c != '#') return false;
    advance(lexer);
    while (is_line_space(lexer->lookahead)) advance(lexer);
    char buf[6];
    size_t n = consume_identifier_into(lexer, buf, sizeof(buf));
    *consumed = true;
    if (buf_equals(buf, n, "if")) {
        lines->depth++;
    } else if (buf_equals(buf, n, "endif")) {
        if (lines->depth == 0) return true;
        lines->depth--;
    } else if (buf_equals(buf, n, "else") || buf_equals(buf, n, "elif")) {
        if (lines->depth == 0) return true;
    }
    return false;
}

// After `/*`. True if the comment holds a line that ends a branch, or leaves an `#if` open at its
// `*/`. False at EOF: an unclosed comment is an error already.
static bool block_comment_hides_directive(TSLexer *lexer) {
    DirectiveLines lines = {0, false};
    while (!lexer->eof(lexer)) {
        bool consumed;
        if (directive_lines_step(lexer, &lines, &consumed)) return true;
        if (consumed) continue;
        if (lexer->lookahead == '*') {
            advance(lexer);
            if (lexer->lookahead == '/') return lines.depth > 0;
            continue;
        }
        advance(lexer);
    }
    return false;
}

// After a verbatim string's opening `"`. True as for a comment.
static bool verbatim_string_hides_directive(TSLexer *lexer) {
    DirectiveLines lines = {0, false};
    while (!lexer->eof(lexer)) {
        bool consumed;
        if (directive_lines_step(lexer, &lines, &consumed)) return true;
        if (consumed) continue;
        if (lexer->lookahead == '"') {
            advance(lexer);
            if (lexer->lookahead != '"') return lines.depth > 0;
        }
        advance(lexer);
    }
    return false;
}

// After a raw string's opening run of `quotes` quotes. True as for a comment.
static bool raw_string_hides_directive(TSLexer *lexer, uint8_t quotes) {
    DirectiveLines lines = {0, false};
    while (!lexer->eof(lexer)) {
        bool consumed;
        if (directive_lines_step(lexer, &lines, &consumed)) return true;
        if (consumed) continue;
        if (lexer->lookahead == '"') {
            unsigned run = 0;
            while (lexer->lookahead == '"') {
                advance(lexer);
                run++;
            }
            if (run >= quotes) return lines.depth > 0;
            continue;
        }
        advance(lexer);
    }
    return false;
}

// At a `/`. Returns true, with the comment as SKIPPED_TEXT_HAZARD, if it is a `/* */` comment that
// hides a branch-ending line; false (input consumed, so the scan must end) otherwise.
static bool scan_hazard_comment(TSLexer *lexer) {
    advance(lexer);
    if (lexer->lookahead != '*') return false;
    advance(lexer);
    if (!block_comment_hides_directive(lexer)) return false;
    lexer->mark_end(lexer);
    lexer->result_symbol = SKIPPED_TEXT_HAZARD;
    return true;
}

void *tree_sitter_c_sharp_external_scanner_create() {
    Scanner *scanner = ts_calloc(1, sizeof(Scanner));
    array_init(&scanner->interpolation_stack);
    return scanner;
}

void tree_sitter_c_sharp_external_scanner_destroy(void *payload) {
    Scanner *scanner = (Scanner *)payload;
    array_delete(&scanner->interpolation_stack);
    ts_free(scanner);
}

unsigned tree_sitter_c_sharp_external_scanner_serialize(void *payload, char *buffer) {
    Scanner *scanner = (Scanner *)payload;

    if (scanner->interpolation_stack.size * 6 + 3 > TREE_SITTER_SERIALIZATION_BUFFER_SIZE) {
        return 0;
    }

    unsigned size = 0;

    buffer[size++] = (char)scanner->quote_count;
    buffer[size++] = (char)scanner->if_depth;
    buffer[size++] = (char)scanner->interpolation_stack.size;

    for (unsigned i = 0; i < scanner->interpolation_stack.size; i++) {
        Interpolation interpolation = scanner->interpolation_stack.contents[i];
        buffer[size++] = (char)interpolation.dollar_count;
        buffer[size++] = (char)interpolation.open_brace_count;
        buffer[size++] = (char)interpolation.quote_count;
        buffer[size++] = (char)interpolation.string_type;
        buffer[size++] = (char)interpolation.directive_depth;
        buffer[size++] = (char)interpolation.directive_line_start;
    }

    return size;
}

void tree_sitter_c_sharp_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {
    Scanner *scanner = (Scanner *)payload;

    scanner->quote_count = 0;
    scanner->if_depth = 0;
    array_clear(&scanner->interpolation_stack);
    unsigned size = 0;

    if (length > 0) {
        scanner->quote_count = (unsigned char)buffer[size++];
        scanner->if_depth = (unsigned char)buffer[size++];
        scanner->interpolation_stack.size = (unsigned char)buffer[size++];
        array_reserve(&scanner->interpolation_stack, scanner->interpolation_stack.size);

        for (unsigned i = 0; i < scanner->interpolation_stack.size; i++) {
            Interpolation interpolation = {0};
            interpolation.dollar_count = buffer[size++];
            interpolation.open_brace_count = buffer[size++];
            interpolation.quote_count = buffer[size++];
            interpolation.string_type = (unsigned char)buffer[size++];
            interpolation.directive_depth = (unsigned char)buffer[size++];
            interpolation.directive_line_start = buffer[size++] != 0;
            scanner->interpolation_stack.contents[i] = interpolation;
        }
    }

    assert(size == length);
}

static bool skip_attribute_contents(TSLexer *lexer, unsigned holes);

// At the opening quote of a string or character literal. Advances past its end. `verbatim` is
// true after an `@`. Returns false if the literal is not closed.
static bool skip_quoted(TSLexer *lexer, bool verbatim, unsigned dollars, unsigned holes) {
    int32_t quote = lexer->lookahead;
    unsigned quotes = 0;
    while (lexer->lookahead == quote) {
        advance(lexer);
        quotes++;
        if (quote == '\'' || (verbatim && quotes == 1)) break;
    }
    if (quotes == 2) return true;  // `""`
    bool raw = quotes > 2;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        if (c == quote) {
            unsigned run = 0;
            while (lexer->lookahead == quote && (raw || verbatim || run == 0)) {
                advance(lexer);
                run++;
            }
            // In a verbatim string, `""` is a quote character.
            if (raw ? run >= quotes : run % 2 == 1) return true;
            continue;
        }
        if (dollars && c == '{') {
            unsigned braces = 0;
            while (lexer->lookahead == '{') {
                advance(lexer);
                braces++;
            }
            // Ordinary strings escape a brace by doubling it. Raw strings need as
            // many braces as dollars. Bound recursion on nested interpolated strings.
            if (raw ? braces >= dollars : braces % 2 == 1) {
                if (holes >= 32 || !skip_attribute_contents(lexer, holes + 1)) return false;
            }
            continue;
        }
        if (!raw && !verbatim) {
            if (is_line_break(c)) return false;
            if (c == '\\') advance(lexer);
        }
        advance(lexer);
    }
    return false;
}

// After the opening bracket of an attribute list or the opening braces of an
// interpolation inside it. Only the outer list restricts what can precede arguments.
static bool skip_attribute_contents(TSLexer *lexer, unsigned holes) {
    unsigned depth = 1;
    for (;;) {
        bool in_name = holes == 0 && depth == 1;
        if (!skip_extras_or_division(lexer, false, !in_name) || lexer->eof(lexer)) return false;
        int32_t c = lexer->lookahead;
        switch (c) {
            case '[':
            case '(':
            case '{':
                if (in_name && c == '{') return false;
                depth++;
                break;
            case ']':
            case ')':
            case '}':
                depth--;
                if (depth == 0) {
                    advance(lexer);
                    return c == (holes ? '}' : ']');
                }
                break;
            case '"':
            case '\'':
                if (in_name || !skip_quoted(lexer, false, 0, holes)) return false;
                continue;
            case '@':
            case '$': {
                bool verbatim = c == '@';
                if (verbatim) advance(lexer);
                unsigned dollars = 0;
                while (lexer->lookahead == '$') {
                    advance(lexer);
                    dollars++;
                }
                if (dollars && lexer->lookahead == '@') {
                    advance(lexer);
                    verbatim = true;
                }
                if (lexer->lookahead == '"') {
                    if (in_name || !skip_quoted(lexer, verbatim, dollars, holes)) return false;
                } else if (dollars) {
                    return false;
                }
                continue;
            }
            case '\\': {
                // Match the two Unicode escapes allowed by _identifier_token.
                advance(lexer);
                unsigned digits = lexer->lookahead == 'u' ? 4 : lexer->lookahead == 'U' ? 8 : 0;
                if (!digits) return false;
                advance(lexer);
                for (unsigned i = 0; i < digits; i++) {
                    if (!iswxdigit(lexer->lookahead)) return false;
                    advance(lexer);
                }
                continue;
            }
            case ':':
                // A format clause is string text. An alias qualifier stays in the expression.
                if (holes && depth == 1) {
                    advance(lexer);
                    if (lexer->lookahead != ':') return true;
                }
                break;
            case ',':
            case '.':
            case '<':
            case '>':
            case '?':
                break;
            default:
                if (in_name && !is_id_continue(c)) return false;
                break;
        }
        advance(lexer);
    }
}

// Outcome of `scan_lambda_paren_open` — distinguishes "didn't start"
// (lexer untouched, wrapper can fall through to other token handlers)
// from "started and failed" (lexer cursor advanced past characters
// the wrapper must not let other handlers consume — they would emit
// tokens with wrong spans, e.g. an `INTERPOLATION_REGULAR_START`
// span covering `(false, $` in `return (false, $"...");`).
typedef enum {
    LAMBDA_SCAN_NO_PAREN,         // not a '(', no advance() done
    LAMBDA_SCAN_FAILED_AFTER_PAREN, // '(' was consumed, dirty state
    LAMBDA_SCAN_SUCCESS,
} LambdaScanResult;

// Try to recognize a C# 14 simple-lambda parameter list at the current
// position. On SUCCESS, `lexer->result_symbol` is LAMBDA_PAREN_OPEN
// and `mark_end` is set on the opening '('. On NO_PAREN, the lexer is
// untouched (only `skip(lexer)` over leading whitespace, which doesn't
// participate in token boundaries). On FAILED_AFTER_PAREN, the lexer
// has advanced past at least the opening '(' and the caller must
// surface this as a false return from the external_scanner_scan
// function so tree-sitter rewinds.
//
// Grammar of the pattern (after the opening '('):
//
//   element (',' element)* ')' '=>'
//
//   element  := attribute_list* modifier* identifier
//
//   modifier ∈ { scoped, ref, out, in, readonly }
//
// At least one element must carry a modifier; otherwise we'd over-fire
// on plain `(x, y) => ...` which is already handled by the existing
// `_lambda_parameters` choice.
//
// Implementation note: identifier-tokens are consumed *whole* into a
// small buffer before being classified as modifier-or-name. A
// character-by-character probe against each candidate keyword would be
// unworkable because `ref` is a prefix of `readonly` (they share `re`)
// and TSLexer has no rewind primitive: any probe order leaves one of
// the two keywords unreachable. Buffering the whole identifier
// sidesteps the prefix conflict entirely.
static LambdaScanResult scan_lambda_paren_open(TSLexer *lexer) {
    // External scanners run before whitespace `extras` are skipped, so
    // we need to skip leading whitespace/comments ourselves before
    // checking for the opening '('. `skip(lexer)` consumes the char as
    // an extra (not part of any token), so even on NO_PAREN return the
    // wrapper's fall-through into other handlers is safe — those
    // handlers do their own whitespace skipping.
    while (is_extras_space(lexer->lookahead)) {
        skip(lexer);
    }
    if (lexer->lookahead != '(') return LAMBDA_SCAN_NO_PAREN;
    advance(lexer);
    lexer->mark_end(lexer);

    // From this point on, the lexer cursor has moved past '('. Any
    // return must be FAILED_AFTER_PAREN unless we reach SUCCESS.
    #define BAIL return LAMBDA_SCAN_FAILED_AFTER_PAREN

    // We require at least one "hard" modifier (ref/out/in/readonly) across
    // the whole list before committing. `scoped` alone is not a valid C#
    // parameter modifier — it must always combine with a hard modifier —
    // and `scoped` is also a legal type name, so accepting `(scoped x) =>`
    // as a modifier+name pair would collide with the existing
    // `parameter_list` path on input that semantically means
    // type+identifier.
    bool saw_hard_modifier = false;
    bool expecting_element = true;

    for (;;) {
        if (!skip_extras(lexer, false)) BAIL;
        int32_t c = lexer->lookahead;

        if (c == 0) BAIL;   // EOF mid-list

        if (c == ')') {
            advance(lexer);
            if (!skip_extras(lexer, false)) BAIL;
            if (!saw_hard_modifier) BAIL;
            if (lexer->lookahead != '=') BAIL;
            advance(lexer);
            if (lexer->lookahead != '>') BAIL;
            lexer->result_symbol = LAMBDA_PAREN_OPEN;
            return LAMBDA_SCAN_SUCCESS;
        }

        if (!expecting_element) {
            if (c != ',') BAIL;
            advance(lexer);
            expecting_element = true;
            continue;
        }

        while (lexer->lookahead == '[') {
            advance(lexer);
            if (!skip_attribute_contents(lexer, 0) || !skip_extras(lexer, false)) BAIL;
        }

        // Consume identifier-tokens in this element. Each one is either a
        // parameter modifier (`scoped`/`ref`/`out`/`in`/`readonly`) — in which
        // case we continue looking for more — or the parameter name, which
        // ends the element. Consuming the whole token before classifying
        // avoids any need to rewind the lexer on a prefix-conflict (e.g. ref
        // vs readonly).
        bool consumed_name = false;
        while (!consumed_name) {
            if (!skip_extras(lexer, false)) BAIL;
            bool verbatim = lexer->lookahead == '@';  // `@ref` is a name, not a modifier
            if (verbatim) advance(lexer);
            if (!is_id_start(lexer->lookahead)) BAIL;

            char buf[9];  // "readonly" is 8 chars
            size_t n = consume_identifier_into(lexer, buf, sizeof(buf));
            if (verbatim) break;

            bool is_hard_modifier = (n <= 8) && (
                buf_equals(buf, n, "ref") ||
                buf_equals(buf, n, "out") ||
                buf_equals(buf, n, "in") ||
                buf_equals(buf, n, "readonly")
            );
            bool is_soft_modifier = (n == 6) && buf_equals(buf, n, "scoped");

            if (is_hard_modifier) {
                saw_hard_modifier = true;
            } else if (is_soft_modifier) {
                // `scoped` is a modifier only when followed by a hard
                // modifier; keep scanning. If the element turns out to
                // end with `scoped <identifier>` and no hard modifier
                // appeared, the final `saw_hard_modifier` check fails
                // and we fall back to the regular parameter_list path.
            } else {
                consumed_name = true;
            }
        }
        expecting_element = false;
    }
}
#undef BAIL


// ---- `<`: type arguments or less-than ----
//
// C# spec, "Grammar ambiguities": when tokens can be read as a name ending in a type argument
// list, the token after the closing `>` decides. If it is one of `( ) ] } : ; , . ? == != | ^ &&
// || & [` or `< <= >= is as` (or a query keyword), the list is type arguments; otherwise `<` and
// `>` are operators. So `F<A, B>(c)` calls a generic method, while `A < X >> B` compares `A` with
// `X >> B`.
//
// Here only the tokens that make the operator reading possible rule the list out: a `>` that is
// not `>=` (a shift or a second comparison, as in `A < X >> B`), or a token that starts the right
// operand of `>` and is not in that list: a literal, or unary `+`, `-`, `!`, `~` or `*` (unless the
// `*` makes a pointer type: `(A<B>*)p`). A closing `>` that is part of `>=` rules it out too. Any
// other token is left to the grammar. A name keeps the list after `out`, `is` or `case` or in a tuple
// (`out A<B> c`) and is a comparison elsewhere (`M(a < b, c > d)`), which the grammar already
// tells apart. A token that cannot start an operand, such as `??`, leaves no operator reading at
// all, and after `as` or `is` the compiler reads a type without this check: `x as IList<T> ?? y`.

// At a `*` after the closing `>`. True for a pointer type rather than an operand: before a token
// that cannot start an operand, as in the cast `(A<B>*)p`, or in a declaration, as in
// `A<B>* p = q;`, `A<B>* p;` and `foreach (A<B>* p in x)`. The scanner cannot see where the
// statement starts, but the operator reading `x = a < b > *p;` compares a `bool`, so it needs
// overloaded operators to be valid code. A `,` or `)` after the name does not decide:
// `M(a < b, c > *p, d)` compares, so `out A<B>* p` and `A<B>* p, q;` are not recognized.
static bool type_argument_list_starts_pointer_type(TSLexer *lexer) {
    while (lexer->lookahead == '*') {
        advance(lexer);
        if (!skip_extras(lexer, false)) return false;
    }
    switch (lexer->lookahead) {
        case ')':
        case ',':
        case '>':
        case '[':
            return true;
        case '@':
            advance(lexer);
            break;
        default:
            break;
    }
    if (!is_id_start(lexer->lookahead)) return false;
    char word[2];
    consume_identifier_into(lexer, word, sizeof word);
    if (!skip_extras(lexer, false)) return false;
    if (is_id_start(lexer->lookahead)) {
        size_t n = consume_identifier_into(lexer, word, sizeof word);
        return buf_equals(word, n, "in");
    }
    if (lexer->lookahead == ';') return true;
    if (lexer->lookahead != '=') return false;
    advance(lexer);
    return lexer->lookahead != '=';
}

// After the closing `>`. True if the next token rules the list out.
static bool type_argument_list_ruled_out_by_next(TSLexer *lexer) {
    if (!skip_extras(lexer, false) || lexer->eof(lexer)) return false;
    int32_t c = lexer->lookahead;
    switch (c) {
        case '>':
            advance(lexer);
            return lexer->lookahead != '=';  // not `>=`, which keeps the list
        case '!':
            advance(lexer);
            return lexer->lookahead != '=';  // not `!=`, which keeps the list
        case '+':
        case '-':
        case '~':
        case '"':
        case '\'':
            return true;
        case '*':
            return !type_argument_list_starts_pointer_type(lexer);
        case '$':
        case '@':
            advance(lexer);
            return lexer->lookahead == '"' || lexer->lookahead == '$' || lexer->lookahead == '@';  // a string
        default:
            return c >= '0' && c <= '9';
    }
}

// After `<`. An index expression or a disqualifying token after the closing
// `>` rules out a type argument list, so `<` is less-than.
static bool type_argument_list_is_ruled_out(TSLexer *lexer) {
    unsigned angles = 1;
    unsigned parens = 0;
    for (;;) {
        if (!skip_extras(lexer, false) || lexer->eof(lexer)) return false;
        int32_t c = lexer->lookahead;
        if (is_id_start(c) || c == '@') {
            // A function pointer is a type. Its unmanaged[Cdecl] is not an index.
            char word[8];
            if (c == '@') advance(lexer);
            size_t n = consume_identifier_into(lexer, word, sizeof word);
            if (c != '@' && buf_equals(word, n, "delegate")) return false;
            continue;
        }
        switch (c) {
            case '<':
                angles++;
                break;
            case '>':
                advance(lexer);
                // `>=` is one token, so nothing closes the list: `M(a < b, c >= d)`.
                if (lexer->lookahead == '=') return parens == 0;
                if (--angles > 0) continue;
                return parens == 0 && type_argument_list_ruled_out_by_next(lexer);
            case '(':
                parens++;
                break;
            case ')':
                if (parens == 0) return false;
                parens--;
                break;
            case '[':
                // Array types only admit commas in the rank. Any expression
                // here is an index, as in a < arr[i + 1] >> n.
                do {
                    advance(lexer);
                    if (!skip_extras(lexer, false) || lexer->eof(lexer)) return false;
                } while (lexer->lookahead == ',');
                if (lexer->lookahead != ']') return true;
                break;
            case ':':
                advance(lexer);
                if (lexer->lookahead != ':') return false;  // `::` only
                break;
            case ',':
            case '.':
            case '?':
            case '*':
                break;
            default:
                return false;
        }
        advance(lexer);
    }
}

// ---- #elif / #else, after tree-sitter-haskell's cpp handling ----
//
// Directive lines are extras parsed by the grammar, `#if` and `#endif` included.
// An `#elif` or `#else` starts one opaque PREPROC_ELSE token that runs up to, but
// not including, the line of the matching `#endif` (nested `#if`s counted), so
// only the first branch of each conditional is parsed as code. As in the C#
// compiler, a skipped section is read line by line and only directive lines
// count; strings and comments inside it are not lexed.

// Leave non-LF breaks visible to the next scan, so it recognizes an
// immediately following #else at the beginning of a line.
static void mark_line_end(TSLexer *lexer) {
    lexer->mark_end(lexer);
    if (!lexer->eof(lexer) && advance_line_break(lexer)) lexer->mark_end(lexer);
}

// 1: token found. 0: no '#' (only blanks skipped). -1: read past a '#' without a token.
static int scan_preproc_conditional(TSLexer *lexer, const bool *valid_symbols, bool in_if, bool can_start_if) {
    // Only at the first non-blank character of a line.
    bool saw_newline = false;
    uint32_t blanks = 0;
    while (is_line_space(lexer->lookahead) || is_line_break(lexer->lookahead)) {
        if (is_line_break(lexer->lookahead)) {
            saw_newline = true;
            blanks = 0;
        } else {
            blanks++;
        }
        skip(lexer);
    }
    if (lexer->lookahead != '#') return 0;
    if (!saw_newline && lexer->get_column(lexer) != blanks) return -1;

    lexer->mark_end(lexer);
    char word[8];
    size_t n = read_directive_word(lexer, word, sizeof word);
    // Zero-width markers keep directives as extras and limit parameter syntax to
    // the branch the compiler may skip. In recovery all symbols are valid.
    if (can_start_if && buf_equals(word, n, "if")) {
        lexer->result_symbol = LINE_CONTINUE;
        return 1;
    }
    if (!valid_symbols[OPT_SEMI] && valid_symbols[DESTRUCTOR_ENDIF] && buf_equals(word, n, "endif")) {
        lexer->result_symbol = DESTRUCTOR_ENDIF;
        return 1;
    }
    if (!in_if || (!buf_equals(word, n, "elif") && !buf_equals(word, n, "else"))) return -1;

    advance_line(lexer);
    skip_to_endif(lexer, true);
    lexer->result_symbol = PREPROC_ELSE;
    return 1;
}

static inline bool is_directive_line_end(int32_t c) { return is_line_break(c); }

// The directive names the grammar parses after `#`. `elif` and `else` are not among them: the
// scanner takes those lines whole (PREPROC_ELSE) when they end the first branch of an `#if`.
static const char *const DIRECTIVE_NAMES[] = {
    "if", "endif", "region", "endregion", "line", "pragma", "nullable",
    "error", "warning", "define", "undef", NULL,
};

// After `#`, a line whose name is not a directive: the rest of the line, from that name to its
// last non-blank character. Without it, the directive extra would stop part way through at an
// ERROR, and an incremental reparse can recover from that differently than a fresh parse (#495).
// `#:` is left to `ignored_directive`. 1: token found. 0: only blanks skipped, before a line end.
// -1: no token.
static int scan_preproc_invalid_text(TSLexer *lexer) {
    while (is_line_space(lexer->lookahead)) skip(lexer);
    if (lexer->eof(lexer) || is_directive_line_end(lexer->lookahead)) return 0;
    if (lexer->lookahead == ':') return -1;
    char word[10];
    size_t n = 0;
    while (is_id_continue(lexer->lookahead)) {
        if (n < sizeof word) word[n] = (char)lexer->lookahead;
        n++;
        advance(lexer);
    }
    for (const char *const *name = DIRECTIVE_NAMES; *name; name++) {
        if (buf_equals(word, n, *name)) return -1;
    }
    if (n == 0) advance(lexer);
    lexer->mark_end(lexer);
    while (!lexer->eof(lexer) && !is_directive_line_end(lexer->lookahead)) {
        bool blank = iswspace(lexer->lookahead);
        advance(lexer);
        if (!blank) lexer->mark_end(lexer);
    }
    lexer->result_symbol = LINE_TEXT;
    return 1;
}

// The rest of a directive line, from its first non-blank character to its last.
// C# has no delimited comment on a directive line, so `/*` is ordinary text
// here. A `//` at the start is left to the internal lexer as a `comment`.
static bool scan_preproc_arg(TSLexer *lexer) {
    while (!lexer->eof(lexer) && iswspace(lexer->lookahead) && !is_directive_line_end(lexer->lookahead)) {
        skip(lexer);
    }
    if (lexer->eof(lexer) || is_directive_line_end(lexer->lookahead)) return false;
    if (lexer->lookahead == '/') {
        advance(lexer);
        if (lexer->lookahead == '/') return false;
    } else {
        advance(lexer);
    }
    lexer->mark_end(lexer);
    while (!lexer->eof(lexer) && !is_directive_line_end(lexer->lookahead)) {
        bool blank = iswspace(lexer->lookahead);
        advance(lexer);
        if (!blank) lexer->mark_end(lexer);
    }
    return true;
}

// The words the grammar reads after `#pragma` and after `#pragma warning`.
static const char *const PRAGMA_KINDS[] = {"warning", "checksum"};
static const char *const PRAGMA_WARNING_ACTIONS[] = {"disable", "restore"};

// Text in a `#pragma` line that the compiler skips with a warning, read up to a
// `//` comment or the end of the line.
// With `keywords` (after `#pragma` or `#pragma warning`), the text may start
// with a word, but not one of the two the grammar expects there, so
// `#pragma warning disable` still parses. Without them (after a complete
// pragma), it may not start with a word, number or `,`, which belong to the
// warning list.
static bool scan_pragma_text(TSLexer *lexer, const char *const *keywords) {
    while (!lexer->eof(lexer) && iswspace(lexer->lookahead) && !is_directive_line_end(lexer->lookahead)) {
        skip(lexer);
    }
    if (lexer->eof(lexer) || is_directive_line_end(lexer->lookahead)) return false;

    int32_t first = lexer->lookahead;
    if (first == '/') {
        advance(lexer);
        if (lexer->lookahead == '/') return false;
    } else if (is_id_continue(first) || first == '@') {
        if (!keywords) return false;
        // Every keyword is ASCII and shorter than the buffer; any other word is text.
        char word[16];
        size_t length = 0;
        bool may_be_keyword = first != '@';
        while (is_id_continue(lexer->lookahead) || (length == 0 && lexer->lookahead == '@')) {
            if (lexer->lookahead > 0x7F || length + 1 >= sizeof(word)) {
                may_be_keyword = false;
            } else if (may_be_keyword) {
                word[length] = (char)lexer->lookahead;
            }
            length++;
            advance(lexer);
        }
        if (may_be_keyword) {
            word[length] = '\0';
            if (strcmp(word, keywords[0]) == 0 || strcmp(word, keywords[1]) == 0) return false;
        }
    } else if (first == ',' && !keywords) {
        return false;
    } else {
        advance(lexer);
    }
    lexer->mark_end(lexer);

    while (!lexer->eof(lexer) && !is_directive_line_end(lexer->lookahead)) {
        if (lexer->lookahead == '/') {
            advance(lexer);
            if (lexer->lookahead == '/') break;
            lexer->mark_end(lexer);
            continue;
        }
        bool blank = iswspace(lexer->lookahead);
        advance(lexer);
        if (!blank) lexer->mark_end(lexer);
    }
    return true;
}

static bool scan_interpolation_format_text(TSLexer *lexer, Interpolation *interpolation, bool in_if) {
    // `$@"` sets both the regular and the verbatim flag.
    bool single_line = is_regular(interpolation) && !is_verbatim(interpolation);
    bool found = false;
    // A clause that can span lines is checked as string content is (see `DirectiveLines`).
    DirectiveLines lines = {interpolation->directive_depth, false};
    while (!lexer->eof(lexer) && lexer->lookahead != '}') {
        if (single_line && is_line_break(lexer->lookahead)) break;
        if (in_if && !single_line) {
            bool consumed;
            bool ends_branch = directive_lines_step(lexer, &lines, &consumed);
            interpolation->directive_depth = lines.depth > 255 ? 255 : (uint8_t)lines.depth;
            if (consumed) {
                lexer->mark_end(lexer);
                found = true;
            }
            if (ends_branch) {
                lexer->result_symbol = SKIPPED_TEXT_HAZARD;
                return true;
            }
            if (consumed) continue;
        }
        int32_t c = lexer->lookahead;
        if (c == '"' && !is_verbatim(interpolation)) break;
        advance(lexer);
        if (c == '"') {
            if (lexer->lookahead != '"') break;
            advance(lexer);
        } else if (c == '\\' && single_line) {
            if (lexer->lookahead == '"' || lexer->lookahead == '\\') advance(lexer);
        }
        lexer->mark_end(lexer);
        found = true;
    }
    lexer->result_symbol = LINE_TEXT;
    return found;
}

bool tree_sitter_c_sharp_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    Scanner *scanner = (Scanner *)payload;

    uint8_t brace_advanced = 0;
    uint8_t quote_count = 0;
    bool did_advance = false;

    // Inside a `documentation_comment`: the rest of a `///` line, then its line break, which
    // continues the comment when the next line starts with `///` and ends it otherwise. A line
    // starting `////` is an ordinary comment, so it ends the documentation comment too.
    if (valid_symbols[LINE_END] && valid_symbols[LINE_CONTINUE] &&
        !(valid_symbols[OPT_SEMI] && valid_symbols[INTERPOLATION_REGULAR_START])) {
        if (valid_symbols[LINE_TEXT] && !lexer->eof(lexer) && !is_line_break(lexer->lookahead)) {
            while (!lexer->eof(lexer) && !is_line_break(lexer->lookahead)) advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = LINE_TEXT;
            return true;
        }
        lexer->result_symbol = LINE_END;
        if (lexer->eof(lexer)) return true;
        mark_line_end(lexer);
        while (is_line_space(lexer->lookahead) || lexer->lookahead == 0xFEFF) advance(lexer);
        for (int i = 0; i < 3; i++) {
            if (lexer->lookahead != '/') return true;
            advance(lexer);
        }
        if (lexer->lookahead != '/') lexer->result_symbol = LINE_CONTINUE;
        return true;
    }

    bool error_recovery = valid_symbols[OPT_SEMI] && valid_symbols[INTERPOLATION_REGULAR_START];
    // A type or namespace may end here, with a `;` or without. Not after LINE_CONTINUE, where
    // the `;` is known to follow.
    bool semi_due = valid_symbols[OPT_SEMI] && valid_symbols[LINE_CONTINUE];
    // In interpolated text a quote ends the string and a brace opens a hole.
    // Outside the text they open the string and close the hole, respectively.
    bool in_interpolated_text = valid_symbols[INTERPOLATION_STRING_CONTENT];
    bool in_string = valid_symbols[RAW_STRING_END] || valid_symbols[RAW_STRING_CONTENT] ||
                     valid_symbols[INTERPOLATION_QUOTE] || valid_symbols[INTERPOLATION_BRACE] || in_interpolated_text;

    // Format text ends at `}`, or at a `"` that is not escaped. A clause can also be empty.
    if (valid_symbols[LINE_TEXT] && valid_symbols[INTERPOLATION_BRACE] && !error_recovery &&
        scanner->interpolation_stack.size > 0) {
        if (scan_interpolation_format_text(lexer, array_back(&scanner->interpolation_stack), scanner->if_depth > 0)) return true;
        if (lexer->lookahead != '}') return false;
    }

    // The kind of directive line. The grammar marks the lines whose tokens would not tell them
    // apart; see the shared tokens in its `externals`.
    bool on_line = valid_symbols[LINE_END] && !error_recovery;
    bool can_start_if = valid_symbols[LINE_CONTINUE] && valid_symbols[NEVER] && !error_recovery && !on_line;
    bool prefix_operand = valid_symbols[LINE_CONTINUE] && valid_symbols[LAMBDA_PAREN_OPEN] && !error_recovery;
    bool if_mark = on_line && valid_symbols[NEVER];
    bool endif_mark = on_line && valid_symbols[DESTRUCTOR_ENDIF];
    bool pragma_start = on_line && !endif_mark && valid_symbols[LINE_TEXT] && valid_symbols[PREPROC_ARG];
    bool after_hash = if_mark && endif_mark;
    bool if_line = if_mark && !endif_mark && !pragma_start;
    bool endif_line = endif_mark && !if_mark;

    // A `#` alone on its line falls through to its newline.
    if (after_hash) {
        int found = scan_preproc_invalid_text(lexer);
        if (found != 0) return found > 0;
    }

    // Where an `#if` condition still needs an operand or `)`, nothing at the end of the line.
    if (valid_symbols[LINE_CONTINUE] && !valid_symbols[OPT_SEMI] && !prefix_operand && !can_start_if &&
        !valid_symbols[LESS_THAN]) {
        while (is_line_space(lexer->lookahead)) skip(lexer);
        if (lexer->eof(lexer) || is_line_break(lexer->lookahead)) {
            lexer->mark_end(lexer);
            lexer->result_symbol = LINE_CONTINUE;
            return true;
        }
    }

    // The newline that ends a directive line: any C# line break, `\r\n` as one. A comment before
    // it is left to the grammar. The newlines of `#if` and `#endif` lines keep `if_depth`.
    if (on_line) {
        while (is_line_space(lexer->lookahead)) skip(lexer);
        if (is_line_break(lexer->lookahead) || lexer->eof(lexer)) {
            mark_line_end(lexer);
            if (if_line && scanner->if_depth < 255) scanner->if_depth++;
            if (endif_line && scanner->if_depth > 0 && scanner->if_depth < 255) scanner->if_depth--;
            lexer->result_symbol = LINE_END;
            return true;
        }
        // Text the `#if` condition or `#endif` can't take: anything but a `//` comment and, after
        // a condition, an operator or `)`.
        if (valid_symbols[LINE_TEXT] && (if_line || endif_line)) {
            int32_t c = lexer->lookahead;
            bool may_continue = if_line && (c == '&' || c == '|' || c == '=' || c == '!' || c == ')');
            if (may_continue) return false;
            advance(lexer);
            if (c == '/' && lexer->lookahead == '/') return false;
            lexer->mark_end(lexer);
            while (!lexer->eof(lexer) && !is_directive_line_end(lexer->lookahead)) {
                bool blank = iswspace(lexer->lookahead);
                advance(lexer);
                if (!blank) lexer->mark_end(lexer);
            }
            lexer->result_symbol = LINE_TEXT;
            return true;
        }
        if (!valid_symbols[PREPROC_ARG] && !valid_symbols[LINE_TEXT]) return false;
    }

    // Check before the lambda and less-than scans skip leading line breaks.
    // Not inside string content, and not where the zero-width OPT_SEMI is due:
    // skipping blanks first would stretch the node before it. The directive is
    // then scanned on the next call. Inside a plain or verbatim string, an
    // `#else` line is text. LESS_THAN distinguishes the other use of NEVER
    // after a type name, where directives and comments still apply.
    // An orphan #else or #elif is a single preproc_invalid line. Without an
    // enclosing #if there is no matching #endif to stop the skipped section.
    // An unsafe finalizer can start its first #if at depth zero.
    bool in_plain_string = valid_symbols[NEVER] && !valid_symbols[LESS_THAN] && !can_start_if && !on_line;
    bool in_if = scanner->if_depth > 0;
    if ((in_if || can_start_if) && valid_symbols[PREPROC_ELSE] &&
        (error_recovery || (!in_string && !semi_due && !in_plain_string))) {
        int found = scan_preproc_conditional(lexer, valid_symbols, in_if, can_start_if);
        if (found > 0) return true;
        if (found < 0) return false;
    }

    // Lambda-paren scanning advances forward speculatively past the
    // opening `(`. If it consumes input and then bails, the lexer
    // cursor is mispositioned and must not be reused by other token
    // handlers below — they would emit tokens with spans starting at
    // the original scan position but ending at the dirty cursor (e.g.
    // an INTERPOLATION_REGULAR_START swallowing `(false, $` in
    // `return (false, $"...");`). When the scanner consumed `(` but
    // didn't confirm a lambda, return false here so tree-sitter
    // rewinds and lets the built-in `(` tokenizer match.
    if (valid_symbols[LAMBDA_PAREN_OPEN]) {
        switch (scan_lambda_paren_open(lexer)) {
            case LAMBDA_SCAN_SUCCESS:
                return true;
            case LAMBDA_SCAN_FAILED_AFTER_PAREN:
                return false;
            case LAMBDA_SCAN_NO_PAREN:
                break;  // lexer untouched; fall through
        }
    }

    // Give recovery a complete operand before a likely statement block. On
    // failure the internal lexer must rescan the word, including any keyword.
    if (prefix_operand) {
        while (is_extras_space(lexer->lookahead)) skip(lexer);
        if (is_id_start(lexer->lookahead)) {
            char word[8];
            size_t n = consume_identifier_into(lexer, word, sizeof word);
            lexer->mark_end(lexer);
            while (is_extras_space(lexer->lookahead)) advance(lexer);
            if (lexer->lookahead != '{') return false;
            // These keywords can introduce a block or an initializer themselves.
            if (buf_equals(word, n, "new") || buf_equals(word, n, "delegate") ||
                buf_equals(word, n, "await") || buf_equals(word, n, "throw") || buf_equals(word, n, "ref")) return false;
            advance(lexer);
            while (is_extras_space(lexer->lookahead)) advance(lexer);
            // An empty block or a simple statement on the first nonblank
            // line. Leave expression lists and initializer suffixes to the lexer.
            if (lexer->lookahead != '}') {
                while (lexer->lookahead != ';') {
                    if (lexer->eof(lexer) || is_line_break(lexer->lookahead) || lexer->lookahead == '}') return false;
                    advance(lexer);
                }
                advance(lexer);
                while (is_extras_space(lexer->lookahead)) advance(lexer);
                if (lexer->lookahead != '}') return false;
            }
            advance(lexer);
            while (is_extras_space(lexer->lookahead)) advance(lexer);
            if (!lexer->eof(lexer) && lexer->lookahead != '}' && lexer->lookahead != '#' &&
                !is_id_start(lexer->lookahead)) return false;
            lexer->result_symbol = LINE_CONTINUE;
            return true;
        }
    }

    // A `<` that can only be less-than: see `type_argument_list_is_ruled_out`. Any other `<` is
    // left to the grammar. Not where the zero-width OPT_SEMI is due (it comes first), and
    // whitespace is skipped only outside string holes, whose closing brace token takes the
    // whitespace before it. After `as` or `is`, let the grammar finish the type
    // even if another `>` follows it, as in `o as Box<int> > limit`.
    if (valid_symbols[LESS_THAN] && !valid_symbols[NEVER] && !error_recovery && !valid_symbols[OPT_SEMI]) {
        if (!in_string) {
            while (is_extras_space(lexer->lookahead)) skip(lexer);
        }
        // A misplaced variable name in `foreach ([] into in xs)` would take
        // the query continuation path. Let recovery see the real `in` even
        // when the closing parenthesis is also missing.
        if (valid_symbols[LINE_CONTINUE] && lexer->lookahead == 'i') {
            lexer->mark_end(lexer);
            char word[4];
            size_t n = consume_identifier_into(lexer, word, sizeof word);
            if (!buf_equals(word, n, "into")) return false;
            while (is_extras_space(lexer->lookahead)) advance(lexer);
            n = consume_identifier_into(lexer, word, sizeof word);
            if (!buf_equals(word, n, "in")) return false;
            lexer->result_symbol = LINE_CONTINUE;
            return true;
        }
        if (lexer->lookahead == '<') {
            advance(lexer);
            if (lexer->lookahead == '<' || lexer->lookahead == '=') return false;
            lexer->mark_end(lexer);
            if (!type_argument_list_is_ruled_out(lexer)) return false;
            lexer->result_symbol = LESS_THAN;
            return true;
        }
    }

    // error recovery, gives better trees this way
    if (valid_symbols[OPT_SEMI] && valid_symbols[INTERPOLATION_REGULAR_START]) {
        return false;
    }

    if (valid_symbols[PREPROC_ARG] && !valid_symbols[LINE_TEXT]) {
        lexer->result_symbol = PREPROC_ARG;
        return scan_preproc_arg(lexer);
    }

    if (valid_symbols[LINE_TEXT] && !in_string) {
        lexer->result_symbol = LINE_TEXT;
        return scan_pragma_text(lexer, !pragma_start ? NULL : if_mark ? PRAGMA_WARNING_ACTIONS : PRAGMA_KINDS);
    }

    // A `/* */` comment that hides a branch-ending directive line: see `DirectiveLines`. Every
    // other comment is left to the grammar's own `comment` token (this returns false). Not inside
    // string content, and not where the zero-width OPT_SEMI is due: that token comes first, and
    // the scan runs again in the next state. Skip the check inside a plain string,
    // whose content the grammar lexes itself: there `"/*"` is text.
    if (scanner->if_depth > 0 && !in_string && !semi_due && !in_plain_string) {
        while (is_extras_space(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == '/') return scan_hazard_comment(lexer);
    }

    if (valid_symbols[CONDITIONAL_MEMBER_QUESTION]) {
        while (is_extras_space(lexer->lookahead)) {
            skip(lexer);
        }
        if (lexer->lookahead == '?') {
            advance(lexer);
            lexer->mark_end(lexer);
            if (!skip_extras(lexer, false)) return false;
            if (lexer->lookahead == '.') {
                advance(lexer);
                if (lexer->lookahead < '0' || lexer->lookahead > '9') {
                    lexer->result_symbol = CONDITIONAL_MEMBER_QUESTION;
                    return true;
                }
            }
            return false;
        }
    }

    if (valid_symbols[OPT_SEMI]) {
        lexer->result_symbol = OPT_SEMI;
        // The `;` can be on a later line. Without one the token ends here, before any whitespace.
        lexer->mark_end(lexer);
        bool line_start = false;
        while (is_extras_space(lexer->lookahead)) {
            if (is_line_break(lexer->lookahead)) line_start = true;
            skip(lexer);
        }
        if (lexer->lookahead == ';') {
            advance(lexer);
            lexer->mark_end(lexer);
        } else if (lexer->lookahead == '/' || lexer->lookahead == '#') {
            // After the marker, the grammar takes each comment and directive before the `;`.
            // Without a `;`, they come after the declaration, not inside it.
            if (!semi_due) return false;
            if (skip_extras(lexer, line_start) && lexer->lookahead == ';') {
                lexer->result_symbol = LINE_CONTINUE;
            }
        }
        return true;
    }

    if (valid_symbols[RAW_STRING_START]) {
        while (is_extras_space(lexer->lookahead)) {
            skip(lexer);
        }

        if (lexer->lookahead == '"') {
            while (lexer->lookahead == '"') {
                advance(lexer);
                quote_count++;
            }

            if (quote_count >= 3) {
                lexer->mark_end(lexer);
                // Read ahead for a branch-ending line (see `DirectiveLines`); the token stays the
                // opening quotes either way.
                if (scanner->if_depth > 0 && raw_string_hides_directive(lexer, quote_count)) {
                    lexer->result_symbol = SKIPPED_TEXT_HAZARD;
                    return true;
                }
                lexer->result_symbol = RAW_STRING_START;
                scanner->quote_count = quote_count;
                return true;
            }
            // An ordinary string. The quotes are already taken, so nothing below may read on from
            // here: in `"@"` it would find a verbatim string's `@"`.
            return false;
        }
    }

    if (valid_symbols[RAW_STRING_END] && lexer->lookahead == '"') {
        while (lexer->lookahead == '"') {
            advance(lexer);
            quote_count++;
        }

        if (quote_count == scanner->quote_count) {
            lexer->result_symbol = RAW_STRING_END;
            scanner->quote_count = 0;
            return true;
        }

        did_advance = quote_count > 0;
    }

    if (valid_symbols[RAW_STRING_CONTENT]) {
        while (lexer->lookahead) {
            if (lexer->lookahead == '"') {
                lexer->mark_end(lexer);
                quote_count = 0;

                while (lexer->lookahead == '"') {
                    advance(lexer);
                    quote_count++;
                }

                if (quote_count == scanner->quote_count) {
                    lexer->result_symbol = RAW_STRING_CONTENT;
                    return true;
                }
            }
            advance(lexer);
            did_advance = true;
        }
        lexer->mark_end(lexer);
        lexer->result_symbol = RAW_STRING_CONTENT;
        return true;
    }

    if (valid_symbols[INTERPOLATION_REGULAR_START] || valid_symbols[INTERPOLATION_VERBATIM_START] ||
        valid_symbols[INTERPOLATION_RAW_START]) {
        while (is_extras_space(lexer->lookahead)) {
            skip(lexer);
        }

        uint8_t dollar_advanced = 0;

        bool is_verbatim = false;

        if (lexer->lookahead == '@') {
            is_verbatim = true;
            advance(lexer);
        }

        while (lexer->lookahead == '$' && quote_count == 0) {
            advance(lexer);
            dollar_advanced++;
        }

        // A missing opening quote in `$text {value}"` can make recovery treat
        // the closing quote as the start of a string spanning the next statement.
        // Only do this for a nonempty hole. With `{}` the braces can be a block.
        // Keep the dollar as a separate token. Without an opening quote there
        // is no interpolation to push onto the scanner stack.
        if (dollar_advanced == 1 && !is_verbatim && valid_symbols[INTERPOLATION_REGULAR_START] &&
            is_id_start(lexer->lookahead)) {
            lexer->mark_end(lexer);
            while (is_id_continue(lexer->lookahead)) advance(lexer);
            while (is_line_space(lexer->lookahead)) advance(lexer);
            if (lexer->lookahead != '{') return false;
            advance(lexer);
            if (lexer->lookahead == '}') return false;
            while (lexer->lookahead != '}') {
                if (lexer->eof(lexer) || is_line_break(lexer->lookahead) || lexer->lookahead == '{') return false;
                advance(lexer);
            }
            lexer->result_symbol = INTERPOLATION_REGULAR_START;
            return true;
        }

        if (dollar_advanced > 0 && (lexer->lookahead == '"' || lexer->lookahead == '@')) {
            lexer->result_symbol = INTERPOLATION_REGULAR_START;
            Interpolation interpolation = {
                .dollar_count = dollar_advanced,
                .open_brace_count = 0,
                .quote_count = 0,
                .string_type = 0,
            };

            if (is_verbatim || lexer->lookahead == '@') {
                if (lexer->lookahead == '@') {
                    advance(lexer);
                    is_verbatim = true;
                }
                lexer->result_symbol = INTERPOLATION_VERBATIM_START;
                interpolation.string_type = VERBATIM;
            }

            lexer->mark_end(lexer);
            advance(lexer);

            if (lexer->lookahead == '"' && !is_verbatim) {
                advance(lexer);
                if (lexer->lookahead == '"') {
                    lexer->result_symbol = INTERPOLATION_RAW_START;
                    interpolation.string_type |= RAW;
                    array_push(&scanner->interpolation_stack, interpolation);
                } else {
                    // Exactly two quotes: an empty regular interpolated string, `$""`. It still
                    // needs an interpolation on the stack for the start and end quotes to use.
                    interpolation.string_type |= REGULAR;
                    array_push(&scanner->interpolation_stack, interpolation);
                }
            } else {
                interpolation.string_type |= REGULAR;
                array_push(&scanner->interpolation_stack, interpolation);
            }

            return true;
        }

        // `@"`: a plain verbatim string, which the grammar lexes itself. Only a string that hides
        // a branch-ending line (see `DirectiveLines`) is taken here; nothing else starts at `@"`.
        if (is_verbatim && dollar_advanced == 0 && lexer->lookahead == '"') {
            advance(lexer);
            if (scanner->if_depth == 0 || !verbatim_string_hides_directive(lexer)) return false;
            lexer->mark_end(lexer);
            lexer->result_symbol = SKIPPED_TEXT_HAZARD;
            return true;
        }
    }

    if (valid_symbols[INTERPOLATION_QUOTE] && !in_interpolated_text && scanner->interpolation_stack.size > 0) {
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        if (is_verbatim(current_interpolation) || is_regular(current_interpolation)) {
            if (lexer->lookahead == '"') {
                advance(lexer);
                current_interpolation->quote_count++;
            }
        } else {
            while (lexer->lookahead == '"') {
                advance(lexer);
                current_interpolation->quote_count++;
            }
        }

        lexer->result_symbol = INTERPOLATION_QUOTE;
        return current_interpolation->quote_count > 0;
    }

    if (valid_symbols[INTERPOLATION_QUOTE] && scanner->interpolation_stack.size > 0) {
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        // Verbatim or raw content that leaves an `#if` open (see `DirectiveLines`): the string
        // ends here, so it is a hazard as a plain string would be.
        if (lexer->lookahead == '"' && current_interpolation->directive_depth > 0 && scanner->if_depth > 0 &&
            (is_raw(current_interpolation) || is_verbatim(current_interpolation))) {
            advance(lexer);
            lexer->mark_end(lexer);
            lexer->result_symbol = SKIPPED_TEXT_HAZARD;
            return true;
        }

        if (is_raw(current_interpolation)) {
            while (lexer->lookahead == '"') {
                advance(lexer);
                quote_count++;
            }

            if (quote_count == current_interpolation->quote_count) {
                lexer->result_symbol = INTERPOLATION_QUOTE;
                (void)array_pop(&scanner->interpolation_stack);
                return true;
            }

            did_advance = quote_count > 0;
        } else if (lexer->lookahead == '"') {
            // A regular or verbatim string ends at ONE quote. Counting the whole run of quotes
            // (as a raw string must) misread a verbatim `""` escape that follows a hole or the
            // start quote: in `$@"a ""{t}"""` the `"""` after `{t}` counted three, matched
            // nothing, and the content then ran past the real end of the string.
            advance(lexer);
            if (!is_verbatim(current_interpolation) || lexer->lookahead != '"') {
                lexer->result_symbol = INTERPOLATION_QUOTE;
                (void)array_pop(&scanner->interpolation_stack);
                return true;
            }
            // `""` in a verbatim string is an escaped quote: both quotes are string content.
            advance(lexer);
            did_advance = true;
        }
    }

    // A brace token never starts after quotes taken above: those quotes are string content, and a
    // brace token here would span them (`$@"{a}""{b}"` read `""{` as the hole's brace).
    if (valid_symbols[INTERPOLATION_BRACE] && in_interpolated_text && scanner->interpolation_stack.size > 0 && !did_advance) {
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        // In a raw string, a hole opens with the LAST `$`-count braces of a run, and any braces
        // before them are content: in `$$"""{{{x}}}"""` the first `{` is text and `{{x}}` is the
        // hole. A shorter run is all content.
        if (is_raw(current_interpolation) && lexer->lookahead == '{') {
            uint8_t run = 0;
            while (lexer->lookahead == '{') {
                advance(lexer);
                if (run < UINT8_MAX) run++;
                if (run == 1) lexer->mark_end(lexer);
            }
            if (run == current_interpolation->dollar_count) {
                lexer->mark_end(lexer);
                current_interpolation->open_brace_count = run;
                current_interpolation->directive_line_start = false;
                lexer->result_symbol = INTERPOLATION_BRACE;
                return true;
            }
            if (run > current_interpolation->dollar_count) {
                // Just the first brace, which was marked above; the next scan starts one brace on.
                lexer->result_symbol = INTERPOLATION_STRING_CONTENT;
                return true;
            }
            // Too few braces for a hole: carry on reading content after them.
            did_advance = true;
        }

        while (!did_advance && lexer->lookahead == '{' && brace_advanced < current_interpolation->dollar_count) {
            advance(lexer);
            brace_advanced++;
        }

        if (brace_advanced > 0 && brace_advanced == current_interpolation->dollar_count &&
            (brace_advanced == 0 || lexer->lookahead != '{')) {
            current_interpolation->open_brace_count = brace_advanced;
            current_interpolation->directive_line_start = false;
            lexer->result_symbol = INTERPOLATION_BRACE;
            return true;
        }
    }

    if (valid_symbols[INTERPOLATION_BRACE] && !in_interpolated_text && scanner->interpolation_stack.size > 0 && !did_advance) {
        uint8_t brace_advanced = 0;
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);

        while (is_extras_space(lexer->lookahead)) {
            advance(lexer);
        }

        // A `/* */` comment in the hole, checked as anywhere else (see `DirectiveLines`); only here
        // because whitespace before `}` belongs to the brace token, so the general check above
        // does not run.
        if (lexer->lookahead == '/') {
            if (scanner->if_depth == 0) return false;
            return scan_hazard_comment(lexer);
        }

        while (lexer->lookahead == '}') {
            advance(lexer);
            brace_advanced++;

            if (brace_advanced == current_interpolation->open_brace_count) {
                current_interpolation->open_brace_count = 0;
                lexer->result_symbol = INTERPOLATION_BRACE;
                return true;
            }
        }

        return false;
    }

    if (in_interpolated_text && scanner->interpolation_stack.size > 0) {
        lexer->result_symbol = INTERPOLATION_STRING_CONTENT;
        Interpolation *current_interpolation = array_back(&scanner->interpolation_stack);
        // Verbatim and raw content can span lines: checked as a comment is (see `DirectiveLines`).
        bool multiline = is_raw(current_interpolation) || is_verbatim(current_interpolation);
        DirectiveLines lines = {current_interpolation->directive_depth,
                                current_interpolation->directive_line_start};

        while (lexer->lookahead) {
            if (multiline && scanner->if_depth > 0) {
                bool consumed;
                bool ends_branch = directive_lines_step(lexer, &lines, &consumed);
                current_interpolation->directive_depth = lines.depth > 255 ? 255 : (uint8_t)lines.depth;
                current_interpolation->directive_line_start = lines.line_start;
                if (ends_branch) {
                    lexer->mark_end(lexer);
                    lexer->result_symbol = SKIPPED_TEXT_HAZARD;
                    return true;
                }
                if (consumed) {
                    brace_advanced = 0;
                    did_advance = true;
                    continue;
                }
            }
            // top-down approach, first see if it's raw
            if (is_raw(current_interpolation)) {
                if (lexer->lookahead == '"') {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (lexer->lookahead == '"') {
                        advance(lexer);
                        uint8_t quote_advanced = 2;
                        while (lexer->lookahead == '"') {
                            quote_advanced++;
                            advance(lexer);
                        }
                        if (quote_advanced == current_interpolation->quote_count) {
                            return did_advance;
                        }
                    }
                }

                if (lexer->lookahead == '{') {
                    // Content ends before a run of braces long enough to open a hole (see the
                    // brace token above, which splits such a run); a shorter run is content.
                    lexer->mark_end(lexer);
                    uint8_t run = 0;
                    while (lexer->lookahead == '{') {
                        advance(lexer);
                        if (run < UINT8_MAX) run++;
                    }
                    if (run >= current_interpolation->dollar_count) {
                        return did_advance;
                    }
                    did_advance = true;
                    continue;
                }
            }

            // then verbatim, since it could be verbatim + raw, but run the raw branch first
            else if (is_verbatim(current_interpolation)) {
                if (lexer->lookahead == '"') {
                    lexer->mark_end(lexer);
                    advance(lexer);
                    if (lexer->lookahead == '"') {
                        advance(lexer);
                        continue;
                    }
                    return did_advance;
                }

                if (lexer->lookahead == '{') {
                    lexer->mark_end(lexer);

                    while (lexer->lookahead == '{' && brace_advanced < current_interpolation->open_brace_count) {
                        advance(lexer);
                        brace_advanced++;
                    }

                    if (brace_advanced == current_interpolation->open_brace_count &&
                        (brace_advanced == 0 || lexer->lookahead != '{')) {
                        return did_advance;
                    }
                    // `{{` is an escaped brace, and both braces are content. Take the second one
                    // here and start counting again, so a `{` straight after the escape can still
                    // open a hole: in `$"{{{x}}}"` the third `{` starts `{x}`. Without the reset
                    // `brace_advanced` stays at the limit, the third `{` is read as content too,
                    // and the hole's expression becomes string text.
                    if (lexer->lookahead == '{') {
                        advance(lexer);
                        brace_advanced = 0;
                        did_advance = true;
                        continue;
                    }
                }
            }

            // finally regular
            else if (is_regular(current_interpolation)) {
                if (lexer->lookahead == '\\' || lexer->lookahead == '\n' || lexer->lookahead == '"') {
                    lexer->mark_end(lexer);
                    return did_advance;
                }

                if (lexer->lookahead == '{') {
                    lexer->mark_end(lexer);

                    while (lexer->lookahead == '{' && brace_advanced < current_interpolation->open_brace_count) {
                        advance(lexer);
                        brace_advanced++;
                    }

                    if (brace_advanced == current_interpolation->open_brace_count &&
                        (brace_advanced == 0 || lexer->lookahead != '{')) { // if we're in a brace we're not allowed to
                                                                            // collect more than the open_brace_count
                        return did_advance;
                    }
                    // An escaped `{{`: see the verbatim branch above.
                    if (lexer->lookahead == '{') {
                        advance(lexer);
                        brace_advanced = 0;
                        did_advance = true;
                        continue;
                    }
                }
            }

            if (lexer->lookahead != '{') {
                brace_advanced = 0;
            }
            advance(lexer);
            did_advance = true;
        }

        lexer->mark_end(lexer);
        return did_advance;
    }

    return false;
}
