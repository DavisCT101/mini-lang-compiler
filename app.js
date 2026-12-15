const $ = (id) => document.getElementById(id),
    esc = (s) =>
        String(s).replace(
            /[&<>]/g,
            (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c],
        );
const KW = new Set([
    "int",
    "float",
    "read",
    "write",
    "if",
    "else",
    "while",
]),
    CMP = ["<", ">", "<=", ">=", "==", "!="];
const isNum = (s) => /^-?\d/.test(s),
    tyOf = (s, Y) =>
        isNum(s) ? (/[.eE]/.test(s) ? "float" : "int") : Y[s];
/* ---------- 1. LEXER ---------- */
function lex(src) {
    const toks = [],
        errs = [];
    let i = 0,
        line = 1,
        col = 1;
    const adv = () => {
        if (src[i] === "\n") {
            line++;
            col = 1;
        } else col++;
        i++;
    };
    while (i < src.length) {
        const c = src[i];
        if (/\s/.test(c)) {
            adv();
            continue;
        }
        if (c === "/" && src[i + 1] === "/") {
            while (i < src.length && src[i] !== "\n") adv();
            continue;
        }
        const L = line,
            C = col,
            rest = src.slice(i);
        let m, t;
        if ((m = rest.match(/^[A-Za-z_]\w*/)))
            t = KW.has(m[0]) ? "KEYWORD" : "IDENT";
        else if ((m = rest.match(/^\d+\.\d+|^\d+/)))
            t = m[0].includes(".") ? "FLOAT_LIT" : "INT_LIT";
        else if ((m = rest.match(/^(==|!=|<=|>=)/))) t = "OPERATOR";
        else if ("+-*/=<>".includes(c)) {
            m = [c];
            t = "OPERATOR";
        } else if ("(){};".includes(c)) {
            m = [c];
            t = "PUNCT";
        } else {
            errs.push({ msg: `Unexpected character '${c}'`, line: L, col: C });
            adv();
            continue;
        }
        toks.push({ t, v: m[0], line: L, col: C });
        for (let k = 0; k < m[0].length; k++) adv();
    }
    toks.push({ t: "EOF", v: "", line, col });
    return { toks, errs };
}
/* ---------- 2. PARSER (recursive descent) ---------- */
function parse(T) {
    let p = 0;
    const errs = [];
    const is = (v) =>
        T[p].t !== "EOF" && T[p].v === v && !/LIT|IDENT/.test(T[p].t);
    const found = () => (T[p].t === "EOF" ? "end of file" : `'${T[p].v}'`);
    const er = (m) => {
        throw { msg: m, line: T[p].line, col: T[p].col };
    };
    const ex = (v) => {
        if (is(v)) return T[p++];
        er(`Expected '${v}' but found ${found()}`);
    };
    const id = () =>
        T[p].t === "IDENT"
            ? T[p++]
            : er(`Expected identifier but found ${found()}`);
    const semi = () => {
        if (is(";")) p++;
        else {
            const q = T[p - 1] || T[0];
            errs.push({
                msg: `Expected ';' but found ${found()}`,
                line: q.line,
                col: q.col + q.v.length,
            });
        }
    };
    function stmt() {
        const t = T[p],
            line = t.line;
        if (is("int") || is("float")) {
            p++;
            const name = id().v;
            let init = null;
            if (is("=")) {
                p++;
                init = expr();
            }
            semi();
            return { k: "Decl", ty: t.v, name, init, line };
        }
        if (t.t === "IDENT") {
            p++;
            ex("=");
            const e = expr();
            semi();
            return { k: "Assign", name: t.v, e, line };
        }
        if (is("read")) {
            p++;
            const name = id().v;
            semi();
            return { k: "Read", name, line };
        }
        if (is("write")) {
            p++;
            const e = expr();
            semi();
            return { k: "Write", e, line };
        }
        if (is("if")) {
            p++;
            ex("(");
            const c = expr();
            ex(")");
            const a = block();
            let b = null;
            if (is("else")) {
                p++;
                b = is("if") ? [stmt()] : block();
            }
            return { k: "If", c, a, b, line };
        }
        if (is("while")) {
            p++;
            ex("(");
            const c = expr();
            ex(")");
            return { k: "While", c, body: block(), line };
        }
        er(`Unexpected token ${found()}`);
    }
    function safe(list) {
        const s = p;
        try {
            list.push(stmt());
        } catch (e) {
            errs.push(e);
            while (T[p].t !== "EOF" && !is("}")) {
                if (is(";")) {
                    p++;
                    break;
                }
                p++;
            }
            if (p === s && T[p].t !== "EOF") p++;
        }
    }
    function block() {
        ex("{");
        const b = [];
        while (!is("}") && T[p].t !== "EOF") safe(b);
        ex("}");
        return b;
    }
    const bin = (sub, ops) => () => {
        let l = sub();
        while (ops.some((o) => is(o))) {
            const o = T[p++];
            l = { k: "Bin", op: o.v, l, r: sub(), line: o.line };
        }
        return l;
    };
    function prim() {
        const t = T[p];
        if (t.t === "INT_LIT" || t.t === "FLOAT_LIT") {
            p++;
            return {
                k: "Num",
                v: t.v,
                ty: t.t === "INT_LIT" ? "int" : "float",
                line: t.line,
            };
        }
        if (t.t === "IDENT") {
            p++;
            return { k: "Var", name: t.v, line: t.line };
        }
        if (is("(")) {
            p++;
            const e = expr();
            ex(")");
            return e;
        }
        er(`Expected expression but found ${found()}`);
    }
    function unary() {
        if (is("-")) {
            const l = T[p++].line;
            return { k: "Neg", e: unary(), line: l };
        }
        return prim();
    }
    const term = bin(unary, ["*", "/"]),
        add = bin(term, ["+", "-"]),
        expr = bin(add, CMP);
    const body = [];
    while (T[p].t !== "EOF") safe(body);
    return { ast: { k: "Program", body }, errs };
}
function tree(n) {
    switch (n.k) {
        case "Program":
            return ["Program", n.body.map(tree)];
        case "Decl":
            return [`Decl ${n.ty} ${n.name}`, n.init ? [tree(n.init)] : []];
        case "Assign":
            return [`Assign ${n.name}`, [tree(n.e)]];
        case "Read":
            return [`Read ${n.name}`, []];
        case "Write":
            return ["Write", [tree(n.e)]];
        case "If":
            return [
                "If",
                [
                    ["condition", [tree(n.c)]],
                    ["then", n.a.map(tree)],
                    ...(n.b ? [["else", n.b.map(tree)]] : []),
                ],
            ];
        case "While":
            return [
                "While",
                [
                    ["condition", [tree(n.c)]],
                    ["body", n.body.map(tree)],
                ],
            ];
        case "Bin":
            return [
                `BinOp ${n.op}${n.ty ? " : " + n.ty : ""}`,
                [tree(n.l), tree(n.r)],
            ];
        case "Neg":
            return ["Neg", [tree(n.e)]];
        case "Num":
            return [`${n.ty === "int" ? "Int" : "Float"} ${n.v}`, []];
        case "Var":
            return [`Var ${n.name}${n.ty ? " : " + n.ty : ""}`, []];
    }
}
function draw([l, k], pre = "", last = true, root = true) {
    let s = root ? l + "\n" : pre + (last ? "└─ " : "├─ ") + l + "\n";
    const np = root ? "" : pre + (last ? "   " : "│  ");
    k.forEach((c, i) => (s += draw(c, np, i == k.length - 1, false)));
    return s;
}
function svgTree(root) {
    const H = 28,
        GY = 60,
        W = (l) => Math.max(56, l.length * 7.2 + 18);
    const lay = (n, d) => {
        const [l, k] = n,
            kids = k.map((c) => lay(c, d + 1)),
            w = W(l),
            sub = kids.reduce((s, c) => s + c.sw, 0);
        return { l, d, kids, w, sub, sw: Math.max(w + 16, sub) };
    };
    const T = lay(root, 0);
    let md = 0,
        lines = "",
        nodes = "";
    const place = (n, x0) => {
        n.x = x0 + n.sw / 2;
        let x = x0 + (n.sw - n.sub) / 2;
        n.kids.forEach((c) => {
            place(c, x);
            x += c.sw;
        });
    };
    place(T, 0);
    const draw = (n) => {
        md = Math.max(md, n.d);
        const y = n.d * GY + 16,
            l = n.l;
        n.kids.forEach((c) => {
            const cy = c.d * GY + 16,
                m = (y + H + cy) / 2;
            lines += `<path d="M${n.x} ${y + H}C${n.x} ${m},${c.x} ${m},${c.x} ${cy}" style="fill:none;stroke:var(--mut);stroke-width:1.2"/>`;
            draw(c);
        });
        const g = /^(condition|then|else|body)$/.test(l),
            op = /^(BinOp|Neg)/.test(l),
            lf = /^(Int|Float|Var) /.test(l);
        const st = g
            ? "fill:none;stroke:var(--mut);stroke-dasharray:4 3"
            : op
                ? "fill:rgba(230,140,0,.18);stroke:#e08a00"
                : lf
                    ? "fill:rgba(46,160,67,.18);stroke:#2ea043"
                    : "fill:rgba(47,111,237,.16);stroke:#2f6fed";
        nodes += `<rect x="${n.x - n.w / 2}" y="${y}" width="${n.w}" height="${H}" rx="${lf ? 14 : 6}" style="${st};stroke-width:1.3"/><text x="${n.x}" y="${y + 18}" text-anchor="middle" style="fill:var(--fg);font:12px ui-monospace,Menlo,monospace">${esc(l)}</text>`;
    };
    draw(T);
    const w = Math.ceil(T.sw),
        h = md * GY + H + 32;
    return `<div class="scroll" style="max-height:600px"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${lines}${nodes}</svg></div>`;
}
/* ---------- 3. SEMANTIC ANALYSIS ---------- */
function sem(ast) {
    const S = {},
        errs = [],
        warns = [],
        E = (n, m) => errs.push({ msg: m, line: n.line });
    const ty = (e) => {
        switch (e.k) {
            case "Num":
                return e.ty;
            case "Var": {
                const s = S[e.name];
                if (!s) {
                    E(e, `Variable '${e.name}' is used but not declared`);
                    return (e.ty = "err");
                }
                if (!s.init && !s.w) {
                    s.w = 1;
                    warns.push({
                        msg: `Variable '${e.name}' may be used before it is assigned`,
                        line: e.line,
                    });
                }
                return (e.ty = s.ty);
            }
            case "Neg":
                return (e.ty = ty(e.e));
            case "Bin": {
                const a = ty(e.l),
                    b = ty(e.r);
                if (a === "err" || b === "err") return (e.ty = "err");
                if (e.op === "/" && e.r.k === "Num" && +e.r.v === 0)
                    E(e, "Division by zero");
                return (e.ty = CMP.includes(e.op)
                    ? "int"
                    : a === "float" || b === "float"
                        ? "float"
                        : "int");
            }
        }
    };
    const compat = (n, name, tt) => {
        if (tt === "float" && S[name].ty === "int")
            E(
                n,
                `Type mismatch: cannot assign a float value to int variable '${name}'`,
            );
    };
    const walk = (l) =>
        l.forEach((n) => {
            switch (n.k) {
                case "Decl": {
                    const t = n.init ? ty(n.init) : null;
                    if (S[n.name])
                        E(
                            n,
                            `Variable '${n.name}' already declared on line ${S[n.name].line}`,
                        );
                    else {
                        S[n.name] = { ty: n.ty, line: n.line, init: !!n.init };
                        if (t) compat(n, n.name, t);
                    }
                    break;
                }
                case "Assign": {
                    const t = ty(n.e);
                    if (!S[n.name])
                        E(n, `Assignment to undeclared variable '${n.name}'`);
                    else {
                        compat(n, n.name, t);
                        S[n.name].init = true;
                    }
                    break;
                }
                case "Read":
                    if (!S[n.name]) E(n, `Variable '${n.name}' is not declared`);
                    else S[n.name].init = true;
                    break;
                case "Write":
                    ty(n.e);
                    break;
                case "If":
                case "While":
                    if (ty(n.c) === "float")
                        E(n, "Condition must be int/boolean, found float");
                    walk(n.a || n.body);
                    if (n.b) walk(n.b);
            }
        });
    walk(ast.body);
    return { S, errs, warns };
}
/* ---------- 4. INTERMEDIATE CODE (TAC) ---------- */
const fmt = (i) =>
    i.op === "label"
        ? i.r + ":"
        : i.op === "goto"
            ? "goto " + i.r
            : i.op === "ifFalse"
                ? `ifFalse ${i.a} goto ${i.r}`
                : i.op === "read"
                    ? "read " + i.r
                    : i.op === "write"
                        ? "write " + i.a
                        : i.op === "="
                            ? `${i.r} = ${i.a}`
                            : `${i.r} = ${i.a} ${i.op} ${i.b}`;
function gen(ast, syms) {
    const code = [];
    let tc = 0,
        lc = 0;
    const T = (t) => {
        const n = "t" + ++tc;
        syms[n] = t;
        return n;
    },
        L = () => "L" + ++lc,
        em = (i) => code.push(i);
    const ex = (e) => {
        switch (e.k) {
            case "Num":
                return e.v;
            case "Var":
                return e.name;
            case "Neg": {
                const a = ex(e.e),
                    t = T(e.ty);
                em({ op: "-", a: "0", b: a, r: t });
                return t;
            }
            case "Bin": {
                const a = ex(e.l),
                    b = ex(e.r),
                    t = T(e.ty);
                em({ op: e.op, a, b, r: t });
                return t;
            }
        }
    };
    const st = (l) =>
        l.forEach((n) => {
            switch (n.k) {
                case "Decl":
                    if (n.init) em({ op: "=", a: ex(n.init), r: n.name });
                    break;
                case "Assign":
                    em({ op: "=", a: ex(n.e), r: n.name });
                    break;
                case "Read":
                    em({ op: "read", r: n.name });
                    break;
                case "Write":
                    em({ op: "write", a: ex(n.e) });
                    break;
                case "If": {
                    const c = ex(n.c),
                        le = L(),
                        ld = n.b ? L() : le;
                    em({ op: "ifFalse", a: c, r: le });
                    st(n.a);
                    if (n.b) {
                        em({ op: "goto", r: ld });
                        em({ op: "label", r: le });
                        st(n.b);
                    }
                    em({ op: "label", r: ld });
                    break;
                }
                case "While": {
                    const ls = L(),
                        le = L();
                    em({ op: "label", r: ls });
                    const c = ex(n.c);
                    em({ op: "ifFalse", a: c, r: le });
                    st(n.body);
                    em({ op: "goto", r: ls });
                    em({ op: "label", r: le });
                }
            }
        });
    st(ast.body);
    return code;
}
/* ---------- 5. OPTIMIZER: constant folding/propagation, algebraic simplification, copy merging, dead-code elimination ---------- */
function optimize(code, Y) {
    const log = [];
    let c = code.map((i) => ({ ...i }));
    const K = {};
    const num = (v, t) => {
        if (t === "int") return String(Math.trunc(v));
        let s = String(v);
        return /[.eE]/.test(s) ? s : s + ".0";
    };
    c.forEach((i, n) => {
        const o = fmt(i);
        if (i.a !== undefined && K[i.a] !== undefined) i.a = K[i.a];
        if (i.b !== undefined && K[i.b] !== undefined) i.b = K[i.b];
        if (i.b !== undefined && isNum(i.a) && isNum(i.b)) {
            const a = +i.a,
                b = +i.b,
                t = Y[i.r];
            let r;
            if (CMP.includes(i.op))
                r = +{
                    "<": a < b,
                    ">": a > b,
                    "<=": a <= b,
                    ">=": a >= b,
                    "==": a == b,
                    "!=": a != b,
                }[i.op];
            else if (i.op === "/") {
                if (b !== 0) r = a / b;
            } else r = { "+": a + b, "-": a - b, "*": a * b }[i.op];
            if (r !== undefined) {
                const v = CMP.includes(i.op) ? String(r) : num(r, t);
                Object.assign(i, { op: "=", a: v, b: undefined });
                log.push(`Constant folding: ${o}  →  ${fmt(i)}`);
            }
        } else if (
            i.b !== undefined &&
            Y[i.r] === tyOf(i.a, Y) &&
            ((i.op === "*" && (i.b === "1" || i.a === "1")) ||
                (i.op === "+" && (i.b === "0" || i.a === "0")) ||
                (i.op === "-" && i.b === "0"))
        ) {
            const keep =
                (i.op === "*" && i.a === "1") || (i.op === "+" && i.a === "0")
                    ? i.b
                    : i.a;
            Object.assign(i, { op: "=", a: keep, b: undefined });
            log.push(`Algebraic simplification: ${o}  →  ${fmt(i)}`);
        }
        if (i.op === "=" && /^t\d+$/.test(i.r) && isNum(i.a)) {
            K[i.r] = i.a;
            log.push(
                `Constant propagation: ${i.r} replaced by ${i.a} in later uses`,
            );
        }
    });
    const uses = (n) =>
        c.reduce((s, i) => s + (i.a === n) + (i.b === n), 0);
    for (let n = 0; n < c.length - 1; n++) {
        const i = c[n],
            j = c[n + 1];
        if (
            /^t\d+$/.test(i.r) &&
            i.op !== "label" &&
            i.op !== "goto" &&
            i.op !== "ifFalse" &&
            i.op !== "read" &&
            i.op !== "write" &&
            j.op === "=" &&
            j.a === i.r &&
            uses(i.r) === 1 &&
            Y[j.r] === Y[i.r]
        ) {
            log.push(
                `Copy merging: ${fmt(i)}; ${fmt(j)}  →  ${j.r} = ${i.b !== undefined ? i.a + " " + i.op + " " + i.b : i.a}`,
            );
            i.r = j.r;
            c.splice(n + 1, 1);
        }
    }
    for (let ch = 1; ch;) {
        ch = 0;
        c = c.filter((i) => {
            if (
                /^t\d+$/.test(i.r) &&
                !["label", "goto", "ifFalse", "read", "write"].includes(i.op) &&
                uses(i.r) === 0
            ) {
                log.push(`Dead code elimination: removed ${fmt(i)}`);
                ch = 1;
                return false;
            }
            return true;
        });
    }
    return { code: c, log: [...new Set(log)] };
}
/* ---------- 6. TARGET CODE: NASM x86-64 (Linux, link with gcc) ---------- */
function asm(code, Y) {
    const L = [],
        pool = {},
        cl = (s) => pool[s] || (pool[s] = "C" + Object.keys(pool).length),
        E = (s) => s.split("\n").forEach((x) => L.push("    " + x.trim()));
    const isF = (s) => tyOf(s, Y) === "float",
        lI = (s, r) => (isNum(s) ? `mov ${r}, ${s}` : `mov ${r}, [v_${s}]`);
    const lF = (s, x) =>
        isNum(s)
            ? isF(s)
                ? `movsd ${x}, [${cl(s)}]`
                : `mov rax, ${s}\ncvtsi2sd ${x}, rax`
            : isF(s)
                ? `movsd ${x}, [v_${s}]`
                : `cvtsi2sd ${x}, qword [v_${s}]`;
    const used = new Set(),
        cc = {
            "<": ["l", "b"],
            ">": ["g", "a"],
            "<=": ["le", "be"],
            ">=": ["ge", "ae"],
            "==": ["e", "e"],
            "!=": ["ne", "ne"],
        };
    code.forEach((i) => {
        [i.a, i.b].forEach((x) => x && !isNum(x) && used.add(x));
        if (!["label", "goto", "ifFalse"].includes(i.op)) used.add(i.r);
    });
    L.push("main:");
    E("push rbp\nmov rbp, rsp");
    for (const i of code) {
        if (i.op === "label") {
            L.push(i.r + ":");
            continue;
        }
        L.push("    ; " + fmt(i));
        if (i.op === "goto") E("jmp " + i.r);
        else if (i.op === "ifFalse")
            E(lI(i.a, "rax") + `\ncmp rax, 0\nje ${i.r}`);
        else if (i.op === "read")
            E(
                `lea rdi, [${Y[i.r] === "float" ? "fmt_rf" : "fmt_ri"}]\nlea rsi, [v_${i.r}]\nxor eax, eax\ncall scanf wrt ..plt`,
            );
        else if (i.op === "write")
            E(
                isF(i.a)
                    ? lF(i.a, "xmm0") +
                    "\nlea rdi, [fmt_f]\nmov eax, 1\ncall printf wrt ..plt"
                    : lI(i.a, "rsi") +
                    "\nlea rdi, [fmt_i]\nxor eax, eax\ncall printf wrt ..plt",
            );
        else if (i.op === "=")
            E(
                Y[i.r] === "float"
                    ? lF(i.a, "xmm0") + `\nmovsd [v_${i.r}], xmm0`
                    : lI(i.a, "rax") + `\nmov [v_${i.r}], rax`,
            );
        else if (CMP.includes(i.op)) {
            const f = isF(i.a) || isF(i.b);
            E(
                f
                    ? lF(i.a, "xmm0") +
                    "\n" +
                    lF(i.b, "xmm1") +
                    `\ncomisd xmm0, xmm1\nset${cc[i.op][1]} al`
                    : lI(i.a, "rax") +
                    "\n" +
                    lI(i.b, "rcx") +
                    `\ncmp rax, rcx\nset${cc[i.op][0]} al`,
            );
            E(`movzx rax, al\nmov [v_${i.r}], rax`);
        } else if (Y[i.r] === "float")
            E(
                lF(i.a, "xmm0") +
                "\n" +
                lF(i.b, "xmm1") +
                `\n${{ "+": "addsd", "-": "subsd", "*": "mulsd", "/": "divsd" }[i.op]} xmm0, xmm1\nmovsd [v_${i.r}], xmm0`,
            );
        else
            E(
                lI(i.a, "rax") +
                "\n" +
                lI(i.b, "rcx") +
                "\n" +
                {
                    "+": "add rax, rcx",
                    "-": "sub rax, rcx",
                    "*": "imul rax, rcx",
                    "/": "cqo\nidiv rcx",
                }[i.op] +
                `\nmov [v_${i.r}], rax`,
            );
    }
    E("xor eax, eax\npop rbp\nret");
    const head = [
        "default rel",
        "extern printf, scanf",
        "global main",
        "",
        "section .data",
        'fmt_i  db "%ld", 10, 0',
        'fmt_f  db "%f", 10, 0',
        'fmt_ri db "%ld", 0',
        'fmt_rf db "%lf", 0',
        ...Object.entries(pool).map(([v, l]) => `${l} dq ${v}`),
        "",
        "section .bss",
        ...[...used].map((v) => `v_${v} resq 1`),
        "",
        "section .text",
    ];
    return head
        .concat(L, [
            "",
            "section .note.GNU-stack noalloc noexec nowrite progbits",
        ])
        .join("\n");
}
/* ---------- 7. EXECUTION (TAC virtual machine, mirrors the generated assembly) ---------- */
function run(code, Y, inp) {
    const lb = {},
        env = {},
        out = [],
        q = [...inp];
    code.forEach((i, n) => i.op === "label" && (lb[i.r] = n));
    const v = (s) => (isNum(s) ? parseFloat(s) : (env[s] ?? 0));
    let pc = 0,
        steps = 0;
    while (pc < code.length) {
        if (++steps > 200000) {
            out.push("[stopped: step limit reached - infinite loop?]");
            break;
        }
        const i = code[pc++];
        switch (i.op) {
            case "label":
                break;
            case "goto":
                pc = lb[i.r];
                break;
            case "ifFalse":
                if (!v(i.a)) pc = lb[i.r];
                break;
            case "read": {
                let x = parseFloat(q.shift());
                if (isNaN(x)) x = 0;
                env[i.r] = Y[i.r] === "int" ? Math.trunc(x) : x;
                break;
            }
            case "write":
                out.push(
                    tyOf(i.a, Y) === "float" ? v(i.a).toFixed(6) : String(v(i.a)),
                );
                break;
            case "=":
                env[i.r] = Y[i.r] === "int" ? Math.trunc(v(i.a)) : v(i.a);
                break;
            default: {
                const a = v(i.a),
                    b = v(i.b);
                let r;
                if (CMP.includes(i.op))
                    r = +{
                        "<": a < b,
                        ">": a > b,
                        "<=": a <= b,
                        ">=": a >= b,
                        "==": a == b,
                        "!=": a != b,
                    }[i.op];
                else if (i.op === "/") {
                    if (Y[i.r] === "int") {
                        if (b === 0) {
                            out.push("[runtime error: division by zero]");
                            return out;
                        }
                        r = Math.trunc(a / b);
                    } else r = a / b;
                } else r = { "+": a + b, "-": a - b, "*": a * b }[i.op];
                env[i.r] = r;
            }
        }
    }
    return out;
}
/* ---------- UI ---------- */
const EX = {
    "Demo: declarations, arithmetic, if/else, while": `// Mini-lang demo
int a = 10;
int b = 3 * 4 + 2;      // constant folding
float avg;
int i = 1;
int sum = 0;

avg = (a + b) / 2.0;
write avg;

if (a < b) {
  write b - a;
} else {
  write a - b;
}

while (i <= 5) {
  sum = sum + i * 2;
  i = i + 1;
}
write sum;
`,
    "Factorial (uses read)": `int n;
int f = 1;
read n;
while (n > 1) {
  f = f * n;
  n = n - 1;
}
write f;
`,
    "Errors: lexical, syntax, semantic": `int x = 5;
int y = 2.5;
z = x + 1;
float x;
int w = x @ 2;
write x
if (x > 1 { write x; }
`,
};
const TABS = [
    "Tokens",
    "AST",
    "Semantic",
    "TAC",
    "Optimized",
    "Assembly",
    "Output",
];
let cur = "Tokens",
    P = {};
$("ex").innerHTML = Object.keys(EX)
    .map((k) => `<option>${esc(k)}</option>`)
    .join("");
$("ex").onchange = () => {
    $("src").value = EX[$("ex").value];
    $("inp").value = $("ex").value.startsWith("Fact") ? "6" : "";
    compile();
};
$("go").onclick = compile;
function tacHtml(c) {
    return c
        .map(
            (i, n) =>
                String(n + 1).padStart(3) +
                "  " +
                (i.op === "label" ? "" : "    ") +
                esc(fmt(i)),
        )
        .join("\n");
}
function compile() {
    const src = $("src").value,
        errs = [],
        ph = {},
        add = (p, a) => a.forEach((e) => errs.push({ p, ...e })),
        sk =
            '<p class="mut">Skipped because an earlier phase reported errors.</p>';
    P = {};
    [
        "Tokens",
        "AST",
        "Semantic",
        "TAC",
        "Optimized",
        "Assembly",
        "Output",
    ].forEach((t) => (P[t] = sk));
    const lx = lex(src);
    add("Lexical", lx.errs);
    ph.Lexical = lx.errs.length ? "fail" : "ok";
    P.Tokens = `<div class="scroll"><table><tr><th>#</th><th>Type</th><th>Lexeme</th><th>Line:Col</th></tr>${lx.toks
        .filter((t) => t.t !== "EOF")
        .map(
            (t, i) =>
                `<tr><td>${i + 1}</td><td>${t.t}</td><td>${esc(t.v)}</td><td>${t.line}:${t.col}</td></tr>`,
        )
        .join("")}</table></div>`;
    const pr = parse(lx.toks);
    add("Syntax", pr.errs);
    ph.Syntax = pr.errs.length ? "fail" : "ok";
    const stop = (n) =>
        ["Semantic", "IR / TAC", "Optimize", "Codegen", "Execute"]
            .slice(n)
            .forEach((k) => (ph[k] = "skip"));
    let warns = [];
    const draw2 = () =>
        (P.AST = `<p class="mut">Blue = statements, orange = operators, green = operands, dashed = grouping. Left/right children of an operator are its left/right operands. Types appear after semantic analysis.</p>${svgTree(tree(pr.ast))}<details><summary class="mut">Text view</summary><pre>${esc(draw(tree(pr.ast)))}</pre></details>`);
    draw2();
    if (lx.errs.length || pr.errs.length) {
        stop(0);
    } else {
        const sm = sem(pr.ast);
        add("Semantic", sm.errs);
        warns = sm.warns;
        ph.Semantic = sm.errs.length ? "fail" : "ok";
        draw2();
        P.Semantic =
            `<div class="scroll"><table><tr><th>Name</th><th>Type</th><th>Declared (line)</th></tr>${Object.entries(
                sm.S,
            )
                .map(
                    ([k, s]) =>
                        `<tr><td>${k}</td><td>${s.ty}</td><td>${s.line}</td></tr>`,
                )
                .join("")}</table></div>` +
            (sm.errs.length
                ? ""
                : '<p class="e" style="color:var(--ok)">No semantic errors: declarations, types and assignments are consistent.</p>');
        if (sm.errs.length) stop(1);
        else {
            const Y = {};
            Object.entries(sm.S).forEach(([k, s]) => (Y[k] = s.ty));
            const tac = gen(pr.ast, Y);
            ph["IR / TAC"] = "ok";
            P.TAC = `<p class="mut">Three-address code (t1, t2… are compiler temporaries, L1… are labels).</p><pre>${tacHtml(tac)}</pre>`;
            const op = optimize(tac, Y);
            ph.Optimize = "ok";
            P.Optimized = `<div class="two"><div><h3>Original (${tac.length} instr.)</h3><pre>${tacHtml(tac)}</pre></div><div><h3>Optimized (${op.code.length} instr.)</h3><pre>${tacHtml(op.code)}</pre></div></div><h3>Optimizations applied</h3>${op.log.length ? "<ul>" + op.log.map((l) => `<li><code>${esc(l)}</code></li>`).join("") + "</ul>" : '<p class="mut">Nothing to optimize in this program.</p>'}`;
            const a = asm(op.code, Y);
            ph.Codegen = "ok";
            P.Assembly = `<p class="mut">Assemble and link on Linux x86-64:<br><code>nasm -f elf64 out.asm -o out.o &amp;&amp; gcc -no-pie out.o -o out &amp;&amp; ./out</code></p><div class="row"><button id="cp">Copy</button><button id="dl">Download out.asm</button></div><pre id="asm">${esc(a)}</pre>`;
            const o = run(
                op.code,
                Y,
                $("inp").value.split(/\s+/).filter(Boolean),
            );
            ph.Execute = "ok";
            P.Output = `<p class="mut">Result of executing the optimized IR (same semantics as the assembly).</p><div class="out"><pre>${esc(o.join("\n")) || "(no output)"}</pre></div>`;
            P.asmText = a;
        }
    }
    const names = [
        "Lexical",
        "Syntax",
        "Semantic",
        "IR / TAC",
        "Optimize",
        "Codegen",
        "Execute",
    ];
    $("chips").innerHTML = names
        .map((n) => {
            const s = ph[n] || "skip";
            return `<span class="chip ${s}">${s === "ok" ? "✓" : s === "fail" ? "✗" : "–"} ${n}</span>`;
        })
        .join("");
    $("errs").innerHTML =
        errs
            .map(
                (e) =>
                    `<div class="e"><b>[${e.p}]</b> line ${e.line}${e.col ? ":" + e.col : ""}: ${esc(e.msg)}</div>`,
            )
            .join("") +
        warns
            .map(
                (e) =>
                    `<div class="w"><b>[Warning]</b> line ${e.line}: ${esc(e.msg)}</div>`,
            )
            .join("");
    if (
        errs.length &&
        cur !== "Tokens" &&
        !errs.some((e) => e.p === "Semantic")
    )
        cur = "AST";
    show(cur);
}
function show(t) {
    cur = t;
    $("tabs").innerHTML = TABS.map(
        (x) =>
            `<button class="tab ${x === t ? "on" : ""}" data-t="${x}">${x}</button>`,
    ).join("");
    document
        .querySelectorAll(".tab")
        .forEach((b) => (b.onclick = () => show(b.dataset.t)));
    $("panel").innerHTML = P[t];
    const cp = $("cp");
    if (cp) {
        cp.onclick = () => {
            try {
                navigator.clipboard.writeText(P.asmText);
                cp.textContent = "Copied";
            } catch (e) {
                cp.textContent = "Select text manually";
            }
        };
        $("dl").onclick = () => {
            const u = URL.createObjectURL(
                new Blob([P.asmText], { type: "text/plain" }),
            ),
                a = document.createElement("a");
            a.href = u;
            a.download = "out.asm";
            a.click();
        };
    }
}
$("src").value = EX[Object.keys(EX)[0]];
compile();
