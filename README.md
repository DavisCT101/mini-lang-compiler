# Mini-lang Compiler

A compiler for **Mini-lang**, a small programming language of my own design, written in plain JavaScript with a web UI that shows the output of every compilation phase. The compiler translates Mini-lang source code to **x86-64 NASM assembly** through a three-address-code (TAC) intermediate representation.

> **Author:** Mucheke Davis Mwangi / CT101/G/22766/24
> **Course / Unit:** Computer Science  - Compiler Construction

---

## 1. Features

- Hand-written compiler with all required phases: lexical analysis, syntax analysis, semantic analysis, intermediate code generation, code optimization and target code generation.
- Reports lexical, syntax and semantic errors with line numbers.
- Interactive UI: one tab per phase (Tokens, AST, Semantic, TAC, Optimized, Assembly, Output).
- AST drawn as a graphical tree, with a text view as well.
- Side-by-side comparison of original and optimized intermediate code, with a log of every optimization applied.
- Generated assembly can be copied or downloaded and assembled with NASM + GCC.
- Built-in sample programs, including one with deliberate errors.

## 2. Tools used

| Tool | Purpose |
|------|---------|
| JavaScript (ES2020, browser) | Implementation of all compiler phases |
| HTML / CSS / inline SVG | User interface and AST tree drawing |
| NASM | Assembling the generated `.asm` file |
| GCC (`gcc -no-pie`) | Linking with the C library (`printf`, `scanf`) |

No compiler frameworks, parser generators (such as ANTLR, Yacc or Bison) or code-generation libraries are used. The lexer, parser, semantic analyzer, optimizer and code generator are all written by hand.

## 3. How to run

**Compiler UI**

1. Open `minilang.html` in any modern browser (no installation or server needed).
2. Choose a sample program or type your own in the editor.
3. If the program uses `read`, type the input values (space separated) in the input box.
4. Press **Compile & run** and browse the tabs to see each phase.

**Assemble and run the generated code (Linux x86-64)**

1. Open the **Assembly** tab and click **Download out.asm**.
2. Run:

```bash
nasm -f elf64 out.asm -o out.o
gcc -no-pie out.o -o out
./out
```

The **Output** tab shows the result of running the optimized TAC in a small virtual machine, which has the same semantics as the generated assembly.

## 4. Mini-lang specification

### 4.1 Data types
`int` (64-bit signed integer) and `float` (double precision).

### 4.2 Statements

| Feature | Syntax |
|---------|--------|
| Declaration | `int x;`  `float y;` |
| Initialization | `int x = 5;` |
| Assignment | `x = x + 1;` |
| Input | `read x;` |
| Output | `write x + 1;` |
| Conditional | `if (cond) { ... } else { ... }` (also `else if`) |
| Loop | `while (cond) { ... }` |
| Comment | `// text` |

### 4.3 Operators
- Arithmetic: `+  -  *  /`, unary `-`, parentheses
- Comparison: `<  >  <=  >=  ==  !=` (result is `int`: 1 or 0)

### 4.4 Rules
- `int / int` is integer division; mixing `int` and `float` gives `float`.
- An `int` can be assigned to a `float`, but a `float` cannot be assigned to an `int` (semantic error).
- Variables must be declared before use; one flat scope is used for the whole program.
- Every statement ends with `;`, and `if` / `while` bodies must use `{ }`.

### 4.5 Grammar (EBNF)

```
program    = { statement } ;
statement  = declaration | assignment | read | write | if | while ;
declaration= ( "int" | "float" ) IDENT [ "=" expr ] ";" ;
assignment = IDENT "=" expr ";" ;
read       = "read" IDENT ";" ;
write      = "write" expr ";" ;
if         = "if" "(" expr ")" block [ "else" ( if | block ) ] ;
while      = "while" "(" expr ")" block ;
block      = "{" { statement } "}" ;

expr       = additive { ( "<" | ">" | "<=" | ">=" | "==" | "!=" ) additive } ;
additive   = term { ( "+" | "-" ) term } ;
term       = unary { ( "*" | "/" ) unary } ;
unary      = "-" unary | primary ;
primary    = INT_LIT | FLOAT_LIT | IDENT | "(" expr ")" ;
```

Operator precedence, from highest to lowest: unary `-`, `* /`, `+ -`, comparisons.

## 5. Compiler phases

```
Source ─► Lexer ─► Tokens ─► Parser ─► AST ─► Semantic Analyzer ─► TAC ─► Optimizer ─► Code Generator ─► NASM
```

### a) Lexical analysis
Scans the source character by character and produces a token list (type, lexeme, line, column). Token types: `KEYWORD`, `IDENT`, `INT_LIT`, `FLOAT_LIT`, `OPERATOR`, `PUNCT`. Whitespace and comments are skipped. Unknown characters are reported as lexical errors.

### b) Syntax analysis
A **recursive-descent parser** that follows the grammar above and builds an **AST**. Syntax errors (missing `;`, `)`, `}`, unexpected tokens) are reported with line numbers, and the parser recovers so that several errors can be reported in one run.

### c) Semantic analysis
Walks the AST with a **symbol table** and annotates each expression with its type. It detects:
- use of undeclared variables;
- duplicate declarations;
- type mismatches (`float` assigned to `int`);
- float values used as conditions;
- division by a literal zero;
- warnings for variables that may be used before assignment.

### d) Intermediate code generation
The AST is translated into **three-address code** using temporaries (`t1`, `t2`, ...) and labels (`L1`, `L2`, ...). Control flow uses `ifFalse cond goto L` and `goto L`.

### e) Code optimization
Four techniques are implemented, and the UI shows the original and optimized code together with a log:
1. **Constant folding**: `t1 = 3 * 4` becomes `t1 = 12`.
2. **Constant propagation**: constant temporaries are substituted into later uses.
3. **Algebraic simplification**: `x * 1`, `x + 0` and `x - 0` become `x`.
4. **Copy merging and dead-code elimination**: `t4 = a + b; x = t4` becomes `x = a + b`, and unused temporaries are removed.

### f) Target code generation
The optimized TAC is translated to **NASM x86-64** (System V ABI). Integers use `rax`/`rcx` and floats use SSE (`xmm0`/`xmm1`, `addsd`, `divsd`, and so on). Every variable and temporary gets a 64-bit slot in `.bss`. Input and output call `scanf` and `printf` from libc.

## 6. Worked example

**Source**
```
int a = 10;
int b = 3 * 4 + 2;
float avg;
avg = (a + b) / 2.0;
write avg;
```

**Tokens** (first statement): `KEYWORD int`, `IDENT a`, `OPERATOR =`, `INT_LIT 10`, `PUNCT ;`

**AST** (last two statements)
```
Assign avg
└─ BinOp / : float
   ├─ BinOp + : int
   │  ├─ Var a : int
   │  └─ Var b : int
   └─ Float 2.0
Write
└─ Var avg : float
```

**Three-address code**
```
a = 10
t1 = 3 * 4
t2 = t1 + 2
b = t2
t3 = a + b
t4 = t3 / 2.0
avg = t4
write avg
```

**Optimized code**
```
a = 10
b = 14
t3 = a + b
avg = t3 / 2.0
write avg
```
Applied: constant folding (`3 * 4`, `12 + 2`), constant propagation, copy merging (`t4`), dead-code elimination (`t1`, `t2`).

**Assembly** (for `avg = t3 / 2.0`)
```asm
    ; avg = t3 / 2.0
    cvtsi2sd xmm0, qword [v_t3]
    movsd xmm1, [C0]
    divsd xmm0, xmm1
    movsd [v_avg], xmm0
```

**Output:** `12.000000`

## 7. Testing

| Test | Program feature | Expected result |
|------|-----------------|-----------------|
| Declarations and assignment | `int a = 10; float b; b = a * 2.5;` | `b = 25.0` |
| Basic operations | `+ - * /`, parentheses, unary minus | Correct values, integer division for `int / int` |
| `if / else` | `if (a < b) {...} else {...}` | Correct branch executes |
| `while` loop | sum of `i * 2` for `i = 1..5` | `sum = 30` |
| `read` / `write` | factorial of an input number | `6` gives `720` |
| Error detection | the "Errors" sample | Lexical, syntax and semantic errors listed with line numbers |

The first sample in the UI covers declarations, arithmetic, `if / else` and `while` in a single program.

## 8. Project structure

```
minilang.html   Complete compiler + UI (single file)
├─ lex()          Lexical analyzer
├─ parse()        Recursive-descent parser, produces the AST
├─ sem()          Semantic analyzer and symbol table
├─ gen()          TAC generator
├─ optimize()     Optimizer
├─ asm()          NASM code generator
├─ run()          TAC virtual machine (for the Output tab)
└─ UI             Phase tabs, error list, AST tree drawing
README.md       This file
```

## 9. Limitations

- Only `int` and `float`; no strings, arrays, functions, `&&`, `||` or `!`.
- A single global scope (no block-level scoping).
- Assembly targets Linux x86-64 with GCC; it was not designed for Windows or macOS.
- Variables and temporaries all live in memory (there is no register allocation).
