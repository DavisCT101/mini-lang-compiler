default rel
extern printf, scanf
global main

section .data
fmt_i  db "%ld", 10, 0
fmt_f  db "%f", 10, 0
fmt_ri db "%ld", 0
fmt_rf db "%lf", 0
C0 dq 2.0

section .bss
v_a resq 1
v_b resq 1
v_i resq 1
v_sum resq 1
v_t3 resq 1
v_avg resq 1
v_undefined resq 1
v_t5 resq 1
v_t6 resq 1
v_t7 resq 1
v_t8 resq 1
v_t9 resq 1

section .text
main:
    push rbp
    mov rbp, rsp
    ; a = 10
    mov rax, 10
    mov [v_a], rax
    ; b = 14
    mov rax, 14
    mov [v_b], rax
    ; i = 1
    mov rax, 1
    mov [v_i], rax
    ; sum = 0
    mov rax, 0
    mov [v_sum], rax
    ; t3 = a + b
    mov rax, [v_a]
    mov rcx, [v_b]
    add rax, rcx
    mov [v_t3], rax
    ; avg = t3 / 2.0
    cvtsi2sd xmm0, qword [v_t3]
    movsd xmm1, [C0]
    divsd xmm0, xmm1
    movsd [v_avg], xmm0
    ; write avg
    movsd xmm0, [v_avg]
    lea rdi, [fmt_f]
    mov eax, 1
    call printf wrt ..plt
    ; t5 = a < b
    mov rax, [v_a]
    mov rcx, [v_b]
    cmp rax, rcx
    setl al
    movzx rax, al
    mov [v_t5], rax
    ; ifFalse t5 goto L1
    mov rax, [v_t5]
    cmp rax, 0
    je L1
    ; t6 = b - a
    mov rax, [v_b]
    mov rcx, [v_a]
    sub rax, rcx
    mov [v_t6], rax
    ; write t6
    mov rsi, [v_t6]
    lea rdi, [fmt_i]
    xor eax, eax
    call printf wrt ..plt
    ; goto L2
    jmp L2
L1:
    ; t7 = a - b
    mov rax, [v_a]
    mov rcx, [v_b]
    sub rax, rcx
    mov [v_t7], rax
    ; write t7
    mov rsi, [v_t7]
    lea rdi, [fmt_i]
    xor eax, eax
    call printf wrt ..plt
L2:
L3:
    ; t8 = i <= 5
    mov rax, [v_i]
    mov rcx, 5
    cmp rax, rcx
    setle al
    movzx rax, al
    mov [v_t8], rax
    ; ifFalse t8 goto L4
    mov rax, [v_t8]
    cmp rax, 0
    je L4
    ; t9 = i * 2
    mov rax, [v_i]
    mov rcx, 2
    imul rax, rcx
    mov [v_t9], rax
    ; sum = sum + t9
    mov rax, [v_sum]
    mov rcx, [v_t9]
    add rax, rcx
    mov [v_sum], rax
    ; i = i + 1
    mov rax, [v_i]
    mov rcx, 1
    add rax, rcx
    mov [v_i], rax
    ; goto L3
    jmp L3
L4:
    ; write sum
    mov rsi, [v_sum]
    lea rdi, [fmt_i]
    xor eax, eax
    call printf wrt ..plt
    xor eax, eax
    pop rbp
    ret

section .note.GNU-stack noalloc noexec nowrite progbits