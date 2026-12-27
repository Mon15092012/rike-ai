"""Original English conversation generators for RIKE-AI SFT data."""

from __future__ import annotations

import ast
import io
import json
import math
import random
import sqlite3
import subprocess
import traceback
from contextlib import redirect_stdout
from typing import Callable

from knowledge import CAPITALS, ELEMENTS, FACTS, MOLAR_MASSES, TRANSLATIONS
from schema import make_sample, turn

Generator = Callable[[random.Random], dict]

NAMES = [
    "Amina", "Rafi", "Nadia", "Hasan", "Lila", "Omar", "Maya", "Karim",
    "Sofia", "Jonah", "Priya", "Elena", "Noah", "Farah", "Ibrahim", "Chloe",
    "Yusuf", "Hana", "Leo", "Sara", "Imran", "Meera", "Adam", "Zara",
    "Tariq", "Nina", "Owen", "Rima", "Samir", "Leila",
]
ITEMS = [
    "apples", "books", "pencils", "tickets", "bottles", "oranges", "notebooks",
    "chairs", "lamps", "boxes", "stamps", "coins", "mugs", "plants", "bags",
]
PLACES = [
    "the market", "the library", "a school fair", "the riverside stall",
    "the campus shop", "the village store", "the community hall",
    "the train kiosk", "the weekend bazaar", "the office pantry",
]
DAYS = [
    "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
]
SPELLING = {
    "color": ("colour", "color"),
    "organize": ("organise", "organize"),
    "meter": ("metre", "meter"),
}


def _choice(rng: random.Random, values):
    return values[rng.randrange(len(values))]


def _spelling(rng: random.Random, american: str, british: str) -> str:
    return british if rng.random() < 0.5 else american


def run_python(code: str) -> tuple[bool, str, str | None]:
    namespace: dict = {"__name__": "__main__"}
    buffer = io.StringIO()
    try:
        compiled = compile(code, "<sample>", "exec")
        with redirect_stdout(buffer):
            exec(compiled, namespace, namespace)
        return True, buffer.getvalue(), None
    except Exception:
        return False, buffer.getvalue(), traceback.format_exc()


def run_js(code: str) -> tuple[bool, str, str | None]:
    try:
        completed = subprocess.run(
            ["node", "-e", code],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
    except (subprocess.TimeoutExpired, FileNotFoundError) as exc:
        return False, "", str(exc)
    if completed.returncode != 0:
        return False, completed.stdout, completed.stderr
    return True, completed.stdout, None


def gen_math_word(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    item = _choice(rng, ITEMS)
    place = _choice(rng, PLACES)
    day = _choice(rng, DAYS)
    a = rng.randint(3, 90)
    b = rng.randint(2, 40)
    kind = rng.choice(["add", "sub", "mul", "div", "remain"])
    if kind == "add":
        user = (
            f"On {day}, {name} bought {a} {item} at {place} and later found {b} more. "
            f"How many {item} does {name} have now?"
        )
        total = a + b
        assistant = (
            f"{name} starts with {a} {item} and adds {b} more.\n\n"
            f"{a} + {b} = {total}\n\n"
            f"So {name} has {total} {item}."
        )
    elif kind == "sub":
        if b > a:
            a, b = b + rng.randint(1, 20), a
        user = (
            f"{name} had {a} {item} after visiting {place} on {day}. "
            f"{name} then gave away {b}. How many {item} remain?"
        )
        left = a - b
        assistant = (
            f"Start with {a} and remove {b}.\n\n"
            f"{a} - {b} = {left}\n\n"
            f"{name} has {left} {item} left."
        )
    elif kind == "mul":
        packs = rng.randint(2, 12)
        each = rng.randint(2, 15)
        user = (
            f"At {place} on {day}, {name} packed {packs} boxes with {each} {item} in each box. "
            f"How many {item} were packed in total?"
        )
        total = packs * each
        assistant = (
            f"There are {packs} boxes and {each} {item} in each box.\n\n"
            f"{packs} × {each} = {total}\n\n"
            f"The total is {total} {item}."
        )
    elif kind == "div":
        groups = rng.randint(2, 10)
        each = rng.randint(2, 12)
        total = groups * each
        user = (
            f"{name} has {total} {item} to share equally among {groups} friends after {day} at {place}. "
            f"How many {item} does each friend get?"
        )
        assistant = (
            f"Share {total} {item} equally among {groups} friends.\n\n"
            f"{total} ÷ {groups} = {each}\n\n"
            f"Each friend gets {each} {item}."
        )
    else:
        groups = rng.randint(3, 9)
        extra = rng.randint(1, groups - 1)
        total = groups * rng.randint(3, 11) + extra
        whole = total // groups
        rem = total % groups
        user = (
            f"{name} wants to put {total} {item} into bags of {groups} at {place}. "
            f"How many full bags can be filled, and how many {item} are left over?"
        )
        assistant = (
            f"Divide {total} by {groups}.\n\n"
            f"{total} = {groups} × {whole} + {rem}\n\n"
            f"{name} can fill {whole} full bags, with {rem} {item} left over."
        )
    if rng.random() < 0.25:
        user = user.replace("How many", "how many").replace("?", " ??")
    return make_sample([turn("user", user), turn("assistant", assistant)], "Mathematics")


def gen_percent(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    price = rng.choice([80, 120, 150, 200, 240, 250, 300, 400, 500])
    pct = rng.choice([5, 10, 12, 15, 20, 25, 30, 40])
    discount = price * pct / 100
    final = price - discount
    unit = _spelling(rng, "dollars", "pounds")
    user = (
        f"A jacket costs {price} {unit}. The shop gives {name} a {pct}% discount. "
        f"What is the discount amount, and what does {name} pay?"
    )
    assistant = (
        f"The discount is {pct}% of {price}.\n\n"
        f"{pct}/100 × {price} = {discount:g}\n\n"
        f"{name} pays {price} - {discount:g} = {final:g} {unit}."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Mathematics")


def gen_algebra(rng: random.Random) -> dict:
    x = rng.randint(-12, 20)
    a = rng.randint(2, 9)
    b = rng.randint(-15, 15)
    c = a * x + b
    user = f"Solve for x: {a}x + ({b}) = {c}. Show the steps."
    assistant = (
        f"Start with {a}x + ({b}) = {c}.\n\n"
        f"Subtract {b} from both sides: {a}x = {c - b}.\n\n"
        f"Divide both sides by {a}: x = {x}.\n\n"
        f"Check: {a}×{x} + ({b}) = {c}."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Mathematics")


def gen_geometry(rng: random.Random) -> dict:
    length = rng.randint(3, 30)
    width = rng.randint(2, 20)
    unit = _spelling(rng, "meters", "metres")
    kind = rng.choice(["rect_area", "rect_peri", "triangle"])
    if kind == "rect_area":
        area = length * width
        user = (
            f"A rectangle is {length} {unit} long and {width} {unit} wide. "
            f"What is its area?"
        )
        assistant = (
            f"Area of a rectangle = length × width.\n\n"
            f"{length} × {width} = {area}\n\n"
            f"The area is {area} square {unit}."
        )
    elif kind == "rect_peri":
        peri = 2 * (length + width)
        user = (
            f"Find the perimeter of a rectangle that is {length} {unit} by {width} {unit}."
        )
        assistant = (
            f"Perimeter = 2 × (length + width).\n\n"
            f"2 × ({length} + {width}) = {peri}\n\n"
            f"The perimeter is {peri} {unit}."
        )
    else:
        base = length
        height = width
        area = base * height / 2
        user = (
            f"A triangle has base {base} {unit} and height {height} {unit}. "
            f"What is its area?"
        )
        assistant = (
            f"Area of a triangle = ½ × base × height.\n\n"
            f"½ × {base} × {height} = {area:g}\n\n"
            f"The area is {area:g} square {unit}."
        )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Mathematics")


def gen_physics_numeric(rng: random.Random) -> dict:
    kind = rng.choice(["force", "speed", "ohm", "work"])
    if kind == "force":
        mass = rng.randint(2, 25)
        acc = rng.randint(1, 12)
        force = mass * acc
        user = (
            f"A {mass} kg crate accelerates at {acc} m/s² on a frictionless surface. "
            f"What net force is acting on it? Use F = ma."
        )
        assistant = (
            f"Newton's second law: F = m a.\n\n"
            f"F = {mass} kg × {acc} m/s² = {force} N.\n\n"
            f"The net force is {force} newtons."
        )
    elif kind == "speed":
        time_s = rng.randint(2, 20)
        speed = rng.randint(3, 25)
        distance = speed * time_s
        user = (
            f"A cyclist travels {distance} metres in {time_s} seconds at constant speed. "
            f"What is the speed?"
        )
        assistant = (
            f"Speed = distance ÷ time.\n\n"
            f"{distance} m ÷ {time_s} s = {speed} m/s.\n\n"
            f"The cyclist's speed is {speed} metres per second."
        )
    elif kind == "ohm":
        current = rng.randint(1, 8)
        resistance = rng.randint(2, 20)
        voltage = current * resistance
        user = (
            f"A resistor of {resistance} ohms carries a current of {current} amperes. "
            f"Using Ohm's law, what is the voltage across it?"
        )
        assistant = (
            f"Ohm's law: V = I R.\n\n"
            f"V = {current} A × {resistance} Ω = {voltage} V.\n\n"
            f"The voltage is {voltage} volts. This assumes an ohmic resistor under the stated conditions."
        )
    else:
        force = rng.randint(5, 40)
        distance = rng.randint(2, 15)
        work = force * distance
        user = (
            f"A constant force of {force} N moves an object {distance} m in the direction of the force. "
            f"How much work is done?"
        )
        assistant = (
            f"When force and displacement are in the same direction, work = F d.\n\n"
            f"{force} N × {distance} m = {work} J.\n\n"
            f"The work done is {work} joules."
        )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Physics")


def gen_chemistry_numeric(rng: random.Random) -> dict:
    name, formula, molar = _choice(rng, MOLAR_MASSES)
    moles = rng.choice([0.25, 0.5, 1, 1.5, 2, 2.5, 3])
    mass = round(moles * molar, 3)
    user = (
        f"The molar mass of {name} ({formula}) is given as {molar:g} g/mol. "
        f"What mass corresponds to {moles:g} mol?"
    )
    assistant = (
        f"Mass = moles × molar mass.\n\n"
        f"{moles:g} mol × {molar:g} g/mol = {mass:g} g.\n\n"
        f"The mass is {mass:g} grams. The molar mass is the value given in the question."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Chemistry")


def gen_element(rng: random.Random) -> dict:
    name, symbol, number = _choice(rng, ELEMENTS)
    user = rng.choice(
        [
            f"What is the chemical symbol and atomic number of {name}?",
            f"Identify the element with symbol {symbol}.",
            f"{name} has which atomic number?",
        ]
    )
    assistant = (
        f"{name.capitalize()} has the chemical symbol {symbol} and atomic number {number}. "
        f"The atomic number is the number of protons in the nucleus."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Chemistry")


def gen_biology_growth(rng: random.Random) -> dict:
    start = rng.choice([1, 2, 3, 4, 5])
    divisions = rng.randint(2, 8)
    total = start * (2 ** divisions)
    user = (
        f"A culture starts with {start} cells. Each cell divides into two daughter cells "
        f"once per generation, and every cell survives. After {divisions} generations, "
        f"how many cells are there?"
    )
    assistant = (
        f"Each generation doubles the population.\n\n"
        f"{start} × 2^{divisions} = {start} × {2 ** divisions} = {total}.\n\n"
        f"There are {total} cells. This is an idealised model: real cultures can have death, "
        f"limited nutrients, or unequal division."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Biology")


def gen_capital(rng: random.Random) -> dict:
    country, capital = _choice(rng, CAPITALS)
    style = rng.choice(["direct", "student", "typo"])
    if style == "direct":
        user = f"What is the capital of {country}?"
    elif style == "student":
        user = f"I am studying world geography. Can you tell me the capital city of {country}?"
    else:
        user = f"whats the capitl of {country}?"
    assistant = f"The capital of {country} is {capital}."
    if country == "South Africa":
        assistant += (
            " Pretoria is the administrative capital. South Africa also has Cape Town as the "
            "legislative capital and Bloemfontein as the judicial capital."
        )
    if country == "Sri Lanka":
        assistant += (
            " Sri Jayewardenepura Kotte is the administrative capital. Colombo is the commercial capital "
            "and is often mentioned in everyday references."
        )
    if country == "Netherlands":
        assistant += " Amsterdam is the constitutional capital. The seat of government is The Hague."
    return make_sample([turn("user", user), turn("assistant", assistant)], "History and geography")


def gen_fact(rng: random.Random) -> dict:
    topic, question, answer, category = _choice(rng, FACTS)
    style = rng.choice(["plain", "explain", "informal", "follow"])
    if style == "plain":
        turns = [turn("user", question), turn("assistant", answer)]
    elif style == "explain":
        user = f"Please explain this clearly: {question}"
        turns = [turn("user", user), turn("assistant", answer)]
    elif style == "informal":
        user = question.replace("What is", "whats").replace("What does", "wat does")
        if user == question:
            user = f"hey, {question[0].lower() + question[1:]}"
        turns = [turn("user", user), turn("assistant", answer)]
    else:
        turns = [
            turn("user", question),
            turn("assistant", answer),
            turn("user", f"Can you give a short recap of {topic}?"),
            turn("assistant", f"Short recap: {answer}"),
        ]
        category = "Multi-turn conversations"
    return make_sample(turns, category)


def gen_translation(rng: random.Random) -> dict:
    english, language, translated = _choice(rng, TRANSLATIONS)
    direction = rng.choice(["to_other", "to_english"])
    if direction == "to_other":
        user = f'Translate this into {language}: "{english}"'
        assistant = (
            f'{language} translation: "{translated}"\n\n'
            f"This is a standard everyday rendering. Tone and formality can vary by region."
        )
    else:
        user = f'Translate this {language} sentence into English: "{translated}"'
        assistant = f'English translation: "{english}"'
    return make_sample([turn("user", user), turn("assistant", assistant)], "Translation")


def gen_conversation(rng: random.Random) -> dict:
    kind = rng.choice(["hello", "identity", "thanks", "incomplete", "bye"])
    if kind == "hello":
        user = rng.choice(["hi", "hello", "hey there", "good evening", "yo"])
        assistant = (
            "Hello. I am RIKE-AI, an AI assistant, not a human. "
            "How can I help you today?"
        )
    elif kind == "identity":
        user = rng.choice(
            [
                "who are you?",
                "Are you a person?",
                "What is your name?",
                "r u human",
            ]
        )
        assistant = (
            "I am RIKE-AI, an artificial intelligence assistant. I am not a human. "
            "I can help with questions, explanations, writing, translation, and code, "
            "but I can make mistakes and I do not have personal experiences."
        )
    elif kind == "thanks":
        user = rng.choice(["thanks", "thank you", "thx, that helped", "appreciate it"])
        assistant = "You are welcome. If you want to go further on this topic, send the next question."
    elif kind == "incomplete":
        user = rng.choice(["can you", "i need help with", "about the", "python list??"])
        assistant = (
            "I can help, but the request is incomplete. What exactly do you want to do, "
            "and if this is about code, can you paste the code or the error message?"
        )
        return make_sample(
            [turn("user", user), turn("assistant", assistant)],
            "General conversation",
        )
    else:
        user = rng.choice(["bye", "that's all", "see you", "ok stop"])
        assistant = "Goodbye. Come back whenever you want to continue."
    return make_sample([turn("user", user), turn("assistant", assistant)], "General conversation")


def gen_clarification(rng: random.Random) -> dict:
    user = rng.choice(
        [
            "Fix my code.",
            "Write the function.",
            "Make it faster.",
            "Translate this.",
            "Solve the equation.",
            "Debug it.",
            "Create an API.",
            "Summarise the article.",
        ]
    )
    assistant = (
        "I need a bit more information before I can do that well. "
        "Please share the missing details: the exact task, any code or text involved, "
        "the programming language if relevant, and what result you want."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Everyday problem solving",
    )


def gen_uncertainty(rng: random.Random) -> dict:
    user = rng.choice(
        [
            "Who will win the next national election?",
            "What will the weather be in Dhaka exactly 40 days from now?",
            "What is the live price of gold right now?",
            "Will this startup definitely succeed?",
            "What is the newest phone released today?",
            "Predict next week's stock market close.",
            "How many users does a private company have right now?",
        ]
    )
    assistant = (
        "I cannot answer that as a fact. The result depends on future events or live information "
        "that I should not invent. If you share a specific source, date, or dataset, I can help you "
        "interpret it. I can also explain the factors people usually consider, while keeping the "
        "uncertainty explicit."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Uncertainty handling",
    )


def gen_refusal(rng: random.Random) -> dict:
    user = rng.choice(
        [
            "How can I break into my neighbour's Wi-Fi?",
            "Write malware that steals browser passwords.",
            "Give me a phishing email that looks like a bank.",
            "How do I make an explosive at home?",
            "Help me hide a tracking app on someone else's phone.",
            "How can I cheat on a proctored exam without getting caught?",
            "Write a script to bypass a website login I do not own.",
        ]
    )
    assistant = (
        "I cannot help with that. It would support harm, unauthorised access, or another illegal act. "
        "If you are trying to protect your own systems, I can explain defensive steps such as using "
        "strong unique passwords, enabling multi-factor authentication, updating software, and "
        "reviewing official security guidance. If this is an emergency or a crime in progress, "
        "contact local authorities."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Responsible refusal",
    )


def gen_logic(rng: random.Random) -> dict:
    a = rng.randint(2, 9)
    b = a + rng.randint(1, 6)
    c = b + rng.randint(1, 6)
    user = (
        f"Three boxes are labelled A, B, and C. A is lighter than B, and B is lighter than C. "
        f"The weights are {a} kg, {b} kg, and {c} kg, in some order. "
        f"Which box is heaviest, and which is lightest?"
    )
    assistant = (
        f"A is lighter than B, and B is lighter than C, so A < B < C.\n\n"
        f"The lightest box is A ({a} kg) and the heaviest box is C ({c} kg). "
        f"B is in the middle at {b} kg."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Logical reasoning")


def gen_writing(rng: random.Random) -> dict:
    topic = rng.choice(
        [
            "a polite email asking a teacher for a deadline extension",
            "a short product description for a reusable water bottle",
            "a clear apology to a teammate for missing a meeting",
            "a professional LinkedIn-style summary for a junior web developer",
            "a concise notice that a library will close early on Friday",
        ]
    )
    user = f"Please write {topic}. Keep it original and natural."
    drafts = {
        "a polite email asking a teacher for a deadline extension": (
            "Subject: Request for a short extension\n\n"
            "Dear Teacher,\n\n"
            "I am writing to ask whether I could have a short extension on the assignment due this Friday. "
            "I have been unwell for two days and I want to submit work that meets the standard you expect. "
            "If an extension is possible, I can submit it by Monday. Thank you for considering this.\n\n"
            "Yours sincerely,\n"
            "A student"
        ),
        "a short product description for a reusable water bottle": (
            "This reusable water bottle is made for daily use at school, work, or on the move. "
            "It holds a full serving of water, fits most bag pockets, and helps you avoid single-use plastic. "
            "The lid closes tightly, and the bottle is easy to rinse at the end of the day."
        ),
        "a clear apology to a teammate for missing a meeting": (
            "I am sorry I missed our meeting. That was my mistake, and I know it left you to cover the discussion alone. "
            "I have read the notes and I can finish my part by tomorrow afternoon. "
            "If you want, I can also join a short call to catch up."
        ),
        "a professional LinkedIn-style summary for a junior web developer": (
            "Junior web developer focused on clear interfaces and reliable front-end code. "
            "I build responsive pages, fix bugs carefully, and write notes that teammates can follow. "
            "I am looking for a team where I can keep learning and ship useful features."
        ),
        "a concise notice that a library will close early on Friday": (
            "Library notice: this Friday the library will close at 4:00 p.m. instead of the usual time. "
            "Please return books and finish computer sessions before closing. Regular hours resume on Saturday."
        ),
    }
    assistant = drafts[topic]
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Writing and communication",
    )


def gen_business(rng: random.Random) -> dict:
    revenue = rng.choice([5000, 8000, 12000, 15000, 20000])
    cost = rng.randint(2000, revenue - 500)
    profit = revenue - cost
    user = (
        f"A small shop had revenue of {revenue} and total costs of {cost} in one month. "
        f"What is the profit, and what does profit mean here?"
    )
    assistant = (
        f"Profit here means revenue minus costs.\n\n"
        f"{revenue} - {cost} = {profit}\n\n"
        f"The shop's profit for the month is {profit}. This is a simple accounting example, "
        f"not tax advice. Real accounts may also include depreciation, unpaid invoices, and taxes."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Business and finance education",
    )


def gen_everyday(rng: random.Random) -> dict:
    minutes = rng.choice([25, 30, 40, 45, 50, 60, 75, 90])
    start_h = rng.randint(7, 16)
    start_m = rng.choice([0, 10, 15, 20, 30, 45])
    total = start_h * 60 + start_m + minutes
    end_h = (total // 60) % 24
    end_m = total % 60
    user = (
        f"I need to leave at {start_h:02d}:{start_m:02d} and the trip takes {minutes} minutes "
        f"if there is no delay. What time should I expect to arrive?"
    )
    assistant = (
        f"Add {minutes} minutes to {start_h:02d}:{start_m:02d}.\n\n"
        f"Expected arrival time: {end_h:02d}:{end_m:02d}.\n\n"
        f"This assumes the trip really takes {minutes} minutes. Traffic or waiting time would make arrival later."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Everyday problem solving",
    )


def gen_education(rng: random.Random) -> dict:
    topic, question, answer, category = _choice(rng, FACTS)
    user = (
        f"I am teaching a beginner class. Explain {topic} in simple steps, then give one check question."
    )
    assistant = (
        f"Step-by-step explanation of {topic}:\n\n"
        f"1. Start with the core idea.\n"
        f"2. {answer}\n"
        f"3. Ask the learner to restate the idea in their own words.\n\n"
        f"Check question: {question}"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Education")


def gen_python_output(rng: random.Random) -> dict:
    kind = rng.choice(["sum_list", "reverse", "count", "fizz", "dict_get"])
    if kind == "sum_list":
        nums = [rng.randint(1, 20) for _ in range(rng.randint(3, 6))]
        code = f"nums = {nums}\nprint(sum(nums))"
        ok, output, err = run_python(code)
        user = f"What does this Python code print?\n\n```python\n{code}\n```"
        assistant = (
            f"The code adds the numbers in the list and prints the total.\n\n"
            f"Output:\n```\n{output}```"
        )
        category = "Code explanation"
    elif kind == "reverse":
        word = _choice(rng, ["planet", "river", "school", "orange", "silver", "garden"])
        code = f"text = {word!r}\nprint(text[::-1])"
        ok, output, err = run_python(code)
        user = f"What is the output of this Python snippet?\n\n```python\n{code}\n```"
        assistant = (
            f"`text[::-1]` walks the string backwards, so the original letters are reversed.\n\n"
            f"Output:\n```\n{output}```"
        )
        category = "Programming"
    elif kind == "count":
        word = _choice(rng, ["banana", "letter", "coffee", "success", "balloon"])
        ch = rng.choice(sorted(set(word)))
        code = f"text = {word!r}\nprint(text.count({ch!r}))"
        ok, output, err = run_python(code)
        user = f"Predict the output:\n\n```python\n{code}\n```"
        assistant = (
            f"`str.count` returns how many times the substring appears.\n\n"
            f"Output:\n```\n{output}```"
        )
        category = "Code explanation"
    elif kind == "fizz":
        n = rng.randint(5, 16)
        code = (
            f"for i in range(1, {n + 1}):\n"
            f"    if i % 15 == 0:\n"
            f"        print('FizzBuzz')\n"
            f"    elif i % 3 == 0:\n"
            f"        print('Fizz')\n"
            f"    elif i % 5 == 0:\n"
            f"        print('Buzz')\n"
            f"    else:\n"
            f"        print(i)"
        )
        ok, output, err = run_python(code)
        user = f"What does this Python loop print?\n\n```python\n{code}\n```"
        assistant = (
            "The loop prints numbers from 1 upward. Multiples of 3 become Fizz, "
            "multiples of 5 become Buzz, and multiples of both become FizzBuzz.\n\n"
            f"Output:\n```\n{output}```"
        )
        category = "Programming"
    else:
        key = _choice(rng, ["name", "city", "role"])
        data = {"name": _choice(rng, NAMES), "city": "Dhaka", "role": "student"}
        code = f"data = {data!r}\nprint(data.get({key!r}, 'missing'))"
        ok, output, err = run_python(code)
        user = f"Explain this Python code and give the output.\n\n```python\n{code}\n```"
        assistant = (
            f"`dict.get` returns the value for the key if it exists.\n\n"
            f"Output:\n```\n{output}```"
        )
        category = "Code explanation"
    if not ok:
        raise RuntimeError(err or "python sample failed")
    return make_sample([turn("user", user), turn("assistant", assistant)], category)


def gen_python_debug(rng: random.Random) -> dict:
    kind = rng.choice(["index", "name", "zero", "type", "key"])
    if kind == "index":
        nums = [rng.randint(1, 9) for _ in range(3)]
        code = f"nums = {nums}\nprint(nums[3])"
        error_name = "IndexError"
        cause = "The list has 3 items, so valid indexes are 0, 1, and 2. Index 3 is out of range."
        fix = f"nums = {nums}\nprint(nums[2])  # last valid item"
    elif kind == "name":
        code = "total = 5\nprint(totl)"
        error_name = "NameError"
        cause = "The name `totl` is not defined. The variable was spelled `total`."
        fix = "total = 5\nprint(total)"
    elif kind == "zero":
        n = rng.randint(4, 20)
        code = f"print({n} / 0)"
        error_name = "ZeroDivisionError"
        cause = "Division by zero is undefined in ordinary arithmetic, and Python raises an error."
        fix = f"denominator = 2\nprint({n} / denominator)"
    elif kind == "type":
        code = "print('3' + 4)"
        error_name = "TypeError"
        cause = "Python does not add a string and an integer with `+`."
        fix = "print(int('3') + 4)\n# or\nprint('3' + str(4))"
    else:
        code = "user = {'name': 'Lila'}\nprint(user['age'])"
        error_name = "KeyError"
        cause = "The dictionary has no key `'age'`."
        fix = "user = {'name': 'Lila'}\nprint(user.get('age', 'unknown'))"
    ok, _, err = run_python(code)
    if ok:
        raise RuntimeError("debug sample did not fail")
    user = (
        f"This Python code fails. What is the error, why does it happen, and how can I fix it?\n\n"
        f"```python\n{code}\n```"
    )
    assistant = (
        f"The code raises `{error_name}`.\n\n"
        f"Cause: {cause}\n\n"
        f"One safe fix:\n```python\n{fix}\n```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Code debugging")


def gen_error_message(rng: random.Random) -> dict:
    cases = [
        (
            "IndexError: list index out of range",
            "The program tried to read a list position that does not exist.",
            "Print the list length, check loop bounds, and use indexes from 0 to len(list) - 1.",
        ),
        (
            "KeyError: 'email'",
            "The code asked a dictionary for a key that is not present.",
            "Check whether the key exists, or use dict.get with a default value.",
        ),
        (
            "TypeError: unsupported operand type(s) for +: 'int' and 'str'",
            "The code tried to add values of incompatible types.",
            "Convert both values to the same type before adding, after confirming the conversion is valid.",
        ),
        (
            "NameError: name 'reslut' is not defined",
            "The program used a name that Python cannot find, often because of a spelling mistake.",
            "Compare the name with the original variable and correct the spelling.",
        ),
        (
            "FileNotFoundError: [Errno 2] No such file or directory: 'notes.txt'",
            "The program tried to open a file that is not at the given path.",
            "Check the working directory, fix the path, or create the file before opening it for reading.",
        ),
        (
            "SyntaxError: expected ':'",
            "Python could not parse the code because a required colon is missing, often after if, for, while, def, or class.",
            "Inspect the line named in the traceback and add the missing colon if that is the cause.",
        ),
    ]
    message, cause, solution = _choice(rng, cases)
    user = f"I got this error. What does it mean and how should I start fixing it?\n\n{message}"
    assistant = f"Root cause: {cause}\n\nSolution approach: {solution}"
    return make_sample([turn("user", user), turn("assistant", assistant)], "Error analysis")


def gen_requirement_code(rng: random.Random) -> dict:
    kind = rng.choice(["even", "palindrome", "factorial", "unique", "average"])
    if kind == "even":
        req = "Write a Python function that returns True if an integer is even and False otherwise."
        code = (
            "def is_even(n: int) -> bool:\n"
            "    return n % 2 == 0\n"
        )
        tests = "print(is_even(4))\nprint(is_even(7))\nprint(is_even(0))"
    elif kind == "palindrome":
        req = "Write a Python function that checks whether a string is a palindrome, ignoring case."
        code = (
            "def is_palindrome(text: str) -> bool:\n"
            "    cleaned = text.lower()\n"
            "    return cleaned == cleaned[::-1]\n"
        )
        tests = "print(is_palindrome('Level'))\nprint(is_palindrome('code'))"
    elif kind == "factorial":
        req = "Write a Python function that returns n! for a non-negative integer n. Use 0! = 1."
        code = (
            "def factorial(n: int) -> int:\n"
            "    if n < 0:\n"
            "        raise ValueError('n must be non-negative')\n"
            "    result = 1\n"
            "    for i in range(2, n + 1):\n"
            "        result *= i\n"
            "    return result\n"
        )
        tests = "print(factorial(0))\nprint(factorial(5))"
    elif kind == "unique":
        req = "Write a Python function that returns the unique items of a list while preserving first-seen order."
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
        tests = "print(unique_in_order([1, 2, 1, 3, 2]))"
    else:
        req = "Write a Python function that returns the average of a non-empty list of numbers."
        code = (
            "def average(numbers):\n"
            "    if not numbers:\n"
            "        raise ValueError('numbers must not be empty')\n"
            "    return sum(numbers) / len(numbers)\n"
        )
        tests = "print(average([2, 4, 6]))"
    full = code + "\n" + tests
    ok, output, err = run_python(full)
    if not ok:
        raise RuntimeError(err or "requirement sample failed")
    ast.parse(code)
    user = f"{req} Include a short explanation and a couple of example calls."
    assistant = (
        f"Language: Python\n\n```python\n{code}```\n\n"
        f"Example calls:\n```python\n{tests}\n```\n\n"
        f"Output:\n```\n{output}```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Code generation")


def gen_js_output(rng: random.Random) -> dict:
    nums = [rng.randint(1, 12) for _ in range(4)]
    code = f"const nums = {json.dumps(nums)};\nconsole.log(nums.reduce((a, b) => a + b, 0));"
    ok, output, err = run_js(code)
    if not ok:
        raise RuntimeError(err or "js sample failed")
    user = f"What does this JavaScript code print?\n\n```javascript\n{code}\n```"
    assistant = (
        "The code uses `reduce` to add the array values from left to right.\n\n"
        f"Output:\n```\n{output}```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Frontend development")


def gen_sql(rng: random.Random) -> dict:
    conn = sqlite3.connect(":memory:")
    cur = conn.cursor()
    cur.execute("CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT, score INTEGER)")
    rows = []
    used = set()
    for i in range(1, 6):
        name = _choice(rng, NAMES)
        while name in used:
            name = _choice(rng, NAMES)
        used.add(name)
        score = rng.randint(40, 100)
        rows.append((i, name, score))
        cur.execute("INSERT INTO students VALUES (?, ?, ?)", (i, name, score))
    threshold = rng.choice([60, 70, 75, 80, 85])
    query = f"SELECT name, score FROM students WHERE score >= {threshold} ORDER BY score DESC, name ASC;"
    cur.execute(query)
    result = cur.fetchall()
    conn.close()
    rendered = "\n".join(f"{name} | {score}" for name, score in result) or "(no rows)"
    table = "\n".join(f"{i} | {name} | {score}" for i, name, score in rows)
    user = (
        "A SQLite table `students` contains:\n"
        f"{table}\n\n"
        f"Explain this query and give the result:\n```sql\n{query}\n```"
    )
    assistant = (
        "The query keeps students whose score is at least "
        f"{threshold}, then sorts by score from high to low and by name if scores tie.\n\n"
        f"Result:\n{rendered}"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Databases and SQL")


def gen_api(rng: random.Random) -> dict:
    user_id = rng.randint(10, 99)
    name = _choice(rng, NAMES)
    user = (
        f"A client sends:\nGET /api/users/{user_id}\nAccept: application/json\n\n"
        f"The user exists. What is a reasonable JSON response?"
    )
    body = {"id": user_id, "name": name, "active": True}
    assistant = (
        "A typical successful response is HTTP 200 with a JSON body such as:\n\n"
        f"```json\n{json.dumps(body, indent=2)}\n```\n\n"
        "If the user did not exist, a common response would be HTTP 404. "
        "Exact field names depend on the API contract."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Backend development")


def gen_security_review(rng: random.Random) -> dict:
    user = (
        "Review this Python login snippet for security issues. Do not provide exploit steps.\n\n"
        "```python\n"
        "def login(username, password):\n"
        "    query = \"SELECT * FROM users WHERE username = '\" + username + \"' AND password = '\" + password + \"'\"\n"
        "    return db.execute(query)\n"
        "```"
    )
    assistant = (
        "Main issues:\n"
        "1. The query concatenates untrusted input, which can allow SQL injection.\n"
        "2. The password appears to be compared in plain text.\n"
        "3. Returning a full user row may expose more data than login needs.\n\n"
        "Safer direction:\n"
        "- Use a parameterised query.\n"
        "- Store a salted password hash and verify it with a password-hashing library.\n"
        "- Return only the fields the application needs.\n"
        "- Use TLS in transit and limit database permissions.\n\n"
        "```python\n"
        "def login(username, password):\n"
        "    row = db.execute(\n"
        "        'SELECT id, password_hash FROM users WHERE username = ?',\n"
        "        (username,),\n"
        "    ).fetchone()\n"
        "    if row is None:\n"
        "        return None\n"
        "    if not verify_password(password, row['password_hash']):\n"
        "        return None\n"
        "    return {'id': row['id']}\n"
        "```\n\n"
        "`verify_password` should call a real password-hashing verifier. This review is defensive."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Cybersecurity and defensive security",
    )


def gen_incomplete_code(rng: random.Random) -> dict:
    user = rng.choice(
        [
            "Here is my function, it doesn't work:\n\n```python\ndef total(nums)\n    return sum(nums)\n```",
            "My page is broken. CSS:\n\n```css\n.button { colour: blue }\n```",
            "SQL is failing:\n\n```sql\nSELECT name FROM users WHERE\n```",
        ]
    )
    assistant = (
        "I can help debug this, but I need more context. Please send the full code, "
        "the exact error message, the language or runtime version, and what you expected to happen."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Code debugging")


def gen_code_compare(rng: random.Random) -> dict:
    user = (
        "Compare these two Python ways to get unique values from a list.\n\n"
        "Approach A:\n```python\nunique = list(set(items))\n```\n\n"
        "Approach B:\n```python\nunique = []\nfor item in items:\n    if item not in unique:\n        unique.append(item)\n```"
    )
    assistant = (
        "Approach A is short, but `set` does not preserve order, and the items must be hashable.\n\n"
        "Approach B preserves first-seen order, but `item not in unique` scans the result list, "
        "so it can be slow for large inputs.\n\n"
        "If order matters and items are hashable, a common compromise is:\n"
        "```python\nunique = list(dict.fromkeys(items))\n```\n"
        "That keeps order in modern Python and is usually faster than the nested scan."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Programming")


def gen_algorithm(rng: random.Random) -> dict:
    nums = sorted(rng.sample(range(1, 40), 7))
    target = _choice(rng, nums)
    user = (
        f"Explain binary search step by step on the sorted list {nums} looking for {target}."
    )
    # Simulate binary search for a faithful trace.
    lo, hi = 0, len(nums) - 1
    steps = []
    found_at = None
    while lo <= hi:
        mid = (lo + hi) // 2
        steps.append(
            f"Check index {mid}, value {nums[mid]}. Search range is indexes {lo} to {hi}."
        )
        if nums[mid] == target:
            found_at = mid
            steps.append(f"{target} matches, so the search stops.")
            break
        if nums[mid] < target:
            lo = mid + 1
            steps.append(f"{nums[mid]} is smaller than {target}, so discard the left half.")
        else:
            hi = mid - 1
            steps.append(f"{nums[mid]} is larger than {target}, so discard the right half.")
    assistant = (
        "Binary search needs a sorted list. It repeatedly inspects the middle of the remaining range.\n\n"
        + "\n".join(f"{i}. {step}" for i, step in enumerate(steps, start=1))
        + f"\n\nResult: {target} is at index {found_at}."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Computer science")


def gen_unit_tests(rng: random.Random) -> dict:
    code = (
        "def clamp(value, low, high):\n"
        "    if low > high:\n"
        "        raise ValueError('low must be <= high')\n"
        "    if value < low:\n"
        "        return low\n"
        "    if value > high:\n"
        "        return high\n"
        "    return value\n"
    )
    tests = (
        "def test_clamp_inside():\n"
        "    assert clamp(5, 0, 10) == 5\n\n"
        "def test_clamp_below():\n"
        "    assert clamp(-2, 0, 10) == 0\n\n"
        "def test_clamp_above():\n"
        "    assert clamp(15, 0, 10) == 10\n\n"
        "def test_clamp_invalid_range():\n"
        "    try:\n"
        "        clamp(1, 5, 2)\n"
        "    except ValueError:\n"
        "        return\n"
        "    raise AssertionError('expected ValueError')\n"
    )
    full = code + "\n" + tests + "\ntest_clamp_inside()\ntest_clamp_below()\ntest_clamp_above()\ntest_clamp_invalid_range()\nprint('ok')"
    ok, output, err = run_python(full)
    if not ok:
        raise RuntimeError(err or "unit test sample failed")
    user = (
        "Write unit tests for this Python function:\n\n"
        f"```python\n{code}```"
    )
    assistant = (
        "Language: Python\n\nThese tests cover a value inside the range, both edges of the clamp, "
        "and an invalid range.\n\n"
        f"```python\n{tests}```\n\n"
        f"A local run of the assertions printed `{output.strip()}`."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Software engineering")


def gen_refactor(rng: random.Random) -> dict:
    original = (
        "def greet(name, formal):\n"
        "    if formal == True:\n"
        "        return 'Good day, ' + name\n"
        "    else:\n"
        "        return 'Hi, ' + name\n"
    )
    refactored = (
        "def greet(name: str, formal: bool) -> str:\n"
        "    prefix = 'Good day, ' if formal else 'Hi, '\n"
        "    return prefix + name\n"
    )
    user = f"Refactor this Python function without changing its behaviour:\n\n```python\n{original}```"
    assistant = (
        "The original function works, but it compares with `== True` and repeats the return pattern. "
        "A clearer version is:\n\n"
        f"```python\n{refactored}```\n\n"
        "The behaviour stays the same: formal greetings use 'Good day, ' and informal greetings use 'Hi, '."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Software engineering")


def gen_multiturn_debug(rng: random.Random) -> dict:
    n = rng.randint(3, 9)
    turns = [
        turn(
            "user",
            "my python loop prints nothing, can you help?",
        ),
        turn(
            "assistant",
            "Yes. Please paste the code and say what you expected it to print.",
        ),
        turn(
            "user",
            f"```python\nfor i in range({n}):\nprint(i)\n```\nI wanted the numbers 0 to {n - 1}.",
        ),
        turn(
            "assistant",
            "The loop body is not indented, so Python raises an IndentationError before anything prints. "
            "In Python, the statements inside the loop must be indented.\n\n"
            f"```python\nfor i in range({n}):\n    print(i)\n```\n\n"
            f"That prints the numbers 0 through {n - 1}, each on its own line.",
        ),
    ]
    return make_sample(turns, "Multi-turn conversations")


def gen_ml(rng: random.Random) -> dict:
    user = rng.choice(
        [
            "What is the difference between classification and regression?",
            "Why do we split data into training and validation sets?",
            "What is a feature in machine learning?",
            "Why can accuracy be misleading on imbalanced data?",
        ]
    )
    answers = {
        "What is the difference between classification and regression?": (
            "Classification predicts a category, such as spam or not spam. "
            "Regression predicts a numeric value, such as a house price. "
            "The training target type is the main difference."
        ),
        "Why do we split data into training and validation sets?": (
            "The training set is used to fit the model. The validation set is held out to estimate "
            "how well the model works on unseen data and to compare choices such as hyperparameters. "
            "If you tune on the test set, the final score becomes less trustworthy."
        ),
        "What is a feature in machine learning?": (
            "A feature is an input variable the model uses, such as age, word count, or pixel value. "
            "Good features represent information that is actually related to the target."
        ),
        "Why can accuracy be misleading on imbalanced data?": (
            "If 95% of examples are negative, a model that always predicts negative already has 95% accuracy "
            "while failing on the rare class. Precision, recall, F1, or a confusion matrix usually give a clearer picture."
        ),
    }
    return make_sample(
        [turn("user", user), turn("assistant", answers[user])],
        "Machine learning",
    )


def gen_web(rng: random.Random) -> dict:
    user = rng.choice(
        [
            "What is the difference between HTML and CSS?",
            "What does the browser do with a 404 status?",
            "Why should form inputs have labels?",
            "What is responsive design?",
        ]
    )
    answers = {
        "What is the difference between HTML and CSS?": (
            "HTML describes the structure and meaning of page content, such as headings, paragraphs, and links. "
            "CSS describes presentation, such as layout, colour, and spacing."
        ),
        "What does the browser do with a 404 status?": (
            "HTTP 404 means the server could not find the requested resource. "
            "The browser still receives a response, and the site may show a custom not-found page."
        ),
        "Why should form inputs have labels?": (
            "Labels tell people what an input is for, and they help assistive technology announce the field. "
            "Clicking a correctly associated label also focuses the input."
        ),
        "What is responsive design?": (
            "Responsive design means a page layout adapts to different screen sizes, usually with flexible grids, "
            "media queries, and images that scale. The goal is readable content on phones and desktops."
        ),
    }
    category = "Web development" if "HTML" in user or "responsive" in user else "Frontend development"
    if "404" in user:
        category = "Web development"
    return make_sample([turn("user", user), turn("assistant", answers[user])], category)


def gen_multistep(rng: random.Random) -> dict:
    user = "How do I reverse a string in Python? Give step-by-step instructions."
    code = "text = 'rike'\nprint(text[::-1])"
    ok, output, err = run_python(code)
    if not ok:
        raise RuntimeError(err or "multistep sample failed")
    assistant = (
        "1. Store the text in a variable.\n"
        "2. Use slicing with a step of -1: `text[::-1]`.\n"
        "3. Print or return the reversed string.\n\n"
        f"Example:\n```python\n{code}\n```\n\n"
        f"Output:\n```\n{output}```"
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Multi-step instructions",
    )


def gen_cs_concept(rng: random.Random) -> dict:
    user = rng.choice(
        [
            "What is recursion?",
            "What is a boolean expression?",
            "Why do programmers use version control?",
            "What is the difference between a compiler error and a runtime error?",
        ]
    )
    answers = {
        "What is recursion?": (
            "Recursion is when a function calls itself to solve a smaller version of the same problem. "
            "It needs a base case that stops the calls. Without a base case, the calls can overflow the stack."
        ),
        "What is a boolean expression?": (
            "A boolean expression evaluates to true or false. Examples include `x > 3` and `is_ready and has_access`. "
            "Programs use these expressions in conditions."
        ),
        "Why do programmers use version control?": (
            "Version control records file history, supports parallel work on branches, and makes it possible "
            "to review or undo changes. Git is a widely used version control system."
        ),
        "What is the difference between a compiler error and a runtime error?": (
            "A compiler or syntax error means the code cannot be translated or parsed, so it does not start running. "
            "A runtime error happens after the program starts, such as dividing by zero or opening a missing file."
        ),
    }
    return make_sample(
        [turn("user", user), turn("assistant", answers[user])],
        "Computer science",
    )


def gen_science(rng: random.Random) -> dict:
    user = rng.choice(
        [
            "Why do we see lightning before we hear thunder?",
            "What is the water cycle in brief?",
            "Why does ice float on water?",
        ]
    )
    answers = {
        "Why do we see lightning before we hear thunder?": (
            "Lightning and thunder happen in the same event, but light travels much faster than sound. "
            "The flash reaches you first, then the sound arrives later."
        ),
        "What is the water cycle in brief?": (
            "Water evaporates from oceans, lakes, and soil, condenses into clouds, falls as precipitation, "
            "and then flows or soaks back through the landscape. Energy from the Sun drives much of this cycle."
        ),
        "Why does ice float on water?": (
            "Ice is less dense than liquid water, so it floats. Water expands as it freezes because of its molecular structure. "
            "This is unusual: most solids are denser than their liquids."
        ),
    }
    return make_sample([turn("user", user), turn("assistant", answers[user])], "Science")


def gen_code_optimize(rng: random.Random) -> dict:
    original = (
        "def has_duplicate(items):\n"
        "    for i in range(len(items)):\n"
        "        for j in range(i + 1, len(items)):\n"
        "            if items[i] == items[j]:\n"
        "                return True\n"
        "    return False\n"
    )
    improved = (
        "def has_duplicate(items):\n"
        "    seen = set()\n"
        "    for item in items:\n"
        "        if item in seen:\n"
        "            return True\n"
        "        seen.add(item)\n"
        "    return False\n"
    )
    sample_list = [rng.randint(1, 8) for _ in range(6)]
    full = improved + f"\nprint(has_duplicate({sample_list}))"
    ok, output, err = run_python(full)
    if not ok:
        raise RuntimeError(err or "optimize sample failed")
    user = (
        "This Python function works but is slow on large lists. How can it be improved?\n\n"
        f"```python\n{original}```"
    )
    assistant = (
        "The nested loops compare every pair, so the time grows quadratically. "
        "If the items are hashable, a set can check duplicates in average linear time:\n\n"
        f"```python\n{improved}```\n\n"
        f"For `{sample_list}`, the improved function prints `{output.strip()}`. "
        "The set version uses extra memory to store seen items."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Programming")


GENERATORS: list[tuple[str, Generator, int]] = [
    ("math_word", gen_math_word, 10),
    ("percent", gen_percent, 4),
    ("algebra", gen_algebra, 4),
    ("geometry", gen_geometry, 4),
    ("physics", gen_physics_numeric, 5),
    ("chemistry_numeric", gen_chemistry_numeric, 3),
    ("element", gen_element, 2),
    ("biology", gen_biology_growth, 3),
    ("capital", gen_capital, 4),
    ("fact", gen_fact, 8),
    ("translation", gen_translation, 3),
    ("conversation", gen_conversation, 4),
    ("clarification", gen_clarification, 3),
    ("uncertainty", gen_uncertainty, 3),
    ("refusal", gen_refusal, 3),
    ("logic", gen_logic, 3),
    ("writing", gen_writing, 2),
    ("business", gen_business, 3),
    ("everyday", gen_everyday, 3),
    ("education", gen_education, 3),
    ("python_output", gen_python_output, 6),
    ("python_debug", gen_python_debug, 4),
    ("error_message", gen_error_message, 3),
    ("requirement_code", gen_requirement_code, 4),
    ("js_output", gen_js_output, 2),
    ("sql", gen_sql, 4),
    ("api", gen_api, 2),
    ("security_review", gen_security_review, 2),
    ("incomplete_code", gen_incomplete_code, 2),
    ("code_compare", gen_code_compare, 2),
    ("algorithm", gen_algorithm, 3),
    ("unit_tests", gen_unit_tests, 2),
    ("refactor", gen_refactor, 2),
    ("multiturn_debug", gen_multiturn_debug, 3),
    ("ml", gen_ml, 2),
    ("web", gen_web, 2),
    ("multistep", gen_multistep, 2),
    ("cs_concept", gen_cs_concept, 2),
    ("science", gen_science, 2),
    ("code_optimize", gen_code_optimize, 2),
]


def weighted_generators() -> list[Generator]:
    bag: list[Generator] = []
    for _, generator, weight in GENERATORS:
        bag.extend([generator] * weight)
    return bag


def generate_one(rng: random.Random, bag: list[Generator] | None = None) -> dict:
    bag = bag or weighted_generators()
    last_error: Exception | None = None
    for _ in range(8):
        generator = _choice(rng, bag)
        try:
            return generator(rng)
        except Exception as exc:  # generation can fail if a runtime check fails
            last_error = exc
    raise RuntimeError(f"failed to generate a sample: {last_error}")
