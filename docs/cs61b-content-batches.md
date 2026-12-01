# Data structures content batches

Skill graph for the course box `cs61b`. Isaac reviews this graph before any batch writes questions (SOP section 4, step 8). Every new skill stays coming soon: no banks and no explainers.

## Course summary

- **Course:** Data structures. The selector label is `Data Structures (Berkeley CS 61B)`. The catalog description is dynamic data structures, including lists, queues, trees, and hash tables; storage management; abstract data types; sorting and searching; and an introduction to software engineering. Topic order follows the Fall 2026 calendar, taught by Josh Hug and Manuel Sabin: classes and lists, arrays, maps, and references, recursion and linked lists, testing, sentinels, doubly linked lists and array lists, geometric resizing and circular buffers, inheritance and interfaces, iterators and equality, subtyping and comparators, asymptotics, disjoint sets, search trees, B-trees, left-leaning red-black trees, heaps, traversals, graph representations, shortest paths, spanning trees, directed acyclic graphs, hashing, tries, and sorting through radix sort.
- **After:** 67 skills in the box. 47 are new. 20 are skills already in the tree, placed here because this course teaches them.
- **Schedule check:** 40 numbered meetings. The ones that add a skill are 33 content meetings, about 2.0 skills each. The count is above 50 because the meetings run from classes through radix sort, and hashing, sorting, and the graph block each split into separate algorithms. The review meeting, the midterm meeting, the project workshops, the social-implications meeting, and the closing meeting do not add a skill. Managing complexity is the abstraction barrier already in the box. A file-organization convention on the recursion meeting is not a skill. The sorting box has 9 skills because six meetings contribute distinct algorithms or bounds, and folding two of them together would glue separate theorems.

## Topic boxes

| box | title | skills |
|---|---|---|
| `cs61b/objects` | Classes, lists, and references | `class-definitions`, `class-and-instance-attributes`, `lists-and-indexing`, `dictionaries`, `aliasing`, `object-identity` |
| `cs61b/lists` | Linked lists and array lists | `recursive-functions`, `linked-list-pairs`, `recursive-list-processing`, `sentinel-node`, `doubly-linked-list`, `array-backed-list`, `geometric-resizing`, `circular-buffer` |
| `cs61b/abstraction` | Interfaces, tests, and subtyping | `abstraction-barriers`, `data-abstraction`, `unit-testing`, `inheritance`, `interface-types`, `iterators`, `subtype-substitution`, `comparator-order` |
| `cs61b/cost` | Asymptotics and disjoint sets | `orders-of-growth`, `asymptotic-bounds`, `best-and-worst-case`, `summed-loop-cost`, `amortized-cost`, `disjoint-sets`, `union-by-size`, `path-compression` |
| `cs61b/trees` | Search trees and heaps | `binary-search-tree`, `search-tree-height`, `b-tree`, `tree-rotation`, `red-black-invariants`, `priority-queue`, `binary-heap`, `heap-restore` |
| `cs61b/traversal` | Traversals and graph storage | `undirected-graphs`, `graph-representation`, `traversal-orders`, `depth-first-search`, `breadth-first-search`, `repeated-state-detection` |
| `cs61b/paths` | Shortest paths and spanning trees | `walks-paths-cycles`, `shortest-search-path`, `dijkstra-shortest-path`, `minimum-spanning-tree`, `kruskal-algorithm`, `prim-algorithm`, `directed-graph`, `topological-order` |
| `cs61b/hashing` | Hashing and tries | `hash-table`, `hash-function`, `collision-chaining`, `open-addressing`, `hash-load-factor`, `trie` |
| `cs61b/sorting` | Sorting | `selection-sort`, `insertion-sort`, `mergesort`, `quicksort`, `quicksort-runtime`, `sort-stability`, `comparison-sort-bound`, `counting-sort`, `radix-sort` |

## Reused skills

`class-definitions`, `class-and-instance-attributes`, `lists-and-indexing`, `dictionaries`, `aliasing`, and `object-identity` are the opening meetings on classes, lists, maps, and references. `recursive-functions`, `linked-list-pairs`, and `recursive-list-processing` are the recursion and linked-list meetings. `abstraction-barriers`, `data-abstraction`, `inheritance`, and `iterators` are the abstraction, inheritance, and iteration meetings. `orders-of-growth` is the first asymptotics meeting. `undirected-graphs`, `depth-first-search`, `breadth-first-search`, `repeated-state-detection`, `walks-paths-cycles`, and `shortest-search-path` are the traversal and unweighted-search meetings. `graph-trees` and `graph-connectivity` stay outside the box and are prerequisites of a spanning tree. `adjacency-matrix` stays the matrix whose powers count walks. This course's representation skill is the space and edge-test cost of a list versus a matrix. `nested-iteration-cost` stays the product of two trip counts and is a prerequisite of the summed loop.

## Outside prerequisites

Defining a function, conditional execution, and the pair representation come from the programming course. Membership, undirected graphs, walks, connectivity, and trees come from the discrete-math course. Nothing in this box is copied from those courses into a second id.

## Reverse wiring

No existing skill in a later course gains a data-structures prerequisite. The algorithms here are not what the later engineering courses compute. The number-encoding skill from the architecture course is the one reverse edge, and it is recorded in `docs/cs61c-content-batches.md`.

## Skills

### B1

| id | title | prereqs |
|---|---|---|
| `sentinel-node` | A sentinel node | `linked-list-pairs` |
| `doubly-linked-list` | A doubly linked list | `sentinel-node` |
| `array-backed-list` | An array-backed list | `lists-and-indexing`, `linked-list-versus-array` |
| `geometric-resizing` | Geometric resizing | `array-backed-list`, `orders-of-growth` |
| `circular-buffer` | A circular buffer | `array-backed-list` |
| `unit-testing` | Unit tests | `defining-functions` |
| `interface-types` | Interface types | `data-abstraction`, `class-definitions` |
| `subtype-substitution` | Subtype substitution | `inheritance`, `interface-types` |
| `comparator-order` | An order supplied from outside | `interface-types`, `object-identity` |

### B2

| id | title | prereqs |
|---|---|---|
| `asymptotic-bounds` | Asymptotic bounds | `orders-of-growth` |
| `best-and-worst-case` | Best case and worst case | `orders-of-growth` |
| `summed-loop-cost` | The cost of a loop is a sum | `orders-of-growth`, `nested-iteration-cost` |
| `amortized-cost` | Amortized cost | `geometric-resizing`, `summed-loop-cost` |
| `disjoint-sets` | Disjoint sets | `set-membership` |
| `union-by-size` | Union by size | `disjoint-sets` |
| `path-compression` | Path compression | `union-by-size` |

### B3

| id | title | prereqs |
|---|---|---|
| `binary-search-tree` | Binary search trees | `tree-data-abstraction`, `comparator-order` |
| `search-tree-height` | The cost of a search tree | `binary-search-tree`, `orders-of-growth` |
| `b-tree` | B-trees | `binary-search-tree` |
| `tree-rotation` | Tree rotations | `binary-search-tree` |
| `red-black-invariants` | Red-black balance | `binary-search-tree`, `search-tree-height`, `tree-rotation` |
| `priority-queue` | Priority queues | `comparator-order`, `data-abstraction` |
| `binary-heap` | Binary heaps | `priority-queue`, `tree-data-abstraction` |
| `heap-restore` | Restoring the heap order | `binary-heap` |

### B4

| id | title | prereqs |
|---|---|---|
| `traversal-orders` | Preorder, inorder, and postorder | `processing-trees`, `binary-search-tree` |
| `graph-representation` | Graph representations | `undirected-graphs`, `lists-and-indexing` |
| `directed-graph` | Directed graphs | `undirected-graphs` |
| `dijkstra-shortest-path` | Shortest paths with nonnegative weights | `shortest-search-path`, `binary-heap`, `graph-representation`, `directed-graph` |
| `minimum-spanning-tree` | Minimum spanning trees | `graph-trees`, `graph-connectivity`, `walks-paths-cycles` |
| `kruskal-algorithm` | Kruskal's algorithm | `minimum-spanning-tree`, `disjoint-sets` |
| `prim-algorithm` | Prim's algorithm | `minimum-spanning-tree`, `binary-heap` |
| `topological-order` | Topological order | `directed-graph`, `breadth-first-search` |

### B5

| id | title | prereqs |
|---|---|---|
| `hash-table` | Hash tables | `dictionaries`, `array-backed-list` |
| `hash-function` | Hash functions | `hash-table` |
| `collision-chaining` | Chaining | `hash-table`, `linked-list-pairs` |
| `open-addressing` | Open addressing | `hash-table` |
| `hash-load-factor` | The load factor | `hash-table`, `geometric-resizing` |
| `trie` | Tries | `tree-data-abstraction`, `hash-table` |

### B6

| id | title | prereqs |
|---|---|---|
| `selection-sort` | Selection sort | `lists-and-indexing`, `comparator-order`, `orders-of-growth` |
| `insertion-sort` | Insertion sort | `selection-sort` |
| `mergesort` | Mergesort | `insertion-sort`, `recursive-functions` |
| `quicksort` | Quicksort | `mergesort` |
| `quicksort-runtime` | The cost of quicksort | `quicksort`, `best-and-worst-case` |
| `sort-stability` | Stable sorts | `insertion-sort`, `mergesort` |
| `comparison-sort-bound` | The comparison lower bound | `mergesort`, `quicksort-runtime`, `asymptotic-bounds` |
| `counting-sort` | Counting sort | `comparison-sort-bound` |
| `radix-sort` | Radix sort | `counting-sort`, `sort-stability` |

Recommended videos are added in later content batches. This change leaves the field off.
