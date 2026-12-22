#!/usr/bin/env python3
"""Index top-level symbols in public/skilltree/*.js and print minimal excerpts.

The files wrap their real API in an anonymous IIFE, sometimes with a second
factory function passed to that IIFE. Those wrappers are not a nest: functions
declared directly inside them are the file's top-level API. A function nested
inside another function, including a nested IIFE, is omitted, so the index
stays the list an agent would jump to.

  python3 tools/skilltree-content/index_symbols.py
  python3 tools/skilltree-content/index_symbols.py --out /tmp/symbols.tsv
  python3 tools/skilltree-content/index_symbols.py --lookup getSupabase
  python3 tools/skilltree-content/index_symbols.py --pack auth.js:getSupabase
  python3 tools/skilltree-content/index_symbols.py --pack ginkgo-live-input.js:hitAt frameScope
  python3 tools/skilltree-content/index_symbols.py --pack ginkgo-live-input.js:hitAt,frameScope
  python3 tools/skilltree-content/index_symbols.py --root DIR --pack fixture.js:escapeHtml

Every non-minified `*.js` file directly under `public/skilltree/` is indexed,
including the Ginkgo modules `ginkgo-live.js`, the split `ginkgo-live-*.js`
modules, `ginkgo-render.js`, the split `ginkgo-render-*.js` modules, and
`ginkgo-scale.js`. Rows are deterministic: file, name, kind, start line, end
line, sorted by file then start. kind is function, class, or constant. A
constant is a top-level binding whose name is SCREAMING_SNAKE (BASE_URL,
MAX_LEN). *.min.js is skipped; it is generated and has no useful ranges.

`--lookup` prints one row per hit: file, name, kind, start, end, and a short
module role from the file's opening comment. Unknown names, including CSS ids
such as `#ginkgoTree`, are reported one per line. A lookup that found at least
one hit exits 0 even when other names missed.

`--pack` accepts `file:sym`, `file:sym1,sym2`, repeated `file:sym`, and bare
symbols after a `file:sym` (those bare names stay in that same file).
A CSS file, or any other file with no indexed symbols, is a clean success:
`--pack skilltree.css` and `--lookup skilltree.css` print a short note and
exit 0 instead of treating the filename as a missing symbol.
"""
import os
import sys
from collections import namedtuple

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_JS_ROOT = os.path.join(REPO_ROOT, "public", "skilltree")

USAGE = """\
usage:
  index_symbols.py [--root DIR] [--out PATH]
  index_symbols.py [--root DIR] [--lookup] NAME [NAME ...]
  index_symbols.py [--root DIR] --pack [--all] QUERY [QUERY ...]

QUERY is file:symbol, file:sym1,sym2, or a bare symbol. After a file:symbol,
a later bare name is resolved in that same file. A bare symbol with no file
context that matches more than one file exits 2 unless --all is set. With
the default root, paths are public/skilltree/<file>. --root points at a
fixture directory in tests.
"""

Symbol = namedtuple("Symbol", "path name kind start end")

# After these words, a following `/` starts a regular expression.
NON_VALUE_WORDS = {
    "return", "throw", "case", "void", "typeof", "delete", "new",
    "in", "of", "instanceof", "yield", "await", "else", "do",
    "extends", "switch", "if", "while", "for", "catch", "finally",
    "try", "import", "export", "default", "debugger", "break",
    "continue", "with", "class", "function", "async", "const",
    "let", "var",
}

# `(` after one of these is a statement header, not a call. A `/` after that
# `)` starts a regular expression (`if (ok) /}/`), not a division.
CONTROL_PAREN = {"if", "while", "for", "with", "switch", "catch"}


def is_key_constant(name):
    """True for SCREAMING_SNAKE bindings such as BASE_URL and MAX_LEN."""
    return bool(name) and name.isupper() and name[0].isalpha()


class PackError(Exception):
    """A context-pack query missed or was ambiguous. `code` is the exit status."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


class JsFile:
    """One JS file. Statement parsing records symbols; brace scanning skips nests."""

    def __init__(self, text, display_path):
        if text.startswith("\ufeff"):
            text = text[1:]
        self.s = text
        self.n = len(text)
        self.i = 0
        self.line = 1
        self.steps = 0
        self.display = display_path
        self.symbols = []
        # 0 at file scope. Only that scope's IIFE is a transparent wrapper.
        self.wrapper_depth = 0

    def parse_file(self):
        """Record every effectively-top-level symbol in this file."""
        self.parse_statements()
        return self.symbols

    def ch(self, k=0):
        j = self.i + k
        if j < 0 or j >= self.n:
            return ""
        return self.s[j]

    def eof(self):
        return self.i >= self.n

    def bump(self):
        """Advance one character. Raises if the scan stops making progress."""
        if self.i >= self.n:
            return ""
        ch = self.s[self.i]
        self.i += 1
        if ch == "\n":
            self.line += 1
        self.steps += 1
        if self.steps > self.n * 12 + 10000:
            raise RuntimeError(f"scanner stuck in {self.display} at line {self.line}")
        return ch

    def save(self):
        return self.i, self.line, self.steps

    def restore(self, mark):
        self.i, self.line, self.steps = mark

    def is_ident_start(self, ch=None):
        if ch is None:
            ch = self.ch()
        return bool(ch) and (ch.isalpha() or ch in "_$")

    def is_ident_part(self, ch):
        return bool(ch) and (ch.isalnum() or ch in "_$")

    def at_kw(self, word):
        """True when `word` is the next identifier, not a longer name."""
        end = self.i + len(word)
        if self.s.startswith(word, self.i) and (end >= self.n or not self.is_ident_part(self.s[end])):
            return True
        return False

    def peek_ident(self):
        j = self.i
        if j >= self.n or not self.is_ident_start(self.s[j]):
            return ""
        k = j + 1
        while k < self.n and self.is_ident_part(self.s[k]):
            k += 1
        return self.s[j:k]

    def read_ident(self):
        start = self.i
        if not self.is_ident_start():
            return ""
        self.bump()
        while self.is_ident_part(self.ch()):
            self.bump()
        return self.s[start:self.i]

    def consume_kw(self, word):
        if self.at_kw(word):
            self.i += len(word)
            return True
        return False

    def skip_ws_comments(self):
        """Skip whitespace and comments. Used between statements, not inside expressions."""
        while not self.eof():
            ch = self.ch()
            if ch in " \t\r\n":
                self.bump()
                continue
            if ch == "/" and self.ch(1) == "/":
                while not self.eof() and self.ch() != "\n":
                    self.bump()
                continue
            if ch == "/" and self.ch(1) == "*":
                self.bump()
                self.bump()
                while not self.eof() and not (self.ch() == "*" and self.ch(1) == "/"):
                    self.bump()
                if not self.eof():
                    self.bump()
                    self.bump()
                continue
            return

    def at_function_keyword(self):
        """True for `function` or `async function` without consuming either."""
        if self.at_kw("function"):
            return True
        if not self.at_kw("async"):
            return False
        mark = self.save()
        self.consume_kw("async")
        self.skip_ws_comments()
        ok = self.at_kw("function")
        self.restore(mark)
        return ok

    def record(self, name, kind, start, end):
        """Store one symbol. A SCREAMING_SNAKE function binding is a constant."""
        if not name:
            return
        if end < start:
            end = start
        if kind == "function" and is_key_constant(name):
            kind = "constant"
        self.symbols.append(Symbol(self.display, name, kind, start, end))

    def parse_statements(self):
        """Parse statements until `}` or EOF. The closing brace is left unconsumed."""
        while not self.eof():
            before = self.i
            self.skip_ws_comments()
            if self.eof() or self.ch() == "}":
                return
            self.parse_statement()
            if self.i == before:
                self.bump()

    def parse_statement(self):
        self.skip_ws_comments()
        if self.eof() or self.ch() == "}":
            return
        if self.at_kw("export"):
            self.parse_export()
            return
        if self.at_function_keyword():
            self.parse_function(wrapper=False)
            return
        if self.at_kw("class"):
            self.parse_class()
            return
        if self.at_kw("const") or self.at_kw("let") or self.at_kw("var"):
            self.parse_vars()
            return
        if self.at_kw("if"):
            self.parse_if()
            return
        if self.at_kw("for") or self.at_kw("while") or self.at_kw("switch") or self.at_kw("with"):
            self.read_ident()
            self.skip_ws_comments()
            if self.ch() == "(":
                self.scan_balanced("(")
            self.skip_ws_comments()
            self.parse_statement()
            return
        if self.at_kw("do"):
            self.parse_do()
            return
        if self.at_kw("try"):
            self.parse_try()
            return
        if self.at_kw("case") or self.at_kw("default"):
            self.read_ident()
            self.scan_expr({":", ";", "}"})
            if self.ch() == ":":
                self.bump()
            return
        if self.at_kw("return") or self.at_kw("throw") or self.at_kw("break") or self.at_kw("continue") or self.at_kw("debugger"):
            self.read_ident()
            self.skip_ws_comments()
            if self.ch() not in ";}" and not self.eof():
                self.scan_expr({";", "}"})
            if self.ch() == ";":
                self.bump()
            return
        if self.ch() == "{":
            self.bump()
            self.parse_statements()
            self.skip_ws_comments()
            if self.ch() == "}":
                self.bump()
            return
        if self.ch() == ";":
            self.bump()
            return
        if self.ch() == "(":
            self.parse_paren_statement()
            return
        self.scan_expr({";", "}"})
        if self.ch() == ";":
            self.bump()

    def parse_export(self):
        self.consume_kw("export")
        self.skip_ws_comments()
        if self.at_kw("default"):
            self.consume_kw("default")
            self.skip_ws_comments()
        if self.at_function_keyword():
            self.parse_function(wrapper=False)
            return
        if self.at_kw("class"):
            self.parse_class()
            return
        if self.at_kw("const") or self.at_kw("let") or self.at_kw("var"):
            self.parse_vars()
            return
        self.scan_expr({";", "}"})
        if self.ch() == ";":
            self.bump()

    def parse_if(self):
        self.consume_kw("if")
        self.skip_ws_comments()
        if self.ch() == "(":
            self.scan_balanced("(")
        self.parse_statement()
        self.skip_ws_comments()
        if self.at_kw("else"):
            self.consume_kw("else")
            self.parse_statement()

    def parse_do(self):
        self.consume_kw("do")
        self.parse_statement()
        self.skip_ws_comments()
        if self.at_kw("while"):
            self.consume_kw("while")
            self.skip_ws_comments()
            if self.ch() == "(":
                self.scan_balanced("(")
            if self.ch() == ";":
                self.bump()

    def parse_try(self):
        self.consume_kw("try")
        self.skip_ws_comments()
        self.parse_statement()
        self.skip_ws_comments()
        if self.at_kw("catch"):
            self.consume_kw("catch")
            self.skip_ws_comments()
            if self.ch() == "(":
                self.scan_balanced("(")
            self.parse_statement()
            self.skip_ws_comments()
        if self.at_kw("finally"):
            self.consume_kw("finally")
            self.parse_statement()

    def parse_paren_statement(self):
        """Statement starting with `(`.

        The file's own IIFE is transparent, and so is a factory function passed
        to that IIFE. A nested `(function () { ... })()` is an ordinary
        expression: its inner functions and constants are not indexed.
        """
        self.bump()
        self.skip_ws_comments()
        if self.wrapper_depth == 0 and self.at_function_keyword():
            self.wrapper_depth += 1
            try:
                self.parse_function(wrapper=True)
                self.skip_ws_comments()
                if self.ch() == "(":
                    self.parse_call_args(factory_wrapper=True)
                self.skip_ws_comments()
                if self.ch() == ")":
                    self.bump()
                self.skip_ws_comments()
                if self.ch() == "(":
                    self.parse_call_args(factory_wrapper=True)
                if self.ch() == ";":
                    self.bump()
            finally:
                self.wrapper_depth -= 1
            return
        self._scan("paren")
        self.skip_ws_comments()
        if self.ch() == "(":
            self.scan_balanced("(")
        if self.ch() == ";":
            self.bump()

    def parse_call_args(self, factory_wrapper):
        """Consume `(...)`. A factory function argument is parsed as a wrapper."""
        if self.ch() != "(":
            return
        self.bump()
        while not self.eof():
            before = self.i
            self.skip_ws_comments()
            if self.ch() == ")":
                self.bump()
                return
            if factory_wrapper and self.at_function_keyword():
                self.parse_function(wrapper=True)
            elif factory_wrapper and self.looks_like_arrow():
                self.consume_arrow_as_wrapper()
            else:
                self.scan_expr({",", ")"})
            self.skip_ws_comments()
            if self.ch() == ",":
                self.bump()
                continue
            if self.ch() == ")":
                self.bump()
                return
            if self.i == before:
                self.bump()

    def parse_function(self, wrapper, declared_name=None, start_line=None):
        """Parse a function. Wrappers are descended into; other bodies are skipped.

        Skipping the body is what keeps nested helpers out of the index. The
        wrapper exception is only the file IIFE and its factory argument.
        """
        if start_line is None:
            start_line = self.line
        if self.at_kw("async"):
            self.consume_kw("async")
            self.skip_ws_comments()
        self.consume_kw("function")
        self.skip_ws_comments()
        if self.ch() == "*":
            self.bump()
            self.skip_ws_comments()
        name = None
        if self.is_ident_start() and not self.at_kw("extends"):
            name = self.read_ident()
            self.skip_ws_comments()
        if self.ch() == "(":
            self.scan_balanced("(")
        self.skip_ws_comments()
        if self.ch() != "{":
            return
        if wrapper:
            self.bump()
            self.parse_statements()
            self.skip_ws_comments()
            end_line = self.line
            if self.ch() == "}":
                self.bump()
            # A named wrapper is still a symbol. Anonymous wrappers are not.
            if name and not declared_name:
                self.record(name, "function", start_line, end_line)
            return
        end_line = self.scan_block_from_brace()
        binding = declared_name or name
        if binding:
            self.record(binding, "function", start_line, end_line)

    def parse_class(self, start_line=None):
        if start_line is None:
            start_line = self.line
        self.consume_kw("class")
        self.skip_ws_comments()
        name = None
        if self.is_ident_start() and not self.at_kw("extends"):
            name = self.read_ident()
        self.scan_expr({"{", ";"})
        if self.ch() != "{":
            return
        end_line = self.scan_block_from_brace()
        if name:
            self.record(name, "class", start_line, end_line)

    def parse_vars(self):
        """`const` / `let` / `var`. Functions and arrows are indexed; other SCREAMING_SNAKE names are constants."""
        self.read_ident()
        while not self.eof():
            self.skip_ws_comments()
            if not self.is_ident_start():
                break
            start_line = self.line
            name = self.read_ident()
            self.skip_ws_comments()
            recorded = False
            if self.ch() == "=":
                self.bump()
                self.skip_ws_comments()
                if self.at_function_keyword():
                    self.parse_function(wrapper=False, declared_name=name, start_line=start_line)
                    recorded = True
                elif self.looks_like_arrow():
                    end_line = self.consume_arrow_body()
                    self.record(name, "function", start_line, end_line)
                    recorded = True
                else:
                    self.scan_expr({",", ";", "}"})
            if not recorded and is_key_constant(name):
                self.record(name, "constant", start_line, self.line)
            self.skip_ws_comments()
            if self.ch() == ",":
                self.bump()
                continue
            if self.ch() == ";":
                self.bump()
            break

    def looks_like_arrow(self):
        """True when the initializer is `async? (params) =>` or `async? name =>`."""
        mark = self.save()
        try:
            self.skip_ws_comments()
            if self.at_kw("async"):
                self.consume_kw("async")
                self.skip_ws_comments()
            if self.ch() == "(":
                self.scan_balanced("(")
            elif self.is_ident_start():
                self.read_ident()
            else:
                return False
            self.skip_ws_comments()
            return self.ch() == "=" and self.ch(1) == ">"
        finally:
            self.restore(mark)

    def consume_arrow_body(self):
        """Consume an arrow function. A brace body is skipped, not indexed inside."""
        self.skip_ws_comments()
        if self.at_kw("async"):
            self.consume_kw("async")
            self.skip_ws_comments()
        if self.ch() == "(":
            self.scan_balanced("(")
        elif self.is_ident_start():
            self.read_ident()
        self.skip_ws_comments()
        if self.ch() == "=" and self.ch(1) == ">":
            self.bump()
            self.bump()
        self.skip_ws_comments()
        if self.ch() == "{":
            return self.scan_block_from_brace()
        self.scan_expr({",", ";", "}"})
        return self.line

    def consume_arrow_as_wrapper(self):
        """A factory written as an arrow. A brace body is parsed; an expression body is skipped."""
        self.skip_ws_comments()
        if self.at_kw("async"):
            self.consume_kw("async")
            self.skip_ws_comments()
        if self.ch() == "(":
            self.scan_balanced("(")
        elif self.is_ident_start():
            self.read_ident()
        self.skip_ws_comments()
        if self.ch() == "=" and self.ch(1) == ">":
            self.bump()
            self.bump()
        self.skip_ws_comments()
        if self.ch() == "{":
            self.bump()
            self.parse_statements()
            self.skip_ws_comments()
            if self.ch() == "}":
                self.bump()
            return
        self.scan_expr({",", ")"})

    def scan_block_from_brace(self):
        """Consume `{ ... }` including the braces. Return the line of the closing brace.

        The body is not parsed, so nested functions inside it are not indexed.
        """
        if self.ch() != "{":
            return self.line
        self.bump()
        self._scan("brace")
        return self.line

    def scan_balanced(self, open_ch):
        """Consume a group that starts at `open_ch`, including its closer."""
        if self.ch() != open_ch:
            return
        self.bump()
        mode = {"(": "paren", "{": "brace", "[": "bracket"}[open_ch]
        self._scan(mode)

    def scan_expr(self, terminators):
        """Scan an expression and stop before a terminator at depth 0. Do not consume it."""
        self._scan("expr", terminators)

    def _skip_string(self, quote):
        self.bump()
        while not self.eof():
            ch = self.ch()
            if ch == "\\":
                self.bump()
                if not self.eof():
                    self.bump()
                continue
            if ch == "\n":
                return
            self.bump()
            if ch == quote:
                return

    def _skip_regex(self):
        """Consume a `/.../flags` literal. An unclosed one stops at the newline."""
        self.bump()
        in_class = False
        while not self.eof():
            ch = self.ch()
            if ch == "\\":
                self.bump()
                if not self.eof():
                    self.bump()
                continue
            if ch == "\n":
                return
            if ch == "[":
                in_class = True
            elif ch == "]":
                in_class = False
            elif ch == "/" and not in_class:
                self.bump()
                while self.ch() in "gimsuy":
                    self.bump()
                return
            self.bump()

    def _skip_template(self):
        """Consume a template literal. The opening backtick is already consumed.

        `${ ... }` is scanned as code so its braces do not close the outer block.
        """
        while not self.eof():
            ch = self.ch()
            if ch == "\\":
                self.bump()
                if not self.eof():
                    self.bump()
                continue
            if ch == "`":
                self.bump()
                return
            if ch == "$" and self.ch(1) == "{":
                self.bump()
                self.bump()
                self._scan("brace")
                continue
            self.bump()

    def _ignorable(self, depths_zero):
        """Skip whitespace and comments. Return whether a depth-0 newline was passed."""
        saw_nl = False
        while not self.eof():
            ch = self.ch()
            if ch in " \t\r":
                self.bump()
                continue
            if ch == "\n":
                self.bump()
                if depths_zero:
                    saw_nl = True
                continue
            if ch == "/" and self.ch(1) == "/":
                while not self.eof() and self.ch() != "\n":
                    self.bump()
                continue
            if ch == "/" and self.ch(1) == "*":
                self.bump()
                self.bump()
                while not self.eof() and not (self.ch() == "*" and self.ch(1) == "/"):
                    if self.ch() == "\n" and depths_zero:
                        saw_nl = True
                    self.bump()
                if not self.eof():
                    self.bump()
                    self.bump()
                continue
            return saw_nl
        return saw_nl

    def _continues_after_newline(self):
        """True when the next token can continue an expression across a newline.

        `a\\n+ b` and `foo\\n(bar)` stay one expression. An identifier, a
        literal, or `++` / `--` does not, when the previous line already ended
        on a value. A trailing `+` or `||` is handled by the caller: that line
        did not end on a value, so the next identifier stays in the expression.
        """
        ch = self.ch()
        if ch in "+-" and self.ch(1) == ch:
            return False
        if ch in "+-*/%&|^<>=?:.":
            return True
        if ch in "[(":
            return True
        return self.peek_ident() in ("in", "instanceof", "of")

    def _scan(self, mode, terminators=()):
        """Scan code until a block, group, or expression ends.

        `brace` / `paren` / `bracket` start just after the opener and consume the
        closer. `expr` stops before a terminator when every bracket depth is 0.
        Strings, comments, templates, and regular expressions hide brackets so a
        `{` inside a regex does not move the end of a function.
        """
        brace = 1 if mode == "brace" else 0
        paren = 1 if mode == "paren" else 0
        bracket = 1 if mode == "bracket" else 0
        # Why each `(` was opened, so the matching `)` can decide if `/` is a regex.
        paren_kinds = []
        prev_value = False
        prev_word = ""
        prev_dot = False
        while not self.eof():
            depths_zero = brace == 0 and paren == 0 and bracket == 0
            before_ws = self.save()
            saw_nl = self._ignorable(depths_zero)
            if self.eof():
                if mode == "expr" and saw_nl:
                    self.restore(before_ws)
                return
            ch = self.ch()
            if mode == "expr" and depths_zero:
                # A newline ends the expression only when the previous token was
                # a value and the next token cannot continue it. `1 +\\n2` stays
                # one expression because `+` is not a value. Rewind the newline
                # so the end line stays on the last token of the expression.
                ended = ch in terminators or not self._continues_after_newline()
                if saw_nl and prev_value and ended:
                    self.restore(before_ws)
                    return
                if ch in terminators:
                    return
            if ch in "'\"":
                self._skip_string(ch)
                prev_value = True
                prev_word = ""
                prev_dot = False
                continue
            if ch == "`":
                self.bump()
                self._skip_template()
                prev_value = True
                prev_word = ""
                prev_dot = False
                continue
            if ch == "/" and self.ch(1) not in "/*":
                if prev_value:
                    self.bump()
                    if self.ch() == "=":
                        self.bump()
                    prev_value = False
                else:
                    self._skip_regex()
                    prev_value = True
                prev_word = ""
                prev_dot = False
                continue
            if ch == "." and not self.ch(1).isdigit():
                # `obj.return` is a property, even though `return` is a keyword.
                prev_dot = True
                prev_value = False
                prev_word = ""
                self.bump()
                continue
            if self.is_ident_start(ch):
                word = self.read_ident()
                if prev_dot:
                    # `obj.catch` is a property, not the `catch` keyword, so the
                    # following `(` is a call and `/` after it stays division.
                    prev_value = True
                    prev_word = ""
                else:
                    prev_value = word not in NON_VALUE_WORDS
                    prev_word = word
                prev_dot = False
                continue
            if ch.isdigit() or (ch == "." and self.ch(1).isdigit()):
                self._skip_number()
                prev_value = True
                prev_word = ""
                prev_dot = False
                continue
            if ch in "+-" and self.ch(1) == ch:
                postfix = prev_value
                self.bump()
                self.bump()
                prev_value = postfix
                prev_word = ""
                prev_dot = False
                continue
            if ch == "{":
                brace += 1
                prev_value = False
                prev_word = ""
                prev_dot = False
                self.bump()
                continue
            if ch == "}":
                if mode == "brace" and brace == 1:
                    self.bump()
                    return
                if mode == "expr" and brace == 0:
                    return
                if brace > 0:
                    brace -= 1
                prev_value = True
                prev_word = ""
                prev_dot = False
                self.bump()
                continue
            if ch == "(":
                if prev_word in CONTROL_PAREN and not prev_dot:
                    paren_kinds.append("control")
                elif prev_value:
                    paren_kinds.append("call")
                else:
                    paren_kinds.append("group")
                paren += 1
                prev_value = False
                prev_word = ""
                prev_dot = False
                self.bump()
                continue
            if ch == ")":
                if mode == "paren" and paren == 1:
                    self.bump()
                    return
                if mode == "expr" and paren == 0 and ")" in terminators:
                    return
                kind = "group"
                if paren > 0:
                    paren -= 1
                    if paren_kinds:
                        kind = paren_kinds.pop()
                # A control header is not a value, so `if (ok) /}/` stays a regex.
                # A call or a group is a value, so `foo(1) / 2` stays division.
                prev_value = kind != "control"
                prev_word = ""
                prev_dot = False
                self.bump()
                continue
            if ch == "[":
                bracket += 1
                prev_value = False
                prev_word = ""
                prev_dot = False
                self.bump()
                continue
            if ch == "]":
                if mode == "bracket" and bracket == 1:
                    self.bump()
                    return
                if mode == "expr" and bracket == 0 and "]" in terminators:
                    return
                if bracket > 0:
                    bracket -= 1
                prev_value = True
                prev_word = ""
                prev_dot = False
                self.bump()
                continue
            prev_value = False
            prev_word = ""
            prev_dot = False
            self.bump()

    def _skip_number(self):
        if self.ch() == "0" and self.ch(1) in "xXoObB":
            self.bump()
            self.bump()
            while self.ch().isalnum() or self.ch() == "_":
                self.bump()
            return
        while self.ch().isdigit() or self.ch() in "._":
            self.bump()
        if self.ch() in "eE":
            self.bump()
            if self.ch() in "+-":
                self.bump()
            while self.ch().isdigit():
                self.bump()


def index_text(text, display_path):
    """Return the symbols in one JS source string."""
    return JsFile(text, display_path).parse_file()


def display_for(root, file_path):
    """Path printed to agents. The default tree keeps the public/skilltree prefix."""
    rel = os.path.relpath(file_path, root).replace(os.sep, "/")
    if os.path.abspath(root) == os.path.abspath(DEFAULT_JS_ROOT):
        return "public/skilltree/" + rel
    return rel


def disk_path(root, display):
    """Map a printed path back to a file under `root` or the repo."""
    if os.path.abspath(root) == os.path.abspath(DEFAULT_JS_ROOT):
        return os.path.join(REPO_ROOT, display)
    return os.path.join(root, display)


def index_tree(root):
    """Index every non-minified `*.js` file directly inside `root`, in a stable order."""
    root = os.path.abspath(root)
    if not os.path.isdir(root):
        raise SystemExit(f"index_symbols: not a directory: {root}")
    symbols = []
    names = sorted(os.listdir(root))
    for name in names:
        if not name.endswith(".js") or name.endswith(".min.js") or name.startswith("."):
            continue
        path = os.path.join(root, name)
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as handle:
            text = handle.read()
        symbols.extend(index_text(text, display_for(root, path)))
    symbols.sort(key=lambda item: (item.path, item.start, item.end, item.name, item.kind))
    unique = []
    seen = set()
    for item in symbols:
        key = (item.path, item.name, item.kind, item.start, item.end)
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique


def format_row(item):
    """One index row. Tabs, no padding, so the bytes stay stable."""
    return f"{item.path}\t{item.name}\t{item.kind}\t{item.start}\t{item.end}\n"


def module_role(disk):
    """Short role from the file's opening comment, or empty when none is present.

    Lookup prints this beside the path so an agent can tell the split
    ginkgo-live and ginkgo-render modules apart without opening them.
    """
    try:
        with open(disk, encoding="utf-8") as handle:
            lines = handle.read().splitlines()[:12]
    except OSError:
        return ""
    for raw in lines:
        text = raw.strip()
        if not text:
            continue
        if text.startswith("#!"):
            continue
        if text.startswith("/*"):
            text = text[2:]
        elif text.startswith("//"):
            text = text[2:]
        elif text.startswith("*"):
            text = text[1:]
        else:
            return ""
        text = text.replace("*/", "").strip()
        if text:
            return text[:96]
    return ""


def format_lookup_row(item, root):
    """One lookup hit: the index columns plus a concise module role."""
    role = module_role(disk_path(root, item.path))
    return format_row(item).rstrip("\n") + "\t" + role + "\n"


def expand_queries(queries):
    """Expand pack/lookup queries.

    `file:sym1,sym2` becomes two file-qualified names. A bare name after a
    `file:symbol` is resolved in that same file. A bare name with no file
    context stays bare so --pack can still report an ambiguous match.
    """
    expanded = []
    current_file = None
    for query in queries:
        if ":" in query:
            file_part, rest = query.split(":", 1)
            current_file = file_part
            names = [part.strip() for part in rest.split(",") if part.strip()]
            if not names:
                expanded.append(query)
                continue
            for name in names:
                expanded.append(file_part + ":" + name)
            continue
        if current_file:
            expanded.append(current_file + ":" + query)
        else:
            expanded.append(query)
    return expanded


def format_index(symbols):
    """Full index, with a one-line column header."""
    return "# file\tname\tkind\tstart\tend\n" + "".join(format_row(item) for item in symbols)


def file_matches(path, file_part):
    """True when `file_part` is the path or its file name."""
    file_part = file_part.replace("\\", "/")
    return path == file_part or path.endswith("/" + file_part)


def query_file_part(query):
    """File token from `file`, `file:symbol`, or a public/skilltree path."""
    text = (query or "").replace("\\", "/").strip()
    if not text:
        return ""
    if ":" in text:
        text = text.split(":", 1)[0]
    return text


def resolve_root_file(root, file_part):
    """Disk path and display path when `file_part` names a file under `root`."""
    if not file_part:
        return None
    file_part = file_part.replace("\\", "/")
    candidates = []
    if os.path.isabs(file_part):
        candidates.append(file_part)
    # A bare filename may live directly under root. A path with a directory
    # must resolve as written; falling back to the basename would hide a miss.
    if "/" not in file_part:
        candidates.append(os.path.join(root, file_part))
    else:
        candidates.append(os.path.join(root, file_part))
        if file_part.startswith("public/skilltree/"):
            candidates.append(os.path.join(root, file_part[len("public/skilltree/"):]))
    seen = set()
    for candidate in candidates:
        real = os.path.abspath(candidate)
        if real in seen:
            continue
        seen.add(real)
        if os.path.isfile(real):
            return real, display_for(root, real)
    return None


def file_symbol_count(symbols, display):
    """How many indexed symbols belong to `display`."""
    return sum(1 for item in symbols if item.path == display)


def unindexed_file_note(display):
    """Stdout note for a file the index does not cover."""
    return f"## {display} no indexed symbols\n"


def unindexed_file_query(symbols, root, query):
    """Display path when `query` names a file that exists and has no symbols.

    CSS files are never indexed. An empty or non-JS file is the same case.
    A JS file that does have symbols is not this case: a missing name in that
    file is still a miss.
    """
    file_part = query_file_part(query)
    resolved = resolve_root_file(root, file_part)
    if not resolved:
        return None
    _disk, display = resolved
    if file_symbol_count(symbols, display) == 0:
        return display
    # A bare CSS name is never a symbol, even if some other file used that text.
    if file_part.endswith(".css"):
        return display
    return None


def resolve_query(symbols, query):
    """Symbols for `file:name` or a bare name."""
    if ":" in query:
        file_part, name = query.split(":", 1)
        return [item for item in symbols if item.name == name and file_matches(item.path, file_part)]
    return [item for item in symbols if item.name == query]


def format_excerpt(disk, item):
    """One symbol with file line numbers. The header is the path an agent can reopen."""
    with open(disk, encoding="utf-8") as handle:
        lines = handle.read().splitlines()
    body = []
    for number in range(item.start, item.end + 1):
        text = lines[number - 1] if 1 <= number <= len(lines) else ""
        body.append(f"{number}|{text}")
    header = f"## {item.path}:{item.name} {item.kind} {item.start}-{item.end}"
    return header + "\n" + "\n".join(body) + "\n"


def pack_symbols(symbols, queries, root, include_all):
    """Excerpts for each query. Ambiguous bare names raise PackError(2)."""
    if not queries:
        raise PackError(2, "context pack: pass at least one file:symbol or symbol name")
    queries = expand_queries(queries)
    chunks = []
    for query in queries:
        unindexed = unindexed_file_query(symbols, root, query)
        if unindexed:
            chunks.append(unindexed_file_note(unindexed).rstrip("\n"))
            continue
        matches = resolve_query(symbols, query)
        if not matches:
            raise PackError(1, f"context pack: no symbol for {query}")
        if ":" not in query and len(matches) > 1 and not include_all:
            lines = [
                f"context pack: {query} matches {len(matches)} symbols; pass file:symbol or --all"
            ]
            lines.extend(
                f"{item.path}:{item.name} {item.kind} {item.start}-{item.end}" for item in matches
            )
            raise PackError(2, "\n".join(lines))
        for item in matches:
            chunks.append(format_excerpt(disk_path(root, item.path), item))
    return "\n".join(chunks)


def parse_cli(argv):
    """Split flags from names. Returns (root, out_path, mode, names, include_all)."""
    root = DEFAULT_JS_ROOT
    out_path = None
    mode = "index"
    names = []
    include_all = False
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg in ("-h", "--help"):
            return None
        if arg == "--root":
            if i + 1 >= len(argv):
                raise SystemExit(USAGE)
            root = argv[i + 1]
            i += 2
            continue
        if arg == "--out":
            if i + 1 >= len(argv):
                raise SystemExit(USAGE)
            out_path = argv[i + 1]
            i += 2
            continue
        if arg == "--lookup":
            mode = "lookup"
            i += 1
            continue
        if arg == "--pack":
            mode = "pack"
            i += 1
            continue
        if arg == "--all":
            include_all = True
            i += 1
            continue
        if arg.startswith("-"):
            raise SystemExit(USAGE)
        names.append(arg)
        i += 1
    if names and mode == "index":
        mode = "lookup"
    return root, out_path, mode, names, include_all


def emit(text, out_path):
    """Write `text` to `out_path`, or to stdout when no path was given."""
    if out_path:
        parent = os.path.dirname(os.path.abspath(out_path))
        if parent:
            os.makedirs(parent, exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as handle:
            handle.write(text)
        return
    sys.stdout.write(text)


def main(argv=None):
    """Build the index, look up names, or print a context pack. Returns an exit code."""
    if argv is None:
        argv = sys.argv[1:]
    parsed = parse_cli(argv)
    if parsed is None:
        sys.stdout.write(USAGE)
        return 0
    root, out_path, mode, names, include_all = parsed
    symbols = index_tree(root)
    if mode == "index":
        emit(format_index(symbols), out_path)
        return 0
    if mode == "lookup":
        if not names:
            print("index_symbols: --lookup needs a name", file=sys.stderr)
            return 2
        rows = []
        missing = []
        notes = []
        for name in expand_queries(names):
            unindexed = unindexed_file_query(symbols, root, name)
            if unindexed:
                notes.append(unindexed_file_note(unindexed))
                continue
            matches = resolve_query(symbols, name)
            if not matches:
                missing.append(name)
            rows.extend(matches)
        for name in missing:
            print("index_symbols: no symbol for " + name, file=sys.stderr)
        if not rows and not notes:
            return 1
        emit("".join(notes) + "".join(format_lookup_row(item, root) for item in rows), out_path)
        # Partial hits succeed: unknown CSS ids must not hide the symbols that matched.
        # A CSS file with no symbols is a hit of its own and also exits 0.
        return 0
    try:
        text = pack_symbols(symbols, names, root, include_all)
    except PackError as exc:
        print(exc.message, file=sys.stderr)
        return exc.code
    emit(text, out_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
