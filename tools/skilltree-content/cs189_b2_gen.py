#!/usr/bin/env python3
"""Generate CS 189 batch cs189-b2 banks and explainers.

Skills: k-nearest-neighbors, k-means-clustering, pca-reconstruction,
kernel-density-estimate, gaussian-mixture-model, expectation-maximization,
bias-variance-tradeoff.

Closed-form answers live here. skilltree/verify_cs189_b2.py recomputes the
numeric ones and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value the previous step just produced, so swapping an adjacent pair leaves the
procedure incorrect.

Diagrams are attached only where the stem names the drawn points, the bump, or
the long axis. Formula-only and definition stems have no figure.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "skilltree"))

import xml.etree.ElementTree as ET

from banklib import DEEP_TYPES, Bank, deep_quota, g, save_explainer, words
from figlib import b2b_arrow, b2b_circle, b2b_dot, b2b_line, b2b_rect, b2b_svg, b2b_text
from figure_bounds import geometry_message
from templates import plane_vectors, plot

IDS = [
    "k-nearest-neighbors",
    "k-means-clustering",
    "pca-reconstruction",
    "kernel-density-estimate",
    "gaussian-mixture-model",
    "expectation-maximization",
    "bias-variance-tradeoff",
]

VIDEOS = {
    "k-nearest-neighbors": {
        "url": "https://www.youtube.com/watch?v=gs9E7E0qOIc",
        "title": "K-nearest neighbors in 3 min",
    },
    "k-means-clustering": {
        "url": "https://www.youtube.com/watch?v=4b5d3muPQmA",
        "title": "K-means clustering",
    },
    "pca-reconstruction": {
        "url": "https://www.youtube.com/watch?v=B1z2zTQ1gxw",
        "title": "Minimising reconstruction from the leading components",
    },
    "kernel-density-estimate": {
        "url": "https://www.youtube.com/watch?v=6sGOMbC5xdE",
        "title": "Kernel density estimation",
    },
    "gaussian-mixture-model": {
        "url": "https://www.youtube.com/watch?v=wT2yLNUfyoM",
        "title": "Gaussian mixture models",
    },
    "expectation-maximization": {
        "url": "https://www.youtube.com/watch?v=REypj2sy_5U",
        "title": "How expectation maximization updates a mixture",
    },
    "bias-variance-tradeoff": {
        "url": "https://www.youtube.com/watch?v=EuBBz3bI-aA",
        "title": "Bias and variance",
    },
}

PREV = {
    "k-nearest-neighbors": ["bias-variance-tradeoff"],
    "k-means-clustering": ["gaussian-mixture-model"],
    "pca-reconstruction": ["principal-components-regression", "low-rank-approximation"],
    "kernel-density-estimate": ["gaussian-mixture-model"],
    "gaussian-mixture-model": ["expectation-maximization"],
    "expectation-maximization": ["logistic-regression"],
    "bias-variance-tradeoff": ["ridge-regression", "weight-decay"],
}

BUMP = plot(
    lambda t: math.exp(-0.5 * (t - 3) ** 2),
    0,
    6,
    "u",
    "height",
    "a nonnegative bump",
)
ALT_BUMP = "A bell-shaped curve centered at zero, highest in the middle, with no marked height."


def guard(svg):
    msg = geometry_message(ET.fromstring(svg))
    if msg:
        raise ValueError(msg)
    return svg


def scatter(points, title, query=None, w=300, h=210):
    """Training dots, and an open circle for a query. No distances are drawn."""
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    if query is not None:
        xs.append(query[0])
        ys.append(query[1])
    xmin, xmax = min(xs), max(xs)
    ymin, ymax = min(ys), max(ys)
    dx = (xmax - xmin) or 1.0
    dy = (ymax - ymin) or 1.0
    xmin -= 0.45 * dx
    xmax += 0.45 * dx
    ymin -= 0.45 * dy
    ymax += 0.45 * dy
    left, right, top, bot = 44, w - 24, 28, h - 34

    def X(x):
        return left + (x - xmin) / (xmax - xmin) * (right - left)

    def Y(y):
        return bot - (y - ymin) / (ymax - ymin) * (bot - top)

    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, "x1", anchor="end", size=11)
    body += b2b_text(left + 8, 16, "x2", anchor="start", size=11)

    def label(x, y, text, dy=-12):
        px, py = X(x), Y(y)
        ly = py + dy
        if ly < 16:
            ly = py + 14
        if ly > h - 12:
            ly = py - 12
        lx = min(max(px, 18), w - 18)
        return b2b_text(lx, ly, text, size=11)

    for x, y, lab in points:
        body += b2b_dot(X(x), Y(y))
        body += label(x, y, lab)
    if query is not None:
        body += b2b_circle(X(query[0]), Y(query[1]), 5)
        body += label(query[0], query[1], query[2], dy=16)
    return guard(b2b_svg(w, h, body, title))


def number_line(marks, title, w=320, h=96):
    """Marks are (x, label). One label per distinct x."""
    xs = [m[0] for m in marks]
    lo, hi = min(xs) - 1.2, max(xs) + 1.2
    left, right, y = 36, w - 28, 48

    def X(x):
        return left + (x - lo) / (hi - lo) * (right - left)

    body = b2b_arrow(left, y, right, y)
    body += b2b_text(right, y + 18, "x", anchor="end", size=11)
    for x, lab in marks:
        body += b2b_line(X(x), y - 7, X(x), y + 7)
        body += b2b_dot(X(x), y)
        body += b2b_text(X(x), y - 16, lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def gauss(x, mean, var):
    return math.exp(-((x - mean) ** 2) / (2 * var)) / math.sqrt(2 * math.pi * var)


def show(x):
    return format(g(x), ".6g")


def publish_graph():
    path = os.path.join(ROOT, "skilltree", "skills.json")
    with open(path, encoding="utf-8") as f:
        graph = json.load(f)
    for skill in graph["skills"]:
        if skill["id"] not in VIDEOS:
            continue
        skill.pop("status", None)
        skill["video"] = VIDEOS[skill["id"]]
    with open(path, "w", encoding="utf-8") as f:
        json.dump(graph, f, indent=2)
        f.write("\n")


def bank_knn():
    b = Bank("k-nearest-neighbors")
    prev = PREV["k-nearest-neighbors"]
    fig_r1 = scatter([(0, 0, "a"), (3, 0, "b"), (0, 4, "c")], "three stored points and a query", (1, 1, "q"))
    alt_r1 = "Three filled training points and an open query circle. No distances are drawn."
    fig_r2 = scatter([(0, 0, "a"), (4, 0, "b"), (0, 3, "c")], "three stored points and a query", (1, 1, "q"))
    alt_r2 = "Three filled training points and an open query. No distances are drawn."
    fig_r2b = scatter(
        [(0, 0, "a"), (2, 0, "b"), (0, 2, "c"), (5, 5, "d")],
        "four stored points and a query",
        (0.5, 0.5, "q"),
    )
    alt_r2b = "Four filled training points and an open query near the origin. No distances are drawn."
    fig_r4 = scatter(
        [(0, 0, "a"), (6, 0, "b"), (0, 8, "c"), (1, 1, "d")],
        "four stored points and a query",
        (2, 2, "q"),
    )
    alt_r4 = "Four filled training points and an open query. No distances are drawn."

    b.mc(
        1,
        r"A neighbor rule is asked for the label of a new point. What does the rule keep, and what does it return?",
        [
            "It stores every training point and its label, and it returns the label that appears most often among the k closest stored points.",
            "It replaces the training sample by one weight vector whose length equals k, then returns the sign of a linear score.",
            "It moves k centers to the averages of the points assigned to them, and it returns a center index.",
            "It averages a bump of width k at each training point and returns the height of that average.",
        ],
        0,
        r"The rule never compresses the sample into a fixed-length weight vector. Closeness is Euclidean distance, and the prediction is the most common label among the k nearest stored points. Moving centers averages unlabeled groups. A bump average estimates a density rather than a label.",
    )
    b.num(
        1,
        r"Training points are \((0,0)\), \((3,0)\), and \((0,4)\). The query is \((1,1)\). No two distances are equal. What is the Euclidean distance from the query to its nearest training point?",
        math.sqrt(2),
        "(unitless)",
        r"Squared distances are \(1^2+1^2 = 2\) to \((0,0)\), \(2^2+1^2 = 5\) to \((3,0)\), and \(1^2+3^2 = 10\) to \((0,4)\). The smallest is 2, so the Euclidean distance is \(\sqrt{2}\). Reporting the squared distance leaves the square root undone. The middle squared distance 5 is not the nearest.",
        fig_r1,
        alt_r1,
    )
    b.mc(
        1,
        r"Two neighbor rules use the same training sample. One uses a smaller k than the other. What does the smaller k do?",
        [
            "It ignores the training labels and returns the mean of the features.",
            "It follows the training sample more closely, including the sample's noise.",
            "It stores fewer points, deleting every point beyond the first k.",
            "It forces the training error on distinct points to rise.",
        ],
        1,
        r"A smaller neighborhood copies the labels of fewer nearby points, so the prediction can change when one noisy label moves. The rule still stores the whole sample. On distinct points, the 1-neighbor training error is zero, because each stored point is its own nearest neighbor. That zero is not a reason to prefer small k on fresh points.",
    )
    b.order(
        2,
        r"Put these steps in the order that labels one query by 1 nearest neighbor, using Euclidean distance and this tie rule: if several training points share the smallest distance, keep the one that appears earlier in the training list.",
        [
            "Compute the squared Euclidean distance from the query to every training point.",
            "Mark the training point with the smallest of those squared distances, using the earlier list position if several share it.",
            "Read the stored label of that marked point.",
            "Emit that label as the prediction for the query.",
        ],
        r"The comparison needs the distances before any point can be marked. The label is read from the marked point, so it cannot be read first. The prediction is that label, so it cannot be emitted before the label is read. Squared distance preserves the Euclidean order because every distance is nonnegative.",
    )
    b.num(
        2,
        r"Training points are \((0,0)\), \((4,0)\), and \((0,3)\). The query is \((1,1)\). No two distances are equal. What is the squared Euclidean distance from the query to its second-nearest training point?",
        5,
        "(unitless)",
        r"Squared distances are 2 to \((0,0)\), 10 to \((4,0)\), and \(1^2+2^2 = 5\) to \((0,3)\). Sorted, they are 2, 5, 10. The second is 5. The nearest squared distance is 2, and the farthest is 10.",
        fig_r2,
        alt_r2,
    )
    b.num(
        2,
        r"Training labels, in list order, are \(+1\) at \((0,0)\), \(-1\) at \((2,0)\), \(-1\) at \((0,2)\), and \(-1\) at \((5,5)\). The query is \((0.5,0.5)\). The two points tied for second place are both inside the three nearest. How many of those three nearest labels equal \(-1\)?",
        2,
        "(unitless)",
        r"Squared distances are \(0.5\) to \((0,0)\), \(2.5\) to \((2,0)\), \(2.5\) to \((0,2)\), and \(40.5\) to \((5,5)\). The three nearest are \((0,0)\), \((2,0)\), and \((0,2)\), with labels \(+1\), \(-1\), and \(-1\). Two of them are \(-1\). Counting the far point as well would give three, and that point is not among the three nearest.",
        fig_r2b,
        alt_r2b,
    )
    b.sym(
        3,
        r"A neighbor vote has p votes for the positive label and k votes in total. The signed margin is twice the positive count, minus the total count. Write that margin in p and k.",
        "2*p - k",
        {"p": (0.2, 4), "k": (0.2, 6)},
        r"The negative count is \(k-p\), so the positive count minus the negative count is \(p-(k-p) = 2p-k\)."
        "\n"
        r"• \(p-k\) drops the second copy of the positive count."
        "\n"
        r"• \(p+k\) adds the symbols instead of comparing the two counts."
        "\n"
        r"• \(p/k\) is a share, not the signed margin.",
        ["p-(k-p)", "p+p-k"],
    )
    b.mc(
        3,
        r"The training points are distinct. A 1-neighbor rule is scored on those same training points. What is true of that score?",
        [
            "It equals the error the rule will have on fresh points from the same population.",
            "It grows when k is replaced by 1, because one neighbor cannot memorize a point.",
            "It is zero, because each stored point is its own nearest neighbor, so it is not an estimate of error on fresh points.",
            "It is the fraction of training points whose label differs from the most common training label.",
        ],
        2,
        r"With distinct points, the nearest stored point to a training point is itself, at distance 0, so every training label is copied and the training error is zero. Fresh points are not in that list. Their error can be large while the training error stays zero. The most common training label is not what a 1-neighbor rule returns at every point.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The query is \((1,2)\). Training points are \((1,0)\) and \((4,2)\).",
        [
            r"The squared distance from (1,2) to (1,0) is 0+4, which equals 4.",
            r"The squared distance from (1,2) to (4,2) is 9+0, which equals 9.",
            r"4 is larger than 9, so the nearest training point is (4,2).",
            r"The prediction is the stored label of the point just selected.",
        ],
        2,
        r"The two squared distances 4 and 9 are right. The smaller one is 4, so the nearest point is \((1,0)\), not \((4,2)\). The last step is the right reading of whichever point was selected. The comparison that calls 4 the larger number is the false step.",
        reasons=[
            "4 is smaller than 9, so the nearest point is the one at squared distance 4.",
            "The two squared distances should be added before a neighbor is chosen.",
            "The farther point is always the neighbor when both distances are positive.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about a Euclidean k-neighbor rule are true? Select every true statement.",
        [
            "The rule stores the training points and their labels.",
            "For nonnegative distances, the nearest point by squared Euclidean distance is the nearest point by Euclidean distance.",
            "A smaller k can follow noise in the training sample more closely.",
            "Fitting the rule replaces the training sample by one weight vector of length k.",
            "On distinct training points, the 1-neighbor error on those same points estimates the error on fresh points.",
        ],
        [0, 1, 2],
        r"The rule stores the sample. Squaring is increasing on nonnegative numbers, so it does not change which point is nearest. A smaller neighborhood tracks individual labels, including noise. There is no weight vector of length k. The 1-neighbor training error on distinct points is zero and does not estimate fresh-point error.",
        preview=prev,
    )
    b.num(
        4,
        r"Training points are \((0,0)\) with label 1, \((6,0)\) with label 2, \((0,8)\) with label 2, and \((1,1)\) with label 1. The query is \((2,2)\). No two distances are equal. What is the squared Euclidean distance from the query to its second-nearest training point?",
        8,
        "(unitless)",
        r"Squared distances are 8 to \((0,0)\), 20 to \((6,0)\), 40 to \((0,8)\), and 2 to \((1,1)\). Sorted, they are 2, 8, 20, 40. The second is 8. The nearest squared distance is 2. Using the label of the nearest point answers a different question.",
        fig_r4,
        alt_r4,
        prev,
    )
    b.mc(
        4,
        r"A neighbor count k must be chosen, and a separate batch of fresh points must stay untouched until the final estimate of error. Which choice of k respects that split?",
        [
            "Choose k by the error on the final fresh batch, then report that same error.",
            "Choose the k that makes the 1-neighbor training error smallest.",
            "Choose k by the average distance from each training point to the origin.",
            "Choose k by the error on a held-out slice of the training sample, and do not look at the final fresh batch while choosing.",
        ],
        3,
        r"The final fresh batch estimates error only if it did not choose the rule. Using it to pick k spends that estimate. The 1-neighbor training error is zero for every distinct sample, so it does not pick k. Distance to the origin ignores labels and neighbors. A slice held out of the fitting sample can score each k without touching the final batch.",
        preview=prev,
    )
    b.save()
    return b


def bank_kmeans():
    b = Bank("k-means-clustering")
    prev = PREV["k-means-clustering"]
    fig_r1 = number_line([(0, "0"), (2, "2"), (10, "10")], "points at 0, 2, and 10")
    alt_r1 = "A number line with marks at 0, 2, and 10. Centers are not marked."
    fig_r2 = scatter(
        [(0, 0, "a"), (0, 2, "b"), (6, 1, "c"), (6, 3, "d")],
        "four points",
        None,
    )
    alt_r2 = "Four filled points. Centers are not drawn."
    fig_r2b = number_line([(0, "0"), (2, "2"), (10, "10")], "points at 0, 2, and 10")
    alt_r2b = "A number line with marks at 0, 2, and 10."
    fig_r4 = scatter([(0, 0, "a"), (3, 0, "b"), (12, 1, "c")], "three points", None)
    alt_r4 = "Three filled points. Centers are not drawn."

    b.mc(
        1,
        r"One full pass of k-means uses the current centers. What are the two updates, in the only order that makes the second use the first?",
        [
            "Assign each point to the nearest center, then replace each center by the mean of the points assigned to it.",
            "Replace each center by the mean of every point in the sample, then assign points.",
            "Assign each point to the farthest center, then delete the empty centers.",
            "Replace each center by a training label, then vote those labels.",
        ],
        0,
        r"The mean of a center's points is defined only after the assignment. Using every point in the sample would ignore the assignment. The farthest center raises the sum of squares. Labels are not part of this procedure.",
    )
    b.num(
        1,
        r"Points on a line are 0, 2, and 10. Centers are 0 and 9. No point is equally far from both centers. After one assignment and one mean update, what is the new center that started at 0?",
        1,
        "(unitless)",
        r"Squared distances put 0 and 2 with the center at 0, and 10 with the center at 9. The mean of 0 and 2 is 1. The other center becomes 10. Leaving the center at 0 skips the mean update. Averaging all three points gives 4, which ignores the assignment.",
        fig_r1,
        alt_r1,
    )
    b.mc(
        1,
        r"After an assignment step and after a mean step, what is guaranteed about the sum of squared distances to the assigned centers?",
        [
            "Both steps raise that sum unless the centers were already optimal.",
            "Neither step increases that sum. The result can still depend on the initial centers, and it need not be a global minimum.",
            "The assignment step reaches the global minimum, so the mean step can be skipped.",
            "The sum is the same for every initialization, so the initial centers do not matter.",
        ],
        1,
        r"Moving a point to a nearer center cannot raise its squared distance. For a fixed assignment, the mean is the minimizer of the sum of squared gaps, so the mean step cannot raise the sum either. Different initial centers can fall into different basins. The alternation does not promise the lowest possible sum.",
    )
    b.order(
        2,
        r"Put these steps in the order of one full pass. If a point is equally far from two centers, assign it to the center with the smaller index. Every center in this pass receives at least one point.",
        [
            "Using the current centers, compute the squared distance from every point to every center.",
            "Assign each point to the center with the smallest of those squared distances, breaking a tie by the smaller center index.",
            "Replace each center by the coordinate-wise mean of the points just assigned to it.",
            "Recompute the sum of squared distances from each point to its newly updated center.",
        ],
        r"The assignment compares distances, so those distances come first. The mean of a group is defined only after membership is known. The sum after the pass uses the updated centers, so it cannot be formed from the old centers.",
    )
    b.num(
        2,
        r"Points are \((0,0)\), \((0,2)\), \((6,1)\), and \((6,3)\). Centers are \((1,1)\) and \((5,1)\). No point is equally far from both. After one assignment and one mean update, what is the second coordinate of the center that started at \((1,1)\)?",
        1,
        "(unitless)",
        r"\((0,0)\) and \((0,2)\) are closer to \((1,1)\). Their mean is \((0,1)\). The second coordinate is 1. The points \((6,1)\) and \((6,3)\) update the other center. Averaging all four second coordinates gives 1.5, which includes points that were not assigned to this center.",
        fig_r2,
        alt_r2,
    )
    b.num(
        2,
        r"Points on a line are 0, 2, and 10. Centers start at 0 and 10. After assigning each point to the nearer center and replacing each center by the mean of its points, what is the sum of squared distances from the points to their updated centers?",
        2,
        "(unitless)",
        r"0 and 2 go to the center at 0, and 10 stays with 10. The updated centers are 1 and 10. Squared gaps are \((0-1)^2\), \((2-1)^2\), and \((10-10)^2\), which add to 2. The sum before the mean update, with centers still at 0 and 10, is 4. That older sum is not the value after the update.",
        fig_r2b,
        alt_r2b,
    )
    b.sym(
        3,
        r"One cluster contains only the two numbers a and b. The center that minimizes the sum of squared distances to these two numbers is their average. Write that center in a and b.",
        "(a+b)/2",
        {"a": (-2, 4), "b": (0, 5)},
        r"The sum of squared gaps from c is \((a-c)^2+(b-c)^2\). Its derivative \(2(c-a)+2(c-b)\) is zero at \(c = (a+b)/2\)."
        "\n"
        r"• \(a+b\) is the sum, not the average."
        "\n"
        r"• \(a-b\) is a gap, not the minimizer."
        "\n"
        r"• \(ab/2\) multiplies the two numbers.",
        ["0.5*(a+b)", "(b+a)/2"],
    )
    b.mc(
        3,
        r"Two runs use the same points and the same k, and different initial centers. Both runs stop when a pass no longer moves the centers. What can happen?",
        [
            "They must stop at the same centers, because the sum of squares has one minimizer.",
            "They must stop at the global minimizer, because each pass cuts the sum.",
            "They can stop at different centers. A pass that no longer moves is a stationary point, not a certificate of the global minimum.",
            "They fail unless every cluster stays empty.",
        ],
        2,
        r"Each pass does not increase the sum, but different initial centers can rest at different assignments. A pass that no longer moves is stable under the update. It need not be the lowest sum. Empty clusters are a case to repair. They are not required for a run to stop.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The points 0, 2, and 4 are all assigned to one center.",
        [
            "The three points assigned to the center are 0, 2, and 4.",
            "Their sum is 6, and the assignment contains 3 points.",
            "The updated center is the sum of the points, so the center moves to 6.",
            "Squared distances after the update are measured to that updated center.",
        ],
        2,
        r"The sum 6 and the count 3 are right. The center that minimizes the sum of squared gaps is the mean \(6/3 = 2\), not the sum. Later squared distances do use whatever center the update produced. Dividing by the count is the missing piece.",
        reasons=[
            "The center is the mean, the sum divided by the count, so it moves to 2.",
            "The center is the largest point in the assignment, so it moves to 4.",
            "The center is the sum of squares, so it moves to 0+4+16.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about k-means are true? Select every true statement.",
        [
            "Assigning each point to the nearest center cannot increase the sum of squared distances.",
            "Replacing a center by the mean of its assigned points cannot increase that sum.",
            "Two different initializations can stop at different centers.",
            "Every initialization reaches a global minimum of the sum of squares.",
            "Each point has a label, and the mean update must match that label.",
        ],
        [0, 1, 2],
        r"Both steps are minimizations of the same sum, one over assignments and one over centers, so neither raises it. The sum can have several basins. There are no labels in the update. A stable center is not automatically the global minimizer.",
        preview=prev,
    )
    b.num(
        4,
        r"Points are \((0,0)\), \((3,0)\), and \((12,1)\). Centers start at \((1,1)\) and \((9,1)\). No point is equally far from both. After one assignment and one mean update, what is the sum of squared distances from the points to their updated centers?",
        4.5,
        "(unitless)",
        r"\((0,0)\) and \((3,0)\) are closer to \((1,1)\). \((12,1)\) is closer to \((9,1)\). Updated centers are \((1.5,0)\) and \((12,1)\). Squared distances are \(1.5^2\), \(1.5^2\), and 0, which add to 4.5. Averaging all three points into one center is a different assignment. The sum before the mean update, with centers still at \((1,1)\) and \((9,1)\), is \(2+5+9 = 16\).",
        fig_r4,
        alt_r4,
        prev,
    )
    b.mc(
        4,
        r"A point is equally far from two centers. What does that equality say about the centers?",
        [
            "The centers are a global minimum, because a tie can happen only at the optimum.",
            "The point must be discarded before the mean update.",
            "The two centers must be replaced by their average immediately.",
            "The assignment needs a stated tie break. A tie alone does not show that the centers minimize the sum.",
        ],
        3,
        r"Equal distance means both assignments give that point the same squared cost. The procedure still has to pick one assignment. The rest of the sum can be far from minimal. Discarding the point changes the sample. Averaging the centers is not the mean of an assignment.",
        preview=prev,
    )
    b.save()
    return b


def bank_pca():
    b = Bank("pca-reconstruction")
    prev = PREV["pca-reconstruction"]
    fig_z = plane_vectors([(2, -2, "z"), (0, 1, "v")], "centered z and unit v", "x1", "x2")
    alt_z = "An arrow to the point (2, -2) and a vertical unit arrow. No lengths are printed."
    fig_cloud = scatter([(2, -2, "a"), (-2, -2, "b"), (0, 4, "c")], "three centered rows", None)
    alt_cloud = "Three centered points. No projection and no eigenvalue is marked."

    b.mc(
        1,
        r"A sample has already been centered. One unit principal direction is kept. What is the reconstruction of a centered row?",
        [
            "Its orthogonal projection onto the line of that unit direction.",
            "The same row with the mean added back before any projection.",
            "Its orthogonal projection onto a trailing direction, the one with the smallest variance.",
            "The left singular vector that belongs to that row.",
        ],
        0,
        r"For a unit vector \(v\), the projection of a centered row \(z\) onto the line of \(v\) is \((z^T v)\, v\). The mean was already removed. A trailing direction is the one this reconstruction throws away. A left singular vector has one entry per row. It is not a feature-space direction.",
    )
    b.num(
        1,
        r"A centered row is \((2,-2)\). The kept unit direction is \((0,1)\). The discarded vector is the centered row minus its projection onto that direction. What is the squared length of the discarded vector?",
        4,
        "(unitless)",
        r"The inner product with \((0,1)\) is \(-2\), so the projection is \((0,-2)\). The discarded vector is \((2,0)\), and its squared length is 4. The squared length of the projection is also 4. That is the kept part, not the discarded part. The inner product \(-2\) is not a squared length.",
        fig_z,
        alt_z,
    )
    b.mc(
        1,
        r"Let \(S\) be the sum of the outer products of the centered rows, and let \(C = S/n\) with \(n\) the number of rows. The total, over rows, of the squared lengths discarded by a reconstruction equals",
        [
            "the smallest entry of the centered matrix",
            r"the sum of the discarded eigenvalues of \(S\). If the eigenvalues in hand are those of \(C\), multiply their discarded sum by \(n\)",
            r"the largest eigenvalue of \(C\), with no factor of \(n\)",
            "the square of the sample mean, because the rows were centered",
        ],
        1,
        r"The squared length splits into a kept piece and a discarded piece. Summed over rows, the discarded piece equals the sum of the eigenvalues of \(S\) in the discarded directions. Eigenvalues of \(C = S/n\) are those of \(S\) divided by \(n\), so the same total is \(n\) times the discarded eigenvalues of \(C\). Centering makes the mean zero. It does not make this total zero.",
    )
    b.order(
        2,
        r"Put these steps in the order that reconstructs every row from one leading principal direction. The covariance is the average of the outer products of the centered rows.",
        [
            "Subtract each column's mean from that column, so every row is centered.",
            "Average the outer products of the centered rows. Call that average the covariance.",
            "Take a unit eigenvector of that covariance for its largest eigenvalue. That vector is the kept direction.",
            "Replace each centered row by its inner product with that direction, times the direction.",
        ],
        r"The outer products are of centered rows, so centering comes first. The leading eigenvector is an eigenvector of that covariance, so the covariance comes before the vector. The replacement uses the vector, so it comes last.",
    )
    b.num(
        2,
        r"Three centered rows are \((2,-2)\), \((-2,-2)\), and \((0,4)\). The kept unit direction is \((0,1)\), the leading one. What is the sum, over the three rows, of the squared lengths of the discarded vectors?",
        8,
        "(unitless)",
        r"Each discarded vector keeps the first coordinate only: \((2,0)\), \((-2,0)\), and \((0,0)\). Squared lengths are 4, 4, and 0, and they add to 8. That total is the eigenvalue of the scatter matrix along \((1,0)\). The sum of squared lengths of the reconstructions is 24, which is the kept part.",
        fig_cloud,
        alt_cloud,
    )
    b.num(
        2,
        r"Use the same three centered rows \((2,-2)\), \((-2,-2)\), and \((0,4)\), and the same kept unit direction \((0,1)\). What is the sum of the squared lengths of the three reconstructed rows?",
        24,
        "(unitless)",
        r"Reconstructions are \((0,-2)\), \((0,-2)\), and \((0,4)\). Squared lengths are 4, 4, and 16, and they add to 24. The discarded total is 8. Adding those two totals gives \(8+24 = 32\), the sum of squared lengths of the centered rows, which is a different quantity.",
        fig_cloud,
        alt_cloud,
    )
    b.sym(
        3,
        r"A centered row is (a, b). The only kept unit direction is (1, 0). Write the squared length of the discarded vector as an expression in a and b. An equivalent simplified form is accepted.",
        "a**2 + b**2 - a**2",
        {"a": (-2, 2), "b": (-3, 3)},
        r"The squared length of the row is \(a^2+b^2\). The squared length of the projection onto \((1,0)\) is \(a^2\). The discarded squared length is the difference, which equals \(b^2\)."
        "\n"
        r"• \(a^2\) is the kept piece."
        "\n"
        r"• \(a^2+b^2\) still includes the kept piece."
        "\n"
        r"• \(a+b\) adds coordinates instead of squaring the discarded one.",
        ["b**2", "(b**2)", "b*b"],
    )
    b.mc(
        3,
        r"The kept direction \(v\) is a unit eigenvector. The reconstruction uses \(-v\) instead, with the sign of every score flipped. What happens to the reconstructed rows?",
        [
            r"Every reconstructed row is multiplied by \(-1\).",
            "The discarded squared lengths double.",
            "The reconstructed rows stay the same, because each score and the direction flip together.",
            "The covariance eigenvalues change sign.",
        ],
        2,
        r"The score of \(z\) on \(-v\) is \(-z^T v\). Multiplying that score by \(-v\) returns \((z^T v)\, v\). Eigenvalues of a covariance are variances, so they stay nonnegative. Discarded squared lengths depend on the line, not on which way the unit vector points.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The scatter matrix \(S\), the sum of outer products of the centered rows, has eigenvalues 8 and 24. There are 3 rows. The covariance is \(C = S/3\).",
        [
            r"The eigenvalues of C are 8/3 and 8.",
            r"The leading direction is the one for eigenvalue 8 of C, so the discarded eigenvalue of C is 8/3.",
            r"The sum of squared discarded lengths equals that discarded eigenvalue of C, so the sum is 8/3.",
            r"The same sum equals the discarded eigenvalue of S.",
        ],
        2,
        r"Dividing by 3 scales both eigenvalues, and 8 is the leading one. The sum of squared discarded lengths equals the discarded eigenvalue of \(S\), which is 8, and it equals \(3\) times the discarded eigenvalue of \(C\). Using the eigenvalue of \(C\) without the factor 3 is the false step. The last step states the matching identity for \(S\).",
        reasons=[
            "Eigenvalues of C are eigenvalues of S divided by the sample size, so the discarded sum is 3 times 8/3, which is 8.",
            "Centering forces every discarded length to 0, so the sum is 0.",
            "The leading eigenvalue is the discarded one, so the sum is 8 with no further factor.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about reconstruction from principal directions are true? Select every true statement.",
        [
            "On one unit direction, the reconstruction of a centered row is the inner product times that direction.",
            "Summed over the sample, the squared discarded lengths equal the discarded eigenvalues of the scatter matrix of centered rows.",
            "If those eigenvalues were computed from the covariance that divides by the sample size, multiply the discarded ones by the sample size to recover the same sum.",
            "Left singular vectors are the feature directions used in the reconstruction.",
            "The rows should be projected before the column means are removed.",
        ],
        [0, 1, 2],
        r"The projection formula is the inner product times the unit direction. Summing the discarded squares collects the discarded eigenvalues of the scatter matrix. Dividing that matrix by the sample size divides those eigenvalues, so the sum is recovered by multiplying back. Left singular vectors live in sample space. Projecting before centering keeps the mean in the fit.",
        preview=prev,
    )
    b.num(
        4,
        r"A covariance of centered rows has eigenvalues 8 and \(\tfrac{8}{3}\). The larger one is the variance along the kept direction. What fraction of the total variance does that kept direction carry?",
        0.75,
        "(unitless)",
        r"The total variance is \(8 + \tfrac{8}{3} = \tfrac{32}{3}\). The kept share is \(8 / \tfrac{32}{3} = \tfrac{3}{4}\). The discarded share is \(\tfrac{1}{4}\). Multiplying the discarded eigenvalue by the sample size answers the summed squared error, not this fraction.",
        preview=prev,
    )
    b.mc(
        4,
        r"In two features, a reconstruction keeps both principal directions. What is the sum of squared discarded lengths?",
        [
            "The larger eigenvalue of the covariance.",
            "The sample size.",
            "Half the sum of the two eigenvalues of the scatter matrix.",
            "Zero, because every centered coordinate is kept.",
        ],
        3,
        r"Keeping both directions in a plane spans the whole feature space. The projection of each centered row is the row itself, so nothing is discarded. Either eigenvalue alone is the error of keeping only one direction. The sample size scales eigenvalues when the covariance, rather than the scatter matrix, is used. It is not the error of a full reconstruction.",
        preview=prev,
    )
    b.save()
    return b


def bank_kde():
    b = Bank("kernel-density-estimate")
    prev = PREV["kernel-density-estimate"]
    fig_b = number_line([(0, "0"), (2, "2"), (4, "4")], "samples at 0, 2, and 4")
    alt_b = "A number line with samples at 0, 2, and 4. The density height is not marked."
    fig_c = number_line([(0, "0, twice"), (3, "3")], "samples at 0 (twice) and 3")
    alt_c = "A number line with two samples at 0 and one sample at 3."
    fig_d = number_line([(0, "0"), (4, "4")], "samples at 0 and 4")
    alt_d = "A number line with samples at 0 and 4."
    fig_e = number_line([(1, "1"), (2, "2"), (3, "3")], "samples at 1, 2, and 3")
    alt_e = "A number line with samples at 1, 2, and 3."

    b.mc(
        1,
        r"The figure shows one bump centered at 0. A kernel density estimate builds a curve from a sample by",
        [
            "placing a copy of a nonnegative bump of width h, scaled by 1/h, at each sample, then averaging those copies",
            "fitting the maximum-margin separator whose kernel is this bump",
            "replacing the sample by the single nearest neighbor and returning that neighbor's label",
            "taking the logarithm of the sample mean",
        ],
        0,
        r"The estimate is an average of bumps. The bump is nonnegative and integrates to 1, and the factor \(1/h\) keeps that integral after the width changes. A maximum-margin separator uses a different meaning of the word kernel. A neighbor rule returns a label. The log of the mean is not a density.",
        BUMP,
        ALT_BUMP,
    )
    b.num(
        1,
        r"The box bump equals \(\tfrac{1}{2}\) when its argument is in \([-1,1]\), and 0 otherwise. Three samples are 0, 2, and 4. The width is \(h = 1\). The estimate at a query x is the average of \(\tfrac{1}{h}\) times the bump at \((x - x_i)/h\). What is the estimate at \(x = 1\)?",
        1 / 3,
        "per unit length",
        r"The scaled arguments are 1, \(-1\), and \(-3\). The bump equals \(\tfrac{1}{2}\) at the first two and 0 at the third. Each contributing term is \(\tfrac{1}{3}\cdot 1\cdot \tfrac{1}{2}\), and two of them add to \(\tfrac{1}{3}\). Forgetting the factor \(1/h\) would leave the average of the raw bump values. Including the sample at 4, which is outside the window, would add a third term that is zero anyway. Using three contributors of \(\tfrac{1}{2}\) without the outside test is the mistake that overcounts.",
        fig_b,
        alt_b,
    )
    b.mc(
        1,
        r"The bump and the sample stay fixed, and the width h gets smaller. What happens to the estimate?",
        [
            "It becomes the maximum-margin separator of the sample.",
            "It follows the sample more tightly, and the variance of the estimate goes up.",
            "It stops integrating to 1, because a narrower bump always has a smaller integral.",
            "It converges to the sample mean and no longer depends on the query.",
        ],
        1,
        r"A smaller width lets only nearby samples contribute, so the curve tracks local clumps and changes more from sample to sample. The factor \(1/h\) holds the integral at 1. The estimate is not a separator, and it still depends on where the query sits.",
    )
    b.order(
        2,
        r"Put these steps in the order that evaluates a kernel density estimate at one query.",
        [
            "Choose a bump that is nonnegative and integrates to 1, and choose a width h greater than 0.",
            "At each sample, place a copy of that bump stretched to width h and multiplied by 1/h.",
            "Average those copies, using one copy per sample.",
            "Read the height of that average at the query. That height is the density estimate.",
        ],
        r"The copies are built from the chosen bump and the chosen width, so the choice comes first. The average is an average of those copies, so it comes after they exist. The height is read from the average, so it comes last.",
    )
    b.num(
        2,
        r"Use the same box bump: \(\tfrac{1}{2}\) on \([-1,1]\), and 0 elsewhere. The samples are 0, 0, and 3, so two samples sit at 0. The width is \(h = 1\). What is the estimate at \(x = 3\)?",
        1 / 6,
        "per unit length",
        r"Only the sample at 3 falls inside the window. Its term is \(\tfrac{1}{3}\cdot \tfrac{1}{1}\cdot \tfrac{1}{2} = \tfrac{1}{6}\). The two samples at 0 are 3 widths away, so they contribute 0. Averaging as if all three samples contributed \(\tfrac{1}{2}\) gives \(\tfrac{1}{2}\), which ignores the window.",
        fig_c,
        alt_c,
    )
    b.num(
        2,
        r"Use the same box bump, \(\tfrac{1}{2}\) on \([-1,1]\). Two samples are 0 and 4. The width is \(h = 2\). What is the estimate at \(x = 2\)?",
        0.25,
        "per unit length",
        r"Both scaled arguments equal 1, so both bumps equal \(\tfrac{1}{2}\). The estimate is \(\tfrac{1}{2}\cdot \tfrac{1}{2}\cdot \tfrac{1}{2}\cdot 2 = \tfrac{1}{4}\). Dropping the factor \(1/h\) leaves \(\tfrac{1}{2}\). Using \(h = 1\) would put both samples outside the window and give 0.",
        fig_d,
        alt_d,
    )
    b.sym(
        3,
        r"One sample sits at m. The bump is the standard normal density, and the width is h > 0. The estimate at a query x is (1/h) times that bump evaluated at (x-m)/h. Write the estimate in x, m, and h.",
        "exp(-((x-m)/h)**2/2)/(h*sqrt(2*pi))",
        {"x": (-1.5, 1.5), "m": (-1.5, 1.5), "h": (0.4, 2.5)},
        r"The standard normal density at u is \(\exp(-u^2/2)/\sqrt{2\pi}\). Substituting \(u = (x-m)/h\) and multiplying by \(1/h\) gives the estimate."
        "\n"
        r"• Dropping \(1/h\) leaves a curve whose integral is h, not 1."
        "\n"
        r"• Using \((x-m)^2\) without \(h^2\) in the exponent ignores the width."
        "\n"
        r"• A factor \(h\) in the numerator, instead of the denominator, widens the bump and raises its integral.",
        [
            "1/(h*sqrt(2*pi))*exp(-((x-m)/h)**2/2)",
            "exp(-((x-m)**2)/(2*h**2))/(h*sqrt(2*pi))",
        ],
    )
    b.mc(
        3,
        r"Which sentence uses the word kernel in the sense of a kernel density estimate?",
        [
            "The kernel is the feature map inside a maximum-margin separator.",
            "The kernel is the number of nearest labels that vote.",
            "The kernel is a nonnegative bump that integrates to 1, placed at each sample.",
            "The kernel is the covariance eigenvector with the largest eigenvalue.",
        ],
        2,
        r"Here the kernel is the bump. A maximum-margin separator uses a different object that happens to share the name. A neighbor count is k, not this bump. A leading eigenvector is a principal direction.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The box bump equals 1/2 on [-1, 1]. One sample is used. The width is h = 2. The query is the sample itself.",
        [
            r"The bump argument is (x-x_i)/h = 0, which lies in [-1, 1].",
            r"The raw bump height at that argument is 1/2.",
            r"The density estimate equals that raw height, so the estimate is 1/2.",
            r"A density built this way has to integrate to 1 over the line.",
        ],
        2,
        r"The argument 0 and the raw height \(\tfrac{1}{2}\) are right. Stretching the bump to width 2 multiplies the integral by 2 unless the height is divided by 2. The estimate is \(\tfrac{1}{2}\cdot \tfrac{1}{2} = \tfrac{1}{4}\). The last step is the integral constraint that the missing factor protects.",
        reasons=[
            "The width-scaled estimate multiplies the raw bump by 1/h, so the height is (1/2)/2 = 1/4.",
            "A single sample forces the estimate to be a point mass of 1 at the sample.",
            "The raw bump already integrates to h, so no extra factor is allowed.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about a kernel density estimate are true? Select every true statement.",
        [
            "The bump is nonnegative and integrates to 1.",
            "The estimate is the average, over the samples, of the bumps scaled to width h.",
            "A smaller width follows the sample more tightly and raises the variance of the estimate.",
            "This bump is the kernel inside a maximum-margin separator.",
            "The estimate cannot exceed 1, because a density is a probability.",
        ],
        [0, 1, 2],
        r"The bump is a density shape, and the estimate averages the scaled copies. Narrow bumps track the sample and vary more across samples. The separator kernel is a different object. A density can exceed 1. Probability is the integral over a set, and a single point still has probability 0.",
        preview=prev,
    )
    b.num(
        4,
        r"Use the box bump, \(\tfrac{1}{2}\) on \([-1,1]\). Samples are 1, 2, and 3. The width is \(h = 2\). What is the estimate at \(x = 0\)?",
        1 / 6,
        "per unit length",
        r"Scaled arguments are \(0.5\), \(1\), and \(1.5\). The first two lie in \([-1,1]\) and the third does not. Two terms of \(\tfrac{1}{3}\cdot \tfrac{1}{2}\cdot \tfrac{1}{2}\) add to \(\tfrac{1}{6}\). Counting all three samples gives \(\tfrac{1}{4}\), which includes a sample outside the window.",
        fig_e,
        alt_e,
        prev,
    )
    b.mc(
        4,
        r"A very large width and a very small width are the two ends of this estimate. Which description matches those ends?",
        [
            "Large width memorizes every sample. Small width is a single global average.",
            "Both ends integrate to the sample size rather than to 1.",
            "Large width is a maximum-margin rule. Small width is 1 nearest neighbor.",
            "Large width oversmooths, which is high bias. Small width tracks noise, which is high variance.",
        ],
        3,
        r"A wide bump mixes distant samples, so peaks get pulled toward a broad average. A narrow bump spikes at the samples and moves when the sample moves. The \(1/h\) factor holds the integral at 1 at both ends. Neither end is a margin separator.",
        preview=prev,
    )
    b.save()
    return b


def bank_gmm():
    b = Bank("gaussian-mixture-model")
    prev = PREV["gaussian-mixture-model"]
    d1 = gauss(0, 0, 1)
    d2 = gauss(0, 3, 1)
    mix = 0.5 * d1 + 0.5 * d2
    e1 = gauss(0, 0, 1)
    e2 = gauss(0, 2, 1)
    mix2 = 0.25 * e1 + 0.75 * e2
    resp = d1 / (d1 + d2)
    fig_m = number_line([(0, "mean 0"), (3, "mean 3")], "component means at 0 and 3")
    alt_m = "A number line with component means at 0 and 3. No density height is marked."
    fig_n = number_line([(0, "mean 0"), (2, "mean 2")], "component means at 0 and 2")
    alt_n = "A number line with component means at 0 and 2. No density height is marked."

    b.mc(
        1,
        r"A Gaussian mixture density in one dimension is",
        [
            "a weighted sum of Gaussian densities, with nonnegative weights that add to 1",
            "the product of those Gaussian densities, with no weights",
            "one Gaussian density whose variance is the sum of the component variances",
            "the log of the sum of the component means",
        ],
        0,
        r"The mixture density is \(\sum_k \pi_k\, \varphi_k(x)\), with \(\pi_k \ge 0\) and \(\sum_k \pi_k = 1\). A product would be a different model. Adding variances does not produce the mixture. The log of a sum of means is not a density.",
    )
    b.num(
        1,
        r"A normal density with mean m and variance v is \(\left(2\pi v\right)^{-1/2}\exp\left(-(x-m)^2/(2v)\right)\). Two components have weights \(\tfrac{1}{2}\) and \(\tfrac{1}{2}\), means 0 and 3, and variances 1 and 1. What is the mixture density at \(x = 0\)?",
        mix,
        "per unit length",
        rf"The component densities at 0 are {show(d1)} and {show(d2)}. Half of each adds to {show(mix)}. Adding the densities without the weights doubles the result. The log of the sum is a log likelihood contribution, not the density.",
        fig_m,
        alt_m,
    )
    b.mc(
        1,
        r"Why is maximizing a Gaussian mixture likelihood not a linear least-squares problem?",
        [
            "Because each Gaussian density is unbounded.",
            "Because the log of a sum of component densities is not a sum of squares in the means and the weights, and the maximizer has no linear closed form.",
            "Because a mixture density cannot integrate to 1.",
            "Because the weights are required to be negative.",
        ],
        1,
        r"The log likelihood adds, over the sample, the log of a weighted sum. The log stops outside that sum, so the objective is not a squared residual in the parameters. The weights stay nonnegative and add to 1, and each component density integrates to 1, so the mixture does too.",
    )
    b.order(
        2,
        r"Put these steps in the order that evaluates a two-component mixture density at one query, and then the query's contribution to the log likelihood.",
        [
            "Evaluate each component's Gaussian density at the query.",
            "Multiply each density by that component's weight.",
            "Add the products. The sum is the mixture density at the query.",
            "Take the logarithm of that sum. That log is the query's contribution to the log likelihood.",
        ],
        r"The products need the component densities. The sum needs the products. The log likelihood contribution is the log of the mixture density, so it needs the sum. Taking the log before the sum would be a different expression.",
    )
    b.num(
        2,
        r"Three mixture weights are nonnegative and add to 1. Two of them are 0.2 and 0.5. What is the third?",
        0.3,
        "(unitless)",
        r"The weights add to 1, so the third is \(1 - 0.2 - 0.5 = 0.3\). Adding the two known weights gives 0.7, which is their total, not the missing weight. A weight of 0 would drop a component that this mixture still has.",
    )
    b.num(
        2,
        r"Use the normal density \(\left(2\pi v\right)^{-1/2}\exp\left(-(x-m)^2/(2v)\right)\). Weights are 0.25 and 0.75, means are 0 and 2, and both variances are 1. What is the mixture density at \(x = 0\)?",
        mix2,
        "per unit length",
        rf"The component densities at 0 are {show(e1)} and {show(e2)}. The weighted sum is \(0.25\) times the first plus \(0.75\) times the second, which equals {show(mix2)}. Equal weights of \(\tfrac{{1}}{{2}}\) would be a different mixture. The log of this value is not the density.",
        fig_n,
        alt_n,
    )
    b.sym(
        3,
        r"Two components have equal weight 1/2, means 0 and m, and variance 1. Use the normal density (2*pi)^(-1/2) * exp(-(x-mean)^2 / 2). Write the mixture density at x as an expression in x and m.",
        "(1/2)*(exp(-(x**2)/2)+exp(-((x-m)**2)/2))/sqrt(2*pi)",
        {"x": (-1, 2), "m": (0.5, 3)},
        r"Each component contributes half of a standard normal density, one centered at 0 and one at m. The mixture adds those two contributions."
        "\n"
        r"• Adding the logs instead of the densities applies the log too early."
        "\n"
        r"• Dropping the factor \(1/2\) treats both weights as 1."
        "\n"
        r"• Using only the component at 0 drops the second mean.",
        [
            "0.5*exp(-(x**2)/2)/sqrt(2*pi) + 0.5*exp(-((x-m)**2)/2)/sqrt(2*pi)",
            "(exp(-(x**2)/2)+exp(-((x-m)**2)/2))/(2*sqrt(2*pi))",
        ],
    )
    b.mc(
        3,
        r"A single Gaussian density and a mixture of two Gaussian densities are fit to the same sample. Which contrast is true?",
        [
            "Both log likelihoods are sums of squared residuals, so both maximizers are linear formulas.",
            "The mixture is always itself a Gaussian density, with mean equal to the average of the component means.",
            "The single Gaussian log likelihood is a sum of logs. The mixture log likelihood is a sum of logs of sums, and that maximizer has no linear closed form.",
            "The mixture weights must all equal 1, so the two models are the same.",
        ],
        2,
        r"For one Gaussian, the log of a product over points is a sum of logs, and the mean maximizer is the sample average. A mixture puts a sum inside each log. A weighted sum of two different Gaussians is not a Gaussian. Weights add to 1. They are not each equal to 1.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. At one point the two weighted component densities are 0.5*d1 and 0.5*d2, and both d1 and d2 are positive.",
        [
            r"The mixture density at the point is 0.5*d1 + 0.5*d2.",
            r"The point's contribution to the log likelihood is the log of that mixture density.",
            r"The log of a sum equals the sum of the logs, so the contribution equals log(0.5*d1) + log(0.5*d2).",
            r"Maximizing a sum of those rewritten contributions would solve a different problem than the mixture likelihood.",
        ],
        2,
        r"The mixture density and the fact that the log likelihood uses the log of that density are right. The log of a sum is not the sum of the logs. The last step is right: maximizing the sum of the separate logs is a different objective.",
        reasons=[
            "The log of a sum is not the sum of the logs, so the contribution stays the log of 0.5*d1 + 0.5*d2.",
            "Weights must be negative before a log is legal.",
            "A mixture density is a product, so the contribution is log(d1)*log(d2).",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about a Gaussian mixture are true? Select every true statement.",
        [
            "The weights are nonnegative and add to 1.",
            "The density at a point is the weighted sum of the component densities at that point.",
            "The log of that sum is not the sum of the logs.",
            "A mixture of two Gaussian densities is always itself a Gaussian density.",
            "Maximizing the mixture likelihood is a linear least-squares problem.",
        ],
        [0, 1, 2],
        r"Weights form a discrete probability on the components. The density is their weighted sum of Gaussian densities. The log stays outside the sum. Two different bells added together are not one bell. The resulting likelihood has no linear closed form.",
        preview=prev,
    )
    b.num(
        4,
        r"Use the mixture of the first numeric question: equal weights, means 0 and 3, variances 1 and 1. The responsibility of component 1 at a point is that component's weighted density divided by the mixture density. What is the responsibility of the component with mean 0, evaluated at \(x = 0\)?",
        resp,
        "(unitless)",
        rf"Equal weights cancel. The responsibility is {show(d1)} divided by {show(d1)} + {show(d2)}, which equals {show(resp)}. The mixture density itself is {show(mix)}, which is not a responsibility. The weight \(\tfrac{{1}}{{2}}\) is not the responsibility, because the two component densities differ at this point.",
        fig_m,
        alt_m,
        prev,
    )
    b.mc(
        4,
        r"The mixture likelihood, as a function of the means and the weights, can have more than one peak. What does that say about a fit?",
        [
            "Every peak has the same means, so initialization does not matter.",
            "The log of the sum is a sum of squares, so there is one linear solution.",
            "A peak is illegal unless every responsibility equals 1.",
            "A procedure that climbs the likelihood can stop at different peaks from different initial means. A peak need not be the global maximum.",
        ],
        3,
        r"A sum inside the log makes the likelihood nonconvex in the component parameters. Climbing it finds a stationary point of that climb. Another start can find another peak. Responsibilities are not required to be 1, and the objective is not a squared residual.",
        preview=prev,
    )
    b.save()
    return b


def bank_em():
    b = Bank("expectation-maximization")
    prev = PREV["expectation-maximization"]
    # Points 0 and 2, equal weights, means 0 and 2, variance 1.
    p1_0 = 0.5 * gauss(0, 0, 1)
    p2_0 = 0.5 * gauss(0, 2, 1)
    p1_2 = 0.5 * gauss(2, 0, 1)
    p2_2 = 0.5 * gauss(2, 2, 1)
    r0 = p1_0 / (p1_0 + p2_0)
    r2 = p1_2 / (p1_2 + p2_2)
    mu = (r0 * 0 + r2 * 2) / (r0 + r2)
    fig_e = number_line([(0, "0"), (4, "4")], "points at 0 and 4")
    alt_e = "A number line with points at 0 and 4. Responsibilities are not drawn."
    fig_f = number_line([(0, "0"), (2, "2"), (6, "6")], "points at 0, 2, and 6")
    alt_f = "A number line with points at 0, 2, and 6."
    fig_g = number_line([(0, "0"), (2, "2")], "points at 0 and 2")
    alt_g = "A number line with points at 0 and 2. Current means are not marked."

    b.mc(
        1,
        r"Expectation maximization for a Gaussian mixture alternates two steps. What do they do?",
        [
            "The E step computes each point's component probabilities under the current parameters. The M step refits each component by a weighted maximum likelihood, using those probabilities as weights.",
            "The E step assigns each point to exactly one component. The M step deletes the other components.",
            "The E step replaces every mean by 0. The M step sets every weight equal to 1.",
            "The E step maximizes the training error. The M step minimizes the neighbor count.",
        ],
        0,
        r"Responsibilities are the component probabilities given the point and the current parameters. The M step then refits each component by maximum likelihood with those probabilities held fixed as weights. A hard assignment is a different algorithm. Setting means to 0 or weights to 1 ignores the responsibilities.",
    )
    b.num(
        1,
        r"Two points are 0 and 4. Their responsibilities for component 1 are 0.75 and 0.25. The updated mean of component 1 is the responsibility-weighted average of the points. What is that mean?",
        1,
        "(unitless)",
        r"The weighted sum is \(0.75\cdot 0 + 0.25\cdot 4 = 1\). The mass is \(0.75+0.25 = 1\). The mean is \(1/1 = 1\). Dividing by the sample size 2 instead of the mass gives \(0.5\). The unweighted average of 0 and 4 is 2, which ignores the responsibilities.",
        fig_e,
        alt_e,
    )
    b.mc(
        1,
        r"A full E step followed by a full M step has just finished. What is guaranteed?",
        [
            "The mixture likelihood is now the global maximum.",
            "The mixture likelihood does not decrease. The parameters can still be only a stationary point, not the global maximizer.",
            "Every responsibility is now exactly 0 or 1.",
            "The likelihood must decrease, because the weights changed.",
        ],
        1,
        r"The E step builds a lower bound that touches the mixture log likelihood at the current parameters. The M step maximizes that bound, so the mixture log likelihood at the new parameters is at least as high as before. The bound's maximum need not be the global maximum of the likelihood. Responsibilities stay soft.",
    )
    b.order(
        2,
        r"Put these steps in the order that updates component 1 from the current parameters. The component mass means the sum of the responsibilities for component 1.",
        [
            "From the current weights, means, and variances, compute each point's responsibility for component 1.",
            "Add those responsibilities. Call the sum the component mass.",
            "Divide the responsibility-weighted sum of the point values by that mass. The quotient is the new mean.",
            "Subtract that new mean from each point, square the gaps, weight them by the same responsibilities, and divide by the same mass. The quotient is the new variance.",
        ],
        r"The mass is a sum of responsibilities, so the responsibilities come first. The mean divides by that mass. The variance uses the new mean, so it cannot be computed before the mean exists.",
    )
    b.num(
        2,
        r"Points are 0 and 4, with responsibilities 0.75 and 0.25 for component 1. The updated mean is the weighted average, which equals 1. The updated variance is the responsibility-weighted average of squared gaps from that new mean, divided by the responsibility mass. What is the updated variance?",
        3,
        "(unitless)",
        r"Gaps from 1 are \(-1\) and \(3\). Weighted squared gaps are \(0.75\cdot 1 + 0.25\cdot 9 = 3\). The mass is 1, so the variance is 3. Dividing by the sample size 2 instead gives \(1.5\). Using gaps from 0, the unweighted origin, does not use the new mean.",
        fig_e,
        alt_e,
    )
    b.num(
        2,
        r"Three points have responsibilities 1, 1, and 0 for component 1. The updated weight of component 1 is the responsibility mass divided by the number of points. What is that weight?",
        2 / 3,
        "(unitless)",
        r"The mass is \(1+1+0 = 2\). Dividing by 3 points gives \(\tfrac{2}{3}\). The mass 2 is not a weight, because a weight is a share of the sample. A weight of 1 would say every point belongs only to this component, and the third responsibility is 0.",
        fig_f,
        alt_f,
    )
    b.sym(
        3,
        r"Component 1 has responsibility p on the point 0 and responsibility 1-p on the point x. The mass is 1. The updated mean is the responsibility-weighted average. Write that mean in p and x.",
        "(1-p)*x",
        {"p": (0.05, 0.95), "x": (0.5, 4)},
        r"The weighted sum is \(p\cdot 0 + (1-p)\cdot x\). Dividing by the mass 1 leaves \((1-p) x\)."
        "\n"
        r"• \(p x\) weights the point x by the responsibility of the other point."
        "\n"
        r"• \(x/2\) is the unweighted average of 0 and x."
        "\n"
        r"• \(p+x\) adds a responsibility to a location.",
        ["x*(1-p)", "x - p*x"],
    )
    b.mc(
        3,
        r"A responsibility of a point for a component, in the E step, is",
        [
            "the mixture weight of that component, the same number for every point",
            "the squared distance from the point to the component mean",
            "the probability that the point belongs to that component, given the point and the current parameters",
            "the sample size divided by the number of components",
        ],
        2,
        r"The responsibility is that component's current weighted density, divided by the sum of the weighted densities. The mixture weight does not depend on the point. A squared distance is what a hard assignment compares. The sample size is not a responsibility.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. Responsibilities of component 1 on the points 0 and 6 are 0.5 and 0.5.",
        [
            r"The responsibility mass is 0.5+0.5, which equals 1.",
            r"The responsibility-weighted sum of the points is 0*0.5 + 6*0.5, which equals 3.",
            r"Divide that weighted sum by the number of points, 2, so the new mean is 1.5.",
            r"The new variance uses this new mean when it forms squared gaps.",
        ],
        2,
        r"The mass 1 and the weighted sum 3 are right. The weighted average divides by the mass, so the mean is \(3/1 = 3\). Dividing by the sample size 2 treats the mass as if it were 2. The variance step does use the mean the update just chose, so the false step is the division.",
        reasons=[
            "The mean divides the weighted sum by the responsibility mass, so the mean is 3/1 = 3.",
            "The mean is the larger point, so it equals 6.",
            "The mean adds the mass to the weighted sum, so it equals 4.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about expectation maximization for a mixture are true? Select every true statement.",
        [
            "The E step computes responsibilities from the current parameters.",
            "The M step refits each component by a weighted maximum likelihood.",
            "A full E step followed by a full M step does not decrease the mixture likelihood.",
            "The E step assigns every point to exactly one component.",
            "One full step is guaranteed to reach the global maximizer.",
        ],
        [0, 1, 2],
        r"Responsibilities come from the current weighted densities. The M step is the weighted fit. The lower-bound argument keeps the mixture likelihood from falling. Hard assignment is a different update. A stationary point of the alternation need not be the global maximum.",
        preview=prev,
    )
    b.num(
        4,
        r"Two points are 0 and 2. Current parameters: equal weights \(\tfrac{1}{2}\), means 0 and 2, variances 1 and 1. Use the normal density \(\left(2\pi v\right)^{-1/2}\exp\left(-(x-m)^2/(2v)\right)\). The responsibility of a point for component 1 is that component's weighted density divided by the mixture density. The new mean of component 1 is the responsibility-weighted average of the two points. What is that new mean?",
        mu,
        "(unitless)",
        rf"Responsibilities of component 1 are {show(r0)} at 0 and {show(r2)} at 2. Their mass is 1 by symmetry of the two points. The weighted average is {show(r2)} times 2, which equals {show(mu)}. Leaving the mean at 0 skips the update. The midpoint 1 would be the mean only if the responsibilities were equal, and they are not.",
        fig_g,
        alt_g,
        prev,
    )
    b.mc(
        4,
        r"As component variances shrink toward 0 while means stay apart, the responsibilities of a typical point become nearly 0 or 1. How does that limit sit next to k-means?",
        [
            "The limit is a kernel density estimate with width equal to the variance.",
            "The responsibilities become the mixture weights and stop depending on the point.",
            "The M step becomes an unweighted average of every point in the sample.",
            "The E step becomes close to a hard assignment to the nearest mean, which is the assignment step of k-means. This skill's update stays soft at any positive variance.",
        ],
        3,
        r"A very peaked Gaussian puts almost all of the responsibility on the closest mean. That is the hard assignment k-means uses. At any positive variance the responsibilities stay between 0 and 1, and the M step stays weighted. A density estimate does not assign components. Mixture weights are not responsibilities.",
        preview=prev,
    )
    b.save()
    return b


def bank_bias():
    b = Bank("bias-variance-tradeoff")
    prev = PREV["bias-variance-tradeoff"]
    # variance of 2, 4, 6
    var_246 = ((2 - 4) ** 2 + (4 - 4) ** 2 + (6 - 4) ** 2) / 3
    total_246 = 1 + (4 - 1) ** 2 + var_246
    # 0, 0, 6, true 2, noise 5
    var_006 = ((0 - 2) ** 2 + (0 - 2) ** 2 + (6 - 2) ** 2) / 3
    total_006 = 5 + (2 - 2) ** 2 + var_006

    b.mc(
        1,
        r"At one fixed input, a predictor is fit on a fresh training sample, and the label is the true regression value plus mean-zero noise. For squared error, the expected error splits into",
        [
            "the noise variance, plus the square of the bias, plus the variance of the predictor",
            "the bias alone, with no square and no noise term",
            "the training error of 1 nearest neighbor, which is zero on distinct points",
            "a sum that is claimed to hold for every loss, including a 0-1 loss",
        ],
        0,
        r"Write the error as noise, plus the gap from the true value to the expected predictor, plus the gap from that expectation to the predictor. Cross terms vanish, and the square leaves three nonnegative pieces. The split is for squared error. It is not claimed for a 0-1 loss. The zero training error of 1 nearest neighbor is a different fact.",
    )
    b.num(
        1,
        r"At a fixed input the bias is 2, the variance of the predictor is 3, and the label-noise variance is 4. What is the expected squared error?",
        4 + 4 + 3,
        "(unitless)",
        r"The noise term is 4, the squared bias is \(2^2 = 4\), and the predictor variance is 3. They add to 11. Adding the bias without squaring it gives \(2+3+4 = 9\). Dropping the noise gives 7, and the noise does not depend on the predictor.",
    )
    b.mc(
        1,
        r"A more flexible predictor is compared with a less flexible one, under squared error, at the same input. What can the extra flexibility do?",
        [
            "It removes the noise variance, because a flexible rule can fit the noise exactly on fresh labels.",
            "It can lower the bias and raise the variance of the predictor. The noise variance stays put.",
            "It lowers bias, variance, and noise together.",
            "It is required to raise the bias, because flexibility always moves the expected predictor farther from the truth.",
        ],
        1,
        r"Flexibility lets the expected predictor sit closer to the true regression value, which cuts bias, while the predictor swings more from sample to sample, which raises variance. The noise variance is a property of the labels. It does not change when the predictor changes. Flexibility is not required to raise bias.",
    )
    b.order(
        2,
        r"The predictor on three equally likely training samples equals 1, 3, and 5. Its variance term is already known to be 8/3. The true regression value is 1. The noise variance is 1. Put the remaining arithmetic in the order that builds the expected squared error.",
        [
            "Average the predictor values 1, 3, and 5. The average is 3.",
            "Subtract the true regression value 1 from that average. The bias is 2.",
            "Square that bias. The squared bias is 4.",
            "Add the variance term 8/3 and the noise variance 1 to that squared bias.",
        ],
        r"The bias is the average minus the true value, so the average comes first. The squared bias squares that gap, so it comes next. The expected squared error adds the already known variance term and the noise to that square, so the addition comes last.",
    )
    b.num(
        2,
        r"A predictor at a fixed input takes the values 2, 4, and 6, each with equal probability over the training sample. What is the variance of the predictor at that input?",
        var_246,
        "(unitless)",
        r"The average is 4. Squared gaps are 4, 0, and 4. Their average is \(\tfrac{8}{3}\). The average 4 is the expectation, not the variance. The squared gap from 0, using the origin instead of the average, is a different number.",
    )
    b.num(
        2,
        r"Continue the previous numbers: predictor values 2, 4, and 6 are equally likely, so the expectation is 4 and the variance is \(\tfrac{8}{3}\). The true regression value is 1. The noise variance is 1. What is the expected squared error?",
        total_246,
        "(unitless)",
        r"Squared bias is \((4-1)^2 = 9\). Adding the noise 1 and the variance \(\tfrac{8}{3}\) gives \(1+9+\tfrac{8}{3} = \tfrac{38}{3}\). Using the bias 3 without squaring it drops the square. The variance \(\tfrac{8}{3}\) alone omits both the bias and the noise.",
    )
    b.sym(
        3,
        r"At a fixed input, the noise variance is s, the bias is b, and the predictor variance is v. For squared error, write the expected squared error in s, b, and v.",
        "s + b**2 + v",
        {"s": (0.2, 3), "b": (-2, 2), "v": (0.2, 3)},
        r"The decomposition is noise variance, plus the square of the bias, plus the predictor variance."
        "\n"
        r"• \(s+b+v\) forgets to square the bias."
        "\n"
        r"• \(s+b^2\) drops the predictor variance."
        "\n"
        r"• \(b^2+v\) drops the noise, which does not depend on the predictor.",
        ["s + v + b**2", "b**2 + s + v", "v + s + b*b"],
    )
    b.mc(
        3,
        r"The predictor changes. The noise variance in the squared-error split does not. Why?",
        [
            "Because the noise variance is computed on the training sample after the fit, so a better fit shrinks it.",
            "Because the noise is the squared bias under another name.",
            "Because the noise is the fresh label's fluctuation around the true regression value, and that fluctuation is independent of how the predictor was built.",
            "Because every predictor has bias zero, so only the noise remains.",
        ],
        2,
        r"The label is the true regression value plus noise. The expectation of the squared noise is a property of that noise. Independence kills the cross term with the predictor. Fitting harder does not rewrite the noise distribution. Bias is a separate term, and it need not be zero.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The expected predictor is 5, the true regression value is 3, the predictor variance is 4, and the noise variance is 1.",
        [
            r"The bias is 5-3, which equals 2.",
            r"The predictor variance is 4 and the noise variance is 1.",
            r"The expected squared error adds the bias, the variance, and the noise, so it equals 2+4+1 = 7.",
            r"The noise term in that sum does not depend on the predictor.",
        ],
        2,
        r"The bias 2, the variance 4, and the noise 1 are right, and the noise is independent of the predictor. The bias enters as its square, \(2^2 = 4\), so the expected squared error is \(4+4+1 = 9\). Adding the unsquared bias is the false step.",
        reasons=[
            "The bias enters as its square, so the sum is 4+4+1 = 9.",
            "The noise is subtracted, so the sum is 2+4-1 = 5.",
            "The variance is squared again, so the sum is 2+16+1 = 19.",
        ],
        correct_reason=0,
    )
    b.multi(
        4,
        r"Which statements about the squared-error decomposition are true? Select every true statement.",
        [
            "The expected squared error splits into noise variance, squared bias, and predictor variance.",
            "The noise variance does not depend on which predictor is used.",
            "A more flexible predictor can lower the bias and raise the variance.",
            "The same three-term split is an identity for every loss, including a 0-1 loss.",
            "The predictor should be fit on the final fresh batch so that the variance term becomes zero.",
        ],
        [0, 1, 2],
        r"The three terms are the squared-error split. Noise stays put when the predictor changes. Flexibility trades bias against variance. The algebra uses the square, so it is not an identity for every loss. Fitting on the final fresh batch spends the untouched estimate, and it does not set the variance over training draws to zero.",
        preview=prev,
    )
    b.num(
        4,
        r"A predictor at a fixed input takes the values 0, 0, and 6, each with equal probability. The true regression value is 2. The noise variance is 5. What is the expected squared error?",
        total_006,
        "(unitless)",
        r"The expectation is 2, so the bias is 0 and the squared bias is 0. Squared gaps from 2 are 4, 4, and 16, and their average is 8. Adding the noise 5 gives 13. Reporting the variance 8 drops the noise. A nonzero bias would need an expectation other than the true value 2.",
        preview=prev,
    )
    b.mc(
        4,
        r"A squared penalty on the coefficients of a linear fit, and a larger neighbor count in a neighbor rule, are two ways to make a predictor less flexible. Under squared error, what do those restrictions typically move?",
        [
            "They raise the noise variance and leave bias and predictor variance unchanged.",
            "They set the bias to zero and raise the variance.",
            "They are available only for a 0-1 loss, where this three-term split was derived.",
            "They typically raise bias and lower predictor variance. The noise term stays put.",
        ],
        3,
        r"A stronger penalty and a larger neighborhood both pull the fit toward a simpler rule. The expected predictor can move away from the truth, which raises bias, while the fit moves less from sample to sample, which lowers variance. The noise variance is untouched. The split used here is squared error, not a 0-1 loss.",
        preview=prev,
    )
    b.save()
    return b


def sec(heading, body, fig=None, alt=None):
    item = {"heading": heading, "body_md": body}
    if fig is not None:
        item["figure"] = fig
        item["figure_alt"] = alt
    return item


def explainers():
    knn_fig = scatter([(2, 3, "a"), (5, 1, "b"), (4, 6, "c")], "worked example points", (8, 1, "q"))
    km_fig = scatter([(3, 6, "a"), (9, 3, "b"), (11, 8, "c")], "three points in the worked pass", None)
    pca_fig = scatter([(-3, -3, "a"), (3, -3, "b"), (0, 6, "c")], "three centered rows in the worked example", None)
    kde_fig = number_line([(-2, "-2"), (1, "1"), (5, "5")], "worked samples at -2, 1, and 5")
    gmm_fig = number_line([(-1, "mean -1"), (4, "mean 4")], "worked component means")
    em_fig = number_line([(-1, "-1"), (5, "5")], "worked points at -1 and 5")
    # bias has no geometric picture that does not encode the answer; the
    # decomposition is the equation. A three-term stack without numbers is the
    # picture the idea section names.
    bias_body = (
        b2b_text(150, 22, "expected squared error", size=12)
        + b2b_rect(40, 40, 220, 36, fill=True)
        + b2b_text(150, 62, "noise", size=12)
        + b2b_rect(40, 86, 220, 36, fill=True)
        + b2b_text(150, 108, "squared bias", size=12)
        + b2b_rect(40, 132, 220, 36, fill=True)
        + b2b_text(150, 154, "predictor variance", size=12)
    )
    bias_fig = guard(b2b_svg(300, 186, bias_body, "three nonnegative contributions"))

    d1 = gauss(4, -1, 1)
    d2 = gauss(4, 4, 1)
    mix = 0.4 * d1 + 0.6 * d2

    save_explainer("k-nearest-neighbors", "k nearest neighbors", [
        sec(
            "The idea",
            r"A neighbor rule predicts a query by the labels of the training points closest to it. Closeness here is Euclidean distance: the length of the difference of two vectors, the square root of the sum of squares of its entries. Comparing those lengths is the same as comparing the sums of squares, because every length is nonnegative and squaring preserves order on nonnegative numbers.",
        ),
        sec(
            "Key equations",
            r"The figure marks stored points \((2,3)\), \((5,1)\), and \((4,6)\), and the query \((8,1)\), which the worked example uses. The squared distance from a query \(q\) to a stored point \(x\) is"
            "\n\n"
            r"\[d(q,x)^2 = \sum_j (q_j-x_j)^2.\]"
            "\n\n"
            r"For a chosen count \(k\), take the \(k\) stored points with the smallest distances. If several points share a distance, keep the one earlier in the training list. The prediction is the label that appears most often among those \(k\) points. If two labels tie, use the tie rule stated with the problem. This page breaks a tie of numeric labels by choosing the smaller number.",
            knn_fig,
            "Three stored points and an open query circle. No distances are drawn.",
        ),
        sec(
            "Worked example",
            r"Squared distances from \((8,1)\) are \(36+4 = 40\) to \((2,3)\), \(9+0 = 9\) to \((5,1)\), and \(16+25 = 41\) to \((4,6)\). The nearest point is \((5,1)\). If that point is labeled \(-1\) and the other two are labeled \(+1\), the 1-neighbor prediction is \(-1\). The three-neighbor vote has labels \(+1,-1,+1\), so the majority is \(+1\). The same sample and two different counts disagree. That is the flexibility a later squared-error split measures.",
        ),
        sec(
            "Pitfalls",
            r"The rule stores the training sample. It does not fit a weight vector whose length is \(k\). On distinct training points, each point is its own nearest neighbor, so the 1-neighbor error on the training sample is zero. A fresh point is a point that was not stored and was not used to choose \(k\). The zero on the stored sample is not the error on fresh points. Choosing \(k\) on the final fresh batch spends that batch. A slice held out of the fitting sample can score \(k\) while the final batch stays untouched.",
        ),
        sec(
            "Where this leads",
            r"A smaller \(k\) follows the stored sample, including its noise. A larger \(k\) averages more labels and moves more slowly. Under squared error, that is a bias-variance trade: less flexibility can raise bias and lower variance. The noise in a fresh label is a third term, and it does not depend on \(k\). A bump average of the sample is a density estimate, not this label rule. Moving unlabeled centers to group means is a different alternation.",
        ),
    ])

    save_explainer("k-means-clustering", "k-means clustering", [
        sec(
            "The idea",
            r"k-means looks for centers so that points sit near the center they are given. There are no labels. One pass does two things, in this order. First assign each point to the nearest center, using Euclidean distance. If a point is equally far from two centers, assign it to the center with the smaller index, or to whatever other tie rule the problem states. Then replace each center by the mean of the points just assigned to it.",
        ),
        sec(
            "Key equations",
            r"The figure shows the points \((3,6)\), \((9,3)\), and \((11,8)\) used below. The score of an assignment is the sum of squared Euclidean distances from each point to its assigned center. Giving a point to a nearer center cannot raise that point's term. For a fixed assignment, the mean is the unique minimizer of the sum of squared gaps. In one coordinate, the sum \(\sum_i (x_i-c)^2\) has derivative \(2\sum_i (c-x_i)\), which is zero at the average of the \(x_i\). So the mean update cannot raise the score either. A center that receives no points needs a stated repair. The passes below do not meet an empty center.",
            km_fig,
            "Three filled points. Centers and assignments are not drawn.",
        ),
        sec(
            "Worked example",
            r"Centers start at \((5,8)\) and \((12,4)\). Distances put \((3,6)\) with \((5,8)\), and the other two points with \((12,4)\). The first center becomes \((3,6)\). The second becomes the average \((10, 5.5)\). The sum of squared distances falls from 35 to 14.5. A later pass can move the centers again. Stopping when a pass no longer moves is a stationary point of this alternation. Another initialization can stop somewhere else. The stationary point is not a certificate of the global minimum.",
        ),
        sec(
            "Pitfalls",
            r"Do not average all of the points into every center. The mean uses only the points assigned to that center. Do not assign a point to the farthest center. That raises the sum. Do not treat a tie as proof of optimality. A tie only says two assignments cost the same for that one point. Do not read a label into the update. If the goal is a label, this is the wrong procedure.",
        ),
        sec(
            "Where this leads",
            r"A Gaussian mixture keeps a weight, a mean, and a variance for each component, and it lets a point belong partly to several components. The hard assignment here is what those soft weights approach when the component variances shrink and the means stay apart. The mixture likelihood is not this sum of squares, and maximizing it has no linear closed form.",
        ),
    ])

    save_explainer("pca-reconstruction", "Reconstructing from principal components", [
        sec(
            "The idea",
            r"Principal component analysis centers each column and takes the leading eigenvectors of the covariance as the directions of greatest spread. The covariance used there is the average of the outer products of the centered rows. This skill starts after those directions are known. The reconstruction of a centered row is its orthogonal projection onto the span of the directions that are kept.",
        ),
        sec(
            "Key equations",
            r"The figure shows the centered rows \((-3,-3)\), \((3,-3)\), and \((0,6)\) from the worked example. Let \(v\) be a unit vector. The projection of a centered row \(z\) onto the line of \(v\) is \((z^T v)\, v\). The discarded vector \(z-(z^T v)\, v\) is perpendicular to \(v\), because its inner product with \(v\) is \(z^T v - z^T v = 0\). The squared length therefore splits:"
            "\n\n"
            r"\[\|z\|^2 = (z^T v)^2 + \|z-(z^T v)\, v\|^2.\]"
            "\n\n"
            r"Summed over the \(n\) rows, the discarded squares equal the sum of the eigenvalues of the scatter matrix \(S\), the sum of the outer products of the centered rows, in the directions that were not kept. The covariance \(C = S/n\) has the same eigenvectors, and its eigenvalues are those of \(S\) divided by \(n\). If the eigenvalues in hand are those of \(C\), multiply the discarded ones by \(n\).",
            pca_fig,
            "Three centered points. No projection is drawn.",
        ),
        sec(
            "Worked example",
            r"Rows \((3,5)\), \((9,5)\), and \((6,14)\) have mean \((6,8)\). Centered rows are \((-3,-3)\), \((3,-3)\), and \((0,6)\). The off-diagonal sum of outer products is \(9-9+0 = 0\), and"
            "\n\n"
            r"\[S = \begin{bmatrix} 18 & 0 \\ 0 & 54 \end{bmatrix}, \qquad C = S/3 = \begin{bmatrix} 6 & 0 \\ 0 & 18 \end{bmatrix}.\]"
            "\n\n"
            r"The leading unit direction is \((0,1)\), with covariance eigenvalue 18. The reconstruction of \((-3,-3)\) is \((0,-3)\). The discarded vector is \((-3,0)\), squared length 9. Over all three rows the discarded squares add to 18, the smaller eigenvalue of \(S\), which is also \(3\) times the smaller eigenvalue 6 of \(C\).",
        ),
        sec(
            "Pitfalls",
            r"Project centered rows, not the raw rows. Flipping the sign of \(v\) flips every score and leaves the reconstruction \((z^T v)\, v\) unchanged. Left singular vectors have one entry per row. They are not the feature directions. Keeping every direction in the feature space discards nothing, so the summed squared error is 0. Keeping the trailing direction instead of the leading one throws away the large eigenvalue and keeps the small one.",
        ),
        sec(
            "Where this leads",
            r"A later regression can treat the scores \(z^T v\) as coordinates and fit a line in those scores. A low-rank truncation of a matrix keeps the largest singular pieces and zeros the rest. For centered data those pieces are the leading principal components, and the squared error of that truncation is the discarded-eigenvalue sum above.",
        ),
    ])

    save_explainer("kernel-density-estimate", "Kernel density estimation", [
        sec(
            "The idea",
            r"A density is a nonnegative function that integrates to 1. The probability of an interval is the integral of the density over that interval. A single point has probability 0. A density is allowed to be taller than 1. A kernel density estimate builds such a curve from a sample, without naming a parametric family. It is not a classifier, and the bump it uses is not the kernel inside a maximum-margin separator.",
        ),
        sec(
            "Key equations",
            r"The figure shows the samples \(-2\), \(1\), and \(5\) used below. Choose a bump \(K\) that is nonnegative and integrates to 1, and a width \(h>0\). The estimate at \(x\) from samples \(x_1,\ldots,x_n\) is"
            "\n\n"
            r"\[\hat p(x) = \frac{1}{n}\sum_{i=1}^{n}\frac{1}{h} K\left(\frac{x-x_i}{h}\right).\]"
            "\n\n"
            r"The factor \(1/h\) keeps the integral equal to 1 after the bump is stretched to width \(h\). The box bump used in the questions equals \(\tfrac{1}{2}\) on \([-1,1]\) and 0 elsewhere. The normal bump is \(\exp(-u^2/2)/\sqrt{2\pi}\). A smaller \(h\) lets only nearby samples contribute, so the curve follows the sample more tightly and changes more from one sample to another.",
            kde_fig,
            "A number line with samples at -2, 1, and 5. No density height is marked.",
        ),
        sec(
            "Worked example",
            r"Samples are \(-2\), \(1\), and \(5\), so \(n = 3\), and \(h = 2\). At the query \(x = 1\), the scaled arguments are \(1.5\), \(0\), and \(-2\). Only the argument 0 lies in \([-1,1]\). The box bump there equals \(\tfrac{1}{2}\). The estimate is"
            "\n\n"
            r"\[\frac{1}{3}\cdot\frac{1}{2}\cdot\frac{1}{2} = \frac{1}{12}.\]"
            "\n\n"
            r"The other two samples are more than one width away, so they add nothing at this query. Forgetting \(1/h\) would leave \(\tfrac{1}{6}\) and would make the integral equal to \(h\) rather than 1.",
        ),
        sec(
            "Pitfalls",
            r"Do not drop \(1/h\). Do not confuse this bump with a maximum-margin kernel, a neighbor count, or a principal direction. Do not read a density value as a probability. The estimate can exceed 1 and still be legal. Do not conclude that a very small width has found the true density. It has put a tall spike on each sample, which is high variance. A very large width pulls every query toward a broad average, which is high bias.",
        ),
        sec(
            "Where this leads",
            r"A Gaussian mixture is a parametric density: a weighted sum of bells, with weights that add to 1. It has parameters to maximize. This estimate has a width instead of those parameters. Both are densities. Neither one is a label rule.",
        ),
    ])

    save_explainer("gaussian-mixture-model", "A Gaussian mixture", [
        sec(
            "The idea",
            r"A Gaussian mixture is a density built as a weighted sum of Gaussian densities. The weights are nonnegative and add to 1. A point is not assigned to one component up front. The density at the point is the sum, over components, of weight times component density. The likelihood of a sample is the product of those mixture densities, read as a function of the weights, the means, and the variances. A maximum-likelihood choice of the parameters maximizes that product, or equivalently the sum of the logs.",
        ),
        sec(
            "Key equations",
            r"The figure shows the component means in the worked example. In one dimension, a normal density with mean \(m\) and variance \(v>0\) is"
            "\n\n"
            r"\[\varphi(x) = (2\pi v)^{-1/2}\exp\left(-\frac{(x-m)^2}{2v}\right).\]"
            "\n\n"
            r"This formula is the bell used below. A Gaussian vector's mean and covariance are the higher-dimensional version of \(m\) and \(v\). The mixture is \(p(x) = \sum_k \pi_k \varphi_k(x)\). Then \(\log p(x) = \log\sum_k \pi_k \varphi_k(x)\). The log of a sum is not the sum of the logs, so the log likelihood is not a sum of squared residuals in the means. There is no linear closed form for the maximizer. The responsibility of component \(k\) at \(x\) is the share"
            "\n\n"
            r"\[r_k(x) = \frac{\pi_k \varphi_k(x)}{\sum_j \pi_j \varphi_j(x)}.\]",
            gmm_fig,
            "A number line with component means at -1 and 4. No density height is marked.",
        ),
        sec(
            "Worked example",
            rf"Weights are 0.4 and 0.6, means are \(-1\) and 4, and both variances are 1. At \(x = 4\), the component densities are {show(d1)} and {show(d2)}. The mixture density is \(0.4\) times the first plus \(0.6\) times the second, which equals {show(mix)}. The log of that number is the point's contribution to the log likelihood. Adding the two logs instead would maximize a different objective. The responsibility of the second component at this point is its weighted density divided by the mixture density, not the raw weight 0.6.",
        ),
        sec(
            "Pitfalls",
            r"A sum of two different Gaussian densities is not a Gaussian density. Do not average the means and call the result the mixture. Do not require the weights to be negative, and do not let them add to anything but 1. Do not pass the log inside the sum. A single Gaussian does allow the log inside a product over points, and its mean maximizer is the sample average. That closed form stops as soon as a sum sits inside the log. The likelihood can have more than one peak, so a climb can depend on the start.",
        ),
        sec(
            "Where this leads",
            r"Expectation maximization climbs this likelihood. It computes responsibilities from the current parameters, then refits each component with those responsibilities as weights. One full pass does not decrease the likelihood. A stopping point need not be the global maximum. k-means is the hard-assignment relative: variances shrinking toward 0 turn responsibilities into nearly 0 or 1.",
        ),
    ])

    save_explainer("expectation-maximization", "Expectation maximization for a mixture", [
        sec(
            "The idea",
            r"A Gaussian mixture likelihood puts a sum inside a logarithm, so there is no linear formula for the maximizer. Expectation maximization climbs that likelihood by alternating two steps. The E step uses the current weights, means, and variances to compute a responsibility for each point and each component: the probability of that component given the point and the current parameters. The M step refits the parameters by maximum likelihood as if those responsibilities were fixed weights.",
        ),
        sec(
            "Key equations",
            r"The figure shows the two points in the worked example. The likelihood of an observed sample is the product of the mixture densities, read as a function of the parameters. Maximizing it is maximum likelihood. With responsibilities \(r_{ik}\) held fixed, the weighted log likelihood of one Gaussian component separates. The maximizer in the weight, the mean, and the variance of component \(k\), with mass \(m_k = \sum_i r_{ik}\) and \(n\) points, is"
            "\n\n"
            r"\[\pi_k = \frac{m_k}{n}, \qquad \mu_k = \frac{\sum_i r_{ik} x_i}{m_k}, \qquad v_k = \frac{\sum_i r_{ik}(x_i-\mu_k)^2}{m_k}.\]"
            "\n\n"
            r"The variance uses the new mean. Dividing by \(n\), or by \(m_k-1\), is a different formula. This page uses the maximum-likelihood divisor \(m_k\). The E step then rebuilds responsibilities from the new parameters. A full pass does not decrease the mixture likelihood, because the E step touches a lower bound and the M step raises that bound. The bound's peak need not be the global peak.",
            em_fig,
            "A number line with points at -1 and 5. Responsibilities are not drawn.",
        ),
        sec(
            "Worked example",
            r"Points are \(-1\) and \(5\), and the responsibilities for component 1 are 0.3 and 0.7. The mass is 1. The new mean is \(0.3\cdot(-1) + 0.7\cdot 5 = 3.2\). Squared gaps from 3.2 are 17.64 and 3.24. The weighted average is \(0.3\cdot 17.64 + 0.7\cdot 3.24 = 7.56\), and dividing by the mass 1 leaves the variance 7.56. With two points, the new weight of this component is \(1/2\). An unweighted mean of the two points is 2, which ignores the responsibilities.",
        ),
        sec(
            "Pitfalls",
            r"Do not divide the weighted sum of the points by the sample size when the mass is not the sample size. Do not form the variance from the old mean after the mean has been updated. Do not turn the E step into a hard assignment unless a limit of shrinking variances is the question. Do not claim that one pass finds the global maximizer. A different initial mean can climb to a different stationary point.",
        ),
        sec(
            "Where this leads",
            r"k-means assigns each point to one center and averages those points. Soft responsibilities become close to that hard assignment when variances shrink and means stay apart. A later model for a binary label maximizes a different likelihood, one that is concave in its weights. The mixture alternation does not inherit that concavity.",
        ),
    ])

    save_explainer("bias-variance-tradeoff", "Bias and variance of a predictor", [
        sec(
            "The idea",
            r"A predictor is built on a training sample. A fresh label at a fixed input is the true regression value plus noise. The expectation below is over a new draw of the training sample and over that fresh noise. The final fresh batch that will estimate error is not part of the training sample, and it is not used to choose the predictor. This page is only about squared error.",
        ),
        sec(
            "Key equations",
            r"The figure names the three bands without giving them heights. Let \(f\) be the true regression value at the fixed input, let \(\hat f\) be the predictor, and let \(m = \mathbb{E}[\hat f]\) over training samples. The fresh label is \(y = f+\varepsilon\), with \(\mathbb{E}[\varepsilon] = 0\), \(\mathbb{E}[\varepsilon^2] = \sigma^2\), and \(\varepsilon\) independent of the training sample. The variance of a random variable is the expected square gap from its mean, which also equals the expected square minus the square of the expectation. Expand"
            "\n\n"
            r"\[y-\hat f = \varepsilon + (f-m) + (m-\hat f).\]"
            "\n\n"
            r"Square both sides and take the expectation. The cross term of \(\varepsilon\) with anything built from the training sample vanishes because \(\mathbb{E}[\varepsilon] = 0\). The cross term of the constant \(f-m\) with \(m-\hat f\) vanishes because \(\mathbb{E}[m-\hat f] = 0\). What remains is"
            "\n\n"
            r"\[\mathbb{E}[(y-\hat f)^2] = \sigma^2 + (f-m)^2 + \mathbb{E}[(m-\hat f)^2].\]"
            "\n\n"
            r"Those terms are the noise variance, the squared bias, and the predictor variance. The noise term does not depend on \(\hat f\).",
            bias_fig,
            "Three stacked bands labeled noise, squared bias, and predictor variance. No numeric heights are marked.",
        ),
        sec(
            "Worked example",
            r"Equally likely predictor values are 9, 12, and 21. Their average is 14. Squared gaps from 14 are 25, 4, and 49, so the variance is \(78/3 = 26\). The true regression value is 20, so the bias is \(14-20 = -6\) and the squared bias is 36. The noise variance is 17. The expected squared error is \(17+36+26 = 79\). Adding the bias \(-6\) without squaring it is a different and incorrect total. Changing the predictor can change 36 and 26. It does not change 17.",
        ),
        sec(
            "Pitfalls",
            r"Square the bias. Do not add the raw gap. Do not drop the noise, and do not claim the noise shrinks when the fit gets more flexible. Do not apply the three-term split to a 0-1 loss. This algebra used the square. Do not fit the predictor on the final fresh batch. That batch is the untouched estimate of error. Using it to choose a neighbor count or a penalty spends it. A more flexible rule can cut bias and raise variance. A less flexible rule, such as a stronger squared penalty on coefficients or a larger neighbor count, typically does the opposite.",
        ),
        sec(
            "Where this leads",
            r"A squared penalty on the coefficients of a linear fit pulls those coefficients toward 0. Under squared error that restriction typically raises bias and lowers predictor variance, which is why the penalty is tuned on a held-out slice rather than on the final fresh batch. The same penalty on a loss that is not linear least squares is a later regularizer. Neither one changes the noise variance.",
        ),
    ])

    # The worked mixture density is part of the prose. Keep the computed token.
    return show(mix)


def main():
    publish_graph()
    banks = [
        bank_knn(),
        bank_kmeans(),
        bank_pca(),
        bank_kde(),
        bank_gmm(),
        bank_em(),
        bank_bias(),
    ]
    mix_token = explainers()
    print("worked mixture token", mix_token)
    for b in banks:
        deep = sum(1 for q in b.qs if q["type"] in DEEP_TYPES)
        need = deep_quota(len(b.qs))
        if deep < need:
            raise SystemExit(f"{b.sid} deep {deep} < {need}")
        print(f"{b.sid}: deep {deep}/{len(b.qs)}")
    for sid in IDS:
        path = os.path.join(ROOT, "skilltree", "explainers", sid + ".json")
        sections = json.load(open(path, encoding="utf-8"))["sections"]
        n = words(sections)
        print(f"  {sid} explainer words {n}")
        if not 250 <= n <= 500:
            raise SystemExit(f"{sid} explainer has {n} words")
        headings = [s["heading"] for s in sections]
        if headings != [
            "The idea",
            "Key equations",
            "Worked example",
            "Pitfalls",
            "Where this leads",
        ]:
            raise SystemExit(f"{sid} headings {headings}")


if __name__ == "__main__":
    main()
