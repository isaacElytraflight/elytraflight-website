# Structure and interpretation of computer programs content batches

Skill graph for the course box `cs61a`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Structure and interpretation of computer programs. The selector label is `Structure and Interpretation of Computer Programs (Berkeley CS 61A)`. The catalog description is abstraction: procedures, recursion, higher-order functions, generators and streams, data abstraction, objects and classes, interpreters, functional and declarative styles, and the growth of a program's step count. Topic order follows the Fall 2026 calendar and the readings that calendar assigns: functions, control, higher-order functions, environments, abstraction, recursion, tree recursion, sequences, containers, compound data, linked lists, trees, mutation, classes, attributes, inheritance, iterators, generators, growth, a functional language, algebraic data types, immutable data, interpreters, browsers, queries, tables, aggregation, databases, and search.
- **After:** 64 skills, all new. No existing skill is placed in this box.
- **Schedule check:** 40 numbered meetings. The ones that add a skill are the 29 content meetings above, about 2.2 skills each. The count is above 50 because those meetings run from evaluation through search, and several of them split into two or three ideas (a call versus a definition, depth-first versus breadth-first, a filter versus a join). Welcome is logistics, and evaluation sits with the functions meeting. Function examples, the three review meetings, the problem-solving meeting, the object-examples meeting, the empty meeting, and the applications meeting do not add a skill. The ethics meeting is a discussion with no reading and no slides, and the last meeting closes the term. The catalog names macros, and this calendar has no macros meeting, so there is no macros skill. Streams are the lazy-sequence skill on the generators meeting.

## Topic boxes

| box | title | skills |
|---|---|---|
| `cs61a/functions` | Functions and control | `call-expression-evaluation`, `defining-functions`, `conditional-execution`, `short-circuit-evaluation`, `while-statements` |
| `cs61a/scope` | Higher-order functions and scope | `functions-as-arguments`, `returning-functions`, `lambda-expressions`, `environment-frames`, `lexical-scope` |
| `cs61a/recursion` | Abstraction and recursion | `abstraction-barriers`, `recursive-functions`, `tree-recursion`, `mutual-recursion`, `iterative-and-recursive-processes` |
| `cs61a/data` | Lists and compound data | `lists-and-indexing`, `sequence-iteration`, `list-comprehensions`, `sequence-slicing`, `tuples`, `dictionaries`, `data-abstraction` |
| `cs61a/trees` | Linked lists and trees | `linked-list-pairs`, `recursive-list-processing`, `linked-list-versus-array`, `tree-data-abstraction`, `processing-trees` |
| `cs61a/objects` | Mutation and objects | `list-mutation`, `aliasing`, `object-identity`, `class-definitions`, `attribute-lookup`, `class-and-instance-attributes`, `inheritance` |
| `cs61a/efficiency` | Lazy sequences and growth | `iterators`, `generators`, `lazy-sequences`, `orders-of-growth`, `memoization`, `nested-iteration-cost` |
| `cs61a/functional` | Functional data | `pure-functions`, `pattern-matching`, `sum-types`, `recursive-data-types`, `immutable-updates`, `structural-sharing` |
| `cs61a/interpreters` | Interpreters and interactive programs | `parsing-to-a-tree`, `eval-and-apply`, `special-forms`, `request-and-response`, `interface-callbacks` |
| `cs61a/queries` | Relational queries | `select-from-queries`, `filtering-rows`, `joining-tables`, `aggregate-functions`, `grouping-rows`, `table-declarations`, `keys-and-foreign-keys`, `declarative-queries` |
| `cs61a/search` | State-space search | `search-problems`, `depth-first-search`, `breadth-first-search`, `repeated-state-detection`, `shortest-search-path` |

## Reused skills

No existing skill is placed in this box. There is no existing programming skill to reuse. `computational-graphs` stays automatic differentiation. `function-families` and `sequences-and-series` stay calculus, so iteration of a list is a different skill. `graph-trees` stays an undirected graph with no cycle. A labeled tree with children is a different skill. `exact-line-search-quadratic` and the convex programs stay optimization. `geometric-series`, `definite-integral`, and the other calculus skills are not this course's material.

## Outside prerequisites

The halting problem and the limit of formal proof, in the discrete-math course, take defining a function as a prerequisite. Nothing in this box requires a discrete-math skill. Search states its own successors. It does not require the undirected-graph skills.

## Reverse wiring

No existing skill gains a prerequisite from this course. The programming ideas were not already in the tree. The cross-course edges added in this change run from the discrete-math skills into ranking and estimation, and from defining a function into the halting problem. They are listed in `docs/cs70-content-batches.md`.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `call-expression-evaluation` | Evaluating a call | (none) |
| `defining-functions` | Defining a function | `call-expression-evaluation` |
| `conditional-execution` | Conditional execution | `defining-functions` |
| `short-circuit-evaluation` | Short-circuit evaluation | `conditional-execution` |
| `while-statements` | While loops | `conditional-execution` |
| `functions-as-arguments` | Functions as arguments | `defining-functions` |
| `returning-functions` | Functions that return functions | `functions-as-arguments` |
| `lambda-expressions` | Anonymous functions | `returning-functions` |
| `environment-frames` | Frames and bindings | `call-expression-evaluation`, `defining-functions` |
| `lexical-scope` | Lexical scope | `environment-frames`, `returning-functions` |
| `abstraction-barriers` | Abstraction barriers | `defining-functions` |
| `recursive-functions` | Recursive functions | `defining-functions`, `conditional-execution` |
| `tree-recursion` | Tree recursion | `recursive-functions` |
| `mutual-recursion` | Mutual recursion | `recursive-functions` |
| `iterative-and-recursive-processes` | Recursive and iterative processes | `recursive-functions`, `while-statements` |

### B2

| id | title | prereqs |
|---|---|---|
| `lists-and-indexing` | Lists and indexing | `call-expression-evaluation` |
| `sequence-iteration` | Iteration over a sequence | `lists-and-indexing`, `while-statements` |
| `list-comprehensions` | List comprehensions | `sequence-iteration`, `defining-functions` |
| `sequence-slicing` | Slicing a sequence | `lists-and-indexing` |
| `tuples` | Tuples as records | `lists-and-indexing` |
| `dictionaries` | Dictionaries | `lists-and-indexing` |
| `data-abstraction` | Data abstraction | `tuples`, `abstraction-barriers` |
| `linked-list-pairs` | Linked lists | `data-abstraction`, `tuples` |
| `recursive-list-processing` | Processing a linked list | `linked-list-pairs`, `recursive-functions` |
| `linked-list-versus-array` | Linked lists and indexable lists | `linked-list-pairs`, `lists-and-indexing` |
| `tree-data-abstraction` | Trees of labeled nodes | `data-abstraction`, `lists-and-indexing` |
| `processing-trees` | Processing a tree | `tree-data-abstraction`, `tree-recursion` |
| `list-mutation` | Mutating a list | `lists-and-indexing` |
| `aliasing` | Aliasing | `list-mutation` |
| `object-identity` | Object identity | `aliasing` |
| `class-definitions` | Classes and methods | `defining-functions`, `data-abstraction` |
| `attribute-lookup` | Attribute lookup | `class-definitions`, `environment-frames` |
| `class-and-instance-attributes` | Class and instance attributes | `attribute-lookup` |
| `inheritance` | Inheritance | `class-and-instance-attributes` |

### B3

| id | title | prereqs |
|---|---|---|
| `iterators` | Iterators | `sequence-iteration` |
| `generators` | Generators | `iterators`, `defining-functions` |
| `lazy-sequences` | Lazy sequences | `generators`, `linked-list-pairs` |
| `orders-of-growth` | Orders of growth | `while-statements`, `recursive-functions` |
| `memoization` | Memoization | `tree-recursion`, `dictionaries` |
| `nested-iteration-cost` | The cost of nested iteration | `sequence-iteration`, `orders-of-growth` |
| `pure-functions` | Pure functions | `defining-functions`, `list-mutation` |
| `pattern-matching` | Pattern matching | `conditional-execution`, `tuples` |
| `sum-types` | Sum types | `pattern-matching` |
| `recursive-data-types` | Recursive data types | `sum-types`, `tree-data-abstraction` |
| `immutable-updates` | Immutable updates | `pure-functions`, `linked-list-pairs` |
| `structural-sharing` | Structural sharing | `immutable-updates` |

### B4

| id | title | prereqs |
|---|---|---|
| `parsing-to-a-tree` | Parsing source into a tree | `tree-data-abstraction`, `call-expression-evaluation` |
| `eval-and-apply` | Eval and apply | `parsing-to-a-tree`, `environment-frames`, `lexical-scope` |
| `special-forms` | Special forms | `eval-and-apply`, `conditional-execution` |
| `request-and-response` | Requests and responses | `defining-functions` |
| `interface-callbacks` | Callbacks for user actions | `functions-as-arguments`, `request-and-response`, `lexical-scope` |
| `select-from-queries` | Selecting rows and columns | `lists-and-indexing` |
| `filtering-rows` | Filtering rows | `select-from-queries`, `conditional-execution` |
| `joining-tables` | Joining tables | `filtering-rows` |
| `aggregate-functions` | Aggregate functions | `select-from-queries` |
| `grouping-rows` | Grouping rows | `aggregate-functions` |
| `table-declarations` | Declaring a table | `select-from-queries` |
| `keys-and-foreign-keys` | Keys and references | `table-declarations`, `joining-tables` |
| `declarative-queries` | Declarative queries | `select-from-queries`, `sequence-iteration` |
| `search-problems` | State-space search | `tree-data-abstraction` |
| `depth-first-search` | Depth-first search | `search-problems`, `processing-trees` |
| `breadth-first-search` | Breadth-first search | `search-problems` |
| `repeated-state-detection` | Skipping repeated states | `depth-first-search`, `dictionaries` |
| `shortest-search-path` | Shortest paths in an unweighted search | `breadth-first-search` |

Recommended videos are added in later content batches. This change leaves the field off.
