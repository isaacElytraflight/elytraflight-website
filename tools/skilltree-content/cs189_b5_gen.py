#!/usr/bin/env python3
"""Generate CS 189 batch cs189-b5 banks and explainers.

Skills: next-token-prediction, pretraining-and-post-training,
markov-decision-process, policy-return, delegated-multi-agent,
reinforce-policy-gradient, group-relative-policy.

Closed-form answers live here. skilltree/verify_cs189_b5.py recomputes the
numeric ones and does not import this file.

Ordering check: every order question was read pair by pair. Each step uses a
value the previous step just produced, so swapping an adjacent pair leaves the
procedure incorrect.

Diagrams are attached only where the stem names the drawn marks, bars, or
stages. Formula-only stems have no figure. Alt text does not state the graded
number. Worked-example numbers are disjoint from that skill's stems.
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
from figlib import b2b_arrow, b2b_box, b2b_line, b2b_rect, b2b_svg, b2b_text
from figure_bounds import geometry_message

IDS = [
    "next-token-prediction",
    "pretraining-and-post-training",
    "markov-decision-process",
    "policy-return",
    "delegated-multi-agent",
    "reinforce-policy-gradient",
    "group-relative-policy",
]

VIDEOS = {
    "next-token-prediction": {
        "url": "https://www.youtube.com/watch?v=r5RbHv3CIxw",
        "title": "The training loss is the negative log probability of the observed next token",
    },
    "pretraining-and-post-training": {
        "url": "https://www.youtube.com/watch?v=PWDhTBd3cZI",
        "title": "A corpus stage, then a second objective that starts from those weights",
    },
    "markov-decision-process": {
        "url": "https://www.youtube.com/watch?v=2iF9PRriA7w",
        "title": "States, actions, rewards, and transitions that depend only on the current pair",
    },
    "policy-return": {
        "url": "https://www.youtube.com/watch?v=kJ2O3wAhBt8",
        "title": "Discounted return and the expected return of a policy",
    },
    "delegated-multi-agent": {
        "url": "https://www.youtube.com/watch?v=qgb0gyrpiGk",
        "title": "Parent concept: several agents whose joint action is scored by one shared objective",
    },
    "reinforce-policy-gradient": {
        "url": "https://www.youtube.com/watch?v=boEO7tN7uoY",
        "title": "The return multiplies the gradient of the log probability of the action taken",
    },
    "group-relative-policy": {
        "url": "https://www.youtube.com/watch?v=EX8-ucKOBbA",
        "title": "Center each sampled reward by the group mean, then weight that action",
    },
}

PREV = {
    "next-token-prediction": ["pretraining-and-post-training", "temperature-sampling"],
    "pretraining-and-post-training": ["reinforce-policy-gradient", "group-relative-policy"],
    "markov-decision-process": ["policy-return", "tool-using-agent"],
    "policy-return": ["delegated-multi-agent", "reinforce-policy-gradient"],
    "delegated-multi-agent": ["reinforce-policy-gradient"],
    "reinforce-policy-gradient": ["group-relative-policy"],
    "group-relative-policy": ["tool-using-agent"],
}


def guard(svg):
    msg = geometry_message(ET.fromstring(svg))
    if msg:
        raise ValueError(msg)
    return svg


def show(x):
    return format(g(x), ".6g")


def bars(pairs, title, xlabel, ylabel, w=340, h=200):
    left, right, top, bot = 52, w - 22, 32, h - 36
    peak = max(ht for _, ht in pairs) or 1
    n = len(pairs)
    gap = (right - left) / n
    body = b2b_arrow(left, bot, right, bot)
    body += b2b_arrow(left, bot, left, top)
    body += b2b_text(right - 2, bot + 16, xlabel, anchor="end", size=11)
    body += b2b_text(left + 8, 18, ylabel, anchor="start", size=11)
    for i, (lab, ht) in enumerate(pairs):
        cx = left + gap * (i + 0.5)
        bh = (bot - top - 18) * (ht / peak)
        bw = min(gap * 0.46, 36)
        x = cx - bw / 2
        y = bot - bh
        body += b2b_rect(x, y, bw, max(bh, 1), fill=True)
        body += b2b_text(cx, max(y - 8, 20), lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def labeled_row(labels, title, w=None, h=108):
    n = len(labels)
    w = w or (28 + n * 108)
    gap = (w - 16) / n
    bw, bh, y = min(88, gap * 0.72), 36, 34
    body = ""
    for i, lab in enumerate(labels):
        x = 8 + gap * i + (gap - bw) / 2
        body += b2b_box(x, y, bw, bh, lab)
    return guard(b2b_svg(w, h, body, title))


def chain(labels, title, w=None, h=120):
    """Boxes in a row with arrow labels between them. labels are the arrow texts."""
    n = len(labels) + 1
    w = w or (24 + n * 100)
    gap = (w - 16) / n
    bw, bh, y = min(64, gap * 0.62), 36, 42
    body = ""
    centers = []
    names = ["s0", "s1", "s2", "s3", "s4"]
    for i in range(n):
        x = 8 + gap * i + (gap - bw) / 2
        body += b2b_box(x, y, bw, bh, names[i])
        centers.append((x, x + bw))
    for i, lab in enumerate(labels):
        x1 = centers[i][1] + 2
        x2 = centers[i + 1][0] - 2
        mid = (x1 + x2) / 2
        body += b2b_arrow(x1, y + bh / 2, x2, y + bh / 2)
        body += b2b_text(mid, y - 8, lab, size=11)
    return guard(b2b_svg(w, h, body, title))


def timeline(rewards, title, w=None, h=110):
    n = len(rewards)
    w = w or (48 + n * 78)
    left, right, y = 28, w - 24, 52
    body = b2b_arrow(left, y, right, y)
    body += b2b_text(right, y + 22, "step", anchor="end", size=11)
    span = right - left - 16
    for i, lab in enumerate(rewards):
        x = left + 12 + span * (i + 0.5) / n
        body += b2b_line(x, y - 8, x, y + 8)
        body += b2b_text(x, y - 16, lab, size=12)
    return guard(b2b_svg(w, h, body, title))


def trans_table():
    w, h = 320, 148
    body = b2b_text(170, 28, "to 1", size=12)
    body += b2b_text(250, 28, "to 2", size=12)
    body += b2b_text(28, 68, "from 1", anchor="start", size=12)
    body += b2b_text(170, 68, "1/2", size=12)
    body += b2b_text(250, 68, "1/2", size=12)
    body += b2b_text(28, 112, "from 2", anchor="start", size=12)
    body += b2b_text(170, 112, "1", size=12)
    body += b2b_text(250, 112, "0", size=12)
    body += b2b_line(20, 40, 300, 40)
    body += b2b_line(110, 16, 110, 132)
    return guard(b2b_svg(w, h, body, "one-action transitions"))


def two_given():
    w, h = 280, 130
    body = b2b_box(36, 28, 90, 36, "0.25")
    body += b2b_box(154, 28, 90, 36, "0.35")
    body += b2b_text(81, 88, "next X", size=12)
    body += b2b_text(199, 88, "next Y", size=12)
    body += b2b_text(140, 116, "one column", size=12)
    return guard(b2b_svg(w, h, body, "two given next-state probabilities"))


def reward_loop():
    w, h = 220, 140
    body = b2b_box(70, 48, 80, 40, "state")
    body += b2b_arrow(150, 68, 190, 68)
    body += b2b_arrow(190, 68, 190, 28)
    body += b2b_arrow(190, 28, 70, 28)
    body += b2b_arrow(70, 28, 70, 48)
    body += b2b_text(130, 20, "reward 4", size=12)
    return guard(b2b_svg(w, h, body, "a repeated reward"))


def person_row():
    w, h = 420, 120
    body = b2b_box(16, 36, 100, 40, "agent 1")
    body += b2b_box(150, 36, 100, 40, "agent 2")
    body += b2b_box(300, 36, 100, 40, "person")
    body += b2b_arrow(116, 56, 148, 56)
    body += b2b_arrow(250, 56, 298, 56)
    body += b2b_text(66, 96, "action 1", size=12)
    body += b2b_text(200, 96, "action 1", size=12)
    body += b2b_text(350, 96, "goal", size=12)
    return guard(b2b_svg(w, h, body, "two agents and one person"))


def stage_row(names, title, w=420, h=108):
    n = len(names)
    gap = (w - 16) / n
    bw, bh, y = min(110, gap * 0.72), 40, 32
    body = ""
    centers = []
    for i, name in enumerate(names):
        x = 8 + gap * i + (gap - bw) / 2
        body += b2b_box(x, y, bw, bh, name)
        centers.append((x, x + bw))
    for i in range(n - 1):
        body += b2b_arrow(centers[i][1] + 2, y + bh / 2, centers[i + 1][0] - 2, y + bh / 2)
    return guard(b2b_svg(w, h, body, title))


def sec(heading, body, fig=None, alt=None):
    item = {"heading": heading, "body_md": body}
    if fig is not None:
        item["figure"] = fig
        item["figure_alt"] = alt
    return item


def publish_graph():
    path = os.path.join(ROOT, "skilltree", "skills.json")
    with open(path, encoding="utf-8") as f:
        graph = json.load(f)
    by_id = {skill["id"]: skill for skill in graph["skills"]}
    for sid, video in VIDEOS.items():
        skill = by_id[sid]
        skill.pop("status", None)
        if "endorsed" in video:
            raise SystemExit("endorsed must stay unset")
        skill["video"] = {"url": video["url"], "title": video["title"]}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(graph, f, indent=2)
        f.write("\n")


def bank_next():
    b = Bank("next-token-prediction")
    prev = PREV["next-token-prediction"]
    loss_mid = -math.log(0.6)
    loss_two = 2 * math.log(2)
    joint = 1 / 30
    loss_four = 1.5 * math.log(3)
    fig1 = bars([( "2", 2), ("6", 6), ("2", 2)], "three exponentiated scores", "token", "exp score")
    alt1 = "Three bars labeled 2, 6, and 2. The probability and the loss are not written."
    fig2 = labeled_row(["1/2", "1/8"], "two observed probabilities")
    alt2 = "Two boxes labeled 1/2 and 1/8. The average loss is not written."
    fig4 = bars(
        [("1/3", 3), ("1/3", 3), ("1/9", 1), ("1/9", 1)],
        "four observed probabilities",
        "position",
        "probability",
        w=400,
    )
    alt4 = "Four bars labeled 1/3, 1/3, 1/9, and 1/9. The average loss is not written."

    b.mc(
        1,
        r"On one position, the model assigns conditional probability \(p\) to the observed next token. Which number is the loss on that position?",
        [
            r"The probability \(p\) itself.",
            r"The negative natural log of \(p\).",
            r"One minus \(p\).",
            r"The natural log of \(p\), without a minus sign.",
        ],
        1,
        r"The loss on a probability prediction is the negative natural log of the probability on the observed outcome. Here that outcome is the observed next token, so the position scores \(-\ln p\). The probability itself, one minus that probability, and the unnegated log are different numbers.",
    )
    b.num(
        1,
        r"The figure shows the exponentiated scores of three tokens, labeled 2, 6, and 2. The observed token is the middle one. Its conditional probability is its exponential divided by the sum of the three exponentials. The loss on this position is the negative natural log of that probability. Enter the loss.",
        loss_mid,
        "(unitless)",
        rf"The exponentials sum to \(2+6+2=10\). The observed token contributes 6, so its probability is \(6/10\). The loss is \(-\ln(6/10)=\ln(5/3)\), which equals {show(loss_mid)}. Reporting \(6/10\) would be the probability, not the loss.",
        fig1,
        alt1,
    )
    b.mc(
        1,
        r"A passage gives one conditional probability of the observed token at each position. Which quantity is the training loss on that passage?",
        [
            "The product of those probabilities.",
            "The largest of those probabilities.",
            "The average of the negative natural logs of those probabilities.",
            "The sum of those probabilities.",
        ],
        2,
        r"Each position contributes its own negative natural log. The training loss is the average of those contributions. The product of the probabilities is the likelihood, not the averaged loss. The largest probability and the sum of the probabilities are neither the average nor a negative log.",
    )
    b.order(
        2,
        r"Put these steps in the order that produces the training loss from token scores.",
        [
            "Exponentiate every token score.",
            "Divide the observed token's exponential by the sum of those exponentials. The quotient is the conditional probability of the observed token.",
            "Take the negative natural log of that probability. The result is the loss on this position.",
            "Average the per-position losses. That average is the training loss.",
        ],
        r"The exponential turns a score into an unnormalized weight. Dividing by the sum of the weights produces the conditional probability. The position loss is the negative natural log of that probability. The training loss averages those position losses, so the average cannot be formed before the logs exist.",
    )
    b.num(
        2,
        r"The figure marks two positions. The observed token has conditional probability \(1/2\) on the first and \(1/8\) on the second. The training loss on these two positions is the average of the two negative natural logs. Enter that average.",
        loss_two,
        "(unitless)",
        rf"\(-\ln(1/2)=\ln 2\) and \(-\ln(1/8)=\ln 8=3\ln 2\). The sum is \(4\ln 2\), and the average of the two positions is \(2\ln 2\), which equals {show(loss_two)}. Averaging the probabilities \(1/2\) and \(1/8\) first would not be this loss.",
        fig2,
        alt2,
    )
    b.num(
        2,
        r"Three successive observed tokens have conditional probabilities \(1/2\), \(1/3\), and \(1/5\). The likelihood of that continuation is the product of the three probabilities. Enter the product.",
        joint,
        "(unitless)",
        rf"The product is \((1/2)\cdot(1/3)\cdot(1/5)=1/30\), which equals {show(joint)}. That product is the likelihood. The training loss would be the average of the negative logs, which is a different number.",
    )
    b.sym(
        3,
        r"Two positions have observed-token probabilities \(a\) and \(b\). The training loss on those positions is the average of the negative natural logs. Write that average in \(a\) and \(b\). Use \(\ln\) for the natural log.",
        "-(ln(a)+ln(b))/2",
        {"a": (0.05, 0.95), "b": (0.05, 0.95)},
        r"Each position contributes \(-\ln a\) or \(-\ln b\). The average is \(-(\ln a+\ln b)/2\), which is the same as \(-\ln a/2-\ln b/2\). For positive probabilities the log of a product is the sum of the logs, so this also agrees with \(-\ln(ab)/2\). Averaging \(a\) and \(b\) before the log is a different expression.",
        ["-ln(a)/2-ln(b)/2", "(-1/2)*(ln(a)+ln(b))"],
    )
    b.mc(
        3,
        r"Before the exponentials are normalized, the same constant is added to every token score. What happens to the conditional probabilities and to the loss?",
        [
            "Every probability becomes that constant, and the loss becomes the constant.",
            "The probabilities change, but the loss on the observed token stays the same.",
            "The probabilities and the loss both stay the same.",
            "The loss is multiplied by the constant, and the probabilities are unchanged.",
        ],
        2,
        r"Adding a constant \(c\) multiplies every exponential by \(\exp(c)\). That common positive factor appears in the numerator and in the denominator, so it cancels. The probabilities are unchanged, and a loss that depends only on the observed probability is unchanged.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The scores are \(\ln 5\), \(\ln 3\), and \(0\). The observed token is the first.",
        [
            r"The exponentiated scores are 5, 3, and 1.",
            r"The observed token's probability is \(5/(5+3+1)=5/9\).",
            r"The loss on this position is \(\ln(5/9)\).",
            r"This position's loss is one term in the average that training minimizes.",
        ],
        2,
        r"The exponentiated scores and the probability \(5/9\) are right. The natural log of a probability below 1 is negative, and the loss is the negation of that log, \(-\ln(5/9)=\ln(9/5)\). Writing \(\ln(5/9)\) drops the minus sign. The corrected loss is still one term of the training average.",
        [
            "The loss is the negative of the natural log, so the sign in front of the log is wrong.",
            "The exponentials of those scores are not 5, 3, and 1.",
            "The denominator of the probability should be a product of the scores, not a sum.",
        ],
        0,
    )
    b.multi(
        4,
        r"Which statements about next-token training are true? Select every true statement.",
        [
            "The loss on one position is the negative natural log of the observed token's conditional probability.",
            "Minimizing the average of those losses is maximum likelihood for this conditional model.",
            "The loss on a position is the probability of the token with the largest score, even when a different token was observed.",
            "A conditional probability of 1 on the observed token gives loss 0 on that position.",
        ],
        [0, 1, 3],
        r"The position loss is \(-\ln p\) for the observed token, and \(-\ln 1=0\). The likelihood is the product of the observed conditional probabilities, and the log of a product is a sum of logs, so minimizing the average negative log is the same as maximizing that product. Scoring the largest-score token, rather than the observed token, uses the wrong probability.",
        preview=prev,
    )
    b.num(
        4,
        r"The figure marks four positions. The observed token has conditional probabilities \(1/3\), \(1/3\), \(1/9\), and \(1/9\). The training loss is the average of the four negative natural logs. Enter that average.",
        loss_four,
        "(unitless)",
        rf"\(-\ln(1/3)=\ln 3\) and \(-\ln(1/9)=\ln 9=2\ln 3\). The four contributions are \(\ln 3\), \(\ln 3\), \(2\ln 3\), and \(2\ln 3\), which sum to \(6\ln 3\). The average is \((6/4)\ln 3=1.5\ln 3\), which equals {show(loss_four)}.",
        fig4,
        alt4,
        preview=prev,
    )
    b.mc(
        4,
        r"A later stage can start from weights trained by this loss and then optimize a different objective. Which description is the loss defined here?",
        [
            "A discounted sum of rewards along a trajectory.",
            "A preference between two finished answers, with token probabilities ignored.",
            "A temperature applied after the probabilities are already normalized.",
            "The average negative natural log of the observed next-token probabilities on the training text.",
        ],
        3,
        r"This skill's training loss is the average of \(-\ln p\) over positions, where \(p\) is the conditional probability of the token that was actually next. A discounted return, a preference between finished answers, and a temperature used at sampling time are later objectives. They are not this average.",
        preview=prev,
    )
    b.save()
    return b


def bank_pretrain():
    b = Bank("pretraining-and-post-training")
    prev = PREV["pretraining-and-post-training"]
    avg_corpus = (0.4 + 1.2 + 2.0) / 3
    gap_loss = math.log(1 + math.exp(-1))
    two_avg = 0.5 * (math.log(2) + gap_loss)
    three_avg = 2 * math.log(2)
    fig1 = bars([("0.4", 0.4), ("1.2", 1.2), ("2", 2.0)], "three corpus losses", "passage", "loss")
    alt1 = "Three bars labeled 0.4, 1.2, and 2. The average is not written."
    fig2 = labeled_row(["rejected 1", "preferred 2"], "two comparison scores", w=360)
    alt2 = "Two boxes labeled rejected 1 and preferred 2. The preference loss is not written."
    fig4 = bars([("ln 2", 1), ("ln 4", 2), ("ln 8", 3)], "three preference losses", "comparison", "loss")
    alt4 = "Three bars labeled ln 2, ln 4, and ln 8. The average is not written."

    b.mc(
        1,
        r"Post-training, as defined for a model that already has pretrained weights, does which of the following?",
        [
            "Discards the pretrained weights, draws new ones, and repeats the corpus loss.",
            "Starts from the pretrained weights and minimizes a second objective on a different sample.",
            "Keeps the corpus loss and the corpus, and only renames that same minimization.",
            "Stops after the corpus stage, because the second objective is the same loss.",
        ],
        1,
        r"Post-training starts from the weights produced by the corpus stage. It then minimizes a second objective on a different sample. Discarding the weights, repeating the same corpus loss, or stopping because the objectives were identical would not be that second stage.",
    )
    b.num(
        1,
        r"The figure shows three next-token losses on the pretraining corpus, labeled 0.4, 1.2, and 2. The pretraining objective on this corpus is their average. Enter the average.",
        avg_corpus,
        "(unitless)",
        rf"The three losses sum to \(0.4+1.2+2=3.6\). Their average is \(3.6/3=1.2\), which equals {show(avg_corpus)}. A single bar, or the sum 3.6, is not the average that this stage minimizes.",
        fig1,
        alt1,
    )
    b.mc(
        1,
        r"The second objective, compared with the corpus next-token loss, is which of these?",
        [
            "The same next-token loss, required so the pretrained weights can be kept.",
            "A sum of token probabilities on the original corpus.",
            "A different objective, such as a preference or a reward, fit on a different sample.",
            "A fresh draw that replaces the pretrained weights by zeros before it starts.",
        ],
        2,
        r"The second objective is not the corpus loss, and it is fit on a different sample. A preference or a reward is an example. Keeping the weights does not require the loss to stay the same, and zeroing the weights would throw away the first stage.",
    )
    b.order(
        2,
        r"Put these steps in the order that runs pretraining and then post-training.",
        [
            "Minimize the next-token loss on the large corpus. The resulting weights are the pretrained weights.",
            "Keep those weights as the starting point of the next stage.",
            "Minimize a second objective, a preference or a reward, on a different sample.",
            "Call that second fit post-training. It did not draw a new set of weights.",
        ],
        r"The corpus stage has to produce weights before a later stage can start from them. Keeping those weights is what makes the second stage a continuation. The second objective is then minimized on its own sample. Naming that fit post-training comes after the second minimization, not before the corpus exists.",
    )
    b.num(
        2,
        r"The figure marks one comparison. The preferred score is 2 and the rejected score is 1. The preference loss is the negative natural log of the sigmoid of the gap, preferred minus rejected. The sigmoid of a number \(d\) is \(1/(1+\exp(-d))\). Enter the preference loss.",
        gap_loss,
        "(unitless)",
        rf"The gap is \(2-1=1\). The sigmoid of 1 is \(1/(1+\exp(-1))\). The loss is \(-\ln\) of that sigmoid, which equals \(\ln(1+\exp(-1))\), or {show(gap_loss)}. The sigmoid itself is not the loss.",
        fig2,
        alt2,
    )
    b.num(
        2,
        r"A post-training sample has two comparisons. Their score gaps, preferred minus rejected, are 0 and 1. Each preference loss is \(\ln(1+\exp(-d))\) for that comparison's gap \(d\). The objective on this sample is the average of the two losses. Enter the average.",
        two_avg,
        "(unitless)",
        rf"The gap 0 has loss \(\ln(1+\exp(0))=\ln 2\). The gap 1 has loss \(\ln(1+\exp(-1))\). The average is half the sum of those two losses, which equals {show(two_avg)}. Averaging the gaps first, and then applying the loss once, is a different number.",
    )
    b.sym(
        3,
        r"One comparison has score gap \(d\), the preferred score minus the rejected score. The preference loss is the negative natural log of the sigmoid of \(d\). Write that loss in \(d\). Use \(\ln\) and \(\exp\).",
        "ln(1+exp(-d))",
        {"d": (-2.0, 4.0)},
        r"The sigmoid of \(d\) is \(1/(1+\exp(-d))\). Its negative natural log simplifies to \(\ln(1+\exp(-d))\), and adding in the other order gives \(\ln(\exp(-d)+1)\). The sigmoid itself is not the loss.",
        ["log(1+exp(-d))", "ln(exp(-d)+1)"],
    )
    b.mc(
        3,
        r"Someone averages the corpus next-token loss with the preference loss and calls that blend the post-training objective. What is wrong with that call?",
        [
            "Nothing. Post-training is defined to be that blend on one shared sample.",
            "Post-training minimizes the second objective on its own sample. It does not mix the two losses into one objective.",
            "The blend is required, because the pretrained weights must be discarded.",
            "The preference loss is the next-token loss written with different symbols, so the blend is twice one loss.",
        ],
        1,
        r"The two stages use different losses and different samples. Post-training minimizes the second objective. It does not average that objective with the corpus loss, and it does not discard the pretrained weights in order to start.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The preferred score is 5 and the rejected score is 1. The preference loss is the negative natural log of the sigmoid of the gap.",
        [
            "The score gap is the preferred score minus the rejected score, so the gap is 4.",
            r"The sigmoid of that gap is \(1/(1+\exp(-4))\).",
            r"The preference loss equals that sigmoid, \(1/(1+\exp(-4))\).",
            "This comparison is one term of the second objective, on its own sample, not a next-token loss on the corpus.",
        ],
        2,
        r"The gap is \(5-1=4\), and the sigmoid of 4 is \(1/(1+\exp(-4))\). The preference loss is the negative natural log of that sigmoid, \(\ln(1+\exp(-4))\), not the sigmoid itself. The comparison still belongs to the second objective.",
        [
            "The loss is the negative natural log of the sigmoid, not the sigmoid.",
            "The gap should have been the rejected score minus the preferred score.",
            "A preference comparison is scored by the next-token loss of the corpus.",
        ],
        0,
    )
    b.multi(
        4,
        r"Which statements about the two stages are true? Select every true statement.",
        [
            "Pretraining minimizes a loss on a large corpus, usually next-token prediction.",
            "Post-training starts from the pretrained weights.",
            "Post-training minimizes the same next-token loss on the same corpus.",
            "A preference loss on a comparison sample is an example of a second objective.",
        ],
        [0, 1, 3],
        r"The corpus stage minimizes a next-token loss, and the later stage starts from those weights. The later stage uses a different objective on a different sample. A preference loss is one such objective. Repeating the corpus loss on the corpus would still be the first stage.",
        preview=prev,
    )
    b.num(
        4,
        r"The figure shows three preference losses on a post-training sample, equal to \(\ln 2\), \(\ln 4\), and \(\ln 8\). The post-training objective on this sample is their average. Enter the average.",
        three_avg,
        "(unitless)",
        rf"\(\ln 2\), \(\ln 4=2\ln 2\), and \(\ln 8=3\ln 2\) sum to \(6\ln 2\). The average of the three losses is \(2\ln 2\), which equals {show(three_avg)}. The sum \(6\ln 2\) is three times that objective.",
        fig4,
        alt4,
        preview=prev,
    )
    b.mc(
        4,
        r"A later method can ascend a policy using returns. Which fact about the two stages is the one isolated here?",
        [
            "The second stage must use the identical loss and the identical sample as the first.",
            "The first stage already subtracts a group mean from token probabilities.",
            "The weights are thrown out between the stages, so the second stage cannot depend on the corpus.",
            "The second stage starts from the first stage's weights and optimizes a different objective on a different sample.",
        ],
        3,
        r"The split between the stages is the starting weights, the objective, and the sample. The second stage keeps the pretrained weights and changes the objective and the sample. It does not repeat the corpus loss, discard the weights, or subtract a group mean during the corpus stage.",
        preview=prev,
    )
    b.save()
    return b


def bank_mdp():
    b = Bank("markov-decision-process")
    prev = PREV["markov-decision-process"]
    remain = 1 - 0.25 - 0.35
    two_step = 0.5 * 0.5 + 0.5 * 1
    path2 = (2 / 5) * (1 / 4)
    path3 = (1 / 2) * (1 / 3) * (1 / 5)
    fig1 = two_given()
    alt1 = "Two boxes labeled 0.25 and 0.35 for two next states. The remaining probability is not written."
    fig2 = trans_table()
    alt2 = "A table of one-step probabilities among two states. The probability after two steps is not written."
    fig4 = chain(["1/2", "1/3", "1/5"], "three successive transitions", w=460)
    alt4 = "Four states in a row with arrows labeled 1/2, 1/3, and 1/5. The path probability is not written."

    b.mc(
        1,
        r"In a Markov decision process, the distribution of the next state depends on the past through which information?",
        [
            "The entire history of states and actions.",
            "Only the current state and the current action.",
            "Only the first state, with later actions ignored.",
            "Only the rewards collected so far.",
        ],
        1,
        r"The next-state distribution is a conditional probability of the next state given the current state and the current action. Earlier states and actions drop out once that pair is known. The rewards are a separate function of the current state and action. They are not the conditioning for the transition.",
    )
    b.num(
        1,
        r"The figure shows two of the next-state probabilities from the current state under one action: 0.25 and 0.35. The remaining probability is the one entry that makes these next-state probabilities sum to 1. Enter that remaining probability.",
        remain,
        "(unitless)",
        rf"The two given probabilities sum to \(0.25+0.35=0.60\). The column sums to 1, so the remaining probability is \(1-0.60=0.40\), which equals {show(remain)}. A column that summed to 2 would not be a distribution.",
        fig1,
        alt1,
    )
    b.mc(
        1,
        r"When only one action is available, this process is which object?",
        [
            "A supervised regression with no state.",
            "A Markov chain: the next state depends on the past only through the current state, and the next-state probabilities from one state sum to 1.",
            "A softmax over vocabulary tokens.",
            "An infinite discounted return.",
        ],
        1,
        r"One action removes the action from the conditioning, so the next state depends on the past only through the current state. That is a Markov chain. The probabilities leaving one state sum to 1, which is the column of that chain. A token softmax and a discounted return are different objects.",
    )
    b.order(
        2,
        r"Put these steps in the order that draws one next state and states what a later transition may use.",
        [
            "Read the current state and the action taken in it.",
            "Read the distribution of the next state given that state and action. Its probabilities sum to 1.",
            "Draw the next state from the distribution just read.",
            "A later transition may use the past only through the state just drawn and the next action. The reward of the state and action already left behind does not enter that distribution.",
        ],
        r"The state and action have to be known before their next-state distribution can be read. The draw uses that distribution, so it comes after the distribution is known. The following transition is conditional on the state that was just drawn, together with the next action, so that statement comes last. The reward is a function of the state and action and is not an input to either distribution.",
    )
    b.num(
        2,
        r"The figure is a one-action process on states 1 and 2. From 1, the next state is 1 or 2 with probability \(1/2\) each. From 2, the next state is 1 with probability 1. The process starts at state 1. Enter the probability of being in state 1 after two transitions.",
        two_step,
        "(unitless)",
        rf"The first step goes to 1 or to 2 with probability \(1/2\) each. From 1, the second step stays at 1 with probability \(1/2\). From 2, the second step returns to 1 with probability 1. The total probability is \((1/2)\cdot(1/2)+(1/2)\cdot 1=3/4\), which equals {show(two_step)}.",
        fig2,
        alt2,
    )
    b.num(
        2,
        r"From the starting state, action \(a\) moves to an intermediate state with probability \(2/5\). From that intermediate state, action \(b\) moves to a named final state with probability \(1/4\). The second probability depends on the past only through the intermediate state and action \(b\). Enter the probability of this two-step path.",
        path2,
        "(unitless)",
        rf"The path probability is the product of the successive conditional probabilities, \((2/5)\cdot(1/4)=1/10\), which equals {show(path2)}. Adding \(2/5\) and \(1/4\) would not be the probability of both transitions.",
    )
    b.sym(
        3,
        r"From one state under one action, three next-state probabilities are \(a\), \(b\), and the remainder. The three probabilities sum to 1. Write the remainder in \(a\) and \(b\).",
        "1-a-b",
        {"a": (0.05, 0.4), "b": (0.05, 0.4)},
        r"A column of next-state probabilities sums to 1, so the unnamed entry is \(1-a-b\). The same number is \(1-(a+b)\). It is not \(a+b\), and it is not \(1\) itself unless \(a\) and \(b\) are both 0.",
        ["1-(a+b)", "1-b-a"],
    )
    b.mc(
        3,
        r"The reward in this process is a function of the current state and the current action. Which reading matches that?",
        [
            "The reward may still depend on the whole history, because the Markov property was stated only for transitions.",
            "The reward is a function of the current state and action, so earlier states do not change it.",
            "The reward must equal the index of the next state.",
            "The reward is the discount factor.",
        ],
        1,
        r"The reward used here is attached to the current state and action. Once that pair is known, earlier history does not change the reward. The next-state index and the discount are not this reward. The discount appears when a later skill sums rewards along a trajectory.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The first transition has probability 0.3. Given the state just reached and the next action, the second transition has probability 0.5.",
        [
            "The probability of the first transition is 0.3.",
            "Given the state just reached and the next action, the probability of the second transition is 0.5.",
            "The probability of this two-step path is 0.3 plus 0.5.",
            "The second factor does not need the state from before the one just reached, because the transition depends on the past only through the current state and action.",
        ],
        2,
        r"The two conditional probabilities are 0.3 and 0.5. The probability of both transitions, in order, is their product, \(0.3\cdot 0.5=0.15\), not their sum. The second factor is already conditional on the state just reached and the new action, so the earlier state does not enter it again.",
        [
            "The path probability is the product of the successive conditional probabilities, not their sum.",
            "The second transition probability is not 0.5.",
            "The reward has to be added into the path probability.",
        ],
        0,
    )
    b.multi(
        4,
        r"Which statements about this process are true? Select every true statement.",
        [
            "The next-state distribution depends on the past only through the current state and action.",
            "The reward used here is a function of the current state and action.",
            "With a single action, the transitions are a Markov chain.",
            "A list of next-state probabilities from one state and action may sum to 2, because each next state is a separate distribution.",
        ],
        [0, 1, 2],
        r"The transition is conditional on the current state and action only, and the reward is a function of that same pair. One action leaves a Markov chain. The next-state probabilities from one pair are one distribution, so they sum to 1, not to 2.",
        preview=prev,
    )
    b.num(
        4,
        r"The figure shows three successive transitions, labeled \(1/2\), \(1/3\), and \(1/5\). Each label is the conditional probability of that step given the state just reached and the action taken there. Enter the probability of this three-step path.",
        path3,
        "(unitless)",
        rf"The path probability is the product \((1/2)\cdot(1/3)\cdot(1/5)=1/30\), which equals {show(path3)}. The Markov property is what lets each factor depend only on the state at the start of that step and the action taken there.",
        fig4,
        alt4,
        preview=prev,
    )
    b.mc(
        4,
        r"A later calculation will take the expected discounted return of a policy. Which objects from this process does that calculation take as given?",
        [
            "A softmax over the next token, with no state.",
            "A minibatch mean and a minibatch standard deviation.",
            "The states, the actions, the reward of a state and action, and the transition distribution.",
            "The outer product of a layer gradient with a layer input.",
        ],
        2,
        r"A policy and a discounted return are built on the states, the actions, the reward of a state-action pair, and the transition distribution. A token softmax, a minibatch normalization, and a layer's outer product are different constructions.",
        preview=prev,
    )
    b.save()
    return b


def bank_policy():
    b = Bank("policy-return")
    prev = PREV["policy-return"]
    ret1 = 2 + 0.5 * 4 + 0.25 * 8
    value_const = 4 / (1 - 0.5)
    value_mix = 0.2 * 15 + 0.8 * 5
    ret4 = 1 + 0.5 * 2 + 0.25 * 4 + 0.125 * 8
    fig1 = timeline(["2", "4", "8"], "three rewards")
    alt1 = "Three rewards labeled 2, 4, and 8 on a timeline. The discounted return is not written."
    fig2 = reward_loop()
    alt2 = "A loop around one state, marked reward 4. The value is not written."
    fig4 = timeline(["1", "2", "4", "8"], "four rewards", w=400)
    alt4 = "Four rewards labeled 1, 2, 4, and 8 on a timeline. The discounted return is not written."

    b.mc(
        1,
        r"The discount \(\gamma\) is in \([0,1)\). The return of a trajectory is which sum?",
        [
            r"The product of the rewards, with \(\gamma\) unused.",
            r"The sum over steps of \(\gamma\) to the power \(t\), times the reward at step \(t\).",
            r"The reward at the last step only.",
            r"The discount \(\gamma\) itself.",
        ],
        1,
        r"The return multiplies the reward at step \(t\) by \(\gamma^t\) and adds those terms. The product of the rewards, the last reward alone, and the discount by itself are different numbers. The power on the first reward is \(\gamma^0=1\).",
    )
    b.num(
        1,
        r"The figure marks rewards 2, 4, and 8 at steps 0, 1, and 2. The discount is \(1/2\). The return is the reward at step \(t\) times \((1/2)^t\), summed over the three steps. Enter the return.",
        ret1,
        "(unitless)",
        rf"The terms are \(2\), \((1/2)\cdot 4=2\), and \((1/4)\cdot 8=2\). They sum to 6, which equals {show(ret1)}. Adding the raw rewards \(2+4+8\) would drop the powers of the discount.",
        fig1,
        alt1,
    )
    b.mc(
        1,
        r"The value of a state under a policy is which quantity?",
        [
            "The reward of one fixed action, with no expectation and no later rewards.",
            "The number of actions available in the state.",
            "The expected return from that state when actions are drawn from the policy.",
            "The discount, which does not depend on the state.",
        ],
        2,
        r"A policy assigns a distribution over actions in each state. The value of a state under that policy is the expected return from the state. The expectation is the sum of each possible return times its probability. One action's reward, the action count, and the discount alone are not that expectation.",
    )
    b.order(
        2,
        r"Put these steps in the order that produces the value of a state under a policy.",
        [
            r"Multiply the reward at step \(t\) by the discount raised to \(t\).",
            "Add those discounted rewards along one trajectory. The sum is that trajectory's return.",
            "Weight each possible return by its probability and add. The sum is the expected return.",
            "Call the expected return from the state the value of that state under the policy.",
        ],
        r"Each discounted term has to exist before the trajectory sum can add them. That sum is one return. The expectation weights those returns by their probabilities, so it cannot be formed before the returns exist. The value is the name of that expected return.",
    )
    b.num(
        2,
        r"The figure marks a state whose reward is 4 at every step, including step 0. The discount is \(1/2\). Rewards stay bounded, and the discount is strictly below 1, so the infinite sum is finite. The value is that sum. Enter the value.",
        value_const,
        "(unitless)",
        rf"A constant reward \(c\) and a discount \(\gamma\) in \([0,1)\) give the value \(c/(1-\gamma)\). Here that is \(4/(1-1/2)=8\), which equals {show(value_const)}. Stopping after the first reward would leave only 4.",
        fig2,
        alt2,
    )
    b.num(
        2,
        r"From one state, the policy produces return 15 with probability 0.2 and return 5 with probability 0.8. The value is the expected return. The expectation is the sum of each return times its probability. Enter the value.",
        value_mix,
        "(unitless)",
        rf"The expectation is \(0.2\cdot 15+0.8\cdot 5=3+4=7\), which equals {show(value_mix)}. The number 7 is not one of the two returns. An expectation need not be a value the return actually takes.",
    )
    b.sym(
        3,
        r"A trajectory has first reward \(r0\), second reward \(r1\), and discount \(g\). The return is the first reward, plus \(g\) times the second reward. Write that return in \(r0\), \(r1\), and \(g\).",
        "r0+g*r1",
        {"r0": (-2.0, 5.0), "r1": (-2.0, 5.0), "g": (0.1, 0.9)},
        r"Step 0 is multiplied by \(g^0=1\), so it contributes \(r0\). Step 1 is multiplied by \(g\), so it contributes \(g\cdot r1\). The return adds those contributions. Multiplying \(r0\) by \(r1\) would not be the discounted sum.",
        ["r0+r1*g", "g*r1+r0"],
    )
    b.mc(
        3,
        r"Rewards are bounded, and the sum of discounted rewards may run forever. Why is the discount required to be strictly below 1?",
        [
            "A discount of 1 or more keeps that infinite sum finite.",
            "The discount makes every reward zero.",
            "The discount forces the policy to pick one action with probability 1.",
            "A discount strictly below 1 keeps the infinite sum finite.",
        ],
        3,
        r"If every reward is at most some bound \(M\), the absolute value of the return is at most \(M\) times the sum of \(\gamma^t\). That geometric sum equals \(1/(1-\gamma)\) when \(\gamma\) is in \([0,1)\), and it diverges when \(\gamma\) is 1 or more. The discount does not zero the rewards and does not force a deterministic policy.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The discount is \(1/2\). The rewards are 4 at step 0 and 6 at step 1.",
        [
            "The discount is 1/2.",
            "The first reward enters with factor (1/2) to the power 0, which equals 1, so the first term is 4.",
            "The second term is (1/2) times 6, which equals 3.",
            "The return is 4 times 3.",
        ],
        3,
        r"The powers are right: the first term is 4 and the second term is 3. The return adds the discounted rewards, so it is \(4+3=7\). Multiplying the two terms is not the sum.",
        [
            "The discounted terms are added, not multiplied.",
            "The power on the first reward is 0, so that term should have been 0.",
            "The second reward should have been multiplied by (1/2) squared.",
        ],
        0,
    )
    b.multi(
        4,
        r"Which statements about policies and returns are true? Select every true statement.",
        [
            "A policy assigns a distribution over actions in each state.",
            r"The return is the sum of the discount to the power \(t\), times the reward at step \(t\).",
            "The value of a state under the policy is the expected return from that state.",
            "A discount of 1 or larger is what keeps an infinite sum of bounded rewards finite.",
        ],
        [0, 1, 2],
        r"The policy is a distribution over actions. The return is the discounted sum of rewards, and the value is the expected return. A discount strictly below 1 is what keeps the infinite sum finite when rewards are bounded. A discount of 1 or larger does the opposite.",
        preview=prev,
    )
    b.num(
        4,
        r"The figure marks rewards 1, 2, 4, and 8 at steps 0, 1, 2, and 3. The discount is \(1/2\). Enter the return, the sum of each reward times \((1/2)\) raised to the step index.",
        ret4,
        "(unitless)",
        rf"The four terms are \(1\), \((1/2)\cdot 2=1\), \((1/4)\cdot 4=1\), and \((1/8)\cdot 8=1\). They sum to 4, which equals {show(ret4)}. The undiscounted sum of the rewards is 15, which is not the return.",
        fig4,
        alt4,
        preview=prev,
    )
    b.mc(
        4,
        r"A later gradient multiplies a trajectory's return by a log-probability gradient. Which quantity from this skill is the one being multiplied?",
        [
            "The count of states, with the rewards ignored.",
            "The discounted return of the trajectory.",
            "The transition probability of a chain that has no reward.",
            "A next-token probability, with no trajectory.",
        ],
        1,
        r"The object this skill hands to a later gradient is the discounted return, or the expected return of a state. A state count, a reward-free transition, and a next-token probability are not that return.",
        preview=prev,
    )
    b.save()
    return b


def bank_delegated():
    b = Bank("delegated-multi-agent")
    prev = PREV["delegated-multi-agent"]
    person = 1 + 1 - 4 * 1 * 1
    expect = 0.5 * 10 + 0.25 * (-2) + 0.25 * 4
    gap = 2 - (9 + 3)
    ret = 4 + 0.5 * 8 + 0.25 * 4
    fig1 = person_row()
    alt1 = "Two agent boxes and a person box. Both agents are marked with action 1. The person's score is not written."
    fig2 = labeled_row(["10", "-2", "4"], "three person scores")
    alt2 = "Three boxes labeled 10, -2, and 4. The expected score is not written."
    fig4 = timeline(["4", "8", "4"], "person rewards")
    alt4 = "Three person-rewards labeled 4, 8, and 4. The discounted return is not written."

    b.mc(
        1,
        r"Several agents act together for one person. The objective scores the joint action by which quantity?",
        [
            "A return built from that person's score of the joint action.",
            "The sum of separate rewards that ignore the person.",
            "Each agent's own reward, maximized separately, with the joint action left unscored.",
            "The number of agents.",
        ],
        0,
        r"The objective is a return whose reward is the person's score of the joint action. Separate rewards that ignore the person are a different problem. Counting the agents does not score the joint action.",
    )
    b.num(
        1,
        r"The figure shows two agents who both take action 1. The person scores a joint action \((u,v)\) by \(u+v-4uv\). Enter the person's score of \((1,1)\).",
        person,
        "(unitless)",
        rf"Substitute \(u=1\) and \(v=1\): \(1+1-4\cdot 1\cdot 1=-2\), which equals {show(person)}. The sum of the two actions, without the product term, would be 2, and that is not the person's score.",
        fig1,
        alt1,
    )
    b.mc(
        1,
        r"A joint action can receive high separate agent scores and still be bad for the person. What does that show?",
        [
            "The separate scores are the same problem as the person's return.",
            "The person's return is always the sum of the separate scores.",
            "Scoring each agent by a reward that ignores the person is a different problem.",
            "Agents cannot take a joint action.",
        ],
        2,
        r"If a joint action can win the separate scores and still score poorly for the person, those separate scores are not the person's objective. The agents did take a joint action. The person's return is not defined to be the sum of rewards that ignore the person.",
    )
    b.order(
        2,
        r"Put these steps in the order that scores a trajectory by one person's goal.",
        [
            "Read the joint action the agents produced.",
            "Score that joint action by the person's goal. That number is the reward the objective uses.",
            "Form the discounted return of those person-rewards along the trajectory.",
            "Keep that return. Do not replace it by a sum of private scores that ignore the person.",
        ],
        r"The joint action has to be known before the person can score it. That score is the reward inside the return, so the discounted sum comes after the scores. Refusing the private-sum substitute is a check on the return that was just formed.",
    )
    b.num(
        2,
        r"The figure shows three joint actions whose person-scores are 10, \(-2\), and 4. The joint policy picks them with probabilities \(1/2\), \(1/4\), and \(1/4\). The value is the expected person-score. The expectation is the sum of each score times its probability. Enter the expected score.",
        expect,
        "(unitless)",
        rf"The expectation is \((1/2)\cdot 10+(1/4)\cdot(-2)+(1/4)\cdot 4=5-0.5+1=5.5\), which equals {show(expect)}. The middle score \(-2\) is one possible person-score, not the expectation.",
        fig2,
        alt2,
    )
    b.num(
        2,
        r"On one joint action the person's score is 2. The two agents' private scores, which ignore the person, are 9 and 3. Enter the person's score minus the sum of the private scores.",
        gap,
        "(unitless)",
        rf"The private scores sum to \(9+3=12\). The person's score minus that sum is \(2-12=-10\), which equals {show(gap)}. The difference is not zero, so the private sum is not the person's score.",
    )
    b.sym(
        3,
        r"The person's score of one joint action is \(a\) times the first agent's action \(u\), plus \(b\) times the second agent's action \(v\). Write that score in \(a\), \(u\), \(b\), and \(v\).",
        "a*u+b*v",
        {"a": (-2.0, 3.0), "u": (-2.0, 3.0), "b": (-2.0, 3.0), "v": (-2.0, 3.0)},
        r"The person's score is the stated linear function \(a u+b v\). It is not \(u+v\), and it is not a product of private rewards. Every symbol in the expression is one of the four names in the score.",
        ["u*a+v*b", "b*v+a*u"],
    )
    b.mc(
        3,
        r"Optimizing each agent's private reward separately can do which of the following?",
        [
            "Never disagree with the person's goal, because a private reward is defined to be that goal.",
            "Select a joint action that scores well privately and poorly for the person.",
            "Be the definition of the person's return.",
            "Remove the need to name a joint action.",
        ],
        1,
        r"Private rewards that ignore the person can prefer a joint action the person scores as bad. That is why the objective has to use the person's score. The private rewards are not the definition of the person's return, and the agents still produce a joint action.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The person's rewards are 2 at step 0 and 6 at step 1. The discount is \(1/2\). The private scores sum to 4 and 10 at those two steps.",
        [
            "The person's reward at step 0 is 2, and at step 1 is 6.",
            "The person's return is 2 plus (1/2) times 6, which equals 5.",
            "The objective return is 4 plus (1/2) times 10, because those are the private sums.",
            "The objective uses the person's rewards, so the private sums are not substituted for them.",
        ],
        2,
        r"The person's return is \(2+(1/2)\cdot 6=5\). The private sums 4 and 10 ignore the person, so they are not the rewards inside the objective. The discounted sum of those private sums is a different problem.",
        [
            "The objective scores the joint action by the person's goal, not by the private sums.",
            "The discount on the second person-reward should have been 1.",
            "The private sums are the person's rewards, so the substitution is required.",
        ],
        0,
    )
    b.multi(
        4,
        r"Which statements about several agents acting for one person are true? Select every true statement.",
        [
            "The objective scores the joint action by the person's goal.",
            "A sum of separate rewards that ignore the person is a different objective.",
            "A joint action can look good under those separate rewards and bad for the person.",
            "The person's return is defined to be the sum of the separate rewards.",
        ],
        [0, 1, 2],
        r"The person's goal scores the joint action, and the return is built from those scores. Separate rewards that ignore the person can prefer a different joint action, so they are a different objective. They are not the definition of the person's return.",
        preview=prev,
    )
    b.num(
        4,
        r"The figure marks the person's rewards 4, 8, and 4 at steps 0, 1, and 2. The discount is \(1/2\). Enter the person's return, the sum of each person-reward times \((1/2)\) raised to the step index.",
        ret,
        "(unitless)",
        rf"The terms are \(4\), \((1/2)\cdot 8=4\), and \((1/4)\cdot 4=1\). They sum to 9, which equals {show(ret)}. This return uses the person's rewards. A sum of private agent scores would be a different objective.",
        fig4,
        alt4,
        preview=prev,
    )
    b.mc(
        4,
        r"A later gradient can ascend an expected return. When the agents act for one person, which return should that gradient use?",
        [
            "The sum of separate agent rewards that ignore the person.",
            "The next-token loss on a corpus.",
            "The expected return of the person's scores of the joint actions.",
            "The count of incoming weights on one unit.",
        ],
        2,
        r"The objective defined here is the person's return. A later ascent should use that expected return. Separate rewards that ignore the person, a corpus next-token loss, and a fan-in count are different quantities.",
        preview=prev,
    )
    b.save()
    return b


def bank_reinforce():
    b = Bank("reinforce-policy-gradient")
    prev = PREV["reinforce-policy-gradient"]
    sample_sum = 4 * 3 + 4 * (-1)
    centered = (10 - 4) * 0.5
    traj = 4 * (2 + (-5))
    late = 3 * (-2)
    fig1 = labeled_row(["return 4", "entry 3", "entry -1"], "return and gradient entries", w=420)
    alt1 = "Three boxes labeled return 4, entry 3, and entry -1. The sum of the sample entries is not written."
    fig2 = labeled_row(["return 10", "baseline 4", "deriv 0.5"], "return, baseline, and derivative", w=440)
    alt2 = "Three boxes labeled return 10, baseline 4, and deriv 0.5. The sample is not written."
    fig4 = labeled_row(["return 3", "deriv -2"], "return and one derivative")
    alt4 = "Two boxes labeled return 3 and deriv -2. The product is not written."

    b.mc(
        1,
        r"One trajectory has a discounted return, and the action that was taken has a log-probability gradient. The REINFORCE sample is which product?",
        [
            "The return, differentiated with respect to the reward, with the log probability ignored.",
            "The return times the gradient of the log probability of the action taken, with the return held as a number.",
            "The return alone.",
            "The log-probability gradient divided by the return.",
        ],
        1,
        r"The sample is the product of the return and the gradient of the log probability of the action that was taken. The return is held as a number and is not differentiated. The return alone, and the gradient divided by the return, drop that product.",
    )
    b.num(
        1,
        r"The figure marks a return of 4 and a log-probability gradient whose two entries are 3 and \(-1\). The return is held as a number. The sample is the return times that gradient. Enter the sum of the two entries of the sample.",
        sample_sum,
        "(unitless)",
        rf"The sample entries are \(4\cdot 3=12\) and \(4\cdot(-1)=-4\). Their sum is \(12-4=8\), which equals {show(sample_sum)}. Adding the return to the gradient entries, instead of multiplying, would not be the sample.",
        fig1,
        alt1,
    )
    b.mc(
        1,
        r"Holding the return as a number, inside the REINFORCE product, means which of these?",
        [
            "The return is differentiated with respect to the policy parameters.",
            "The log probability is held fixed, and the return is the quantity that is differentiated.",
            "The return multiplies the log-probability gradient and is not itself differentiated.",
            "The return is replaced by the discount before any product is formed.",
        ],
        2,
        r"The score-function sample differentiates the log probability of the action and multiplies by the return. The return is a coefficient. Differentiating through the return, or replacing the return by the discount, is a different calculation.",
    )
    b.order(
        2,
        r"Put these steps in the order that produces one REINFORCE sample for a whole trajectory and steps on it.",
        [
            "Draw a trajectory from the policy.",
            "Add the gradients of the log probabilities of every action on that trajectory.",
            "Compute the trajectory's discounted return, hold it as a number, and multiply it by the sum of those gradients. The product is one sample of the policy gradient.",
            "Take a stochastic step that ascends using that sample.",
        ],
        r"The trajectory has to be drawn before its action gradients can be added. That sum is the trajectory's log-probability gradient. The sample multiplies the sum by the return, so the product comes after the sum. With more than one action, the sample is the return times the sum of the log-probability gradients, not the return times one action's gradient alone. The stochastic step uses the sample that was just formed.",
    )
    b.num(
        2,
        r"The figure marks a return of 10, a baseline of 4, and a log-probability derivative of 0.5. The baseline does not depend on the action. The sample is the return minus the baseline, times the derivative. Enter the sample.",
        centered,
        "(unitless)",
        rf"The centered return is \(10-4=6\). Times the derivative, the sample is \(6\cdot 0.5=3\), which equals {show(centered)}. An action-independent baseline may be subtracted without changing the expected gradient. Dropping it and computing \(10\cdot 0.5\) is a different sample, with the same expectation.",
        fig2,
        alt2,
    )
    b.num(
        2,
        r"A trajectory's return is 4, held as a number. The log-probability derivatives of the two actions that were taken are 2 and \(-5\). The trajectory's log-probability gradient is the sum of those derivatives. The sample is the return times that sum. Enter the sample.",
        traj,
        "(unitless)",
        rf"The derivatives sum to \(2+(-5)=-3\). The sample is \(4\cdot(-3)=-12\), which equals {show(traj)}. The return is not added to \(-3\).",
    )
    b.sym(
        3,
        r"The return is \(G\), held as a number. The baseline \(b\) does not depend on the action. The log-probability derivative of the action taken is \(s\). The sample is \((G-b)\) times \(s\). Write that sample in \(G\), \(b\), and \(s\).",
        "(G-b)*s",
        {"G": (-1.0, 5.0), "b": (-1.0, 5.0), "s": (0.2, 2.0)},
        r"Subtracting the baseline centers the return, and the sample multiplies that centered return by the log-probability derivative. The same product is \(G s-b s\). The baseline is not added to the derivative.",
        ["G*s-b*s", "s*(G-b)"],
    )
    b.mc(
        3,
        r"A baseline is subtracted from the return before the log-probability gradient multiplies it. The baseline does not depend on the action. What does that subtraction do to the expected gradient?",
        [
            "It changes the expected gradient, because every baseline changes it.",
            "It leaves the expected gradient unchanged.",
            "It forces the log-probability gradient to be the zero vector.",
            "It is allowed only when the baseline equals the action's own reward.",
        ],
        1,
        r"A baseline that does not depend on the action can be subtracted from the return without changing the expected gradient. A baseline that uses the action being weighted is a different object. The subtraction does not set the log-probability gradient to zero.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. The return is 8, the baseline is 3, and the baseline does not depend on the action. The log-probability derivative is 2.",
        [
            "The baseline does not depend on the action.",
            "Subtracting this baseline from the return leaves the expected gradient unchanged.",
            "The centered return is 8 minus 3, which equals 5.",
            "The sampled gradient is 8 times 2, with the centered return ignored.",
        ],
        3,
        r"The baseline is action-independent, and the centered return is 5. The sample multiplies that centered return by the derivative, so it is \(5\cdot 2=10\). Using \(8\cdot 2\) drops the baseline after it was computed.",
        [
            "The sample multiplies the centered return by the log-probability derivative.",
            "The baseline depends on the action, so it cannot be subtracted.",
            "The centered return should have been 8 plus 3.",
        ],
        0,
    )
    b.multi(
        4,
        r"Which statements about this gradient estimate are true? Select every true statement.",
        [
            "The expected gradient equals the expected product of the return and the log-probability gradient of the action taken.",
            "In that product, the return is held as a number.",
            "An action-independent baseline changes the expected gradient.",
            "A sample of the product is an estimate that raises the probability of actions that produced a high return.",
        ],
        [0, 1, 3],
        r"The expectation of the product is the policy gradient, with the return held as a number. A high return makes that product point toward increasing the log probability of the action that was taken. An action-independent baseline does not change the expected gradient.",
        preview=prev,
    )
    b.num(
        4,
        r"The figure marks a return of 3 and a log-probability derivative of \(-2\). The return is held as a number. There is no baseline. Enter the sample, the return times the derivative.",
        late,
        "(unitless)",
        rf"The sample is \(3\cdot(-2)=-6\), which equals {show(late)}. The negative derivative means this parameter currently pushes the log probability of the taken action down. The return still multiplies that derivative. It is not added to it.",
        fig4,
        alt4,
        preview=prev,
    )
    b.mc(
        4,
        r"A later method subtracts a mean computed from a group of sampled rewards, including the reward of the action being weighted. Which baseline, from this skill, is the one that leaves the expected gradient unchanged?",
        [
            "A baseline that does not depend on the action.",
            "A baseline that uses the reward of the action being weighted, together with the other samples.",
            "A baseline equal to the action's own reward and to nothing else.",
            "A baseline that replaces the return by the log probability.",
        ],
        0,
        r"The unchanged-expectation claim is for a baseline that does not depend on the action. A group mean that includes the action being weighted depends on that action, so it is not this baseline. Replacing the return by the log probability drops the return.",
        preview=prev,
    )
    b.save()
    return b


def bank_group():
    b = Bank("group-relative-policy")
    prev = PREV["group-relative-policy"]
    centered_hi = 10 - (3 + 5 + 10) / 3
    term = (2 - (2 + 6 + 10) / 3) * 0.5
    last = 5 - (1 + 1 + 1 + 5) / 4
    weighted = (8 - (8 + 2 + 2) / 3) * 3
    fig1 = bars([("3", 3), ("5", 5), ("10", 10)], "three group rewards", "action", "reward")
    alt1 = "Three bars labeled 3, 5, and 10. The group mean and the centered rewards are not written."
    fig2 = labeled_row(["2", "6", "10"], "three rewards in a group")
    alt2 = "Three boxes labeled 2, 6, and 10. The centered weight and the sample term are not written."
    fig4 = bars([("8", 8), ("2", 2), ("2", 2)], "another group of rewards", "action", "reward")
    alt4 = "Three bars labeled 8, 2, and 2. The centered weight and the product are not written."

    b.mc(
        1,
        r"A group of actions is drawn from the current policy for one prompt. The weight on one of those actions is which number?",
        [
            "The group's mean reward, with the action's own reward ignored.",
            "The action's reward minus the group's mean reward.",
            "The action's reward plus the group's mean reward.",
            "One, for every action, with the rewards ignored.",
        ],
        1,
        r"The weight is the centered reward: the action's reward minus the mean reward of the group. The mean alone, the sum of the reward and the mean, and a constant weight of 1 do not subtract the group mean from the action's reward.",
    )
    b.num(
        1,
        r"The figure shows a group of three rewards, labeled 3, 5, and 10. The weight on an action is its reward minus the mean of the three rewards. Enter the weight on the action whose reward is 10.",
        centered_hi,
        "(unitless)",
        rf"The mean is \((3+5+10)/3=6\). The weight on the reward 10 is \(10-6=4\), which equals {show(centered_hi)}. The raw reward 10 is not the weight, because the group mean has not yet been subtracted.",
        fig1,
        alt1,
    )
    b.mc(
        1,
        r"One reward in the group equals the group's mean reward. What is that action's weight?",
        [
            "The mean, which is nonzero whenever the mean is nonzero.",
            "The group size.",
            "Zero.",
            "The reward squared.",
        ],
        2,
        r"The weight is the reward minus the mean. If the reward equals the mean, that difference is zero, so the action contributes zero weight. The mean, the group size, and the squared reward are not that difference.",
    )
    b.order(
        2,
        r"Put these steps in the order that forms a group-relative weight and uses it.",
        [
            "Draw a group of actions from the current policy for one prompt, and read each reward.",
            "Compute the mean of those rewards.",
            "Subtract that mean from each reward. The difference is that action's weight.",
            "Ascend the log probability of each action, weighted by the centered reward just computed.",
        ],
        r"The rewards have to be in hand before their mean can be computed. The weight subtracts that mean, so the subtraction comes after the mean. The ascent uses the weights, so it comes last.",
    )
    b.num(
        2,
        r"The figure shows rewards 2, 6, and 10. The log-probability derivative of the first action is 0.5. The weight on an action is its reward minus the mean of the three. The sample term for the first action is that weight times 0.5. Enter the sample term.",
        term,
        "(unitless)",
        rf"The mean is \((2+6+10)/3=6\). The first weight is \(2-6=-4\). Times the derivative, the term is \(-4\cdot 0.5=-2\), which equals {show(term)}. The middle reward equals the mean, so its weight is zero. That fact is not the first action's term.",
        fig2,
        alt2,
    )
    b.num(
        2,
        r"A group of four rewards is 1, 1, 1, and 5. The weight on an action is its reward minus the mean of the four. Enter the weight on the action whose reward is 5.",
        last,
        "(unitless)",
        rf"The mean is \((1+1+1+5)/4=2\). The weight on the last reward is \(5-2=3\), which equals {show(last)}. Leaving the reward uncentered would keep 5, which still includes the part shared with the group mean.",
    )
    b.sym(
        3,
        r"Three sampled rewards are \(x\), \(y\), and \(z\). The weight on the first is \(x\) minus the mean of the three. Write that weight in \(x\), \(y\), and \(z\).",
        "x-(x+y+z)/3",
        {"x": (-2.0, 6.0), "y": (-2.0, 6.0), "z": (-2.0, 6.0)},
        r"The mean is \((x+y+z)/3\). Subtracting it from \(x\) gives \(x-(x+y+z)/3\), which simplifies to \((2x-y-z)/3\). The weight uses all three rewards because the mean does. It is not \(x\) alone.",
        ["(2*x-y-z)/3", "(2*x-(y+z))/3"],
    )
    b.mc(
        3,
        r"Why is this group mean not the baseline that leaves the REINFORCE gradient unbiased?",
        [
            "Because a mean of rewards cannot be subtracted from a reward.",
            "Because the group mean depends on the sampled actions, including the action being weighted.",
            "Because the weights are added to the rewards instead of multiplying a log probability.",
            "Because the group mean is computed without looking at any sampled reward.",
        ],
        1,
        r"The action-independent baseline does not use the action being weighted. This mean is computed from the sampled rewards, and the action being weighted is one of those samples, so the baseline depends on that action. The update still multiplies a log probability by the centered reward. It does not add the weight to the reward.",
    )
    b.find_error(
        3,
        r"One step below is false. Select that step, and the reason it fails. A group of rewards is 4, 4, and 10. The weight on an action is its reward minus the group mean.",
        [
            "The group mean is (4+4+10)/3, which equals 6.",
            "The third centered reward is 10 minus 6, which equals 4.",
            "The third action's weight is 10, the raw reward.",
            "A reward equal to the group mean would have weight 0.",
        ],
        2,
        r"The mean is 6, and the third centered reward is 4. The weight is that centered reward, not the raw reward 10. A reward that equals the mean still has weight 0, which is the centered value, not the raw reward.",
        [
            "The weight is the centered reward, not the raw reward.",
            "The mean should have excluded the third reward.",
            "A reward equal to the mean has weight equal to the mean, not 0.",
        ],
        0,
    )
    b.multi(
        4,
        r"Which statements about the group-relative weight are true? Select every true statement.",
        [
            "Each weight is the reward minus the mean reward of the group.",
            "The group mean depends on the sampled actions, including the action being weighted.",
            "This baseline is the action-independent baseline that leaves the REINFORCE gradient unbiased.",
            "A reward equal to the group mean contributes zero weight.",
        ],
        [0, 1, 3],
        r"The weight centers each reward by the group mean, so a reward that equals the mean has weight 0. The mean uses every sampled reward, including the one being weighted, so this baseline depends on that action. It is not the action-independent baseline.",
        preview=prev,
    )
    b.num(
        4,
        r"The figure shows rewards 8, 2, and 2. The log-probability derivative of the first action is 3. The weight is the reward minus the mean of the three, and the sample term is that weight times 3. Enter the sample term for the first action.",
        weighted,
        "(unitless)",
        rf"The mean is \((8+2+2)/3=4\). The first weight is \(8-4=4\). Times the derivative, the term is \(4\cdot 3=12\), which equals {show(weighted)}. The two rewards that equal 2 each have weight \(2-4=-2\), which is not the first action's term.",
        fig4,
        alt4,
        preview=prev,
    )
    b.mc(
        4,
        r"These weights are coefficients in a stochastic ascent step. Which description of the weight is the one fixed here?",
        [
            "The reward minus a baseline computed with no knowledge of the sampled actions.",
            "The next-token probability, with rewards ignored.",
            "The discount alone.",
            "The reward minus the mean reward of the sampled group.",
        ],
        3,
        r"The weight defined here is the reward minus the group mean. A baseline that ignores the sampled actions is the action-independent baseline from the previous gradient. A next-token probability and the discount are not this centered reward.",
        preview=prev,
    )
    b.save()
    return b


def explainers():
    token_loss = math.log(25 / 9)
    pref_loss = math.log(1 + math.exp(-3))
    mdp_stay = 0.55 * 0.45 + 0.45 * 0.2
    # 0.55*0.45 + 0.45*0.2 = 0.2475 + 0.09 = 0.3375
    policy_ret = 9 + (1 / 5) * 20 + (1 / 25) * 25
    policy_inf = 7 / (1 - 1 / 6)
    policy_exp = 0.25 * 11 + 0.75 * 21
    person_exp = 0.1 * 7 + 0.2 * 11 + 0.7 * (-6)
    reinforce_sample = 9 * 0.25
    group_mean = (11 + 14 + 17) / 3

    score_bars = bars([("a", 1), ("b", 3), ("c", 2)], "three exponentiated scores", "token", "weight")
    stages = stage_row(["corpus", "weights", "second"], "two stages")
    states = stage_row(["state", "action", "next"], "one transition")
    rewards = timeline(["r0", "r1", "r2"], "discounted rewards")
    agents = person_row()
    product = stage_row(["return", "times", "gradient"], "one sample")
    group_bars = bars([("r1", 2), ("r2", 3), ("r3", 4)], "a group of rewards", "action", "reward")

    save_explainer(
        "next-token-prediction",
        "Next-token prediction",
        [
            sec(
                "The idea",
                r"A next-token model assigns a conditional probability to the token that comes next, given the tokens already seen. The loss on one position is the negative natural log of the probability on the observed token. That score is 0 when the probability is 1, and it is positive when the probability is smaller. The training loss is the average of those scores over positions. Averaging the probabilities first, and only then taking a log, is a different number. The figure shows three exponentiated scores and marks no loss.",
                score_bars,
                "Three bars of different heights labeled a, b, and c. No probability and no loss are written.",
            ),
            sec(
                "Key equations",
                r"Write \(p\) for the conditional probability of the observed token. The loss on that position is \(-\ln p\). The natural log of a product equals the sum of the natural logs, so the negative log of a product of position probabilities equals the sum of the per-position losses. Dividing by the number of positions gives the training loss. That average has the same minimizer as the likelihood, the product of the conditional probabilities of the observed tokens. If the model emits a score \(s_k\) for token \(k\), the conditional probability is"
                "\n\n"
                r"\[p_k=\frac{\exp(s_k)}{\sum_j\exp(s_j)}.\]"
                "\n\n"
                r"Adding the same constant to every score multiplies every exponential by the same positive factor, which cancels in the ratio.",
            ),
            sec(
                "Worked example",
                rf"The scores are \(\ln 9\) and \(\ln 16\). The exponentials are 9 and 16, and they sum to 25. The observed token is the first, so its probability is \(9/25\). The loss is \(-\ln(9/25)=\ln(25/9)\), which equals {show(token_loss)}. The probability \(9/25\) is not the loss. One position averaged with itself is still this same loss, because a one-term average does not change the term.",
            ),
            sec(
                "Pitfalls",
                r"Do not report the probability when the question asks for the loss. Do not drop the minus sign: the natural log of a probability below 1 is negative, and the loss is the negation of that log. Do not average the probabilities and then take the log. The log is inside each position, and the average comes after. Do not score the token with the largest score when a different token was observed. A constant shift of every score does not change the probabilities.",
            ),
            sec(
                "Where this leads",
                r"Pretraining minimizes this average on a large corpus. A later stage can start from those weights and minimize a different objective, such as a preference or a reward, on a different sample. Dividing the scores by a positive temperature before the normalizing step is a later choice used when drawing tokens. It is not part of the training loss defined here.",
            ),
        ],
    )
    save_explainer(
        "pretraining-and-post-training",
        "Pre-training and post-training",
        [
            sec(
                "The idea",
                r"Pretraining minimizes a loss on a large corpus. The usual loss is the average negative natural log of the observed next token. Post-training starts from the weights that stage produced. It does not draw a fresh set, and it does not throw the corpus weights away. It minimizes a second objective on a different sample. A preference between two answers, or a reward, is an example of that second objective. The figure shows the two stages and marks no loss.",
                stages,
                "Three boxes in a row, labeled corpus, weights, and second. No loss is written.",
            ),
            sec(
                "Key equations",
                r"On a corpus sample, the pretraining objective is the average of the per-position next-token losses. On a comparison, let \(d\) be the preferred score minus the rejected score. The sigmoid of \(d\) is \(1/(1+\exp(-d))\). The preference loss on that comparison is the negative natural log of the sigmoid, which simplifies to"
                "\n\n"
                r"\[\ln(1+\exp(-d)).\]"
                "\n\n"
                r"The post-training objective on a comparison sample is the average of those preference losses. It is not the average of the preference losses mixed with the corpus loss. The samples differ, and the losses differ.",
            ),
            sec(
                "Worked example",
                rf"Three corpus losses are 0.5, 1.5, and 1.0. Their average is 1, so that would be a pretraining objective on that tiny corpus. Separately, a comparison has preferred score 6 and rejected score 3. The gap is 3. The preference loss is \(\ln(1+\exp(-3))\), which equals {show(pref_loss)}. That comparison loss is not 1, and it is not averaged with the corpus losses. It belongs to the second sample.",
            ),
            sec(
                "Pitfalls",
                r"Do not discard the pretrained weights at the start of the second stage. Do not keep the corpus and the next-token loss and still call the result post-training. Do not average the two losses into one blend and call the blend the second objective. Do not report the sigmoid when the preference loss asks for the negative natural log of the sigmoid. A gap of 0 has loss \(\ln 2\), not loss 0, because the sigmoid of 0 is \(1/2\).",
            ),
            sec(
                "Where this leads",
                r"A reward objective can be ascended by a policy gradient. The sample in that gradient is a return times a log-probability gradient, with the return held as a number. A later group method centers several sampled rewards by their mean and uses the centered rewards as weights. Neither of those steps is the corpus next-token loss.",
            ),
        ],
    )
    save_explainer(
        "markov-decision-process",
        "A Markov decision process",
        [
            sec(
                "The idea",
                r"A conditional probability of one event given a condition is the probability of both, divided by the probability of the condition, when the condition has positive probability. A Markov chain uses that idea on a finite set of states: the next state depends on the past only through the current state. A Markov decision process adds actions. The next state depends on the past only through the current state and the current action. The reward is a function of that same pair. The figure names the three pieces and marks no probability.",
                states,
                "Three boxes in a row, labeled state, action, and next. No probability is written.",
            ),
            sec(
                "Key equations",
                r"Write \(P(s' \mid s,a)\) for the probability of next state \(s'\) given state \(s\) and action \(a\). As \(s'\) runs over the states, these probabilities sum to 1. That list is one column: with a single action, the columns are a Markov chain, and each column sums to 1. The reward \(r(s,a)\) does not look at earlier states. A specific path multiplies successive conditional probabilities. If the first transition has probability \(p\) and the next, given the state just reached and the new action, has probability \(q\), the path probability is \(p q\).",
            ),
            sec(
                "Worked example",
                rf"One action, two states. From state 1 the process stays with probability 0.55 and leaves with probability 0.45. From state 2 it returns to state 1 with probability 0.8 and stays with probability 0.2. Start at state 1. The probability of being in state 2 after two steps is the stay-then-leave path plus the leave-then-stay path: \(0.55\cdot 0.45+0.45\cdot 0.2={show(mdp_stay)}\). The reward of state 1 under this action can be 11 without changing that probability. The reward is not the path probability.",
            ),
            sec(
                "Pitfalls",
                r"Do not let the transition depend on the whole history once the current state and action are known. Do not add successive conditional probabilities when the question asks for the probability of a path. The path uses a product. Do not let a column of next-state probabilities sum to anything but 1. Do not treat the reward as the next state's index. With one action, do not invent a second action. That case is the chain.",
            ),
            sec(
                "Where this leads",
                r"A policy puts a distribution over actions on each state. The discounted return adds the reward at step \(t\), times the discount to the power \(t\). The value of a state is the expected return. A later loop can also treat a tool result as the observation that follows an action. That loop still has a state, an action, and a next observation.",
            ),
        ],
    )
    save_explainer(
        "policy-return",
        "Policies and discounted return",
        [
            sec(
                "The idea",
                r"A policy assigns a probability to each action in each state. A trajectory collects a reward at every step. The expectation of a random variable is the sum of each value times its probability, and it need not equal a value the variable actually takes. The return is the discounted sum of the rewards along one trajectory. The value of a state under the policy is the expected return from that state. The figure marks three reward slots and does not write a sum.",
                rewards,
                "A timeline with three marks labeled r0, r1, and r2. No return is written.",
            ),
            sec(
                "Key equations",
                r"With discount \(\gamma\) in \([0,1)\), the return is \(\sum_t \gamma^t r_t\). The power on the reward at step 0 is \(\gamma^0=1\). If every reward equals a constant \(c\) and the sum runs forever, the geometric sum \(\sum_{t=0}^{\infty}\gamma^t\) equals \(1/(1-\gamma)\), so the value is \(c/(1-\gamma)\). A discount of 1 or more makes that infinite sum diverge when the rewards stay at a nonzero bound. For a state with two possible returns, the value is each return times its probability, added.",
            ),
            sec(
                "Worked example",
                rf"The discount is \(1/5\). The rewards are 9, 20, and 25. The return is \(9+(1/5)\cdot 20+(1/25)\cdot 25=14\), which equals {show(policy_ret)}. Separately, a constant reward of 7 at every step, with discount \(1/6\), has value \(7/(1-1/6)={show(policy_inf)}\). And two returns, 11 with probability \(1/4\) and 21 with probability \(3/4\), have expectation \(0.25\cdot 11+0.75\cdot 21={show(policy_exp)}\). The expectation 18.5 is not equal to either return.",
            ),
            sec(
                "Pitfalls",
                r"Do not drop the powers of the discount and add the raw rewards. Do not multiply the discounted terms when the return adds them. Do not use a discount of 1 for an infinite sum of equal nonzero rewards and expect a finite value. Do not say the expected return must be one of the returns that can occur. Do not confuse the policy, which picks actions, with the return, which scores a trajectory.",
            ),
            sec(
                "Where this leads",
                r"When several agents act for one person, the rewards inside this return are that person's scores of the joint actions. A policy gradient multiplies the return by the gradient of the log probability of the action taken, holding the return as a number. Both of those uses start from the discounted sum defined here.",
            ),
        ],
    )
    save_explainer(
        "delegated-multi-agent",
        "Several agents acting for one person",
        [
            sec(
                "The idea",
                r"Several agents can act at once. The joint action is the tuple of what they did. When they act for one person, the reward is that person's score of the joint action, and the objective is the discounted return of those scores. The expectation of that return is the sum of each possible return times its probability. A separate reward for each agent, which ignores the person, can prefer a joint action the person scores as bad. The figure shows the two agents and the person and marks no score.",
                agents,
                "Two agent boxes and a person box. Actions are marked 1. No score is written.",
            ),
            sec(
                "Key equations",
                r"If the person scores a joint action \((u,v)\) by a function \(s(u,v)\), the reward at that step is \(s(u,v)\), not a private score of \(u\) alone or of \(v\) alone. With discount \(\gamma\), the person's return is \(\sum_t \gamma^t s_t\), where \(s_t\) is the person's score at step \(t\). The value is the expected value of that return. A gap between the person's score and the sum of the private scores is evidence that the two objectives differ. The gap is zero only when those numbers happen to agree.",
            ),
            sec(
                "Worked example",
                rf"Three joint actions have person-scores 7, 11, and \(-6\), with probabilities 0.1, 0.2, and 0.7. The expected person-score is \(0.1\cdot 7+0.2\cdot 11+0.7\cdot(-6)={show(person_exp)}\). On the action whose person-score is \(-6\), suppose the private scores are 12 and 12. Their sum is 24, which is not \(-6\). The objective uses \(-6\). A discounted return of person-rewards would start from scores like these, not from 24.",
            ),
            sec(
                "Pitfalls",
                r"Do not replace the person's score by the sum of private rewards that ignore the person. Do not conclude that a high private sum means the person was well served. Do not drop the discount when the return is a discounted sum. Do not score each agent on its own and call that collection the one person's return. The joint action is still one tuple, even when the private scores disagree with the person.",
            ),
            sec(
                "Where this leads",
                r"A policy gradient can ascend the expected return. For agents who act for one person, the return in that product is the person's return. Using a sum of private rewards there would ascend a different objective, the one this skill separates from the person's goal.",
            ),
        ],
    )
    save_explainer(
        "reinforce-policy-gradient",
        "The REINFORCE gradient",
        [
            sec(
                "The idea",
                r"The gradient of an expected return, with respect to the policy parameters, equals the expected value of a product. One factor is the discounted return of a trajectory, held as a number. The other factor is the gradient of the log probability of the action that was taken. A stochastic step replaces that expectation by one sample of the product and steps in that sample's direction, which raises the probability of actions that came with a high return. The figure names the product and marks no number.",
                product,
                "Three boxes in a row, labeled return, times, and gradient. No number is written.",
            ),
            sec(
                "Key equations",
                r"If \(G\) is the return and \(s\) is the log-probability gradient of the action taken, one sample is \(G s\). The return is not differentiated. A baseline \(b\) that does not depend on the action can be subtracted first, giving \((G-b)s\). The expected value of that product equals the expected value of \(G s\), so the expected gradient is unchanged. A baseline that depends on the action being weighted does not have that guarantee. Summing the log-probability gradients of several actions along one trajectory, and then multiplying by the return, is the sample for the whole trajectory.",
            ),
            sec(
                "Worked example",
                rf"The return is 9 and the log-probability derivative of the action taken is 0.25. The sample with no baseline is \(9\cdot 0.25={show(reinforce_sample)}\). A baseline of 6 that does not depend on the action centers the return at \(9-6=3\), and \(3\cdot 0.25=0.75\). Both samples are valid draws. They need not be equal. Their expectations agree because the baseline ignores the action. Adding 9 to 0.25, instead of multiplying, would not be either sample.",
            ),
            sec(
                "Pitfalls",
                r"Do not differentiate through the return. Do not add the return to the log-probability gradient. Do not divide the gradient by the return. Do not claim that every baseline leaves the expected gradient unchanged. Only a baseline that does not depend on the action has that claim. Do not drop a centered return after computing it and multiply by the raw return instead.",
            ),
            sec(
                "Where this leads",
                r"A later group draws several actions for one prompt, subtracts the group's mean reward from each reward, and uses the centered reward as the weight on that action's log probability. That mean depends on the sampled actions, including the action being weighted, so it is not the action-independent baseline above.",
            ),
        ],
    )
    save_explainer(
        "group-relative-policy",
        "A group-relative baseline",
        [
            sec(
                "The idea",
                r"Draw a group of actions from the current policy for one prompt, and score each action with a reward. The weight on an action is its reward minus the mean reward of the group. The update ascends the log probability of each action, multiplied by that centered reward. A reward that equals the mean has weight zero and contributes nothing. The figure shows three rewards and does not mark the mean.",
                group_bars,
                "Three bars labeled r1, r2, and r3. The mean and the centered weights are not written.",
            ),
            sec(
                "Key equations",
                r"For rewards \(x_1,\ldots,x_n\), the mean is \(\bar x=(1/n)\sum_i x_i\). The weight on action \(i\) is \(x_i-\bar x\). If the log-probability derivative of that action is \(s_i\), the sample term is \((x_i-\bar x)s_i\). The weights in one group sum to zero, because each reward is reduced by the mean. The mean uses every sampled reward, including \(x_i\), so the weight on \(i\) depends on the action being weighted. An action-independent baseline, the kind that leaves a REINFORCE expectation unchanged, does not.",
            ),
            sec(
                "Worked example",
                rf"The rewards are 11, 14, and 17. Their mean is \((11+14+17)/3={show(group_mean)}\). The centered weights are \(11-14=-3\), \(14-14=0\), and \(17-14=3\). The middle action matches the mean, so its weight is 0 and that action contributes nothing to the ascent. The first weight is \(-3\), which pushes that action's log probability down. These weights sum to 0.",
            ),
            sec(
                "Pitfalls",
                r"Do not use the raw reward as the weight after the mean has been computed. Do not drop the action being weighted out of the mean and still call the result this group mean. Do not claim the expected gradient is unchanged. The mean depends on the sampled actions. Do not give a nonzero weight to a reward that equals the mean. Do not add the centered reward to the log probability. The centered reward multiplies the log-probability gradient.",
            ),
            sec(
                "Where this leads",
                r"The centered weights are the coefficients of a stochastic ascent step on the policy. After that update, a later loop can take an action, read a tool's result as the next observation, and call the model again. The tool result is an observation. It is not another group mean.",
            ),
        ],
    )


def main():
    assert abs((0.55 * 0.45 + 0.45 * 0.2) - 0.3375) < 1e-12
    assert abs(9 + 4 + 1 - 14) < 1e-12
    assert abs(7 / (5 / 6) - 8.4) < 1e-12
    assert abs(0.1 * 7 + 0.2 * 11 + 0.7 * (-6) + 1.3) < 1e-12
    assert abs((11 + 14 + 17) / 3 - 14) < 1e-12
    publish_graph()
    banks = [
        bank_next(),
        bank_pretrain(),
        bank_mdp(),
        bank_policy(),
        bank_delegated(),
        bank_reinforce(),
        bank_group(),
    ]
    explainers()
    snippets = {
        "next-token-prediction": show(math.log(25 / 9)),
        "pretraining-and-post-training": show(math.log(1 + math.exp(-3))),
        "markov-decision-process": show(0.55 * 0.45 + 0.45 * 0.2),
        "policy-return": show(14),
        "delegated-multi-agent": show(0.1 * 7 + 0.2 * 11 + 0.7 * (-6)),
        "reinforce-policy-gradient": show(9 * 0.25),
        "group-relative-policy": show(14),
    }
    bad = []
    for bnk in banks:
        deep = sum(1 for q in bnk.qs if q["type"] in DEEP_TYPES)
        need = deep_quota(len(bnk.qs))
        if deep < need:
            bad.append(f"{bnk.sid} deep {deep} < {need}")
        for q in bnk.qs:
            if snippets[bnk.sid] in q.get("prompt", ""):
                bad.append(f"{q['id']} contains the worked token")
            if q["type"] == "numeric" and q["answer"] == 0:
                bad.append(f"{q['id']} has answer 0")
        print(f"{bnk.sid}: deep {deep}/{len(bnk.qs)}")
    for sid in IDS:
        path = os.path.join(ROOT, "skilltree", "explainers", sid + ".json")
        sections = json.load(open(path, encoding="utf-8"))["sections"]
        n = words(sections)
        print(f"  {sid} explainer words {n}")
        if not 250 <= n <= 500:
            bad.append(f"{sid} explainer has {n} words")
        headings = [s["heading"] for s in sections]
        if headings != [
            "The idea",
            "Key equations",
            "Worked example",
            "Pitfalls",
            "Where this leads",
        ]:
            bad.append(f"{sid} headings {headings}")
        if snippets[sid] not in sections[2]["body_md"]:
            bad.append(f"{sid} worked example missing {snippets[sid]}")
        if not any(s.get("figure") for s in sections):
            bad.append(f"{sid} explainer has no figure")
    if bad:
        raise SystemExit("; ".join(bad))


if __name__ == "__main__":
    main()
