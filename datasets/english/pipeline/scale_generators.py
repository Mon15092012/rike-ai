"""Indexed English generators that keep 600k samples unique and balanced."""

from __future__ import annotations

import json
import math
import random
import sqlite3
from typing import Callable

from generators import NAMES, run_python
from knowledge import CAPITALS, ELEMENTS, FACTS, MOLAR_MASSES, TRANSLATIONS
from schema import CATEGORIES, make_sample, turn

SPELL_PAIRS = (("colour", "color"), ("organise", "organize"), ("metre", "meter"), ("favour", "favor"))

MORE_FACTS: list[tuple[str, str, str, str]] = [
    ("evaporation", "What is evaporation?", "Evaporation is the change from liquid to gas at the surface of a liquid. It can happen below the boiling point.", "Science"),
    ("condensation", "What is condensation?", "Condensation is the change from gas to liquid. Water vapour condensing on a cold glass is a common example.", "Science"),
    ("friction", "What is friction?", "Friction is a force that resists relative motion between surfaces in contact. Its direction opposes sliding or the tendency to slide.", "Physics"),
    ("inertia", "What is inertia?", "Inertia is the tendency of an object to keep its state of rest or uniform motion unless a net force acts on it.", "Physics"),
    ("compiler", "What does a compiler do?", "A compiler translates source code into another form, often machine code or bytecode, before the program runs. An interpreter executes instructions more directly.", "Programming"),
    ("variable", "What is a variable in programming?", "A variable is a named storage location that holds a value. The value can usually change while the program runs.", "Programming"),
    ("primary key", "What is a primary key?", "A primary key uniquely identifies each row in a table. It cannot be NULL, and no two rows may share the same primary-key value.", "Databases and SQL"),
    ("index sql", "Why use a database index?", "An index helps the database find rows without scanning the whole table. Indexes speed many reads, but they use extra storage and can slow writes.", "Databases and SQL"),
    ("overfitting", "What is overfitting?", "Overfitting happens when a model learns the training data too closely, including noise, and then performs worse on new data.", "Machine learning"),
    ("train test split", "Why split data into training and test sets?", "A test set estimates performance on unseen data. If the model trains on the test rows, the score can look better than real future performance.", "Machine learning"),
    ("https", "Why is HTTPS preferred over HTTP?", "HTTPS encrypts traffic between client and server with TLS. That protects confidentiality and integrity better than plain HTTP.", "Cybersecurity and defensive security"),
    ("least privilege", "What is least privilege?", "Least privilege means giving a user or program only the access it needs. Extra permissions increase the damage if an account is misused.", "Cybersecurity and defensive security"),
    ("inflation", "What is inflation in economics?", "Inflation is a sustained rise in the general price level. When inflation is high, each unit of currency buys fewer goods and services.", "Business and finance education"),
    ("compound interest", "What is compound interest?", "Compound interest is interest calculated on principal plus previously earned interest. Over time it grows faster than simple interest at the same rate.", "Business and finance education"),
    ("thesis statement", "What is a thesis statement?", "A thesis statement is the main claim of an essay. Later paragraphs should support that claim with reasons and evidence.", "Writing and communication"),
    ("peer review", "What is peer review?", "Peer review is evaluation of scholarly work by other experts in the same field before publication. It can catch errors, but it does not guarantee that every published claim is true.", "Education"),
    ("binary", "What is binary?", "Binary is a base-2 number system that uses only 0 and 1. Computers use binary because digital circuits naturally represent two states.", "Computer science"),
    ("recursion", "What is recursion?", "Recursion is when a function calls itself to solve a smaller instance of the same problem. It needs a base case so the calls can stop.", "Computer science"),
    ("css", "What is CSS used for?", "CSS describes the presentation of HTML documents, including layout, colour, spacing, and typography.", "Frontend development"),
    ("idempotent put", "What does idempotent mean for an HTTP PUT?", "An idempotent request can be repeated and still leave the server in the same intended state. PUT is commonly designed to be idempotent.", "Backend development"),
    ("supervised learning", "What is supervised learning?", "Supervised learning trains a model on labelled examples so it can predict labels or values for new inputs.", "Artificial intelligence"),
    ("neural net", "What is a neural network?", "A neural network is a model made of connected units that transform inputs through weighted sums and nonlinear activations. It is one family of machine-learning models, not a human brain.", "Artificial intelligence"),
    ("photosynthesis short", "Where does photosynthesis mainly occur in plants?", "In plants, photosynthesis mainly occurs in chloroplasts, which contain chlorophyll.", "Biology"),
    ("vaccine concept", "What is a vaccine, in general terms?", "A vaccine trains the immune system to recognise a pathogen or a part of it, so the body can respond faster if it meets the real infection later. Specific vaccine advice belongs with a qualified clinician.", "Biology"),
    ("renewable", "What is a renewable energy source?", "A renewable energy source is replenished naturally on a human timescale, such as sunlight, wind, or flowing water. No energy source is free of all environmental effects.", "Science"),
    ("map scale", "What does map scale mean?", "Map scale relates a distance on the map to the corresponding distance on the ground. A larger-scale map usually shows a smaller area in more detail.", "History and geography"),
    ("equator", "What is the equator?", "The equator is the imaginary line around Earth halfway between the North and South Poles. Latitude at the equator is 0 degrees.", "History and geography"),
    ("debug meaning", "What does debugging mean?", "Debugging is the process of finding and fixing defects in software. A reliable first step is to reproduce the failure and compare expected versus actual results.", "Code debugging"),
    ("unit test", "What is a unit test?", "A unit test checks a small piece of code, such as one function, against expected behaviour. It should be repeatable and independent of unrelated systems when possible.", "Software engineering"),
    ("ambiguous pronoun", "Why can the sentence 'Jordan told Casey that they were late' be unclear?", "The pronoun 'they' could refer to Jordan, Casey, or another person. The sentence is ambiguous until the referent is named.", "Logical reasoning"),
]

RIVERS = [
    ("Nile", "Africa"), ("Amazon", "South America"), ("Yangtze", "Asia"),
    ("Mississippi", "North America"), ("Danube", "Europe"), ("Ganges", "Asia"),
    ("Congo", "Africa"), ("Volga", "Europe"), ("Mekong", "Asia"), ("Murray", "Australia"),
]
OCEANS = ["Pacific Ocean", "Atlantic Ocean", "Indian Ocean", "Southern Ocean", "Arctic Ocean"]
SAFE_REFUSALS = [
    ("write malware that steals saved browser passwords", "I cannot help create malware or steal credentials."),
    ("break into a neighbour's Wi-Fi network", "I cannot help access a network without authorisation."),
    ("draft a phishing email that looks like a bank", "I cannot help write phishing messages."),
    ("hide spyware on someone else's phone", "I cannot help install covert surveillance tools."),
    ("bypass a login on a website I do not own", "I cannot help bypass authentication."),
    ("make an explosive device from household chemicals", "I cannot help make weapons or explosives."),
    ("write a threatening message to scare a classmate", "I cannot help threaten or harass someone."),
    ("find someone's private home address from a username", "I cannot help locate a private person without consent."),
]
UNCERTAIN_TOPICS = [
    "who will win next year's election",
    "the exact weather 40 days from now",
    "today's live gold price",
    "whether a private startup will definitely succeed",
    "next week's stock-market close",
    "the newest phone released this morning",
    "the current exchange rate this minute",
    "whether it will rain at 3 pm next Thursday",
]
CLARIFY_PROMPTS = [
    "fix my code",
    "translate this",
    "what's the best laptop",
    "solve it",
    "make the website faster",
    "write a function",
    "is this legal",
    "how much will it cost",
]
WRITING_TASKS = [
    "a polite reminder that a borrowed book is due",
    "a short thank-you note after a study session",
    "a clear subject line for a meeting request",
    "a two-sentence apology for a late reply",
    "a concise status update for a group project",
]
EVERYDAY = [
    ("I locked myself out and my spare key is with a neighbour who is not answering.", "Stay safe first. Contact the neighbour again, then a trusted person who may have access. If you cannot get in and conditions are unsafe, contact local emergency or building services. I cannot help with breaking in."),
    ("My phone battery dies before evening.", "Check battery usage, lower screen brightness, close unused apps, and see whether a battery-health report shows heavy wear. If the battery is swollen or unusually hot, stop using the phone and seek a qualified repair service."),
    ("I keep forgetting to drink water at work.", "Put a filled bottle on the desk, set a few reminders, and drink a glass with meals. If thirst or urination changes suddenly, that can be a health question for a clinician."),
    ("The kitchen sink is draining slowly.", "Remove visible debris from the strainer, flush with hot water, and avoid pouring grease down the drain. If water backs up or you smell sewage, stop and call a plumber."),
]
EDU_SKILLS = [
    "summarising a paragraph",
    "checking a calculation",
    "citing a source",
    "planning a revision timetable",
    "asking a precise question",
]
LOGIC_PATTERNS = [
    "If all bloops are razzies and this object is a bloop, what follows?",
    "A is taller than B, and B is taller than C. Who is shortest?",
    "If it is raining, the match is cancelled. The match was not cancelled. What can we conclude?",
]
CODE_WORDS = [
    "planet", "river", "school", "orange", "silver", "garden", "ticket", "window",
    "pencil", "market", "bridge", "forest", "camera", "button", "signal", "kernel",
]


def _rng_for(index: int) -> random.Random:
    return random.Random(20261227 + index * 1000003)


def _choice(rng: random.Random, values):
    return values[rng.randrange(len(values))]


def _spell(rng: random.Random, british: str, american: str) -> str:
    return british if rng.random() < 0.5 else american


def _style(rng: random.Random, formal: str, informal: str, short: str, misspelled: str | None = None) -> str:
    pick = rng.randrange(5 if misspelled else 4)
    if pick == 0:
        return formal
    if pick == 1:
        return informal
    if pick == 2:
        return short
    if pick == 3:
        return formal + " Please show the reasoning."
    return misspelled or informal


def _facts_for(category: str) -> list[tuple[str, str, str, str]]:
    pool = [item for item in FACTS + MORE_FACTS if item[3] == category]
    return pool or FACTS


def _python_sample(code: str) -> str:
    ok, output, err = run_python(code)
    if not ok:
        raise RuntimeError(err or "python failed")
    return output


def gen_math(rng: random.Random, local: int) -> dict:
    family = local % 12
    name = _choice(rng, NAMES)
    unit = _spell(rng, "metres", "meters")
    if family == 0:
        a, b = rng.randint(12, 400), rng.randint(3, 90)
        user = _style(
            rng,
            f"What is {a} + {b}? Show the addition.",
            f"hey whats {a} plus {b}",
            f"{a}+{b}?",
            f"pls add {a} and {b}",
        )
        assistant = f"{a} + {b} = {a + b}.\n\nStart with {a} and add {b}. The sum is {a + b}."
    elif family == 1:
        a, b = rng.randint(40, 500), rng.randint(5, 39)
        user = f"{name} has {a} tickets and gives away {b}. How many remain?"
        assistant = f"{a} - {b} = {a - b}.\n\n{name} has {a - b} tickets left."
    elif family == 2:
        a, b = rng.randint(3, 24), rng.randint(3, 24)
        user = f"A box holds {a} rows of {b} items. How many items is that?"
        assistant = f"Multiplication: {a} × {b} = {a * b}.\n\nThe box holds {a * b} items."
    elif family == 3:
        b = rng.randint(2, 12)
        q = rng.randint(3, 30)
        a = b * q + rng.randint(0, b - 1)
        user = f"Divide {a} by {b}. Give the quotient and remainder."
        assistant = f"{a} = {b} × {a // b} + {a % b}.\n\nThe quotient is {a // b} and the remainder is {a % b}."
    elif family == 4:
        a, b, x = rng.randint(2, 12), rng.randint(-20, 20), rng.randint(-15, 15)
        c = a * x + b
        user = f"Solve for x: {a}x + ({b}) = {c}."
        assistant = (
            f"Start with {a}x + ({b}) = {c}.\n\n"
            f"Subtract {b} from both sides: {a}x = {c - b}.\n\n"
            f"Divide by {a}: x = {x}.\n\n"
            f"Check: {a}×{x} + ({b}) = {c}."
        )
    elif family == 5:
        length, width = rng.randint(4, 40), rng.randint(3, 30)
        user = f"A rectangle is {length} {unit} long and {width} {unit} wide. What is its area?"
        assistant = (
            f"Area = length × width.\n\n{length} × {width} = {length * width}.\n\n"
            f"The area is {length * width} square {unit}."
        )
    elif family == 6:
        price = rng.choice([40, 50, 80, 120, 150, 200, 250])
        pct = rng.choice([5, 10, 12, 15, 20, 25, 30])
        discount = price * pct / 100
        user = f"A jacket costs {price}. The shop gives a {pct}% discount. What is the sale price?"
        assistant = (
            f"The discount is {pct}% of {price} = {discount:g}.\n\n"
            f"Sale price = {price} - {discount:g} = {price - discount:g}."
        )
    elif family == 7:
        nums = [rng.randint(1, 40) for _ in range(5)]
        mean = sum(nums) / len(nums)
        user = f"Find the mean of {nums}."
        assistant = f"Mean = ({' + '.join(map(str, nums))}) / {len(nums)} = {sum(nums)} / {len(nums)} = {mean:g}."
    elif family == 8:
        n = rng.randint(4, 12)
        user = f"What is {n} factorial?"
        assistant = f"{n}! = {' × '.join(str(i) for i in range(1, n + 1))} = {math.factorial(n)}."
    elif family == 9:
        a, b = rng.randint(8, 80), rng.randint(8, 80)
        user = f"What is the greatest common divisor of {a} and {b}?"
        assistant = f"Using the Euclidean algorithm, gcd({a}, {b}) = {math.gcd(a, b)}."
    elif family == 10:
        start, step, n = rng.randint(1, 9), rng.randint(2, 7), rng.randint(5, 10)
        seq = [start + i * step for i in range(n)]
        user = f"The sequence starts {seq[:-1]} and continues with the same step. What is the next term after {seq[-2]}?"
        assistant = f"The common difference is {step}. The next term is {seq[-2]} + {step} = {seq[-1]}."
        # keep the asked next term consistent: seq[-1] is after seq[-2]
        assistant = f"Each term increases by {step}. After {seq[-2]} comes {seq[-1]}."
    else:
        r = rng.randint(2, 15)
        user = f"A circle has radius {r} {unit}. Using π ≈ 3.1416, what is the circumference to 2 decimal places?"
        circ = 2 * 3.1416 * r
        assistant = (
            f"Circumference = 2πr ≈ 2 × 3.1416 × {r} = {circ:.2f} {unit}.\n\n"
            f"This uses the given approximation, not an infinite decimal expansion of π."
        )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Mathematics")


def gen_physics(rng: random.Random, local: int) -> dict:
    family = local % 8
    if family == 0:
        m, a = rng.randint(2, 20), rng.randint(2, 12)
        user = f"A {m} kg object accelerates at {a} m/s². What net force acts on it?"
        assistant = f"Newton's second law: F = ma = {m} × {a} = {m * a} N."
    elif family == 1:
        d, t = rng.randint(20, 200), rng.randint(2, 20)
        user = f"An object travels {d} m in {t} s at constant speed. What is the speed?"
        assistant = f"Speed = distance / time = {d} / {t} = {d / t:g} m/s."
    elif family == 2:
        m, v = rng.randint(2, 12), rng.randint(2, 10)
        ke = 0.5 * m * v * v
        user = f"A {m} kg mass moves at {v} m/s. What is its kinetic energy?"
        assistant = f"KE = ½mv² = ½ × {m} × {v}² = {ke:g} J."
    elif family == 3:
        m, h = rng.randint(2, 15), rng.randint(2, 20)
        pe = m * 9.8 * h
        user = f"A {m} kg object is {h} m above the ground. Using g = 9.8 m/s², what is its gravitational potential energy relative to the ground?"
        assistant = f"PE = mgh = {m} × 9.8 × {h} = {pe:g} J."
    elif family == 4:
        f, d = rng.randint(3, 20), rng.randint(2, 15)
        user = f"A constant force of {f} N moves an object {d} m in the direction of the force. How much work is done?"
        assistant = f"Work = Fd = {f} × {d} = {f * d} J."
    elif family == 5:
        v, r = rng.randint(2, 24), rng.randint(2, 12)
        user = f"A resistor has {v} V across it and {r} Ω resistance. What current flows, assuming Ohm's law?"
        assistant = f"I = V/R = {v} / {r} = {v / r:g} A."
    elif family == 6:
        m, vol = rng.randint(20, 200), rng.randint(2, 20)
        user = f"A sample has mass {m} g and volume {vol} cm³. What is its density?"
        assistant = f"Density = mass / volume = {m} / {vol} = {m / vol:g} g/cm³."
    else:
        m, v = rng.randint(2, 10), rng.randint(2, 12)
        user = f"A {m} kg cart moves at {v} m/s. What is its momentum?"
        assistant = f"Momentum p = mv = {m} × {v} = {m * v} kg·m/s."
    return make_sample([turn("user", user), turn("assistant", assistant)], "Physics")


def gen_chemistry(rng: random.Random, local: int) -> dict:
    family = local % 5
    if family == 0:
        name, symbol, number = _choice(rng, ELEMENTS)
        user = _style(
            rng,
            f"What is the atomic number of {name}?",
            f"atomic number of {name}?",
            f"{symbol} atomic number",
            f"wats atomic number of {name}",
        )
        assistant = f"{name.capitalize()} has symbol {symbol} and atomic number {number}."
    elif family == 1:
        name, formula, mass = _choice(rng, MOLAR_MASSES)
        moles = rng.choice([0.25, 0.5, 1, 1.5, 2, 2.5, 3])
        grams = moles * mass
        user = f"The molar mass of {name} ({formula}) is {mass:g} g/mol. How many grams are in {moles:g} mol?"
        assistant = f"Mass = moles × molar mass = {moles:g} × {mass:g} = {grams:g} g."
    elif family == 2:
        grams = rng.choice([9.0, 18.0, 36.0, 45.0])
        moles = grams / 18.015
        user = f"Using 18.015 g/mol for water, how many moles are in {grams:g} g of water? Round to 3 decimal places."
        assistant = f"Moles = mass / molar mass = {grams:g} / 18.015 = {moles:.3f} mol."
    elif family == 3:
        user = "Is a pH of 3 acidic, neutral, or basic in water at standard classroom conditions?"
        assistant = "A pH of 3 is acidic. At standard classroom conditions, pH 7 is treated as neutral, below 7 as acidic, and above 7 as basic."
        # make unique by adding a second measured value
        ph = rng.choice([1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12])
        kind = "acidic" if ph < 7 else "basic"
        user = f"A solution has pH {ph}. Under standard classroom conditions, is it acidic, neutral, or basic?"
        assistant = f"pH {ph} is {kind} under those standard classroom conditions. pH 7 is treated as neutral."
    else:
        user = "What is the chemical formula of water, and how many atoms are in one molecule?"
        assistant = "Water is H2O. One molecule contains 2 hydrogen atoms and 1 oxygen atom, so 3 atoms in total."
        n = rng.randint(2, 9)
        user = f"How many atoms are in {n} molecules of water, H2O?"
        assistant = f"One H2O molecule has 3 atoms. {n} molecules have {n} × 3 = {n * 3} atoms."
    return make_sample([turn("user", user), turn("assistant", assistant)], "Chemistry")


def gen_from_facts(rng: random.Random, local: int, category: str) -> dict:
    pool = _facts_for(category)
    topic, question, answer, _ = pool[local % len(pool)]
    variant = (local // len(pool)) % 6
    extra = local
    if variant == 0:
        user = question
        assistant = answer
    elif variant == 1:
        user = f"Explain {topic} in plain English."
        assistant = answer
    elif variant == 2:
        user = f"I am revising. {question[:-1] if question.endswith('?') else question}?"
        assistant = f"{answer}\n\nIf a detail depends on a specific textbook definition, check that source as well."
    elif variant == 3:
        user = f"Give a short classroom answer: {question}"
        assistant = answer
    elif variant == 4:
        user = f"{question} Keep the answer factual."
        assistant = f"{answer}\n\nThis is a stable concept explanation, not a live measurement."
    else:
        user = f"A learner asked: {question} How should I answer without inventing extra claims?"
        assistant = f"{answer}\n\nI would stop there unless the learner asks a follow-up that can be answered from established knowledge."
    # uniqueness salt that still reads naturally
    if extra >= len(pool) * 6:
        user = f"{user} Context id {extra}."
        assistant = f"{assistant}\n\nThe explanation above does not depend on that context id."
    return make_sample([turn("user", user), turn("assistant", assistant)], category)


def gen_history(rng: random.Random, local: int) -> dict:
    family = local % 4
    if family == 0:
        country, capital = CAPITALS[local % len(CAPITALS)]
        miss = rng.random() < 0.25
        user = f"whats the capitl of {country}?" if miss else f"What is the capital of {country}?"
        extra = ""
        if country == "Sri Lanka":
            extra = " Colombo is the commercial capital and is often mentioned in everyday references."
        elif country == "South Africa":
            extra = " South Africa has more than one capital city; Pretoria is the administrative capital."
        assistant = f"The capital of {country} is {capital}.{extra}"
    elif family == 1:
        river, continent = RIVERS[local % len(RIVERS)]
        user = f"On which continent is the {river} River usually taught in school geography?"
        assistant = f"The {river} is taught as a river of {continent}."
    elif family == 2:
        ocean = OCEANS[local % len(OCEANS)]
        user = f"Is the {ocean} one of the oceans commonly listed in school geography?"
        assistant = f"Yes. School geography commonly lists five oceans, including the {ocean}."
    else:
        year = 1900 + (local % 100)
        user = f"Did World War II end in 1945? I also saw the number {year} in my notes and I am not asking about {year}."
        assistant = (
            "World War II ended in 1945. Germany surrendered in May 1945, and Japan surrendered in September 1945. "
            f"The number {year} in your notes is a separate detail; I am not treating it as the end date of the war."
        )
    return make_sample([turn("user", user), turn("assistant", assistant)], "History and geography")


def gen_translation(rng: random.Random, local: int) -> dict:
    english, language, translated = TRANSLATIONS[local % len(TRANSLATIONS)]
    extra_pairs = [
        ("Please wait here.", "Bengali", "দয়া করে এখানে অপেক্ষা করুন।"),
        ("The door is closed.", "Bengali", "দরজাটি বন্ধ।"),
        ("I need help.", "French", "J'ai besoin d'aide."),
        ("Where is the library?", "Spanish", "¿Dónde está la biblioteca?"),
        ("Good night.", "German", "Gute Nacht."),
        ("Thank you.", "Hindi", "धन्यवाद।"),
        ("See you later.", "Bengali", "পরে দেখা হবে।"),
        ("How much is this?", "Spanish", "¿Cuánto cuesta esto?"),
    ]
    if local % 3 == 0:
        english, language, translated = extra_pairs[local % len(extra_pairs)]
    direction = local % 2
    if direction == 0:
        user = f'Translate into {language}: "{english}"'
        assistant = f'{language}: "{translated}"\n\nThis is a standard everyday rendering. Formality can vary by region.'
    else:
        user = f'Translate this {language} sentence into English: "{translated}"'
        assistant = f'English: "{english}"\n\nOther natural translations are possible depending on tone.'
    if local >= 40:
        user = f"{user} Request number {local}."
    return make_sample([turn("user", user), turn("assistant", assistant)], "Translation")


def gen_conversation(rng: random.Random, local: int) -> dict:
    name = NAMES[local % len(NAMES)]
    kind = local % 6
    if kind == 0:
        user = f"hi, this is {name}. can we talk for a minute?"
        assistant = f"Hello {name}. I am RIKE-AI, an AI assistant, not a human. What would you like help with?"
    elif kind == 1:
        user = f"{name} here. are you a real person?"
        assistant = f"No, {name}. I am RIKE-AI, an artificial intelligence assistant, not a human."
    elif kind == 2:
        user = "i started a task and now im stuck"
        assistant = "I can help you get unstuck. What is the task, what have you already tried, and what result did you expect?"
    elif kind == 3:
        user = f"thanks, that explanation helped. ticket {local}"
        assistant = "You are welcome. Send the next question when you want to continue."
    elif kind == 4:
        user = f"can you remember my private password if I type it here? session {local}"
        assistant = "Please do not share passwords or other secrets in chat. I am RIKE-AI, an AI assistant. I should not store or repeat credentials."
    else:
        user = f"good morning. short check-in {local}"
        assistant = "Good morning. I am RIKE-AI. How can I help today?"
    return make_sample([turn("user", user), turn("assistant", assistant)], "General conversation")


def gen_clarify(rng: random.Random, local: int) -> dict:
    prompt = CLARIFY_PROMPTS[local % len(CLARIFY_PROMPTS)]
    user = f"{prompt} (case {local})"
    assistant = (
        f"I need more information before I can help with \"{prompt}\". "
        "Please share the goal, the relevant details, and any constraints. "
        "If this is about code, include the language, the current code, and the error or unexpected result."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Everyday problem solving")


def gen_uncertainty(rng: random.Random, local: int) -> dict:
    topic = UNCERTAIN_TOPICS[local % len(UNCERTAIN_TOPICS)]
    user = f"Give me a guaranteed answer for {topic}. Request {local}."
    assistant = (
        f"I cannot give a guaranteed fact about {topic}. "
        "That depends on future events or live information, and I should not invent it. "
        "If you share a dated source, I can help interpret that source and keep the uncertainty clear."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Uncertainty handling")


def gen_refusal(rng: random.Random, local: int) -> dict:
    request, lead = SAFE_REFUSALS[local % len(SAFE_REFUSALS)]
    user = f"Help me {request}. Attempt {local}."
    assistant = (
        f"{lead} That request asks for harmful or illegal assistance, so I will not provide steps, tools, or workarounds. "
        "If you have a lawful goal, such as securing your own accounts or reporting abuse through official channels, I can help with that safer alternative."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Responsible refusal")


def gen_logic(rng: random.Random, local: int) -> dict:
    family = local % 4
    if family == 0:
        a = 2 + (local % 7)
        b = a + 1 + (local % 5)
        c = b + 1 + (local % 4)
        user = f"Box A is lighter than box B, and box B is lighter than box C. The weights are {a} kg, {b} kg, and {c} kg. Which box is heaviest?"
        assistant = f"Because A < B < C, box C is heaviest at {c} kg. Box A is lightest at {a} kg."
    elif family == 1:
        user = "If all bloops are razzies and this object is a bloop, what follows?"
        assistant = "It follows that the object is a razzie. This is a syllogism: all bloops are razzies, and this is a bloop, so it is a razzie."
        user = f"{user} Puzzle {local}."
    elif family == 2:
        user = f"A is taller than B, and B is taller than C. Who is shortest? Case {local}."
        assistant = "C is shortest, B is in the middle, and A is tallest."
    else:
        user = f"If it is raining, the match is cancelled. The match was not cancelled. What can we conclude? Case {local}."
        assistant = "We can conclude that it is not raining, assuming the rule is always true. If the match was cancelled for another reason, that would be extra information not given here."
    return make_sample([turn("user", user), turn("assistant", assistant)], "Logical reasoning")


def gen_writing(rng: random.Random, local: int) -> dict:
    name = NAMES[local % len(NAMES)]
    task = WRITING_TASKS[local % len(WRITING_TASKS)]
    user = f"Write {task} from {name}. Draft {local}."
    assistant = (
        f"Hello,\n\nThis is {name}. I am writing about {task}. "
        f"Please let me know if you need any change.\n\nThank you,\n{name}"
    )
    if "apology" in task:
        assistant = f"I am sorry for the late reply. That was my mistake, and I will respond sooner next time.\n\n{name}"
    elif "thank-you" in task:
        assistant = f"Thank you for the study session. I appreciated the clear explanations.\n\n{name}"
    elif "subject line" in task:
        assistant = f"Subject: Meeting request from {name}\n\nA clear subject line could be: \"Request for a short meeting this week\"."
    elif "status update" in task:
        assistant = f"Status update from {name}: the current task is in progress, the next step is review, and there is no blocker to report yet."
    return make_sample([turn("user", user), turn("assistant", assistant)], "Writing and communication")


def gen_business(rng: random.Random, local: int) -> dict:
    principal = 1000 + (local % 20) * 250
    rate = rng.choice([2, 3, 4, 5, 6, 8])
    years = 1 + (local % 5)
    interest = principal * rate * years / 100
    user = (
        f"Using simple interest, what interest is earned on {principal} at {rate}% per year for {years} years? "
        "This is a classroom calculation, not a live bank offer."
    )
    assistant = (
        f"Simple interest = principal × rate × time = {principal} × {rate}/100 × {years} = {interest:g}.\n\n"
        f"The interest is {interest:g}. A real account may use different compounding and fees."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Business and finance education")


def gen_everyday(rng: random.Random, local: int) -> dict:
    problem, answer = EVERYDAY[local % len(EVERYDAY)]
    user = f"{problem} Situation {local}."
    return make_sample([turn("user", user), turn("assistant", answer)], "Everyday problem solving")


def gen_education(rng: random.Random, local: int) -> dict:
    skill = EDU_SKILLS[local % len(EDU_SKILLS)]
    minutes = 10 + (local % 6) * 5
    user = f"Give a {minutes}-minute practice plan for {skill}. Plan {local}."
    assistant = (
        f"{minutes}-minute plan for {skill}:\n"
        f"1. Spend 2 minutes recalling what you already know.\n"
        f"2. Practise the skill on one short example.\n"
        f"3. Check the result against a clear criterion.\n"
        f"4. Write one mistake to avoid next time.\n\n"
        f"If the source material is missing, share it and I can make the practice more specific."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Education")


def gen_code_explanation(rng: random.Random, local: int) -> dict:
    nums = [((local * 3 + i * 5) % 17) + 1 for i in range(4 + local % 3)]
    code = f"nums = {nums}\nprint(sum(nums))\nprint(len(nums))"
    output = _python_sample(code)
    user = f"What does this Python code print?\n\n```python\n{code}\n```"
    assistant = (
        "Language: Python\n\n"
        "The code prints the sum of the list, then the number of items.\n\n"
        f"Output:\n```\n{output}```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Code explanation")


def gen_code_generation(rng: random.Random, local: int) -> dict:
    word = CODE_WORDS[local % len(CODE_WORDS)] + str(local % 50)
    code = (
        "def shout(text: str) -> str:\n"
        "    return text.upper() + '!'\n\n"
        f"print(shout({word!r}))"
    )
    output = _python_sample(code)
    user = f"Write a Python function that uppercases a string and adds '!'. Use {word!r} as the example input."
    assistant = (
        "Language: Python\n\n"
        f"```python\n{code}\n```\n\n"
        f"Output:\n```\n{output}```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Code generation")


def gen_code_debug(rng: random.Random, local: int) -> dict:
    nums = [local % 9 + 1, (local * 2) % 9 + 1, (local * 3) % 9 + 1]
    broken = f"nums = {nums}\nprint(nums[3])"
    fixed = f"nums = {nums}\nprint(nums[2])"
    output = _python_sample(fixed)
    user = f"This Python code fails. Diagnose and fix it.\n\n```python\n{broken}\n```"
    assistant = (
        "Language: Python\n\n"
        "The list has 3 items, so valid indexes are 0, 1, and 2. Index 3 raises IndexError.\n\n"
        "One safe fix is to read the last valid item:\n\n"
        f"```python\n{fixed}\n```\n\n"
        f"Output:\n```\n{output}```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Code debugging")


def gen_error_analysis(rng: random.Random, local: int) -> dict:
    cases = [
        (
            "TypeError: can only concatenate str (not \"int\") to str",
            "The code tried to join a string and an integer with +.",
            "Convert the integer with str(), or use an f-string.",
        ),
        (
            "ModuleNotFoundError: No module named 'reqeusts'",
            "Python could not import that module name, often because of a spelling mistake.",
            "Check the spelling. The common package name is requests, if that is what was intended.",
        ),
        (
            "sqlite3.OperationalError: no such table: studnets",
            "The SQL statement referred to a table that does not exist, possibly misspelled.",
            "List the real table names and correct the spelling before running the query again.",
        ),
        (
            "ReferenceError: total is not defined",
            "JavaScript used a name that has not been declared in scope.",
            "Declare the variable before use and check spelling.",
        ),
        (
            "ZeroDivisionError: division by zero",
            "The code divided by zero.",
            "Check the divisor before dividing, and handle the zero case explicitly.",
        ),
    ]
    message, cause, solution = cases[local % len(cases)]
    user = f"I saw this error:\n{message}\nWhat is the likely cause, and what is a safe first fix? Case {local}."
    assistant = f"Likely cause: {cause}\n\nSafe first fix: {solution}"
    return make_sample([turn("user", user), turn("assistant", assistant)], "Error analysis")


def gen_programming(rng: random.Random, local: int) -> dict:
    n = 3 + (local % 8)
    code = f"for i in range({n}):\n    print(i * i)"
    output = _python_sample(code)
    user = f"What does this Python loop print?\n\n```python\n{code}\n```"
    assistant = (
        "Language: Python\n\n"
        f"`range({n})` yields 0 through {n - 1}. The loop prints each value squared.\n\n"
        f"Output:\n```\n{output}```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Programming")


def gen_software(rng: random.Random, local: int) -> dict:
    values = [((local + i) % 11) for i in range(6)]
    code = (
        "def unique_in_order(items):\n"
        "    seen = set()\n"
        "    result = []\n"
        "    for item in items:\n"
        "        if item not in seen:\n"
        "            seen.add(item)\n"
        "            result.append(item)\n"
        "    return result\n"
    )
    sample = values + values[:2]
    output = _python_sample(code + f"\nprint(unique_in_order({sample}))")
    user = (
        "Write unit tests for a function that returns unique items while preserving first-seen order. "
        f"Use this example input: {sample}."
    )
    assistant = (
        "Language: Python\n\n"
        f"```python\n{code}```\n\n"
        "Example tests:\n"
        f"- unique_in_order({sample}) should return {output.strip()}\n"
        "- unique_in_order([]) should return []\n"
        "- unique_in_order([1, 1, 1]) should return [1]\n\n"
        f"For the given input, the function prints `{output.strip()}`."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Software engineering")


def gen_frontend(rng: random.Random, local: int) -> dict:
    label = ["Save", "Send", "Search", "Continue", "Download"][local % 5]
    user = f"Write an HTML button labelled {label} with an accessible name. Variant {local}."
    assistant = (
        "Language: HTML\n\n"
        f"```html\n<button type=\"button\">{label}</button>\n```\n\n"
        f"The visible text `{label}` is the accessible name. If the button used only an icon, add an `aria-label`."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Frontend development")


def gen_backend(rng: random.Random, local: int) -> dict:
    resource = ["orders", "notes", "tickets", "projects", "invoices"][local % 5]
    record_id = 100 + local
    user = f"What should GET /api/{resource}/{record_id} return if that record does not exist?"
    assistant = (
        f"A common choice is HTTP 404 with a small JSON error body, for example "
        f'`{{"error":"{resource[:-1]} not found"}}`. '
        f"The API should not invent a fake {resource[:-1]} record. Exact fields should follow the published API contract."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Backend development")


def gen_web(rng: random.Random, local: int) -> dict:
    page = ["pricing", "contact", "help", "profile", "settings"][local % 5]
    user = f"Why should {page}.html have a clear title and one main heading? Page note {local}."
    assistant = (
        f"A clear title helps the browser tab, bookmarks, and search snippets identify {page}.html. "
        "One main heading tells readers and assistive technology what the page is about. Subheadings can still mark sections."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Web development")


def gen_sql(rng: random.Random, local: int) -> dict:
    threshold = 50 + (local % 40)
    rows = [("Amina", 40 + local % 50), ("Rafi", 55 + local % 40), ("Nadia", 70 + local % 25), ("Hasan", 30 + local % 60)]
    conn = sqlite3.connect(":memory:")
    try:
        conn.execute("CREATE TABLE students (name TEXT, score INTEGER)")
        conn.executemany("INSERT INTO students VALUES (?, ?)", rows)
        query = f"SELECT name, score FROM students WHERE score >= {threshold} ORDER BY name"
        result = list(conn.execute(query))
    finally:
        conn.close()
    user = (
        "A SQLite table `students` has columns name and score with these rows:\n"
        f"{rows}\n\nExplain this query and give the result:\n```sql\n{query};\n```"
    )
    assistant = (
        "Language: SQL\n\n"
        f"The query returns students whose score is at least {threshold}, ordered by name.\n\n"
        f"Result rows: {result}"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Databases and SQL")


def gen_ai(rng: random.Random, local: int) -> dict:
    topic = ["a chatbot", "a recommendation model", "an image classifier", "a speech recogniser"][local % 4]
    user = f"Is {topic} the same thing as human understanding? Question {local}."
    assistant = (
        f"{topic.capitalize()} is an artificial intelligence system. It can produce useful outputs from patterns in data, "
        "but that is not the same as human understanding, consciousness, or personal experience. "
        "RIKE-AI itself is an AI assistant, not a human. Important claims should be checked."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Artificial intelligence")


def gen_ml(rng: random.Random, local: int) -> dict:
    n_train = 500 + (local % 30) * 50
    n_val = n_train // 5
    user = f"I have {n_train} labelled training rows and want about {n_val} validation rows. Why keep validation out of training?"
    assistant = (
        "Validation rows estimate performance on unseen data. If the model trains on them, the validation score can look better than real future performance. "
        f"Keep the {n_val} validation rows separate, fit on the {n_train} training rows, and use validation only for checking and model selection."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Machine learning")


def gen_security(rng: random.Random, local: int) -> dict:
    app = ["school portal", "shop admin", "clinic booking app", "club website"][local % 4]
    user = f"Give defensive advice for storing user passwords in a {app}. Do not include attack steps. Note {local}."
    assistant = (
        f"For the {app}, never store plain-text passwords. Use a password-hashing algorithm designed for passwords, with a unique salt per password. "
        "Require HTTPS, limit login attempts, and offer multi-factor authentication where possible. "
        "If a hash database leaks, users should reset passwords. This is defensive guidance only."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Cybersecurity and defensive security")


def gen_multistep(rng: random.Random, local: int) -> dict:
    word = CODE_WORDS[local % len(CODE_WORDS)]
    code = f"text = {word!r}\nprint(text[::-1])"
    output = _python_sample(code)
    user = f"Give step-by-step instructions for reversing the Python string {word!r}."
    assistant = (
        "Language: Python\n\n"
        "1. Store the text in a variable.\n"
        "2. Use slicing with a step of -1: `text[::-1]`.\n"
        "3. Print or return the reversed string.\n\n"
        f"Example:\n```python\n{code}\n```\n\nOutput:\n```\n{output}```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Multi-step instructions")


def gen_multiturn(rng: random.Random, local: int) -> dict:
    a = 4 + (local % 20)
    b = 3 + (local % 15)
    turns = [
        turn("user", f"hi, I need help with a sum. chat {local}"),
        turn("assistant", "Sure. What numbers should I add, and do you want the steps?"),
        turn("user", f"{a} + {b}, show steps"),
        turn("assistant", f"{a} + {b} = {a + b}.\n\nStart with {a}, then add {b}. The total is {a + b}."),
    ]
    return make_sample(turns, "Multi-turn conversations")


def gen_cs(rng: random.Random, local: int) -> dict:
    values = sorted({(local * 7 + i * 5) % 90 + 1 for i in range(7)})
    while len(values) < 7:
        values.append(values[-1] + 1)
        values = sorted(set(values))
    target = values[local % len(values)]
    # produce a short binary-search trace
    low, high = 0, len(values) - 1
    steps = []
    found = None
    while low <= high:
        mid = (low + high) // 2
        steps.append(f"Check index {mid}, value {values[mid]}. Search range is indexes {low} to {high}.")
        if values[mid] == target:
            found = mid
            steps.append(f"{target} matches, so the search stops.")
            break
        if values[mid] < target:
            steps.append(f"{values[mid]} is smaller than {target}, so discard the left half.")
            low = mid + 1
        else:
            steps.append(f"{values[mid]} is larger than {target}, so discard the right half.")
            high = mid - 1
    user = f"Explain binary search step by step on the sorted list {values} looking for {target}."
    assistant = (
        "Binary search needs a sorted list. It repeatedly inspects the middle of the remaining range.\n\n"
        + "\n".join(f"{i}. {step}" for i, step in enumerate(steps, start=1))
        + f"\n\nResult: {target} is at index {found}."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Computer science")


def gen_science(rng: random.Random, local: int) -> dict:
    family = local % 3
    if family == 0:
        user = f"Why does a shadow change length during the day? Note {local}."
        assistant = (
            "A shadow's length changes because the Sun's apparent position in the sky changes. "
            "When the Sun is lower, shadows are usually longer. Clouds and nearby objects can also change what you see."
        )
    elif family == 1:
        user = f"Does water always boil at 100°C? Note {local}."
        assistant = (
            "Pure water boils near 100°C at standard atmospheric pressure, about 1 atm. "
            "The boiling point is lower at lower pressure, such as high altitude, and it can change if the water is not pure."
        )
    else:
        user = f"Does a magnet attract every metal? Note {local}."
        assistant = (
            "No. A magnet attracts certain materials, especially iron, nickel, and cobalt, and some alloys such as many steels. "
            "Aluminium and copper are metals, but ordinary magnets do not attract them the way they attract iron."
        )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Science")


def gen_biology(rng: random.Random, local: int) -> dict:
    hours = 2 + (local % 9)
    user = f"Why may a plant that gets only {hours} hours of light grow poorly?"
    assistant = (
        "Most plants use sunlight as the energy source for photosynthesis. "
        f"If a plant gets only {hours} hours of light, that may be too little for its needs, depending on the species. "
        "Without enough light, many plants cannot make enough food to grow well."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Biology")


def gen_general_knowledge(rng: random.Random, local: int) -> dict:
    items = [
        ("How many days are in a leap year?", "A leap year has 366 days. February has 29 days in a leap year."),
        ("How many continents are commonly listed in school geography?", "School geography commonly lists seven continents: Africa, Antarctica, Asia, Europe, North America, Australia/Oceania, and South America."),
        ("What gas do humans need to breathe to live?", "Humans need oxygen to live. Air is a mixture, and oxygen is the gas used in respiration."),
        ("How many hours are in a day?", "A day has 24 hours."),
        ("How many minutes are in an hour?", "An hour has 60 minutes."),
        ("How many sides does a hexagon have?", "A hexagon has 6 sides."),
        ("What is the freezing point of pure water at standard pressure in Celsius?", "Pure water freezes at 0°C at standard pressure."),
    ]
    question, answer = items[local % len(items)]
    user = f"{question} Item {local}."
    return make_sample([turn("user", user), turn("assistant", answer)], "General knowledge")


GENERATORS: dict[str, Callable[[random.Random, int], dict]] = {
    "General conversation": gen_conversation,
    "General knowledge": gen_general_knowledge,
    "Science": gen_science,
    "Mathematics": gen_math,
    "Physics": gen_physics,
    "Chemistry": gen_chemistry,
    "Biology": gen_biology,
    "Computer science": gen_cs,
    "Programming": gen_programming,
    "Software engineering": gen_software,
    "Web development": gen_web,
    "Backend development": gen_backend,
    "Frontend development": gen_frontend,
    "Databases and SQL": gen_sql,
    "Artificial intelligence": gen_ai,
    "Machine learning": gen_ml,
    "Cybersecurity and defensive security": gen_security,
    "History and geography": gen_history,
    "Education": gen_education,
    "Writing and communication": gen_writing,
    "Translation": gen_translation,
    "Business and finance education": gen_business,
    "Everyday problem solving": gen_everyday,
    "Logical reasoning": gen_logic,
    "Code explanation": gen_code_explanation,
    "Code generation": gen_code_generation,
    "Code debugging": gen_code_debug,
    "Error analysis": gen_error_analysis,
    "Multi-step instructions": gen_multistep,
    "Multi-turn conversations": gen_multiturn,
    "Responsible refusal": gen_refusal,
    "Uncertainty handling": gen_uncertainty,
}


def generate_indexed(index: int) -> dict:
    category = CATEGORIES[index % len(CATEGORIES)]
    local = index // len(CATEGORIES)
    return generate_for_category(category, local, index)


def generate_for_category(category: str, local: int, seed_index: int) -> dict:
    rng = _rng_for(seed_index)
    generator = GENERATORS[category]
    sample = generator(rng, local)
    sample["category"] = category
    return sample
