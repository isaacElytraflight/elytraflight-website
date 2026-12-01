# Great ideas in computer architecture content batches

Skill graph for the course box `cs61c`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Great ideas in computer architecture. The selector label is `Great Ideas in Computer Architecture (Berkeley CS 61C)`. The catalog description is machine organization, support for high-level languages and for operating systems, digital logic, and the tradeoffs in architectural choices. Topic order follows the Fall 2026 calendar, taught by Dan Garcia: integer encodings, C memory, floating point, RISC-V instructions and calling, instruction fields, translation, synchronous digital systems, a single-cycle datapath, a five-stage pipeline, caches, parallelism, and virtual memory.
- **After:** 67 skills in the box. 66 are new. 1 skill already in the tree, and, or, and not, is placed here because the circuit meetings use it.
- **Schedule check:** 40 numbered meetings. The ones that add a skill are 35 content meetings, about 1.9 skills each. The count is above 50 because the meetings run from integer encodings through virtual memory, and caches, the pipeline, and the instruction encodings each split into separate claims. The opening meeting, three guest meetings, and the closing meeting do not add a skill. Integer encodings and floating point share one box. Each of those blocks alone would be under five skills, and the calendar separates them by the C meetings, but the topic is one: how a bit string denotes a number.

## Topic boxes

| box | title | skills |
|---|---|---|
| `cs61c/numbers` | Machine numbers | `unsigned-binary`, `twos-complement`, `twos-complement-wrap`, `floating-point-value`, `floating-point-specials`, `floating-point-rounding` |
| `cs61c/pointers` | Pointers and contiguous storage | `typed-memory-locations`, `contiguous-array`, `null-terminated-string`, `memory-address-pointer`, `pointer-arithmetic`, `stack-and-heap` |
| `cs61c/heap` | Heap allocation and opaque types | `heap-allocation`, `dangling-pointer`, `void-pointer`, `function-pointer`, `opaque-data-type` |
| `cs61c/assembly` | Registers and machine instructions | `general-purpose-registers`, `register-only-arithmetic`, `immediate-operand`, `load-and-store`, `conditional-branch`, `procedure-call`, `register-calling-convention` |
| `cs61c/translation` | Encoding, assembly, and linking | `instruction-format`, `sign-extended-immediate`, `pc-relative-branch`, `upper-immediate`, `relocatable-object-code`, `symbol-resolution` |
| `cs61c/logic` | Combinational and sequential circuits | `propositional-connectives`, `combinational-logic`, `multiplexor`, `clocked-register`, `critical-path`, `finite-state-machine`, `arithmetic-logic-unit` |
| `cs61c/datapath` | A single-cycle datapath | `single-cycle-datapath`, `instruction-fetch`, `data-memory-access`, `register-writeback`, `datapath-control-signals` |
| `cs61c/pipeline` | Pipelining and hazards | `five-stage-pipeline`, `pipeline-throughput`, `data-hazard`, `operand-forwarding`, `load-use-stall`, `control-hazard` |
| `cs61c/caches` | Caches | `memory-locality`, `average-memory-access-time`, `direct-mapped-cache`, `set-associative-cache`, `cache-miss-classes`, `cache-write-policy`, `cache-replacement` |
| `cs61c/parallel` | Parallelism | `amdahl-law`, `simd-execution`, `shared-memory-thread`, `data-race`, `mutual-exclusion-lock`, `deadlock`, `cache-coherence` |
| `cs61c/vm` | Virtual memory | `virtual-page`, `page-table`, `translation-lookaside-buffer`, `page-fault`, `multilevel-page-table` |

## Reused skills

`propositional-connectives` is and, or, and not. The circuit meetings use that skill. A second copy for gates would be the same truth tables. `cmos-inverter` stays the transistor pair that pulls the output the other way. It is not a combinational circuit in this box, and this course is not added under it, because a circuits learner should not be sent through an architecture course to meet a switch. `discrete-state-model` stays the linear update. A finite-state machine is not that matrix. `adjacency-matrix` stays the walk-count matrix. `resistor-dac` stays in the circuits box and gains the unsigned encoding as a prerequisite, because each bit's weight is a power of two.

There is no existing skill for two's complement, floating point, RISC-V, caches, a pipeline, or virtual memory. Those are new.

## Outside prerequisites

Calls, conditionals, names, lists, aliasing, and orders of growth come from the programming course. Interfaces, hidden representations, and heap-versus-stack lifetimes are wired to the data-structures skills where the dependency is the same idea at the next level: a function pointer needs a function value, an opaque type needs an interface, and a typed location needs a definition. And, or, and not come from the discrete-math course.

## Reverse wiring

| existing skill | prerequisite | why |
|---|---|---|
| `resistor-dac` | `unsigned-binary` | Each closed switch contributes a voltage weighted by a power of two, which is the unsigned place value. |

`cmos-inverter` does not gain `combinational-logic`. The inverter is taught from the switch. `adc-thresholds` already depends on the converter, so it meets the encoding through that edge. `discrete-state-model` does not gain the finite-state machine.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `unsigned-binary` | Unsigned binary | (none) |
| `twos-complement` | Two's complement | `unsigned-binary` |
| `twos-complement-wrap` | Two's-complement wrap | `twos-complement` |
| `floating-point-value` | Normal floating-point values | `unsigned-binary` |
| `floating-point-specials` | Subnormals, infinities, and NaN | `floating-point-value` |
| `floating-point-rounding` | Round to nearest even | `floating-point-value` |

### B2

| id | title | prereqs |
|---|---|---|
| `typed-memory-locations` | A typed memory location | `defining-functions` |
| `contiguous-array` | Contiguous arrays | `typed-memory-locations`, `lists-and-indexing` |
| `null-terminated-string` | Null-terminated strings | `contiguous-array` |
| `memory-address-pointer` | Pointers | `typed-memory-locations`, `aliasing` |
| `pointer-arithmetic` | Pointer arithmetic | `memory-address-pointer`, `contiguous-array` |
| `stack-and-heap` | Stack and heap lifetimes | `memory-address-pointer`, `defining-functions` |
| `heap-allocation` | Heap allocation | `stack-and-heap` |
| `dangling-pointer` | Heap ownership mistakes | `heap-allocation` |
| `void-pointer` | Void pointers | `memory-address-pointer` |
| `function-pointer` | Function pointers | `functions-as-arguments`, `memory-address-pointer` |
| `opaque-data-type` | Opaque types | `data-abstraction`, `interface-types`, `memory-address-pointer` |

### B3

| id | title | prereqs |
|---|---|---|
| `general-purpose-registers` | General-purpose registers | `typed-memory-locations` |
| `register-only-arithmetic` | Register arithmetic | `general-purpose-registers` |
| `immediate-operand` | Immediate operands | `register-only-arithmetic` |
| `load-and-store` | Loads and stores | `general-purpose-registers`, `memory-address-pointer` |
| `conditional-branch` | Conditional branches | `register-only-arithmetic`, `conditional-execution` |
| `procedure-call` | Procedure calls | `conditional-branch`, `defining-functions` |
| `register-calling-convention` | The calling convention | `procedure-call`, `stack-and-heap` |

### B4

| id | title | prereqs |
|---|---|---|
| `instruction-format` | Instruction fields | `register-only-arithmetic` |
| `sign-extended-immediate` | Sign-extended immediates | `instruction-format`, `twos-complement` |
| `pc-relative-branch` | PC-relative branches and jumps | `instruction-format`, `conditional-branch` |
| `upper-immediate` | Upper immediates | `instruction-format`, `immediate-operand` |
| `relocatable-object-code` | Relocatable object code | `instruction-format` |
| `symbol-resolution` | Linking and loading | `relocatable-object-code` |
| `combinational-logic` | Combinational circuits | `propositional-connectives` |
| `multiplexor` | Multiplexors | `combinational-logic` |
| `clocked-register` | Clocked registers | `combinational-logic` |
| `critical-path` | The critical path | `clocked-register`, `combinational-logic` |
| `finite-state-machine` | Finite-state machines | `clocked-register`, `combinational-logic` |
| `arithmetic-logic-unit` | The arithmetic logic unit | `combinational-logic`, `twos-complement`, `multiplexor` |

### B5

| id | title | prereqs |
|---|---|---|
| `single-cycle-datapath` | A single-cycle datapath | `arithmetic-logic-unit`, `load-and-store`, `general-purpose-registers` |
| `instruction-fetch` | Instruction fetch | `single-cycle-datapath` |
| `data-memory-access` | Data memory in the datapath | `single-cycle-datapath`, `load-and-store` |
| `register-writeback` | Register writeback | `data-memory-access`, `register-only-arithmetic` |
| `datapath-control-signals` | Datapath control | `register-writeback`, `conditional-branch`, `multiplexor` |
| `five-stage-pipeline` | A five-stage pipeline | `single-cycle-datapath`, `register-writeback` |
| `pipeline-throughput` | Pipeline throughput | `five-stage-pipeline`, `critical-path` |
| `data-hazard` | Data hazards | `five-stage-pipeline` |
| `operand-forwarding` | Forwarding | `data-hazard` |
| `load-use-stall` | Load-use stalls | `operand-forwarding`, `load-and-store` |
| `control-hazard` | Control hazards | `five-stage-pipeline`, `conditional-branch` |

### B6

| id | title | prereqs |
|---|---|---|
| `memory-locality` | Locality | `contiguous-array`, `load-and-store` |
| `average-memory-access-time` | Average memory access time | `memory-locality` |
| `direct-mapped-cache` | Direct-mapped caches | `memory-locality`, `unsigned-binary` |
| `set-associative-cache` | Set-associative caches | `direct-mapped-cache` |
| `cache-miss-classes` | The three kinds of cache miss | `set-associative-cache` |
| `cache-write-policy` | Write policies | `direct-mapped-cache` |
| `cache-replacement` | Replacement | `set-associative-cache` |

### B7

| id | title | prereqs |
|---|---|---|
| `amdahl-law` | Amdahl's law | `orders-of-growth` |
| `simd-execution` | SIMD lanes | `amdahl-law` |
| `shared-memory-thread` | Shared-memory threads | `amdahl-law`, `stack-and-heap` |
| `data-race` | Data races | `shared-memory-thread` |
| `mutual-exclusion-lock` | Locks | `data-race` |
| `deadlock` | Deadlock | `mutual-exclusion-lock` |
| `cache-coherence` | Cache coherence | `shared-memory-thread`, `direct-mapped-cache` |
| `virtual-page` | Virtual pages | `memory-address-pointer`, `unsigned-binary` |
| `page-table` | Page tables | `virtual-page` |
| `translation-lookaside-buffer` | The translation lookaside buffer | `page-table`, `direct-mapped-cache` |
| `page-fault` | Page faults | `page-table` |
| `multilevel-page-table` | Multilevel page tables | `page-table` |

Recommended videos are added in later content batches. This change leaves the field off.
