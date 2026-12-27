"""Parametric Bengali generators with computed (verified) answers.

Every answer in this module is calculated by Python at generation time, so
the arithmetic cannot drift from the question.
"""

from __future__ import annotations

import datetime as _dt
from fractions import Fraction
from math import gcd

from common import bn, n, pick, pick_many, shuffled

MALES = ["রহিম", "করিম", "সজীব", "তানভীর", "ফাহিম", "নাঈম", "সাব্বির", "আরিফ", "মাহমুদ", "ইমরান",
         "সাকিব", "রাসেল", "জুবায়ের", "মুশফিক", "রাকিব", "শাহীন", "তৌহিদ", "হাসান", "রাফি", "নিরব"]
FEMALES = ["সুমাইয়া", "নুসরাত", "তাসনিম", "ফারিয়া", "মিম", "লামিয়া", "সাদিয়া", "রুবাইয়া", "জান্নাত", "ইশরাত",
           "মৌসুমী", "শারমিন", "পপি", "রুমা", "তানিয়া", "সাবিনা", "নাজমা", "ফেরদৌসী", "আফসানা", "মাহি"]
ITEMS = ["খাতা", "কলম", "বই", "ব্যাগ", "জুতা", "শার্ট", "চেয়ার", "টেবিল", "ঘড়ি", "বালিশ", "ফ্যান", "চাল",
         "ডাল", "তেল", "চিনি", "দুধ", "ডিম", "ফল", "সবজি", "মোবাইল", "ল্যাপটপ", "হেডফোন", "ক্যালকুলেটর"]
PLACES = ["ঢাকা", "চট্টগ্রাম", "সিলেট", "খুলনা", "রাজশাহী", "বরিশাল", "রংপুর", "ময়মনসিংহ", "কুমিল্লা", "কক্সবাজার"]
WEEKDAYS = ["সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার", "রবিবার"]
SUBJECTS = ["গণিত", "পদার্থবিজ্ঞান", "রসায়ন", "জীববিজ্ঞান", "বাংলা", "ইংরেজি", "বাংলাদেশ ও বিশ্বপরিচয়", "তথ্য ও যোগাযোগ প্রযুক্তি"]
CLASSES = ["ষষ্ঠ", "সপ্তম", "অষ্টম", "নবম", "দশম", "একাদশ", "দ্বাদশ"]


# ---------------------------------------------------------------- mathematics

def math_percent(rng):
    x = rng.randrange(1, 301) * 20
    p = pick(rng, [5, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90])
    ans = x * p // 100
    prompt = pick(rng, [
        "{x} টাকার {p}% কত?",
        "{x}-এর {p} শতাংশ বের করো।",
        "একটি জিনিসের দাম {x} টাকা। এর {p}% ছাড় পেলে কত টাকা ছাড় মিলবে?",
        "{x} টাকার {p}% হিসাব করলে কত হয়?",
        "হিসাব করো: {x}-এর {p}%।",
        "একটি দোকানে {x} টাকার পণ্যে {p}% রেয়াত দেওয়া হলো। রেয়াতের পরিমাণ কত?",
    ]).format(x=bn(x), p=bn(p))
    prod = x * p
    answer = (
        f"শতকরা হিসাবের নিয়ম: পরিমাণ × শতকরা হার ÷ ১০০।\n\n"
        f"ধাপ ১: {n(x)} × {n(p)} = {n(prod)}\n"
        f"ধাপ ২: {n(prod)} ÷ ১০০ = {n(ans)}\n\n"
        f"উত্তর: {n(ans)} টাকা।"
    )
    return prompt, answer


def math_discount(rng):
    price = rng.randrange(1, 500) * 20
    d = pick(rng, [5, 10, 12, 15, 20, 25, 30, 35, 40, 50, 60])
    disc = price * d // 100
    final = price - disc
    item = pick(rng, ITEMS)
    prompt = pick(rng, [
        "{item}-এর দাম {price} টাকা। {d}% ছাড়ে এটি কত টাকায় পাওয়া যাবে?",
        "{price} টাকার একটি জিনিস {d}% ছাড়ে বিক্রি করলে দাম কত হবে?",
        "একটি {item}-এর গায়ে {price} টাকা লেখা আছে। দোকানদার {d}% ছাড় দিলেন। ক্রেতাকে কত টাকা দিতে হবে?",
        "ছাড়ের হিসাব করো: দাম {price} টাকা, ছাড় {d}%। বিক্রয়মূল্য কত?",
    ]).format(item=item, price=bn(price), d=bn(d))
    answer = (
        f"ধাপ ১: ছাড়ের পরিমাণ = {n(price)} × {n(d)}% = {n(price)} × {n(d)} ÷ ১০০ = {n(disc)} টাকা।\n"
        f"ধাপ ২: বিক্রয়মূল্য = {n(price)} − {n(disc)} = {n(final)} টাকা।\n\n"
        f"উত্তর: {n(final)} টাকা।"
    )
    return prompt, answer


def math_profit_loss(rng):
    a = rng.randrange(2, 60)
    cost = a * 100
    pct = pick(rng, [5, 8, 10, 12, 15, 20, 25, 30, 40, 50])
    profit = rng.random() < 0.6
    delta = cost * pct // 100
    sell = cost + delta if profit else cost - delta
    word = "লাভ" if profit else "ক্ষতি"
    prompt = pick(rng, [
        "একটি জিনিস {c} টাকায় কিনে {s} টাকায় বিক্রি করা হলো। শতকরা {w} কত?",
        "{c} টাকার পণ্য {s} টাকায় বিক্রি করলে শতকরা {w} কত হবে?",
        "ক্রয়মূল্য {c} টাকা এবং বিক্রয়মূল্য {s} টাকা হলে শতকরা {w} নির্ণয় করো।",
    ]).format(c=bn(cost), s=bn(sell), w=word)
    answer = (
        f"ধাপ ১: {word} = |বিক্রয়মূল্য − ক্রয়মূল্য| = |{n(sell)} − {n(cost)}| = {n(delta)} টাকা।\n"
        f"ধাপ ২: শতকরা {word} = ({n(delta)} ÷ {n(cost)}) × ১০০ = {n(pct)}%\n\n"
        f"উত্তর: শতকরা {word} {n(pct)}%।"
    )
    return prompt, answer


def math_average(rng):
    k = rng.randrange(4, 7)
    total_target = rng.randrange(10, 20) * k
    nums = [rng.randrange(10, 80) for _ in range(k - 1)]
    last = total_target - sum(nums)
    while last < 0 or last > 99:
        nums = [rng.randrange(10, 80) for _ in range(k - 1)]
        last = total_target - sum(nums)
    nums.append(last)
    rng.shuffle(nums)
    total = sum(nums)
    avg = total // k
    listed = ", ".join(n(v) for v in nums)
    prompt = pick(rng, [
        "{nums} — এই সংখ্যাগুলোর গড় কত?",
        "নিচের সংখ্যাগুলোর গাণিতিক গড় বের করো: {nums}",
        "একজন ছাত্র {k} দিনে যথাক্রমে {nums} নম্বর পেয়েছে। তার দৈনিক গড় নম্বর কত?",
    ]).format(nums=listed, k=bn(k))
    answer = (
        f"ধাপ ১: সংখ্যাগুলোর যোগফল = {n(total)}\n"
        f"ধাপ ২: সংখ্যার সংখ্যা = {n(k)}\n"
        f"ধাপ ৩: গড় = যোগফল ÷ সংখ্যার সংখ্যা = {n(total)} ÷ {n(k)} = {n(avg)}\n\n"
        f"উত্তর: গড় {n(avg)}।"
    )
    return prompt, answer


def math_interest(rng):
    p = rng.randrange(1, 500) * 100
    r = pick(rng, [4, 5, 6, 7, 8, 9, 10, 12])
    t = rng.randrange(1, 6)
    interest = p * r * t // 100
    total = p + interest
    ask_total = rng.random() < 0.4
    prompt = pick(rng, [
        "{p} টাকার ওপর বার্ষিক {r}% হারে {t} বছরের সরল সুদ কত?",
        "সরল সুদ বের করো: আসল {p} টাকা, বার্ষিক সুদের হার {r}%, সময় {t} বছর।",
        "কেউ {p} টাকা ব্যাংকে রাখলেন, বার্ষিক সরল সুদ {r}%। {t} বছর পর তিনি মোট কত টাকা পাবেন?",
    ]).format(p=bn(p), r=bn(r), t=bn(t))
    if ask_total and "মোট" in prompt:
        answer = (
            f"ধাপ ১: সরল সুদ = (আসল × হার × সময়) ÷ ১০০ = ({n(p)} × {n(r)} × {n(t)}) ÷ ১০০ = {n(interest)} টাকা।\n"
            f"ধাপ ২: মোট = আসল + সুদ = {n(p)} + {n(interest)} = {n(total)} টাকা।\n\n"
            f"উত্তর: {n(total)} টাকা।"
        )
        if "মোট" not in prompt:
            prompt = f"{bn(p)} টাকা {bn(r)}% বার্ষিক সরল সুদে {bn(t)} বছর রাখলে সুদ-আসল কত হবে?"
    else:
        answer = (
            f"সরল সুদের সূত্র: I = (P × r × t) ÷ ১০০\n"
            f"I = ({n(p)} × {n(r)} × {n(t)}) ÷ ১০০ = {n(interest)} টাকা।\n\n"
            f"উত্তর: সুদ {n(interest)} টাকা।"
        )
    return prompt, answer


def math_speed(rng):
    s = rng.randrange(20, 121, 5)
    t = rng.randrange(1, 13)
    d = s * t
    mode = pick(rng, ["distance", "time", "speed"])
    a = pick(rng, PLACES)
    b = pick(rng, [p for p in PLACES if p != a])
    if mode == "distance":
        prompt = f"একটি বাস ঘণ্টায় {bn(s)} কিমি বেগে {bn(t)} ঘণ্টা চললে {a} থেকে {b} এর দূরত্ব কত?"
        answer = (
            f"দূরত্ব = গতি × সময়\n= {n(s)} × {n(t)} = {n(d)} কিমি।\n\nউত্তর: {n(d)} কিমি।"
        )
    elif mode == "time":
        prompt = f"{a} থেকে {b} এর দূরত্ব {bn(d)} কিমি। একটি গাড়ি ঘণ্টায় {bn(s)} কিমি বেগে গেলে কত সময় লাগবে?"
        answer = (
            f"সময় = দূরত্ব ÷ গতি\n= {n(d)} ÷ {n(s)} = {n(t)} ঘণ্টা।\n\nউত্তর: {n(t)} ঘণ্টা।"
        )
    else:
        prompt = f"একটি ট্রেন {bn(t)} ঘণ্টায় {bn(d)} কিমি গেল। এর গতি কত?"
        answer = (
            f"গতি = দূরত্ব ÷ সময়\n= {n(d)} ÷ {n(t)} = {n(s)} কিমি/ঘণ্টা।\n\nউত্তর: {n(s)} কিমি/ঘণ্টা।"
        )
    return prompt, answer


def math_geometry(rng):
    kind = pick(rng, ["rect_area", "rect_perimeter", "triangle", "circle_area", "circle_circumference"])
    if kind in ("rect_area", "rect_perimeter"):
        l = rng.randrange(3, 41)
        w = rng.randrange(2, 40)
        if rng.random() < 0.5 and l != w:
            l, w = w, l
        if kind == "rect_area":
            prompt = f"একটি আয়তক্ষেত্রের দৈর্ঘ্য {bn(l)} মিটার ও প্রস্থ {bn(w)} মিটার। এর ক্ষেত্রফল কত?"
            ans = l * w
            answer = f"আয়তক্ষেত্রের ক্ষেত্রফল = দৈর্ঘ্য × প্রস্থ\n= {n(l)} × {n(w)} = {n(ans)} বর্গমিটার।\n\nউত্তর: {n(ans)} বর্গমিটার।"
        else:
            prompt = f"একটি আয়তক্ষেত্রের দৈর্ঘ্য {bn(l)} মিটার ও প্রস্থ {bn(w)} মিটার হলে পরিসীমা কত?"
            ans = 2 * (l + w)
            answer = f"পরিসীমা = ২ × (দৈর্ঘ্য + প্রস্থ)\n= ২ × ({n(l)} + {n(w)}) = {n(ans)} মিটার।\n\nউত্তর: {n(ans)} মিটার।"
    elif kind == "triangle":
        b = rng.randrange(2, 20) * 2
        h = rng.randrange(3, 30)
        ans = b * h // 2
        prompt = f"একটি ত্রিভুজের ভূমি {bn(b)} সেমি এবং উচ্চতা {bn(h)} সেমি। এর ক্ষেত্রফল কত?"
        answer = f"ত্রিভুজের ক্ষেত্রফল = ½ × ভূমি × উচ্চতা\n= ½ × {n(b)} × {n(h)} = {n(ans)} বর্গসেমি।\n\nউত্তর: {n(ans)} বর্গসেমি।"
    elif kind == "circle_area":
        r = pick(rng, [7, 14, 21, 28, 35, 42])
        ans = 22 * (r // 7) * r
        prompt = f"একটি বৃত্তের ব্যাসার্ধ {bn(r)} সেমি। π = ২২/৭ ধরে এর ক্ষেত্রফল নির্ণয় করো।"
        answer = (
            f"বৃত্তের ক্ষেত্রফল = πr² = (২২/৭) × {n(r)}²\n"
            f"= (২২/৭) × {n(r * r)} = {n(ans)} বর্গসেমি।\n\nউত্তর: {n(ans)} বর্গসেমি।"
        )
    else:
        r = pick(rng, [7, 14, 21, 28, 35, 42])
        ans = 2 * 22 * (r // 7)
        prompt = f"একটি বৃত্তের ব্যাসার্ধ {bn(r)} সে.মি.। π = ২২/৭ হলে পরিধি কত?"
        answer = (
            f"পরিধি = ২πr = ২ × (২২/৭) × {n(r)}\n"
            f"= {n(ans)} সে.মি.\n\nউত্তর: {n(ans)} সে.মি.।"
        )
    return prompt, answer


def math_ratio_share(rng):
    a, b = pick_many(rng, [1, 2, 3, 4, 5, 6, 7], 2)
    k = rng.randrange(10, 200)
    total = (a + b) * k
    name1, name2 = pick_many(rng, MALES, 2)
    prompt = pick(rng, [
        "{t} টাকা {n1} ও {n2}-এর মধ্যে {a}:{b} অনুপাতে ভাগ করলে প্রত্যেকে কত পাবে?",
        "{n1} ও {n2} {a}:{b} অনুপাতে {t} টাকা ভাগ করল। {n1} কত টাকা পাবে?",
        "একটি টাকার অঙ্ক {a}:{b} অনুপাতে দুই জনের মধ্যে ভাগ করতে হবে। মোট {t} টাকা হলে প্রথমজনের অংশ কত?",
    ]).format(t=bn(total), n1=name1, n2=name2, a=bn(a), b=bn(b))
    s1 = a * k
    s2 = b * k
    answer = (
        f"অনুপাতের রাশিগুলোর যোগফল = {n(a)} + {n(b)} = {n(a + b)}\n"
        f"প্রথমজনের অংশ = ({n(a)} ÷ {n(a + b)}) × {n(total)} = {n(s1)} টাকা\n"
        f"দ্বিতীয়জনের অংশ = ({n(b)} ÷ {n(a + b)}) × {n(total)} = {n(s2)} টাকা\n\n"
        f"উত্তর: প্রথমজন {n(s1)} টাকা, দ্বিতীয়জন {n(s2)} টাকা।"
    )
    return prompt, answer


def math_unitary(rng):
    count = rng.randrange(2, 13)
    per = rng.randrange(5, 60) * 5
    cost = count * per
    want = rng.randrange(2, 25)
    total = per * want
    item = pick(rng, ITEMS)
    prompt = pick(rng, [
        "{c}টি {item}-এর দাম {cost} টাকা হলে {w}টি {item}-এর দাম কত?",
        "একই দরে {c}টি {item} {cost} টাকায় পাওয়া যায়। {w}টি কিনতে কত টাকা লাগবে?",
        "{cost} টাকায় {c}টি {item} পাওয়া যায়। তাহলে {w}টির দাম কত?",
    ]).format(c=bn(count), item=item, cost=bn(cost), w=bn(want))
    answer = (
        f"ধাপ ১: একটি {item}-এর দাম = {n(cost)} ÷ {n(count)} = {n(per)} টাকা\n"
        f"ধাপ ২: {n(want)}টির দাম = {n(per)} × {n(want)} = {n(total)} টাকা\n\n"
        f"উত্তর: {n(total)} টাকা।"
    )
    return prompt, answer


def math_linear(rng):
    a = rng.randrange(2, 10)
    x = rng.randrange(1, 26)
    b = rng.randrange(1, 51)
    c = a * x + b
    prompt = pick(rng, [
        "সমীকরণটি সমাধান করো: {a}x + {b} = {c}",
        "{a}x + {b} = {c} হলে x-এর মান কত?",
        "x বের করো: {a}x + {b} = {c}",
    ]).format(a=bn(a), b=bn(b), c=bn(c))
    answer = (
        f"ধাপ ১: {n(a)}x = {n(c)} − {n(b)}\n"
        f"ধাপ ২: {n(a)}x = {n(c - b)}\n"
        f"ধাপ ৩: x = {n(c - b)} ÷ {n(a)} = {n(x)}\n\n"
        f"উত্তর: x = {n(x)}"
    )
    return prompt, answer


def math_fraction(rng):
    dens = [2, 3, 4, 5, 6, 8, 10, 12]
    b, d = pick_many(rng, dens, 2)
    a = rng.randrange(1, b)
    c = rng.randrange(1, d)
    op = pick(rng, ["+", "-", "×"])
    f1, f2 = Fraction(a, b), Fraction(c, d)
    if op == "+":
        res = f1 + f2
    elif op == "-":
        res = f1 - f2
    else:
        res = f1 * f2
    prompt = pick(rng, [
        "হিসাব করো: {a}/{b} {op} {c}/{d}",
        "ভগ্নাংশের হিসাব: {a}/{b} {op} {c}/{d} = কত?",
        "{a}/{b} এবং {c}/{d} — {op} চিহ্ন ব্যবহার করে হিসাব করলে ফল কত?",
    ]).format(a=bn(a), b=bn(b), c=bn(c), d=bn(d), op=op)
    if op == "×":
        ans_line = f"লব × লব এবং হর × হর: ({n(a)} × {n(c)}) / ({n(b)} × {n(d)}) = {n(a*c)}/{n(b*d)}"
    elif op == "+":
        ans_line = f"হর মিলিয়ে: ({n(a)} × {n(d)} + {n(c)} × {n(b)}) / ({n(b)} × {n(d)}) = {n(a*d + c*b)}/{n(b*d)}"
    else:
        ans_line = f"হর মিলিয়ে: ({n(a)} × {n(d)} − {n(c)} × {n(b)}) / ({n(b)} × {n(d)}) = {n(a*d - c*b)}/{n(b*d)}"
    answer = (
        f"{ans_line}\n"
        f"সরল করলে: {n(res)}\n\n"
        f"উত্তর: {n(res)}"
    )
    return prompt, answer


def math_lcm_hcf(rng):
    a = rng.randrange(12, 73)
    b = rng.randrange(12, 73)
    while a == b:
        b = rng.randrange(12, 73)
    g = gcd(a, b)
    l = a * b // g
    ask_lcm = rng.random() < 0.5
    if ask_lcm:
        prompt = pick(rng, [
            "{a} ও {b}-এর ল.সা.গু কত?",
            "ল.সা.গু নির্ণয় করো: {a}, {b}",
            "{a} এবং {b}-এর লঘিষ্ঠ সাধারণ গুণিতক কত?",
        ]).format(a=bn(a), b=bn(b))
    else:
        prompt = pick(rng, [
            "{a} ও {b}-এর গ.সা.গু কত?",
            "গ.সা.গু নির্ণয় করো: {a}, {b}",
            "{a} এবং {b}-এর গরিষ্ঠ সাধারণ গুণনীয়ক কত?",
        ]).format(a=bn(a), b=bn(b))
    if ask_lcm:
        answer = f"ল.সা.গু = (a × b) ÷ গ.সা.গু\n= ({n(a)} × {n(b)}) ÷ {n(g)} = {n(l)}\n\nউত্তর: ল.সা.গু = {n(l)}"
    else:
        answer = (
            f"{n(a)} ও {n(b)}-কে ভাগ করে যে বৃহত্তম সংখ্যা পাওয়া যায় সেটিই গ.সা.গু।\n"
            f"এখানে গ.সা.গু = {n(g)}\n\nউত্তর: গ.সা.গু = {n(g)}"
        )
    return prompt, answer


def math_percent_change(rng):
    base = rng.randrange(2, 100) * 20
    p = pick(rng, [5, 10, 15, 20, 25, 30, 40, 50])
    inc = base * p // 100
    new = base + inc
    if rng.random() < 0.5:
        prompt = f"একটি সংখ্যা {bn(base)}। সংখ্যাটি {bn(p)}% বাড়লে নতুন সংখ্যাটি কত হবে?"
        answer = (
            f"ধাপ ১: বৃদ্ধি = {n(base)} × {n(p)}% = {n(inc)}\n"
            f"ধাপ ২: নতুন সংখ্যা = {n(base)} + {n(inc)} = {n(new)}\n\nউত্তর: {n(new)}"
        )
    else:
        prompt = f"একটি জিনিসের দাম {bn(base)} টাকা থেকে বেড়ে {bn(new)} টাকা হলো। শতকরা বৃদ্ধি কত?"
        answer = (
            f"ধাপ ১: বৃদ্ধি = {n(new)} − {n(base)} = {n(inc)} টাকা\n"
            f"ধাপ ২: শতকরা বৃদ্ধি = ({n(inc)} ÷ {n(base)}) × ১০০ = {n(p)}%\n\nউত্তর: {n(p)}%"
        )
    return prompt, answer


def math_division(rng):
    total = rng.randrange(50, 2000)
    people = rng.randrange(3, 26)
    q, r = divmod(total, people)
    prompt = pick(rng, [
        "{t} টাকা {p} জনের মধ্যে সমানভাবে ভাগ করলে প্রত্যেকে কত পাবে এবং কত টাকা অবশিষ্ট থাকবে?",
        "{t}টি আপেল {p} জন শিশুর মধ্যে সমানভাবে ভাগ করলে প্রত্যেকে কতটি পাবে, কতটি বাকি থাকবে?",
        "{t}-কে {p} দিয়ে ভাগ করলে ভাগফল ও ভাগশেষ কত?",
    ]).format(t=bn(total), p=bn(people))
    answer = (
        f"{n(total)} ÷ {n(people)} = {n(q)}, ভাগশেষ {n(r)}\n"
        f"কারণ {n(people)} × {n(q)} = {n(people * q)}, আর {n(total)} − {n(people * q)} = {n(r)}\n\n"
        f"উত্তর: প্রত্যেকে {n(q)}, বাকি থাকে {n(r)}।"
    ) if "আপেল" in prompt or "টাকা" in prompt else (
        f"{n(total)} ÷ {n(people)} = {n(q)}, ভাগশেষ {n(r)}\n\nউত্তর: ভাগফল {n(q)}, ভাগশেষ {n(r)}।"
    )
    return prompt, answer


def math_discount_vat(rng):
    price = rng.randrange(1, 50) * 2000
    d = pick(rng, [5, 10, 15, 20, 25, 30])
    v = pick(rng, [5, 10, 15, 20])
    after = Fraction(price * (100 - d), 100)
    final = after * Fraction(100 + v, 100)
    prompt = f"একটি ল্যাপটপের দাম {bn(price)} টাকা। {bn(d)}% ছাড়ের পর মোট দামের ওপর {bn(v)}% ভ্যাট যোগ করা হলো। ক্রেতাকে মোট কত টাকা দিতে হবে?"
    answer = (
        f"ধাপ ১: ছাড়ের পর দাম = {n(price)} × (১০০ − {n(d)}) ÷ ১০০ = {n(after)} টাকা\n"
        f"ধাপ ২: ভ্যাট = {n(after)} × {n(v)} ÷ ১০০ = {n(after * Fraction(v, 100))} টাকা\n"
        f"ধাপ ৩: মোট = {n(after)} + {n(after * Fraction(v, 100))} = {n(final)} টাকা\n\n"
        f"উত্তর: {n(final)} টাকা।"
    )
    return prompt, answer


def math_sqrt_square(rng):
    mode = pick(rng, ["square", "cube", "sqrt", "squareroot"])
    if mode == "square":
        x = rng.randrange(11, 200)
        prompt = pick(rng, [f"{bn(x)}-এর বর্গ কত?", f"{bn(x)} × {bn(x)} কত?", f"{bn(x)}-এর বর্গ নির্ণয় করো।"])
        answer = f"{n(x)} × {n(x)} = {n(x * x)}\n\nউত্তর: {n(x * x)}"
    elif mode == "cube":
        x = rng.randrange(2, 26)
        prompt = f"{bn(x)}-এর ঘন কত?"
        answer = f"{n(x)} × {n(x)} × {n(x)} = {n(x ** 3)}\n\nউত্তর: {n(x ** 3)}"
    else:
        x = rng.randrange(11, 41)
        prompt = pick(rng, [f"√{bn(x * x)} কত?", f"{bn(x * x)}-এর বর্গমূল কত?", f"কোন সংখ্যার বর্গ {bn(x * x)}?"])
        answer = f"{n(x * x)} = {n(x)} × {n(x)}, তাই বর্গমূল {n(x)}।\n\nউত্তর: {n(x)}"
    return prompt, answer


MATH_GENS = [
    (math_percent, 22), (math_discount, 12), (math_profit_loss, 10), (math_average, 8),
    (math_interest, 8), (math_speed, 8), (math_geometry, 8), (math_ratio_share, 7),
    (math_unitary, 7), (math_linear, 6), (math_fraction, 5), (math_lcm_hcf, 5),
    (math_percent_change, 5), (math_division, 4), (math_discount_vat, 4), (math_sqrt_square, 5),
]


def weighted(rng, gens):
    total = sum(w for _, w in gens)
    r = rng.randrange(total)
    for fn, w in gens:
        if r < w:
            return fn
        r -= w
    return gens[-1][0]


def gen_math(rng):
    fn = weighted(rng, MATH_GENS)
    return fn(rng)


# ---------------------------------------------------------------- physics

def physics_force(rng):
    m = rng.randrange(2, 60)
    a = rng.randrange(1, 21)
    f = m * a
    prompt = pick(rng, [
        "{m} কেজি ভরের একটি বস্তুতে {a} m/s² ত্বরণ সৃষ্টি করতে কত নিউটন বল লাগবে?",
        "ভর {m} kg এবং ত্বরণ {a} m/s² হলে বলের মান কত?",
        "F = ma সূত্র ব্যবহার করে হিসাব করো: m = {m} kg, a = {a} m/s²।",
    ]).format(m=bn(m), a=bn(a))
    answer = (
        f"সূত্র: F = ma\n= {n(m)} × {n(a)} = {n(f)} N\n\n"
        f"উত্তর: {n(f)} নিউটন।"
    )
    return prompt, answer


def physics_work(rng):
    f = rng.randrange(5, 200)
    s = rng.randrange(2, 30)
    w = f * s
    prompt = f"একটি বস্তুর ওপর {bn(f)} নিউটন বল প্রয়োগ করে বলের দিকে {bn(s)} মিটার সরানো হলো। কৃতকাজ কত?"
    answer = f"কৃতকাজ W = F × s\n= {n(f)} × {n(s)} = {n(w)} J\n\nউত্তর: {n(w)} জুল।"
    return prompt, answer


def physics_power(rng):
    w = rng.randrange(10, 400) * 5
    t = rng.randrange(2, 21)
    p = Fraction(w, t)
    prompt = pick(rng, [
        "{t} সেকেন্ডে {w} জুল কাজ করা হলে ক্ষমতা কত?",
        "কৃতকাজ {w} J এবং সময় {t} s হলে ক্ষমতা নির্ণয় করো।",
    ]).format(w=bn(w), t=bn(t))
    answer = f"ক্ষমতা P = W ÷ t\n= {n(w)} ÷ {n(t)} = {n(p)} W\n\nউত্তর: {n(p)} ওয়াট।"
    return prompt, answer


def physics_density(rng):
    v = rng.randrange(2, 50)
    d = rng.randrange(2, 30)
    m = v * d
    prompt = pick(rng, [
        "{m} গ্রাম ভরের বস্তুর আয়তন {v} cm³ হলে এর ঘনত্ব কত?",
        "ভর {m} g, আয়তন {v} cm³ — ঘনত্ব বের করো।",
    ]).format(m=bn(m), v=bn(v))
    answer = f"ঘনত্ব = ভর ÷ আয়তন\n= {n(m)} ÷ {n(v)} = {n(d)} g/cm³\n\nউত্তর: {n(d)} g/cm³।"
    return prompt, answer


def physics_ohm(rng):
    mode = pick(rng, ["V", "I", "R"])
    if mode == "V":
        i = rng.randrange(1, 20)
        r = rng.randrange(2, 100)
        ans = i * r
        unit = "ভোল্ট"
        prompt = f"{bn(r)} ওহম রোধের একটি পরিবাহীর মধ্য দিয়ে {bn(i)} অ্যাম্পিয়ার কারেন্ট গেলে বিভব পার্থক্য কত?"
        answer = f"ওহমের সূত্র: V = IR\n= {n(i)} × {n(r)} = {n(ans)} V\n\nউত্তর: {n(ans)} ভোল্ট।"
    elif mode == "I":
        r = rng.randrange(3, 60)
        i = rng.randrange(2, 20)
        v = r * i
        ans = i
        prompt = f"{bn(v)} ভোল্টের উৎসের সাথে {bn(r)} ওহম রোধ যুক্ত করলে কত কারেন্ট প্রবাহিত হবে?"
        answer = f"ওহমের সূত্র: I = V ÷ R\n= {n(v)} ÷ {n(r)} = {n(ans)} A\n\nউত্তর: {n(ans)} অ্যাম্পিয়ার।"
    else:
        i = rng.randrange(2, 20)
        r = rng.randrange(2, 60)
        v = i * r
        ans = r
        prompt = f"কোনো রোধের দুই প্রান্তের বিভব পার্থক্য {bn(v)} ভোল্ট এবং তাতে কারেন্ট {bn(i)} অ্যাম্পিয়ার। রোধ কত?"
        answer = f"ওহমের সূত্র: R = V ÷ I\n= {n(v)} ÷ {n(i)} = {n(ans)} Ω\n\nউত্তর: {n(ans)} ওহম।"
    return prompt, answer


def physics_energy(rng):
    kind = pick(rng, ["ke", "pe"])
    if kind == "ke":
        m = rng.randrange(1, 30)
        v = rng.randrange(2, 26)
        e = Fraction(m * v * v, 2)
        prompt = pick(rng, [
            "{m} কেজি ভরের বস্তু {v} m/s বেগে চললে তার গতিশক্তি কত?",
            "ভর {m} kg, বেগ {v} m/s হলে গতিশক্তি বের করো।",
        ]).format(m=bn(m), v=bn(v))
        answer = f"গতিশক্তি KE = ½mv²\n= ½ × {n(m)} × {n(v)}² = {n(e)} J\n\nউত্তর: {n(e)} জুল।"
    else:
        m = rng.randrange(1, 30)
        h = rng.randrange(2, 30)
        g = 10
        e = m * g * h
        prompt = f"{bn(m)} কেজি ভরের বস্তু {bn(h)} মিটার উচ্চতায় থাকলে এর স্থিতিশক্তি কত? (g = ১০ m/s²)"
        answer = f"স্থিতিশক্তি PE = mgh\n= {n(m)} × ১০ × {n(h)} = {n(e)} J\n\nউত্তর: {n(e)} জুল।"
    return prompt, answer


def physics_pressure(rng):
    f = rng.randrange(5, 200) * 2
    a = rng.choice([x for x in range(2, 21) if f % x == 0])
    p = f // a
    prompt = f"{bn(a)} m² ক্ষেত্রফলের ওপর {bn(f)} নিউটন বল লম্বভাবে 작용하면 চাপ কত?"
    answer = f"চাপ P = F ÷ A\n= {n(f)} ÷ {n(a)} = {n(p)} Pa\n\nউত্তর: {n(p)} প্যাসকেল।"
    return prompt, answer


def physics_heat(rng):
    m = rng.randrange(1, 11)
    dt = rng.randrange(2, 41)
    c = rng.choice([4200, 900, 1000, 500])
    q = m * c * dt
    prompt = f"{bn(m)} কেজি পদার্থের তাপমাত্রা {bn(dt)}°C বাড়াতে কত তাপ লাগবে? ওই পদার্থের আপেক্ষিক তাপ {bn(c)} J/(kg·°C)।"
    answer = (
        f"Q = mcΔT\n= {n(m)} × {n(c)} × {n(dt)} = {n(q)} J\n\n"
        f"উত্তর: {n(q)} জুল।"
    )
    return prompt, answer


def physics_temperature(rng):
    mode = pick(rng, ["c2f", "f2c", "c2k", "k2c"])
    if mode == "c2f":
        c = rng.randrange(-20, 60)
        f = Fraction(c * 9, 5) + 32
        prompt = f"{bn(c)}°C তাপমাত্রাকে ফারেনহাইটে প্রকাশ করো।"
        answer = f"F = (৯/৫) × C + ৩২\n= (৯/৫) × {n(c)} + ৩২ = {n(f)}°F\n\nউত্তর: {n(f)}°F"
    elif mode == "f2c":
        c_hidden = rng.randrange(-10, 60)
        f = Fraction(c_hidden * 9, 5) + 32
        prompt = f"{n(f)}°F তাপমাত্রাকে সেলসিয়াসে প্রকাশ করো।"
        answer = f"C = (৫/৯) × (F − ৩২)\n= (৫/৯) × {n(f - 32)} = {n(c_hidden)}°C\n\nউত্তর: {n(c_hidden)}°C"
    elif mode == "c2k":
        c = rng.randrange(-20, 80)
        k = c + 273
        prompt = f"{bn(c)}°C তাপমাত্রাকে কেলভিনে প্রকাশ করো।"
        answer = f"K = C + ২৭৩\n= {n(c)} + ২৭৩ = {n(k)} K\n\nউত্তর: {n(k)} K"
    else:
        c = rng.randrange(-20, 80)
        k = c + 273
        prompt = f"{bn(k)} K তাপমাত্রাকে সেলসিয়াসে প্রকাশ করো।"
        answer = f"C = K − ২৭৩\n= {n(k)} − ২৭৩ = {n(c)}°C\n\nউত্তর: {n(c)}°C"
    return prompt, answer


PHYSICS_GENS = [
    (physics_force, 16), (physics_work, 12), (physics_power, 10), (physics_density, 8),
    (physics_ohm, 14), (physics_energy, 14), (physics_pressure, 8), (physics_heat, 10),
    (physics_temperature, 8),
]


def gen_physics(rng):
    return weighted(rng, PHYSICS_GENS)(rng)


# ---------------------------------------------------------------- chemistry

ATOMIC = {"H": 1, "C": 12, "N": 14, "O": 16, "Na": 23, "Mg": 24, "Al": 27, "P": 31, "S": 32,
          "Cl": 35.5, "K": 39, "Ca": 40, "Fe": 56, "Cu": 63.5, "Zn": 65, "Ag": 108, "Ba": 137}

COMPOUNDS = [
    ("পানি", "H2O", {"H": 2, "O": 1}),
    ("কার্বন ডাই-অক্সাইড", "CO2", {"C": 1, "O": 2}),
    ("সোডিয়াম ক্লোরাইড", "NaCl", {"Na": 1, "Cl": 1}),
    ("সালফিউরিক অ্যাসিড", "H2SO4", {"H": 2, "S": 1, "O": 4}),
    ("হাইড্রোক্লোরিক অ্যাসিড", "HCl", {"H": 1, "Cl": 1}),
    ("গ্লুকোজ", "C6H12O6", {"C": 6, "H": 12, "O": 6}),
    ("অ্যামোনিয়া", "NH3", {"N": 1, "H": 3}),
    ("মিথেন", "CH4", {"C": 1, "H": 4}),
    ("ক্যালসিয়াম কার্বনেট", "CaCO3", {"Ca": 1, "C": 1, "O": 3}),
    ("সোডিয়াম হাইড্রোক্সাইড", "NaOH", {"Na": 1, "O": 1, "H": 1}),
    ("পটাশিয়াম হাইড্রোক্সাইড", "KOH", {"K": 1, "O": 1, "H": 1}),
    ("নাইট্রিক অ্যাসিড", "HNO3", {"H": 1, "N": 1, "O": 3}),
    ("ফসফরিক অ্যাসিড", "H3PO4", {"H": 3, "P": 1, "O": 4}),
    ("ইথানল", "C2H5OH", {"C": 2, "H": 6, "O": 1}),
    ("অ্যাসিটিক অ্যাসিড", "CH3COOH", {"C": 2, "H": 4, "O": 2}),
    ("ম্যাগনেসিয়াম অক্সাইড", "MgO", {"Mg": 1, "O": 1}),
    ("কপার(II) অক্সাইড", "CuO", {"Cu": 1, "O": 1}),
    ("জিঙ্ক ক্লোরাইড", "ZnCl2", {"Zn": 1, "Cl": 2}),
    ("অ্যালুমিনিয়াম অক্সাইড", "Al2O3", {"Al": 2, "O": 3}),
    ("বেরিয়াম সালফেট", "BaSO4", {"Ba": 1, "S": 1, "O": 4}),
    ("সোডিয়াম কার্বনেট", "Na2CO3", {"Na": 2, "C": 1, "O": 3}),
    ("সোডিয়াম বাইকার্বনেট", "NaHCO3", {"Na": 1, "H": 1, "C": 1, "O": 3}),
    ("পটাশিয়াম নাইট্রেট", "KNO3", {"K": 1, "N": 1, "O": 3}),
    ("ক্যালসিয়াম অক্সাইড", "CaO", {"Ca": 1, "O": 1}),
    ("কার্বন মনোক্সাইড", "CO", {"C": 1, "O": 1}),
    ("হাইড্রোজেন পারঅক্সাইড", "H2O2", {"H": 2, "O": 2}),
    ("সালফার ডাই-অক্সাইড", "SO2", {"S": 1, "O": 2}),
    ("নাইট্রোজেন ডাই-অক্সাইড", "NO2", {"N": 1, "O": 2}),
    ("আয়রন(III) অক্সাইড", "Fe2O3", {"Fe": 2, "O": 3}),
    ("সিলভার নাইট্রেট", "AgNO3", {"Ag": 1, "N": 1, "O": 3}),
]


def molar_mass(counts: dict) -> Fraction:
    return sum((Fraction(str(ATOMIC[el])) * k for el, k in counts.items()), Fraction(0))


def chem_molar_mass(rng):
    name, formula, counts = pick(rng, COMPOUNDS)
    mass = molar_mass(counts)
    parts = " + ".join(f"{el}: {k}×{n(ATOMIC[el])}" for el, k in counts.items())
    prompt = pick(rng, [
        "{name} ({formula})-এর আণবিক ভর কত?",
        "{formula} যৌগের আণবিক ভর নির্ণয় করো। ({name})",
        "পরমাণু ভর ব্যবহার করে {name}-এর ({formula}) আণবিক ভর হিসাব করো।",
    ]).format(name=name, formula=formula)
    answer = (
        f"{formula}-এ আছে: {parts}\n"
        f"যোগ করলে: {n(mass)} g/mol\n\n"
        f"উত্তর: {name}-এর আণবিক ভর ≈ {n(mass)}।"
    )
    return prompt, answer


def chem_mole(rng):
    name, formula, counts = pick(rng, COMPOUNDS)
    mass = molar_mass(counts)
    if mass.denominator != 1:
        return None
    mass = int(mass)
    k = rng.randrange(1, 11)
    given = mass * k
    if rng.random() < 0.5:
        prompt = f"{bn(given)} গ্রাম {name} ({formula})-এ কত মোল আছে? (আণবিক ভর = {bn(mass)} g/mol)"
        answer = (
            f"মোল = ভর ÷ আণবিক ভর\n= {n(given)} ÷ {n(mass)} = {n(k)} mol\n\n"
            f"উত্তর: {n(k)} মোল।"
        )
    else:
        prompt = f"{bn(k)} মোল {name} ({formula})-এর ভর কত? (আণবিক ভর = {bn(mass)} g/mol)"
        answer = (
            f"ভর = মোল × আণবিক ভর\n= {n(k)} × {n(mass)} = {n(given)} g\n\n"
            f"উত্তর: {n(given)} গ্রাম।"
        )
    return prompt, answer


def chem_concentration(rng):
    solute = rng.randrange(2, 60)
    total = solute * rng.randrange(5, 21)
    pct = Fraction(solute * 100, total)
    prompt = f"{bn(total)} গ্রাম দ্রবণে {bn(solute)} গ্রাম লবণ আছে। দ্রবণে লবণের ভর শতকরা হার কত?"
    answer = (
        f"ভর শতকরা = (দ্রবের ভর ÷ দ্রবণের ভর) × ১০০\n"
        f"= ({n(solute)} ÷ {n(total)}) × ১০০ = {n(pct)}%\n\n"
        f"উত্তর: {n(pct)}%।"
    )
    return prompt, answer


def chem_mass_percent(rng):
    name, formula, counts = pick(rng, COMPOUNDS[:18])
    total = molar_mass(counts)
    el = pick(rng, list(counts.keys()))
    part = ATOMIC[el] * counts[el]
    pct = Fraction(part * 100) / total
    pct_f = round(float(pct), 2)
    prompt = f"{name} ({formula})-এ {el}-এর ভর শতকরা হার কত? (আণবিক ভর = {n(total)})"
    answer = (
        f"{formula}-এ {el}-এর মোট ভর = {n(ATOMIC[el])} × {n(counts[el])} = {n(part)}\n"
        f"শতকরা হার = ({n(part)} ÷ {n(total)}) × ১০০ ≈ {n(pct_f)}%\n\n"
        f"উত্তর: প্রায় {n(pct_f)}%।"
    )
    return prompt, answer


CHEM_GENS = [(chem_molar_mass, 30), (chem_mole, 35), (chem_concentration, 20), (chem_mass_percent, 15)]


def gen_chemistry(rng):
    for _ in range(6):
        out = weighted(rng, CHEM_GENS)(rng)
        if out:
            return out
    return chem_molar_mass(rng)


# ---------------------------------------------------------------- business / finance

def biz_commission(rng):
    sale = rng.randrange(1, 200) * 500
    rate = pick(rng, [2, 3, 4, 5, 6, 7, 8, 10, 12, 15])
    comm = sale * rate // 100
    prompt = pick(rng, [
        "একজন বিক্রয়কর্মী {s} টাকার পণ্য বিক্রি করলেন। {r}% কমিশন পেলে তিনি কত টাকা পাবেন?",
        "মোট বিক্রি {s} টাকা এবং কমিশনের হার {r}% হলে কমিশন কত?",
    ]).format(s=bn(sale), r=bn(rate))
    answer = (
        f"কমিশন = বিক্রয়মূল্য × কমিশন হার\n= {n(sale)} × {n(rate)}% = {n(comm)} টাকা\n\n"
        f"উত্তর: {n(comm)} টাকা।"
    )
    return prompt, answer


def biz_vat(rng):
    price = rng.randrange(1, 400) * 50
    rate = pick(rng, [5, 7.5, 10, 15])
    vat = Fraction(price) * Fraction(str(rate)) / 100
    total = price + vat
    prompt = pick(rng, [
        "{p} টাকার একটি পণ্যের ওপর {r}% ভ্যাট যোগ করলে মোট দাম কত হবে?",
        "পণ্যের মূল্য {p} টাকা এবং ভ্যাট {r}%। ভ্যাটের পরিমাণ ও মোট মূল্য কত?",
    ]).format(p=bn(price), r=n(rate))
    answer = (
        f"ভ্যাট = {n(price)} × {n(rate)}% = {n(vat)} টাকা\n"
        f"মোট = {n(price)} + {n(vat)} = {n(total)} টাকা\n\n"
        f"উত্তর: ভ্যাট {n(vat)} টাকা, মোট {n(total)} টাকা।"
    )
    return prompt, answer


def biz_budget(rng):
    income = rng.randrange(10, 120) * 1000
    expenses = pick_many(rng, [1500, 2500, 3200, 4200, 5000, 6500, 7000, 8000, 9500, 11000, 12500, 14000], 3)
    if sum(expenses) >= income:
        income = sum(expenses) + rng.randrange(5, 30) * 100
    saving = income - sum(expenses)
    pct = Fraction(saving * 100, income)
    prompt = (
        f"রফিকের মাসিক আয় {n(income)} টাকা। তাঁর খরচ: বাসা ভাড়া {n(expenses[0])} টাকা, "
        f"খাবার {n(expenses[1])} টাকা এবং যাতায়াত {n(expenses[2])} টাকা। তিনি মাসে কত টাকা সঞ্চয় করেন "
        f"এবং তা আয়ের শতকরা কত অংশ?"
    )
    answer = (
        f"ধাপ ১: মোট খরচ = {n(expenses[0])} + {n(expenses[1])} + {n(expenses[2])} = {n(sum(expenses))} টাকা\n"
        f"ধাপ ২: সঞ্চয় = {n(income)} − {n(sum(expenses))} = {n(saving)} টাকা\n"
        f"ধাপ ৩: শতকরা = ({n(saving)} ÷ {n(income)}) × ১০০ ≈ {n(round(float(pct), 2))}%\n\n"
        f"উত্তর: সঞ্চয় {n(saving)} টাকা, যা আয়ের প্রায় {n(round(float(pct), 2))}%।"
    )
    return prompt, answer


def biz_breakeven(rng):
    fixed = rng.randrange(1, 30) * 1000
    price = rng.randrange(12, 60) * 5
    variable = rng.randrange(3, price - 2)
    per = price - variable
    units = -(-fixed // per)
    prompt = (
        f"একটি ব্যবসায় মাসিক স্থায়ী খরচ {n(fixed)} টাকা। প্রতিটি পণ্যের বিক্রয়মূল্য {n(price)} টাকা ও "
        f"পরিবর্তনশীল খরচ {n(variable)} টাকা। ক্ষতি এড়াতে মাসে কমপক্ষে কতটি পণ্য বিক্রি করতে হবে?"
    )
    answer = (
        f"প্রতি পণ্যে অবদান = {n(price)} − {n(variable)} = {n(per)} টাকা\n"
        f"দরকারি সংখ্যা = {n(fixed)} ÷ {n(per)} ≈ {n(Fraction(fixed, per))}\n"
        f"পূর্ণসংখ্যায় উপরে উঠিয়ে {n(units)}টি।\n\n"
        f"উত্তর: কমপক্ষে {n(units)}টি পণ্য।"
    )
    return prompt, answer


def biz_compound(rng):
    p = rng.randrange(1, 100) * 1000
    r = pick(rng, [5, 6, 8, 10, 12])
    t = rng.randrange(2, 6)
    amount = Fraction(p) * (Fraction(100 + r, 100) ** t)
    interest = amount - p
    prompt = f"{bn(p)} টাকার ওপর বার্ষিক {bn(r)}% চক্রবৃদ্ধি সুদে {bn(t)} বছর পর সুদ-আসল কত হবে?"
    answer = (
        f"চক্রবৃদ্ধি সূত্র: A = P(১ + r/১০০)^t\n"
        f"= {n(p)} × (১ + {n(r)}/১০০)^{n(t)} ≈ {n(round(float(amount), 2))} টাকা\n"
        f"সুদ = {n(round(float(amount), 2))} − {n(p)} ≈ {n(round(float(interest), 2))} টাকা\n\n"
        f"উত্তর: সুদ-আসল প্রায় {n(round(float(amount), 2))} টাকা।"
    )
    return prompt, answer


def biz_partner(rng):
    a, b = pick_many(rng, [1, 2, 3, 4, 5], 2)
    profit = (a + b) * rng.randrange(100, 1000) * 10
    name1, name2 = pick_many(rng, MALES, 2)
    total_units = a + b
    s1 = profit * a // total_units
    s2 = profit * b // total_units
    prompt = (
        f"{name1} ও {name2} যথাক্রমে {bn(a)} টাকা ও {bn(b)} টাকা মূলধন দিয়ে ব্যবসা শুরু করলেন। "
        f"বছর শেষে লাভ হলো {bn(profit)} টাকা। অনুপাত অনুযায়ী লাভ কে কত পাবে?"
    )
    answer = (
        f"মূলধনের অনুপাত = {n(a)} : {n(b)}, যোগফল = {n(total_units)}\n"
        f"{name1} পাবেন = ({n(a)} ÷ {n(total_units)}) × {n(profit)} = {n(s1)} টাকা\n"
        f"{name2} পাবেন = ({n(b)} ÷ {n(total_units)}) × {n(profit)} = {n(s2)} টাকা\n\n"
        f"উত্তর: {name1} {n(s1)} টাকা এবং {name2} {n(s2)} টাকা।"
    )
    return prompt, answer


def biz_loan(rng):
    loan = rng.randrange(1, 100) * 1000
    months = pick(rng, [6, 10, 12, 15, 18, 20, 24, 30, 36])
    rate = pick(rng, [0, 6, 8, 10, 12])
    interest = Fraction(loan) * Fraction(rate, 100) * Fraction(months, 12)
    total = loan + interest
    monthly = total / months
    prompt = pick(rng, [
        "করিম {l} টাকা ঋণ নিলেন। বার্ষিক সরল সুদের হার {r}% এবং মেয়াদ {m} মাস। প্রতি মাসে কত টাকা পরিশোধ করতে হবে?",
        "{l} টাকা {m} মাসে সমান কিস্তিতে শোধ করতে হবে। বার্ষিক সরল সুদ {r}% হলে মাসিক কিস্তি কত?",
    ]).format(l=bn(loan), r=bn(rate), m=bn(months))
    answer = (
        f"ধাপ ১: সুদ = {n(loan)} × {n(rate)}% × ({n(months)}/১২) = {n(round(float(interest), 2))} টাকা\n"
        f"ধাপ ২: মোট = {n(loan)} + {n(round(float(interest), 2))} = {n(round(float(total), 2))} টাকা\n"
        f"ধাপ ৩: মাসিক কিস্তি = {n(round(float(total), 2))} ÷ {n(months)} ≈ {n(round(float(monthly), 2))} টাকা\n\n"
        f"উত্তর: প্রতি মাসে প্রায় {n(round(float(monthly), 2))} টাকা।"
    )
    return prompt, answer


def biz_unit_price(rng):
    a = rng.randrange(2, 10)
    b = rng.randrange(2, 10)
    while a == b:
        b = rng.randrange(2, 10)
    unit = rng.randrange(10, 80)
    pa = unit * a
    pb = (unit + pick(rng, [-3, -2, -1, 1, 2, 3])) * b
    cheaper = "প্রথম" if Fraction(pa, a) < Fraction(pb, b) else "দ্বিতীয়"
    prompt = (
        f"দোকান ক-তে {bn(a)}টি কলমের দাম {bn(pa)} টাকা। দোকান খ-তে {bn(b)}টি কলমের দাম {bn(pb)} টাকা। "
        f"কোন দোকানে কলমের দাম কম?"
    )
    answer = (
        f"দোকান ক: প্রতি কলম {n(Fraction(pa, a))} টাকা\n"
        f"দোকান খ: প্রতি কলম {n(Fraction(pb, b))} টাকা\n"
        f"তুলনা করলে {cheaper} দোকানের দাম কম।\n\n"
        f"উত্তর: {cheaper} দোকান।"
    )
    return prompt, answer


def biz_markup(rng):
    cost = rng.randrange(1, 200) * 50
    pct = pick(rng, [10, 15, 20, 25, 30, 40, 50])
    sell = cost + cost * pct // 100
    prompt = f"একজন দোকানদার {bn(cost)} টাকায় জিনিস কিনে {bn(pct)}% মুনাফা রাখতে চান। বিক্রয়মূল্য কত হবে?"
    answer = (
        f"মুনাফা = {n(cost)} × {n(pct)}% = {n(cost * pct // 100)} টাকা\n"
        f"বিক্রয়মূল্য = {n(cost)} + {n(cost * pct // 100)} = {n(sell)} টাকা\n\n"
        f"উত্তর: {n(sell)} টাকা।"
    )
    return prompt, answer


def biz_salary(rng):
    salary = rng.randrange(8, 120) * 1000
    pct = pick(rng, [5, 7, 10, 12, 15, 20, 25])
    inc = salary * pct // 100
    new = salary + inc
    prompt = pick(rng, [
        "সালমার বেতন {s} টাকা। কোম্পানি {p}% বেতন বাড়ালে নতুন বেতন কত হবে?",
        "{s} টাকা বেতনের {p}% বৃদ্ধি পেলে বেতন কত হবে?",
    ]).format(s=bn(salary), p=bn(pct))
    answer = (
        f"বৃদ্ধি = {n(salary)} × {n(pct)}% = {n(inc)} টাকা\n"
        f"নতুন বেতন = {n(salary)} + {n(inc)} = {n(new)} টাকা\n\n"
        f"উত্তর: {n(new)} টাকা।"
    )
    return prompt, answer


def biz_exchange(rng):
    usd = rng.randrange(10, 500)
    rate = rng.randrange(115, 130)
    taka = usd * rate
    prompt = f"এক ডলার = {bn(rate)} টাকা ধরে {bn(usd)} ডলার সমান কত টাকা?"
    answer = (
        f"মোট = ডলার × বিনিময় হার\n= {n(usd)} × {n(rate)} = {n(taka)} টাকা\n\n"
        f"উত্তর: {n(taka)} টাকা। (হার প্রতিদিন বদলায়, এখানে প্রশ্নে দেওয়া হার ধরা হয়েছে।)"
    )
    return prompt, answer


def biz_expense_split(rng):
    bill = rng.randrange(3, 60) * 100
    people = rng.randrange(3, 10)
    tip_pct = pick(rng, [5, 10])
    tip = bill * tip_pct // 100
    total = bill + tip
    per = Fraction(total, people)
    prompt = f"{bn(people)} জন বন্ধু মিলে {bn(bill)} টাকার খাবার খেল। {bn(tip_pct)}% টিপস দিলে প্রত্যেকে সমানভাবে কত টাকা দেবে?"
    answer = (
        f"টিপস = {n(bill)} × {n(tip_pct)}% = {n(tip)} টাকা\n"
        f"মোট = {n(bill)} + {n(tip)} = {n(total)} টাকা\n"
        f"প্রত্যেকে = {n(total)} ÷ {n(people)} = {n(per)} টাকা\n\n"
        f"উত্তর: প্রত্যেকে {n(per)} টাকা দেবে।"
    )
    return prompt, answer


BIZ_GENS = [
    (biz_commission, 12), (biz_vat, 12), (biz_budget, 14), (biz_breakeven, 8),
    (biz_compound, 8), (biz_partner, 8), (biz_loan, 10), (biz_unit_price, 8),
    (biz_markup, 8), (biz_salary, 8), (biz_exchange, 6), (biz_expense_split, 8),
]


def gen_business(rng):
    return weighted(rng, BIZ_GENS)(rng)


# ---------------------------------------------------------------- everyday problem solving

def daily_shopping(rng):
    items = pick_many(rng, ITEMS, 3)
    lines = []
    total = 0
    for it in items:
        qty = rng.randrange(2, 8)
        price = rng.randrange(8, 60) * 5
        total += qty * price
        lines.append((it, qty, price))
    paid = (total // 100 + rng.randrange(1, 5)) * 100
    change = paid - total
    desc = ", ".join(f"{n(q)}টি {it} (প্রতিটি {n(p)} টাকা)" for it, q, p in lines)
    prompt = pick(rng, [
        "রহিম দোকান থেকে {desc} কিনলেন। সব মিলিয়ে কত টাকা লাগল? তিনি {paid} টাকা দিলে কত টাকা ফেরত পাবেন?",
        "বাজারির হিসাব: {desc}। মোট বিল কত? {paid} টাকা দিলে ভাংতি কত?",
    ]).format(desc=desc, paid=f"{n(paid)}")
    steps = "\n".join(f"{it}: {n(q)} × {n(p)} = {n(q * p)} টাকা" for it, q, p in lines)
    answer = (
        f"{steps}\n"
        f"মোট = {n(total)} টাকা\n"
        f"ফেরত = {n(paid)} − {n(total)} = {n(change)} টাকা\n\n"
        f"উত্তর: মোট {n(total)} টাকা, ফেরত {n(change)} টাকা।"
    )
    return prompt, answer


def daily_travel_time(rng):
    hours = rng.randrange(1, 6)
    speed = rng.randrange(10, 81, 5)
    dist = speed * hours
    leave_h = rng.randrange(5, 20)
    leave_m = pick(rng, [0, 10, 15, 20, 30, 40, 45, 50])
    arrive_min_total = leave_h * 60 + leave_m + hours * 60
    ah, am = divmod(arrive_min_total % (24 * 60), 60)
    prompt = f"সকাল {n(leave_h)}:{bn(f'{leave_m:02d}')}টায় একটি বাস রওনা হলো। {n(dist)} কিমি পথ ঘণ্টায় {n(speed)} কিমি বেগে গেলে কখন গন্তব্যে পৌঁছাবে?"
    answer = (
        f"সময় = দূরত্ব ÷ গতি = {n(dist)} ÷ {n(speed)} = {n(hours)} ঘণ্টা\n"
        f"রওনার সময় {n(leave_h)}:{bn(f'{leave_m:02d}')}, তার সাথে {n(hours)} ঘণ্টা যোগ করলে {n(ah)}:{bn(f'{am:02d}')}।\n\n"
        f"উত্তর: {n(ah)}:{bn(f'{am:02d}')}-এ পৌঁছাবে।"
    )
    return prompt, answer


def daily_fuel(rng):
    dist = rng.randrange(5, 50) * 10
    mileage = pick(rng, [10, 12, 15, 16, 20, 25])
    price = rng.randrange(100, 140)
    # make litres whole
    dist = mileage * rng.randrange(3, 15)
    litres = dist // mileage
    cost = litres * price
    prompt = f"একটি মোটরসাইকেল প্রতি লিটারে {bn(mileage)} কিমি চলে। {bn(dist)} কিমি যেতে কত লিটার তেল লাগবে এবং জ্বালানি {bn(price)} টাকা/লিটার হলে খরচ কত?"
    answer = (
        f"তেল = {n(dist)} ÷ {n(mileage)} = {n(litres)} লিটার\n"
        f"খরচ = {n(litres)} × {n(price)} = {n(cost)} টাকা\n\n"
        f"উত্তর: {n(litres)} লিটার, খরচ {n(cost)} টাকা।"
    )
    return prompt, answer


def daily_recipe(rng):
    base = rng.randrange(2, 7)
    target = rng.randrange(base + 1, 16)
    items = pick_many(rng, [("চাল", 200), ("ডাল", 100), ("তেল", 30), ("পেঁয়াজ", 50), ("চিনি", 120), ("দুধ", 250)], 3)
    lines = []
    total_note = []
    for name, grams in items:
        amount = grams * target // base
        lines.append(f"{name}: {n(grams)} × {n(target)} ÷ {n(base)} = {n(amount)} গ্রাম")
    prompt = (
        f"একটি রেসিপি {n(base)} জনের জন্য: "
        + ", ".join(f"{name} {n(g)} গ্রাম" for name, g in items)
        + f"। একই রেসিপি {n(target)} জনের জন্য করতে প্রতিটি উপাদান কত লাগবে?"
    )
    answer = "\n".join(lines) + f"\n\nউত্তর: উপরের পরিমাণ অনুযায়ী নিতে হবে (প্রতিটি উপাদান {n(target)} ÷ {n(base)} গুণ)।"
    return prompt, answer


def daily_tank(rng):
    capacity = rng.randrange(5, 100) * 10
    bucket = pick(rng, [5, 8, 10, 12, 15, 20])
    while capacity % bucket != 0:
        bucket = pick(rng, [5, 8, 10, 12, 15, 20])
    count = capacity // bucket
    prompt = f"একটি পানির ট্যাংকের ধারণক্ষমতা {bn(capacity)} লিটার। {bn(bucket)} লিটারের বালতি দিয়ে ভরতে কতবার লাগবে?"
    answer = (
        f"বার সংখ্যা = মোট ধারণক্ষমতা ÷ বালতির ধারণক্ষমতা\n= {n(capacity)} ÷ {n(bucket)} = {n(count)}\n\n"
        f"উত্তর: {n(count)} বার।"
    )
    return prompt, answer


def daily_reading(rng):
    pages = rng.randrange(10, 40)
    book = pages * rng.randrange(4, 20)
    days = -(-book // pages)
    prompt = f"একটি বইয়ে {bn(book)} পৃষ্ঠা আছে। রিমি প্রতিদিন {bn(pages)} পৃষ্ঠা পড়লে পুরো বই শেষ করতে কত দিন লাগবে?"
    answer = (
        f"দিন = মোট পৃষ্ঠা ÷ দৈনিক পৃষ্ঠা\n= {n(book)} ÷ {n(pages)} = {n(Fraction(book, pages))}\n"
        f"পূর্ণ দিনে হিসাব করলে {n(days)} দিন।\n\nউত্তর: {n(days)} দিন।"
    )
    return prompt, answer


def daily_clock(rng):
    h1 = rng.randrange(6, 20)
    m1 = pick(rng, [0, 5, 10, 15, 20, 30, 40])
    dur_h = rng.randrange(1, 5)
    dur_m = pick(rng, [0, 10, 15, 20, 30, 45])
    start = h1 * 60 + m1
    end = start + dur_h * 60 + dur_m
    eh, em = divmod(end % (24 * 60), 60)
    prompt = f"একটি ক্লাস {n(h1)}:{bn(f'{m1:02d}')}-এ শুরু হয়ে {n(dur_h)} ঘণ্টা {n(dur_m)} মিনিট চলল। ক্লাস কখন শেষ হবে?"
    answer = (
        f"শুরুর সময় = {n(h1)}:{bn(f'{m1:02d}')}\n"
        f"যোগ করতে হবে {n(dur_h)} ঘণ্টা {n(dur_m)} মিনিট, অর্থাৎ {n(dur_h * 60 + dur_m)} মিনিট।\n"
        f"শেষের সময় = {n(eh)}:{bn(f'{em:02d}')}\n\n"
        f"উত্তর: {n(eh)}:{bn(f'{em:02d}')}।"
    )
    return prompt, answer


def daily_electricity(rng):
    units = rng.randrange(30, 500)
    rate = pick(rng, [6, 6.5, 7, 7.5, 8, 9, 10])
    fixed = pick(rng, [40, 50, 75, 100, 150])
    bill = Fraction(units) * Fraction(str(rate)) + fixed
    prompt = f"একটি বাসায় {bn(units)} ইউনিট বিদ্যুৎ খরচ হলো। প্রতি ইউনিট {n(rate)} টাকা এবং মিটার ভাড়া {bn(fixed)} টাকা। মোট বিল কত?"
    answer = (
        f"ইউনিটের দাম = {n(units)} × {n(rate)} = {n(Fraction(units) * Fraction(str(rate)))} টাকা\n"
        f"মোট = {n(Fraction(units) * Fraction(str(rate)))} + {n(fixed)} = {n(bill)} টাকা\n\n"
        f"উত্তর: {n(bill)} টাকা।"
    )
    return prompt, answer


def daily_data(rng):
    per_day = rng.randrange(1, 30) * 50
    total = per_day * rng.randrange(3, 60)
    days = total // per_day
    prompt = f"মাসিক ইন্টারনেট প্যাকেজে {bn(total)} MB ডেটা আছে। প্রতিদিন {bn(per_day)} MB ব্যবহার করলে প্যাকেজ কত দিন চলবে?"
    answer = (
        f"দিন = মোট ডেটা ÷ দৈনিক ব্যবহার\n= {n(total)} ÷ {n(per_day)} = {n(days)} দিন\n\n"
        f"উত্তর: {n(days)} দিন।"
    )
    return prompt, answer


def daily_saving_goal(rng):
    per_month = rng.randrange(5, 50) * 100
    months_needed = rng.randrange(3, 25)
    goal = per_month * months_needed
    prompt = f"সুমি প্রতি মাসে {bn(per_month)} টাকা সঞ্চয় করে। {bn(goal)} টাকা জমাতে কত মাস লাগবে?"
    answer = (
        f"মাস = লক্ষ্য ÷ মাসিক সঞ্চয়\n= {n(goal)} ÷ {n(per_month)} = {n(months_needed)} মাস\n\n"
        f"উত্তর: {n(months_needed)} মাস।"
    )
    return prompt, answer


def daily_floor(rng):
    # Tiles needed for a floor; both sides divisible by tile size
    tile = pick(rng, [1, 2])
    l = rng.randrange(3, 15) * tile
    w = rng.randrange(3, 15) * tile
    tiles = (l // tile) * (w // tile)
    prompt = f"{bn(l)} মিটার × {bn(w)} মিটার মেঝেতে {n(tile)} মিটার × {n(tile)} মিটার মাপের বর্গাকার টাইলস লাগাতে কতটি টাইলস লাগবে?"
    answer = (
        f"ধাপ ১: মেঝের ক্ষেত্রফল = {n(l)} × {n(w)} = {n(l * w)} বর্গমিটার\n"
        f"ধাপ ২: একটি টাইলের ক্ষেত্রফল = {n(tile)} × {n(tile)} = {n(tile * tile)} বর্গমিটার\n"
        f"ধাপ ৩: টাইলস = {n(l * w)} ÷ {n(tile * tile)} = {n(tiles)}টি\n\n"
        f"উত্তর: {n(tiles)}টি টাইলস।"
    )
    return prompt, answer


def daily_time_units(rng):
    mode = pick(rng, ["minutes", "seconds", "hours"])
    if mode == "minutes":
        h = rng.randrange(1, 10)
        m = rng.randrange(1, 59)
        ans = h * 60 + m
        prompt = f"{bn(h)} ঘণ্টা {bn(m)} মিনিট = কত মিনিট?"
        answer = f"{n(h)} × ৬০ + {n(m)} = {n(h * 60)} + {n(m)} = {n(ans)} মিনিট\n\nউত্তর: {n(ans)} মিনিট।"
    elif mode == "seconds":
        m = rng.randrange(1, 20)
        s = rng.randrange(1, 59)
        ans = m * 60 + s
        prompt = f"{bn(m)} মিনিট {bn(s)} সেকেন্ড = কত সেকেন্ড?"
        answer = f"{n(m)} × ৬০ + {n(s)} = {n(m * 60)} + {n(s)} = {n(ans)} সেকেন্ড\n\nউত্তর: {n(ans)} সেকেন্ড।"
    else:
        total = rng.randrange(2, 10) * 60 + rng.choice([0, 10, 15, 20, 30, 40, 45])
        prompt = f"{bn(total)} মিনিট = কত ঘণ্টা কত মিনিট?"
        h, m = divmod(total, 60)
        answer = f"{n(total)} ÷ ৬০ = {n(h)} ভাগশেষ {n(m)}\n\nউত্তর: {n(h)} ঘণ্টা {n(m)} মিনিট।"
    return prompt, answer


def daily_age(rng):
    name = pick(rng, FEMALES)
    birth = rng.randrange(1955, 2015)
    year = rng.randrange(2024, 2031) if False else rng.randrange(2025, 2031)
    if year - birth < 5:
        year = birth + rng.randrange(10, 50)
    age = year - birth
    prompt = f"{name}-এর জন্ম {bn(birth)} সালে। {bn(year)} সালে তার বয়স কত হবে?"
    answer = f"বয়স = {n(year)} − {n(birth)} = {n(age)} বছর\n\nউত্তর: {n(age)} বছর।"
    return prompt, answer


DAILY_GENS = [
    (daily_shopping, 14), (daily_travel_time, 10), (daily_fuel, 8), (daily_recipe, 10),
    (daily_tank, 6), (daily_reading, 8), (daily_clock, 10), (daily_electricity, 8),
    (daily_data, 6), (daily_saving_goal, 6), (daily_floor, 6), (daily_time_units, 6),
    (daily_age, 4),
]


def gen_daily(rng):
    return weighted(rng, DAILY_GENS)(rng)


# ---------------------------------------------------------------- logical reasoning

def logic_series(rng):
    kind = pick(rng, ["arith", "geom", "squares", "oddsteps", "alternating"])
    if kind == "arith":
        a = rng.randrange(1, 30)
        d = rng.randrange(2, 15)
        terms = [a + i * d for i in range(5)]
        nxt = a + 5 * d
        why = f"প্রতিটি পদে {n(d)} যোগ হচ্ছে"
    elif kind == "geom":
        a = rng.randrange(1, 10)
        r = pick(rng, [2, 3])
        terms = [a * r ** i for i in range(5)]
        nxt = a * r ** 5
        why = f"প্রতিটি পদকে {n(r)} দিয়ে গুণ করা হচ্ছে"
    elif kind == "squares":
        s = rng.randrange(1, 8)
        terms = [(s + i) ** 2 for i in range(5)]
        nxt = (s + 5) ** 2
        why = "পদগুলো ধারাবাহিক সংখ্যার বর্গ"
    elif kind == "oddsteps":
        a = rng.randrange(1, 20)
        terms = [a]
        step = rng.randrange(1, 6)
        for i in range(4):
            terms.append(terms[-1] + step + i * 2)
        nxt = terms[-1] + step + 4 * 2
        why = "যোগের পরিমাণ প্রতিবার ২ করে বাড়ছে"
    else:
        a = rng.randrange(2, 20)
        d1 = rng.randrange(3, 12)
        d2 = rng.randrange(3, 12)
        terms = [a, a + d1, a + d1 + d2, a + 2 * d1 + d2, a + 2 * d1 + 2 * d2]
        nxt = a + 3 * d1 + 2 * d2
        why = f"পদগুলো পালাক্রমে +{n(d1)} ও +{n(d2)} করে বাড়ছে"
    prompt = "ধারাটির পরের পদ কত? " + ", ".join(n(t) for t in terms) + ", ?"
    answer = (
        f"প্যাটার্ন: {why}।\n"
        f"তাই পরের পদ = {n(terms[-1])} থেকে নিয়ম অনুযায়ী = {n(nxt)}\n\n"
        f"উত্তর: {n(nxt)}"
    )
    return prompt, answer


def logic_age(rng):
    child = rng.randrange(4, 20)
    diff = rng.randrange(child + 5, child + 40)
    parent = child + diff
    total = parent + child
    father, kid = pick(rng, [("বাবা", "ছেলে"), ("বাবা", "মেয়ে"), ("মা", "ছেলে"), ("মা", "মেয়ে")])
    prompt = pick(rng, [
        "{f} ও {k}-এর বয়সের যোগফল {t} বছর। {f}-এর বয়স {k}-এর চেয়ে {d} বছর বেশি। {k}-এর বয়স কত?",
        "{f} ও {k}-এর বর্তমান বয়সের যোগফল {t}। {f} {d} বছরের বড়। দুজনের বয়স কত?",
    ]).format(f=father, k=kid, t=bn(total), d=bn(diff))
    answer = (
        f"ধরি, {kid}-এর বয়স = x বছর, তাহলে {father}-এর বয়স = x + {n(diff)}\n"
        f"তাহলে: x + (x + {n(diff)}) = {n(total)}\n"
        f"2x = {n(total - diff)}\n"
        f"x = {n(child)}\n\n"
        f"উত্তর: {kid}-এর বয়স {n(child)} বছর, {father}-এর বয়স {n(parent)} বছর।"
    )
    return prompt, answer


def logic_ordering(rng):
    names = pick_many(rng, MALES + FEMALES, 4)
    ages = pick_many(rng, list(range(15, 60)), 4)
    pairs = list(zip(names, ages))
    ask_max = rng.random() < 0.5
    desc = ", ".join(f"{nm}-এর বয়স {n(a)} বছর" for nm, a in pairs)
    target = max(pairs, key=lambda p: p[1]) if ask_max else min(pairs, key=lambda p: p[1])
    word = "বয়স্ক" if ask_max else "কম বয়সী"
    prompt = f"{desc}। এদের মধ্যে সবচেয়ে {word} কে?"
    answer = (
        f"বয়সগুলো সাজালে: {', '.join(str(n(a)) for a in sorted([p[1] for p in pairs], reverse=ask_max))}\n"
        f"সবচেয়ে {word} হলো {target[0]} ({n(target[1])} বছর)।\n\n"
        f"উত্তর: {target[0]}।"
    )
    return prompt, answer


def logic_odd_one(rng):
    k = rng.randrange(3, 10)
    multiples = pick_many(rng, [k * m for m in range(2, 15)], 3)
    extra = rng.randrange(20, 100)
    while extra % k == 0:
        extra += 1
    nums = shuffled(rng, multiples + [extra])
    prompt = f"নিচের কোন সংখ্যাটি বাকিদের থেকে আলাদা?\n" + ", ".join(n(x) for x in nums)
    answer = (
        f"{n(extra)} সংখ্যাটি {n(k)} দিয়ে নিঃশেষে বিভাজ্য নয়।\n"
        f"বাকি সংখ্যাগুলো ({', '.join(n(m) for m in multiples)}) সবই {n(k)}-এর গুণিতক।\n\n"
        f"উত্তর: {n(extra)}।"
    )
    return prompt, answer


def logic_proportion(rng):
    a, b, c = rng.randrange(2, 12), rng.randrange(2, 12), rng.randrange(2, 12)
    x = rng.randrange(2, 30)
    d = b * x
    k = rng.randrange(2, 15)
    a *= k
    b *= k
    c = rng.randrange(1, 30)
    d2 = b * c // a if (b * c) % a == 0 else None
    while d2 is None:
        a = rng.randrange(2, 10) * k
        b = rng.randrange(2, 10) * k
        c = rng.randrange(1, 40)
        if (b * c) % a == 0:
            d2 = b * c // a
    prompt = pick(rng, [
        "{a} : {b} = {c} : ? — প্রশ্নচিহ্নের জায়গায় কোন সংখ্যা বসবে?",
        "যদি {a}:{b} = {c}:x হয়, তবে x-এর মান কত?",
        "সমানুপাতিক সম্পর্ক থেকে শূন্যস্থান পূরণ করো: {a}/{b} = {c}/__",
    ]).format(a=bn(a), b=bn(b), c=bn(c))
    answer = (
        f"আড়াআড়ি গুণ: {n(a)} × x = {n(b)} × {n(c)} = {n(b * c)}\n"
        f"x = {n(b * c)} ÷ {n(a)} = {n(d2)}\n\n"
        f"উত্তর: {n(d2)}"
    )
    return prompt, answer


def logic_sum_n(rng):
    N = rng.randrange(10, 500)
    ans = N * (N + 1) // 2
    prompt = f"১ থেকে {bn(N)} পর্যন্ত সব স্বাভাবিক সংখ্যার যোগফল কত?"
    answer = (
        f"সূত্র: n(n + ১) / ২\n= {n(N)} × {n(N + 1)} ÷ ২ = {n(ans)}\n\n"
        f"উত্তর: {n(ans)}।"
    )
    return prompt, answer


def logic_chicken_goat(rng):
    goats = rng.randrange(2, 30)
    chickens = rng.randrange(2, 40)
    heads = goats + chickens
    legs = goats * 4 + chickens * 2
    prompt = f"একটি খামারে মুরগি ও ছাগল মিলে মোট {bn(heads)}টি প্রাণী আছে। এদের পা মিলে মোট {bn(legs)}টি। কতগুলো মুরগি ও কতগুলো ছাগল আছে?"
    answer = (
        f"ধরি সবাই মুরগি হলে পা হতো = {n(heads)} × ২ = {n(heads * 2)}\n"
        f"অতিরিক্ত পা = {n(legs)} − {n(heads * 2)} = {n(legs - heads * 2)}\n"
        f"প্রতিটি ছাগলে ২টি করে বেশি পা, তাই ছাগল = {n(legs - heads * 2)} ÷ ২ = {n(goats)}\n"
        f"মুরগি = {n(heads)} − {n(goats)} = {n(chickens)}\n\n"
        f"উত্তর: {n(chickens)}টি মুরগি ও {n(goats)}টি ছাগল।"
    )
    return prompt, answer


def logic_direction(rng):
    steps = []
    dx = dy = 0
    for _ in range(rng.randrange(2, 5)):
        d = pick(rng, ["উত্তর", "দক্ষিণ", "পূর্ব", "পশ্চিম"])
        dist = rng.randrange(1, 12)
        steps.append((d, dist))
        if d == "উত্তর":
            dy += dist
        elif d == "দক্ষিণ":
            dy -= dist
        elif d == "পূর্ব":
            dx += dist
        else:
            dx -= dist
    if dx == 0 and dy == 0:
        dx = 3
        steps.append(("পূর্ব", 3))
    if dx == 0:
        side = "উত্তর" if dy > 0 else "দক্ষিণ"
    elif dy == 0:
        side = "পূর্ব" if dx > 0 else "পশ্চিম"
    elif dx > 0 and dy > 0:
        side = "উত্তর-পূর্ব"
    elif dx > 0 and dy < 0:
        side = "দক্ষিণ-পূর্ব"
    elif dx < 0 and dy > 0:
        side = "উত্তর-পশ্চিম"
    else:
        side = "দক্ষিণ-পশ্চিম"
    name = pick(rng, MALES)
    route = ", তারপর ".join(f"{d}-এ {n(dist)} কিমি" for d, dist in steps)
    prompt = f"{name} একটি বিন্দু থেকে যাত্রা শুরু করে {route} গেল। এখন সে শুরুর বিন্দু থেকে কোন দিকে আছে?"
    answer = (
        f"পূর্ব-পশ্চিম দিকের মোট সরণ = {n(dx)} কিমি (পূর্ব ধনাত্মক)\n"
        f"উত্তর-দক্ষিণ দিকের মোট সরণ = {n(dy)} কিমি (উত্তর ধনাত্মক)\n"
        f"দুটি দিক একসাথে বিবেচনা করলে অবস্থান {side} দিকে।\n\n"
        f"উত্তর: {side} দিকে।"
    )
    return prompt, answer


def logic_rank(rng):
    total = rng.randrange(20, 80)
    rank = rng.randrange(1, total)
    bottom = total - rank + 1
    name = pick(rng, MALES + FEMALES)
    prompt = f"একটি ক্লাসে মোট {bn(total)} জন শিক্ষার্থী আছে। মেধাক্রমে {name} উপর থেকে {bn(rank)}তম হলে নিচ থেকে কততম?"
    answer = (
        f"নিচ থেকে অবস্থান = মোট − উপর থেকে অবস্থান + ১\n"
        f"= {n(total)} − {n(rank)} + ১ = {n(bottom)}\n\n"
        f"উত্তর: নিচ থেকে {n(bottom)}তম।"
    )
    return prompt, answer


def logic_weekday(rng):
    y = rng.randrange(2024, 2036)
    m = rng.randrange(1, 13)
    d = rng.randrange(1, 29)
    date = _dt.date(y, m, d)
    day = WEEKDAYS[date.weekday()]
    after = rng.choice([0, 0, 7, 10, 15, 20, 30])
    target = date + _dt.timedelta(days=after)
    if after == 0:
        prompt = pick(rng, [
            "{d} {m} {y} তারিখ কী বার ছিল?",
            "{d}ই {m} {y} তারিখের দিনটি কী?",
            "ক্যালেন্ডার দেখে বলো, {d}/{m}/{y} কোন বার?",
        ]).format(d=n(d), m=n(m), y=n(y))
        answer = f"{n(y)} সালের {n(m)} মাসের {n(d)} তারিখ পড়ে {day}।\n\nউত্তর: {day}।"
    else:
        prompt = f"{n(d)}/{n(m)}/{n(y)} তারিখটি কী বার, এবং তার {n(after)} দিন পর কী বার হবে?"
        answer = (
            f"{n(d)}/{n(m)}/{n(y)} = {day}।\n"
            f"{n(after)} দিন পরের তারিখ = {n(target.day)}/{n(target.month)}/{n(target.year)}, যেটি {WEEKDAYS[target.weekday()]}।\n\n"
            f"উত্তর: {day}, এরপর {n(after)} দিন পর {WEEKDAYS[target.weekday()]}।"
        )
    return prompt, answer


def logic_clock(rng):
    h = rng.randrange(1, 13)
    m = pick(rng, [0, 10, 15, 20, 30, 40, 45, 50])
    angle = abs(30 * h - 5.5 * m)
    angle = min(angle, 360 - angle)
    prompt = f"{bn(h)}টা {bn(m)} মিনিটে ঘড়ির ঘণ্টা ও মিনিটের কাঁটার মধ্যে কোণ কত ডিগ্রি?"
    answer = (
        f"মিনিটের কাঁটা ১ মিনিটে ঘোরে ৬°, তাই {n(m)} মিনিটে = {n(6 * m)}°\n"
        f"ঘণ্টার কাঁটা ঘণ্টায় ৩০° ও মিনিটে ০.৫°, তাই মোট = ৩০ × {n(h)} + ০.৫ × {n(m)} = {n(30 * h + 0.5 * m)}°\n"
        f"পার্থক্য = {n(angle)}°\n\n"
        f"উত্তর: {n(angle)}°।"
    )
    return prompt, answer


def logic_numbers_avg_find(rng):
    k = rng.randrange(4, 7)
    avg = rng.randrange(10, 80)
    nums = [rng.randrange(10, 90) for _ in range(k - 1)]
    last = avg * k - sum(nums)
    if last < 1 or last > 100:
        nums = [rng.randrange(10, 50) for _ in range(k - 1)]
        last = avg * k - sum(nums)
    listed = ", ".join(n(x) for x in nums)
    prompt = f"{bn(k)}টি সংখ্যার গড় {bn(avg)}। এর মধ্যে {listed}। অনুপস্থিত সংখ্যাটি কত?"
    answer = (
        f"মোট = গড় × সংখ্যা = {n(avg)} × {n(k)} = {n(avg * k)}\n"
        f"দেওয়া সংখ্যার যোগফল = {n(sum(nums))}\n"
        f"অনুপস্থিত = {n(avg * k)} − {n(sum(nums))} = {n(last)}\n\n"
        f"উত্তর: {n(last)}।"
    )
    return prompt, answer


LOGIC_GENS = [
    (logic_series, 20), (logic_age, 14), (logic_ordering, 10), (logic_odd_one, 10),
    (logic_proportion, 10), (logic_sum_n, 6), (logic_chicken_goat, 8), (logic_direction, 8),
    (logic_rank, 6), (logic_weekday, 10), (logic_clock, 8), (logic_numbers_avg_find, 6),
]


def gen_logic(rng):
    return weighted(rng, LOGIC_GENS)(rng)


# ---------------------------------------------------------------- machine learning metrics

def ml_accuracy(rng):
    tp = rng.randrange(20, 200)
    tn = rng.randrange(20, 200)
    fp = rng.randrange(1, 80)
    fn = rng.randrange(1, 80)
    total = tp + tn + fp + fn
    acc = round((tp + tn) * 100 / total, 2)
    prompt = pick(rng, [
        "একটি ক্লাসিফায়ারের confusion matrix: TP = {tp}, TN = {tn}, FP = {fp}, FN = {fn}। Accuracy কত?",
        "TP={tp}, TN={tn}, FP={fp}, FN={fn} হলে accuracy (শতকরা) হিসাব করো।",
    ]).format(tp=bn(tp), tn=bn(tn), fp=bn(fp), fn=bn(fn))
    answer = (
        f"Accuracy = (TP + TN) ÷ (TP + TN + FP + FN)\n"
        f"= ({n(tp + tn)}) ÷ {n(total)} ≈ {n(acc)}%\n\n"
        f"উত্তর: প্রায় {n(acc)}%।"
    )
    return prompt, answer


def ml_precision_recall(rng):
    tp = rng.randrange(10, 150)
    fp = rng.randrange(1, 80)
    fn = rng.randrange(1, 80)
    prec = round(tp / (tp + fp), 3)
    rec = round(tp / (tp + fn), 3)
    f1 = round(2 * prec * rec / (prec + rec), 3)
    prompt = pick(rng, [
        "TP = {tp}, FP = {fp}, FN = {fn} হলে precision, recall ও F1-score নির্ণয় করো।",
        "একটি মডেলের TP={tp}, FP={fp}, FN={fn}। Precision ও recall কত?",
    ]).format(tp=bn(tp), fp=bn(fp), fn=bn(fn))
    answer = (
        f"Precision = TP ÷ (TP + FP) = {n(tp)} ÷ {n(tp + fp)} ≈ {n(prec)}\n"
        f"Recall = TP ÷ (TP + FN) = {n(tp)} ÷ {n(tp + fn)} ≈ {n(rec)}\n"
        f"F1 = ২ × (Precision × Recall) ÷ (Precision + Recall) ≈ {n(f1)}\n\n"
        f"উত্তর: Precision ≈ {n(prec)}, Recall ≈ {n(rec)}, F1 ≈ {n(f1)}।"
    )
    return prompt, answer


def ml_mse(rng):
    k = rng.randrange(3, 7)
    y_true = [rng.randrange(1, 30) for _ in range(k)]
    y_pred = [rng.randrange(1, 30) for _ in range(k)]
    mse = round(sum((a - b) ** 2 for a, b in zip(y_true, y_pred)) / k, 3)
    mae = round(sum(abs(a - b) for a, b in zip(y_true, y_pred)) / k, 3)
    prompt = (
        f"y_true = {y_true}, y_pred = {y_pred} হলে Mean Squared Error (MSE) কত?"
    )
    answer = (
        "MSE = (১/n) × Σ(y_true − y_pred)²\n"
        f"পার্থক্যগুলোর বর্গ: {[ (a - b) ** 2 for a, b in zip(y_true, y_pred) ]}\n"
        f"যোগফল ÷ {n(k)} = {n(mse)}\n\n"
        f"উত্তর: MSE ≈ {n(mse)} (MAE ≈ {n(mae)})।"
    )
    return prompt, answer


def ml_split(rng):
    total = rng.randrange(100, 5000)
    pct = pick(rng, [70, 75, 80, 85, 90])
    train = total * pct // 100
    test = total - train
    prompt = f"{bn(total)}টি ডেটা পয়েন্টের {bn(pct)}% দিয়ে ট্রেনিং সেট বানালে টেস্ট সেটে কতটি ডেটা থাকবে?"
    answer = (
        f"ট্রেনিং = {n(total)} × {n(pct)}% = {n(train)}\n"
        f"টেস্ট = {n(total)} − {n(train)} = {n(test)}\n\n"
        f"উত্তর: টেস্ট সেটে {n(test)}টি ডেটা পয়েন্ট থাকবে।"
    )
    return prompt, answer


def ml_confusion_totals(rng):
    pos = rng.randrange(30, 200)
    neg = rng.randrange(30, 200)
    tp = rng.randrange(1, pos)
    fn = pos - tp
    fp = rng.randrange(1, neg)
    tn = neg - fp
    prompt = f"মোট {bn(pos)}টি আসল পজিটিভ ও {bn(neg)}টি আসল নেগেটিভ নমুনার মধ্যে TP={bn(tp)} এবং FP={bn(fp)} পাওয়া গেল। FN ও TN কত?"
    answer = (
        f"FN = পজিটিভ − TP = {n(pos)} − {n(tp)} = {n(fn)}\n"
        f"TN = নেগেটিভ − FP = {n(neg)} − {n(fp)} = {n(tn)}\n\n"
        f"উত্তর: FN = {n(fn)}, TN = {n(tn)}।"
    )
    return prompt, answer


def ml_regression_metric(rng):
    k = rng.randrange(4, 8)
    y_true = [rng.randrange(10, 100) for _ in range(k)]
    y_pred = [rng.randrange(10, 100) for _ in range(k)]
    mae = round(sum(abs(a - b) for a, b in zip(y_true, y_pred)) / k, 3)
    prompt = f"y_true = {y_true}, y_pred = {y_pred} হলে Mean Absolute Error (MAE) কত?"
    answer = (
        f"MAE = (১/n) × Σ|y_true − y_pred|\n"
        f"পার্থক্যের পরম মান: {[abs(a - b) for a, b in zip(y_true, y_pred)]}\n"
        f"যোগফল ÷ {n(k)} = {n(mae)}\n\n"
        f"উত্তর: MAE ≈ {n(mae)}।"
    )
    return prompt, answer


ML_GENS = [(ml_accuracy, 25), (ml_precision_recall, 25), (ml_mse, 20), (ml_split, 10), (ml_confusion_totals, 10), (ml_regression_metric, 10)]


def gen_ml(rng):
    return weighted(rng, ML_GENS)(rng)


# ---------------------------------------------------------------- computer science numbers

def cs_base_convert(rng):
    mode = pick(rng, ["dec2bin", "bin2dec", "dec2hex", "hex2dec", "dec2oct", "oct2dec"])
    if mode == "dec2bin":
        v = rng.randrange(2, 1024)
        prompt = f"দশমিক {bn(v)}-কে বাইনারিতে রূপান্তর করো।"
        answer = (
            f"{n(v)}-কে বারবার ২ দিয়ে ভাগ করে ভাগশেষগুলো নিচ থেকে সাজালে: {n(format(v, 'b'))}\n\n"
            f"উত্তর: ({n(v)})₁₀ = ({n(format(v, 'b'))})₂"
        )
    elif mode == "bin2dec":
        v = rng.randrange(2, 1024)
        b = format(v, "b")
        prompt = f"বাইনারি {bn(b)}-কে দশমিকে রূপান্তর করো।"
        answer = (
            f"প্রতিটি বিটকে ডান দিক থেকে ২-এর ঘাত দিয়ে গুণ করলে: {n(b)}₂ = {n(v)}₁₀\n\n"
            f"উত্তর: {n(v)}"
        )
    elif mode == "dec2hex":
        v = rng.randrange(10, 4096)
        prompt = f"দশমিক {bn(v)}-কে হেক্সাডেসিমেলে রূপান্তর করো।"
        answer = f"{n(v)}-কে ১৬ দিয়ে ভাগ করে ভাগশেষগুলো নিলে {format(v, 'X')} পাওয়া যায়।\n\nউত্তর: {n(format(v, 'X'))} (হেক্স)"
    elif mode == "hex2dec":
        v = rng.randrange(10, 4096)
        prompt = f"হেক্সাডেসিমেল {bn(format(v, 'X'))}-কে দশমিকে রূপান্তর করো।"
        answer = f"প্রতিটি অঙ্ককে ১৬-এর ঘাত দিয়ে গুণ করে যোগ করলে = {n(v)}\n\nউত্তর: {n(v)}"
    elif mode == "dec2oct":
        v = rng.randrange(8, 1024)
        prompt = f"দশমিক {bn(v)}-কে অক্টালে রূপান্তর করো।"
        answer = f"{n(v)}-কে ৮ দিয়ে ভাগ করে ভাগশেষগুলো নিলে {n(format(v, 'o'))} পাওয়া যায়।\n\nউত্তর: {n(format(v, 'o'))} (অক্টাল)"
    else:
        v = rng.randrange(8, 1024)
        prompt = f"অক্টাল {bn(format(v, 'o'))}-কে দশমিকে রূপান্তর করো।"
        answer = f"প্রতিটি অঙ্ককে ৮-এর ঘাত দিয়ে গুণ করে যোগ করলে = {n(v)}\n\nউত্তর: {n(v)}"
    return prompt, answer


def cs_storage(rng):
    v = rng.randrange(2, 512)
    mode = pick(rng, ["kb2b", "b2kb", "mb2kb", "mb2b", "gb2mb"])
    if mode == "kb2b":
        prompt = f"{bn(v)} KB = কত বাইট? (১ KB = ১০২৪ বাইট)"
        answer = f"{n(v)} × ১০২৪ = {n(v * 1024)} বাইট\n\nউত্তর: {n(v * 1024)} বাইট।"
    elif mode == "b2kb":
        prompt = f"{bn(v * 1024)} বাইট = কত KB?"
        answer = f"{n(v * 1024)} ÷ ১০২৪ = {n(v)} KB\n\nউত্তর: {n(v)} KB।"
    elif mode == "mb2kb":
        prompt = f"{bn(v)} MB = কত KB? (১ MB = ১০২৪ KB)"
        answer = f"{n(v)} × ১০২৪ = {n(v * 1024)} KB\n\nউত্তর: {n(v * 1024)} KB।"
    elif mode == "mb2b":
        prompt = f"{bn(v)} MB = কত বাইট?"
        answer = f"{n(v)} × ১০২৪ × ১০২৪ = {n(v * 1024 * 1024)} বাইট\n\nউত্তর: {n(v * 1024 * 1024)} বাইট।"
    else:
        prompt = f"{bn(v)} GB = কত MB?"
        answer = f"{n(v)} × ১০২৪ = {n(v * 1024)} MB\n\nউত্তর: {n(v * 1024)} MB।"
    return prompt, answer


def cs_logic_gate(rng):
    a, b = rng.choice([True, False]), rng.choice([True, False])
    gate = pick(rng, ["AND", "OR", "XOR", "NAND", "NOR"])
    if gate == "AND":
        r = a and b
    elif gate == "OR":
        r = a or b
    elif gate == "XOR":
        r = a != b
    elif gate == "NAND":
        r = not (a and b)
    else:
        r = not (a or b)
    tb = {True: "True (১)", False: "False (০)"}
    prompt = f"লজিক গেটের হিসাব করো: A = {tb[a]}, B = {tb[b]} হলে A {gate} B = ?"
    answer = (
        f"{gate} গেটের নিয়ম অনুযায়ী A = {tb[a]} ও B = {tb[b]} বসালে ফলাফল {tb[r]}।\n\n"
        f"উত্তর: {tb[r]}"
    )
    return prompt, answer


def cs_complexity(rng):
    kind = pick(rng, ["on", "on2", "ologn", "on3", "onm"])
    if kind == "on":
        prompt = "একটি অ্যারের সব উপাদান একবার করে দেখার লুপের Time Complexity কত?\n\nfor x in arr:\n    print(x)"
        answer = "লুপটি অ্যারের প্রতিটি উপাদান ঠিক একবার দেখে, যেখানে n = উপাদানের সংখ্যা।\n\nউত্তর: O(n) (Linear time)।"
    elif kind == "on2":
        prompt = "নিচের কোডের Time Complexity কত?\n\nfor i in range(n):\n    for j in range(n):\n        print(i, j)"
        answer = "বাইরের লুপ n বার চলে, আর প্রতিবার ভেতরের লুপও n বার চলে। মোট কাজ n × n = n²।\n\nউত্তর: O(n²) (Quadratic)।"
    elif kind == "ologn":
        prompt = "সাজানো অ্যারেতে Binary Search-এর Time Complexity কত?"
        answer = "প্রতিটি ধাপে অনুসন্ধানের পরিসর অর্ধেক হয়ে যায়। তাই ধাপ সংখ্যা ≈ log₂n।\n\nউত্তর: O(log n)।"
    elif kind == "on3":
        prompt = "তিনটি নেস্টেড লুপ যেখানে প্রতিটি লুপ n বার চলে, তার Time Complexity কত?"
        answer = "প্রতিটি লুপ n বার চলে, তাই মোট কাজ n × n × n = n³।\n\nউত্তর: O(n³) (Cubic)।"
    else:
        prompt = "একটি n × m ম্যাট্রিক্সের প্রতিটি ঘর একবার ঘুরে দেখার Time Complexity কত?"
        answer = "মোট ঘরের সংখ্যা n × m, আর প্রতিটি ঘর একবার দেখা হয়।\n\nউত্তর: O(n × m) (বা O(nm))।"
    return prompt, answer


def cs_loop_trace(rng):
    start = rng.randrange(1, 6)
    end = rng.randrange(start + 2, 12)
    step = rng.choice([1, 1, 2])
    total = sum(range(start, end, step))
    prompt = (
        f"নিচের Python কোডের আউটপুট কী হবে?\n\n```python\ntotal = 0\nfor i in range({start}, {end}, {step}):\n"
        f"    total += i\nprint(total)\n```"
    )
    values = list(range(start, end, step))
    answer = (
        f"range({start}, {end}, {step}) দেয়: {values}\n"
        f"এগুলোর যোগফল = {n(total)}\n\n"
        f"আউটপুট:\n{n(total)}"
    )
    return prompt, answer


CS_GENS = [(cs_base_convert, 30), (cs_storage, 20), (cs_logic_gate, 15), (cs_complexity, 15), (cs_loop_trace, 20)]


def gen_cs(rng):
    return weighted(rng, CS_GENS)(rng)
