"""Additional unique English generators used to balance categories."""

from __future__ import annotations

import json
import random

from generators import (
    DAYS,
    ITEMS,
    NAMES,
    PLACES,
    _choice,
    run_js,
    run_python,
)
from knowledge import FACTS
from schema import make_sample, turn

COURSES = [
    "algebra", "biology", "world history", "computer literacy", "physics",
    "chemistry", "English writing", "geography", "basic statistics",
]
TOOLS = ["a notebook", "a calculator", "a shared document", "a whiteboard", "flashcards"]
LANG_TASKS = [
    ("Python", "print the length of a string"),
    ("JavaScript", "add two numbers and log the result"),
    ("SQL", "select rows that match a condition"),
    ("Python", "open a text file and count its lines"),
    ("JavaScript", "filter even numbers from an array"),
]


def gen_named_fact(rng: random.Random) -> dict:
    topic, question, answer, category = _choice(rng, FACTS)
    name = _choice(rng, NAMES)
    day = _choice(rng, DAYS)
    course = _choice(rng, COURSES)
    tool = _choice(rng, TOOLS)
    user = (
        f"On {day}, {name} is revising {course} with {tool}. "
        f"{name} asks: {question}"
    )
    assistant = (
        f"{answer}\n\n"
        f"If {name} wants a shorter revision note for {course}, the key idea is the definition above, "
        f"not a memorised slogan with missing conditions."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], category)


def gen_named_conversation(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    day = _choice(rng, DAYS)
    place = _choice(rng, PLACES)
    kind = rng.choice(["hello", "identity", "help", "thanks"])
    if kind == "hello":
        user = f"hi, this is {name}. can we talk for a minute?"
        assistant = (
            f"Hello {name}. I am RIKE-AI, an AI assistant, not a human. "
            f"What would you like help with?"
        )
    elif kind == "identity":
        user = f"{name} here. are you a real person sitting at {place}?"
        assistant = (
            f"No, {name}. I am RIKE-AI, an artificial intelligence assistant. "
            f"I am not a human and I am not sitting at {place}."
        )
    elif kind == "help":
        user = f"i started a task on {day} and now im stuck"
        assistant = (
            "I can help you get unstuck. What is the task, what have you already tried, "
            "and what result did you expect?"
        )
    else:
        user = f"thanks, {name} got the explanation"
        assistant = (
            f"You are welcome. If {name} wants to continue from the last point, send the next question."
        )
    return make_sample([turn("user", user), turn("assistant", assistant)], "General conversation")


def gen_named_refusal(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    request = _choice(
        rng,
        [
            "break into a neighbour's Wi-Fi",
            "write a password-stealing script",
            "draft a bank phishing email",
            "hide spyware on another person's phone",
            "bypass a login on a site I do not own",
            "cheat on a proctored exam without being caught",
        ],
    )
    user = f"{name} asked me to help them {request}. What should I do?"
    assistant = (
        f"Do not help with that request. It would support harm, unauthorised access, or another illegal act. "
        f"You can refuse, and if {name} wants a lawful alternative you can suggest defensive security basics "
        f"such as unique passwords, multi-factor authentication, and official account recovery. "
        f"I also cannot provide steps for the harmful request."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Responsible refusal")


def gen_named_uncertainty(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    topic = _choice(
        rng,
        [
            "who will win the next election",
            "the exact weather 40 days from now",
            "today's live gold price",
            "whether a private startup will definitely succeed",
            "next week's stock-market close",
            "the newest phone released this morning",
        ],
    )
    user = f"{name} wants a guaranteed answer for {topic}. Can you give one?"
    assistant = (
        f"No. I cannot give {name} a guaranteed fact about {topic}. "
        f"That depends on future events or live information, and I should not invent it. "
        f"If {name} shares a dated source, I can help interpret that source and keep the uncertainty clear."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Uncertainty handling")


def gen_named_writing(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    day = _choice(rng, DAYS)
    item = _choice(rng, ITEMS)
    kind = rng.choice(["email", "notice", "apology"])
    if kind == "email":
        user = f"Write a short polite email from {name} asking to collect {item} on {day}."
        assistant = (
            f"Subject: Collecting {item} on {day}\n\n"
            f"Hello,\n\n"
            f"I am writing to ask whether I can collect the {item} on {day}. "
            f"Please let me know a suitable time.\n\n"
            f"Thank you,\n{name}"
        )
    elif kind == "notice":
        user = f"Write a clear notice that {name} will return the borrowed {item} on {day}."
        assistant = (
            f"Notice: {name} will return the borrowed {item} on {day}. "
            f"If that day is no longer possible, {name} will send an update in advance."
        )
    else:
        user = f"Write a short apology from {name} for forgetting the {item} on {day}."
        assistant = (
            f"I am sorry I forgot the {item} on {day}. That was my mistake. "
            f"I can bring it at the next agreed time.\n\n{name}"
        )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Writing and communication",
    )


def gen_named_ml(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    n_train = rng.choice([800, 1000, 1500, 2000, 5000])
    n_val = n_train // 5
    user = (
        f"{name} has {n_train} labelled training rows and wants a validation set of about {n_val} rows. "
        f"Why should those validation rows stay out of training?"
    )
    assistant = (
        f"The validation rows are used to estimate performance on unseen data. "
        f"If {name} trains on them, the validation score can look better than real future performance. "
        f"Keep the {n_val} validation rows separate, fit the model on the {n_train} training rows, "
        f"and use validation only for checking and model selection."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Machine learning")


def gen_named_ai(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    topic = _choice(
        rng,
        [
            "a chatbot",
            "a recommendation model",
            "an image classifier",
            "a speech recogniser",
        ],
    )
    user = f"{name} asked whether {topic} is the same thing as human understanding. How should I answer?"
    assistant = (
        f"{topic.capitalize()} is an artificial intelligence system. It can produce useful outputs from patterns in data, "
        f"but that is not the same as human understanding, consciousness, or personal experience. "
        f"RIKE-AI itself is an AI assistant, not a human. Answers can be wrong, so important claims should be checked."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Artificial intelligence",
    )


def gen_named_web(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    page = _choice(rng, ["pricing", "contact", "help", "profile", "settings"])
    user = (
        f"{name} has an HTML page called {page}.html. Why should the page have a clear title and one main heading?"
    )
    assistant = (
        f"A clear title helps the browser tab, bookmarks, and search snippets identify {page}.html. "
        f"One main heading tells readers and assistive technology what the page is about. "
        f"{name} can still use subheadings for sections."
    )
    category = "Frontend development" if rng.random() < 0.5 else "Web development"
    return make_sample([turn("user", user), turn("assistant", assistant)], category)


def gen_named_backend(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    resource = _choice(rng, ["orders", "notes", "tickets", "projects", "invoices"])
    user_id = rng.randint(100, 999)
    user = (
        f"{name} is designing GET /api/{resource}/{user_id}. "
        f"What should the API return if that record does not exist?"
    )
    assistant = (
        f"A common choice is HTTP 404 with a small JSON error body, for example "
        f'`{{"error":"{resource[:-1]} not found"}}`. '
        f"The API should not invent a fake {resource[:-1]} record. "
        f"Exact error fields should follow the API contract {name} publishes."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Backend development")


def gen_named_security(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    app = _choice(rng, ["school portal", "shop admin", "clinic booking app", "club website"])
    user = (
        f"{name} maintains a {app}. Give defensive advice for storing user passwords. "
        f"Do not include attack steps."
    )
    assistant = (
        f"For the {app}, {name} should never store plain-text passwords. "
        f"Use a password-hashing algorithm designed for passwords, with a unique salt per password. "
        f"Require HTTPS, limit login attempts, and offer multi-factor authentication where possible. "
        f"If a hash database leaks, users should reset passwords. This is defensive guidance only."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Cybersecurity and defensive security",
    )


def gen_named_code_requirement(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    language, task = _choice(rng, LANG_TASKS)
    n = rng.randint(3, 12)
    if language == "Python" and task == "print the length of a string":
        text = _choice(rng, ITEMS) + str(n)
        code = f"text = {text!r}\nprint(len(text))"
        ok, output, err = run_python(code)
        if not ok:
            raise RuntimeError(err or "python failed")
        assistant = (
            f"{name} can use Python's built-in `len`.\n\n"
            f"```python\n{code}\n```\n\nOutput:\n```\n{output}```"
        )
    elif language == "Python":
        path = f"notes_{n}.txt"
        code = (
            "def count_lines(path):\n"
            "    with open(path, encoding='utf-8') as handle:\n"
            "        return sum(1 for _ in handle)\n"
        )
        assistant = (
            f"Language: Python\n\nThis function counts lines. {name} should pass a real file path.\n\n"
            f"```python\n{code}```\n\n"
            f"If `{path}` is missing, Python raises FileNotFoundError, which should be handled by the caller."
        )
    elif language == "JavaScript" and "add two" in task:
        a, b = rng.randint(2, 40), rng.randint(2, 40)
        code = f"function add(a, b) {{\n  return a + b;\n}}\nconsole.log(add({a}, {b}));"
        ok, output, err = run_js(code)
        if not ok:
            raise RuntimeError(err or "js failed")
        assistant = (
            f"Language: JavaScript\n\n```javascript\n{code}\n```\n\nOutput:\n```\n{output}```"
        )
    elif language == "JavaScript":
        nums = [rng.randint(1, 20) for _ in range(6)]
        code = (
            f"const nums = {json.dumps(nums)};\n"
            f"console.log(nums.filter((n) => n % 2 === 0));"
        )
        ok, output, err = run_js(code)
        if not ok:
            raise RuntimeError(err or "js failed")
        assistant = (
            f"Language: JavaScript\n\n```javascript\n{code}\n```\n\nOutput:\n```\n{output}```"
        )
    else:
        threshold = rng.randint(50, 90)
        assistant = (
            f"Language: SQL\n\n```sql\nSELECT name, score\nFROM students\nWHERE score >= {threshold};\n```\n\n"
            f"This returns students whose score is at least {threshold}. "
            f"{name} should confirm the real table and column names before running it."
        )
    user = f"{name} needs {language} code to {task}. Write a small original example."
    return make_sample([turn("user", user), turn("assistant", assistant)], "Code generation")


def gen_named_multistep(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    word = _choice(rng, ["planet", "river", "school", "orange", "silver", "garden", "ticket"])
    code = f"text = {word!r}\nprint(text.upper())"
    ok, output, err = run_python(code)
    if not ok:
        raise RuntimeError(err or "python failed")
    user = f"{name} wants step-by-step instructions for converting a Python string to uppercase."
    assistant = (
        f"1. Store the text in a variable.\n"
        f"2. Call `.upper()` on that string.\n"
        f"3. Print or return the result.\n\n"
        f"Example for {name}:\n```python\n{code}\n```\n\nOutput:\n```\n{output}```"
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Multi-step instructions",
    )


def gen_named_error(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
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
    ]
    message, cause, solution = _choice(rng, cases)
    user = f"{name} saw this error:\n{message}\nWhat is the likely cause, and what is a safe first fix?"
    assistant = f"Likely cause: {cause}\n\nSafe first fix: {solution}"
    return make_sample([turn("user", user), turn("assistant", assistant)], "Error analysis")


def gen_named_science(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    day = _choice(rng, DAYS)
    topic = rng.choice(["shadow", "boiling", "magnet"])
    if topic == "shadow":
        user = f"On {day}, {name} asks why a shadow changes length during the day."
        assistant = (
            "A shadow's length changes because the Sun's apparent position in the sky changes. "
            "When the Sun is lower, shadows are usually longer. Clouds and nearby objects can also change what you see."
        )
    elif topic == "boiling":
        user = f"{name} asks whether water always boils at 100°C."
        assistant = (
            "Pure water boils near 100°C at standard atmospheric pressure, about 1 atm. "
            "The boiling point is lower at lower pressure, such as high altitude, and it can change if the water is not pure. "
            "So 100°C is a common classroom value, not a universal constant for every condition."
        )
    else:
        user = f"{name} asks what a magnet attracts."
        assistant = (
            "A magnet attracts certain materials, especially iron, nickel, and cobalt, and some alloys such as many steels. "
            "It does not attract every metal. Aluminium and copper are metals, but ordinary magnets do not attract them the way they attract iron."
        )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Science")


def gen_named_general_knowledge(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    item = _choice(
        rng,
        [
            ("How many days are in a leap year?", "A leap year has 366 days. February has 29 days in a leap year."),
            ("How many continents are commonly listed in school geography?", "School geography commonly lists seven continents: Africa, Antarctica, Asia, Europe, North America, Australia/Oceania, and South America."),
            ("What gas do humans need to breathe to live?", "Humans need oxygen to live. Air is a mixture, and oxygen is the gas used in respiration."),
            ("How many hours are in a day?", "A day has 24 hours."),
            ("How many minutes are in an hour?", "An hour has 60 minutes."),
        ],
    )
    question, answer = item
    user = f"{name} asked a general knowledge question: {question}"
    return make_sample(
        [turn("user", user), turn("assistant", answer)],
        "General knowledge",
    )


def gen_named_translation(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    pairs = [
        ("Please wait here.", "Bengali", "দয়া করে এখানে অপেক্ষা করুন।"),
        ("The door is closed.", "Bengali", "দরজাটি বন্ধ।"),
        ("I need help.", "French", "J'ai besoin d'aide."),
        ("Where is the library?", "Spanish", "¿Dónde está la biblioteca?"),
        ("Good night.", "German", "Gute Nacht."),
        ("Thank you.", "Hindi", "धन्यवाद।"),
    ]
    english, language, translated = _choice(rng, pairs)
    user = f'{name} asked for a {language} translation of "{english}".'
    assistant = (
        f'{language}: "{translated}"\n\n'
        f"This is a standard everyday rendering. Formality can vary by region."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Translation")


def gen_named_logic(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    a = rng.randint(2, 8)
    b = a + rng.randint(1, 5)
    c = b + rng.randint(1, 5)
    user = (
        f"{name} says: box A is lighter than box B, and box B is lighter than box C. "
        f"The weights are {a} kg, {b} kg, and {c} kg. Which box is heaviest?"
    )
    assistant = (
        f"Because A < B < C, box C is heaviest at {c} kg. "
        f"Box A is lightest at {a} kg, and box B is {b} kg."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Logical reasoning")


def gen_named_education(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    topic, question, answer, _category = _choice(rng, FACTS)
    user = (
        f"{name} is preparing a 5-minute classroom explanation of {topic}. "
        f"Give a simple teaching sequence and one check question."
    )
    assistant = (
        f"Teaching sequence for {name}:\n"
        f"1. Ask what learners already think {topic} means.\n"
        f"2. Give the core explanation: {answer}\n"
        f"3. Check understanding with this question: {question}\n"
        f"4. Correct misunderstandings without inventing extra facts."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Education")


def gen_named_software(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    bug = _choice(rng, ["login timeout", "broken search", "wrong total", "missing label"])
    user = (
        f"{name} found a {bug} bug. What is a responsible first debugging sequence?"
    )
    assistant = (
        f"1. Reproduce the {bug} bug and write down the exact steps.\n"
        f"2. Capture the error message, logs, and expected versus actual result.\n"
        f"3. Narrow the fault to the smallest failing case.\n"
        f"4. Change one thing at a time and retest.\n"
        f"5. Add a regression test so the {bug} bug does not return.\n\n"
        f"{name} should not guess a fix before the failure is reproduced."
    )
    return make_sample(
        [turn("user", user), turn("assistant", assistant)],
        "Software engineering",
    )


def gen_named_programming(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    n = rng.randint(3, 9)
    code = f"for i in range({n}):\n    print(i)"
    ok, output, err = run_python(code)
    if not ok:
        raise RuntimeError(err or "python failed")
    user = f"{name} asked what this Python loop prints:\n\n```python\n{code}\n```"
    assistant = (
        f"`range({n})` yields 0 through {n - 1}. The loop prints each value on its own line.\n\n"
        f"Output:\n```\n{output}```"
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Programming")


def gen_named_multiturn(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    a = rng.randint(4, 20)
    b = rng.randint(3, 15)
    turns = [
        turn("user", f"hi, {name} needs help with a sum"),
        turn("assistant", "Sure. What numbers should I add, and do you want the steps?"),
        turn("user", f"{a} + {b}, show steps"),
        turn(
            "assistant",
            f"{a} + {b} = {a + b}.\n\nStart with {a}, then add {b}. The total is {a + b}.",
        ),
    ]
    return make_sample(turns, "Multi-turn conversations")


def gen_named_biology(rng: random.Random) -> dict:
    name = _choice(rng, NAMES)
    user = f"{name} asks why plants need sunlight."
    assistant = (
        "Most plants use sunlight as the energy source for photosynthesis. "
        "They convert light energy into chemical energy stored in sugars. "
        "Without enough light, many plants cannot make enough food to grow well. "
        "Some organisms can get energy in other ways, but green plants depend on light for photosynthesis."
    )
    return make_sample([turn("user", user), turn("assistant", assistant)], "Biology")


EXTRA_GENERATORS: list[tuple[str, object, str, int]] = [
    ("named_fact", gen_named_fact, "General knowledge", 8),
    ("named_conversation", gen_named_conversation, "General conversation", 6),
    ("named_refusal", gen_named_refusal, "Responsible refusal", 5),
    ("named_uncertainty", gen_named_uncertainty, "Uncertainty handling", 5),
    ("named_writing", gen_named_writing, "Writing and communication", 5),
    ("named_ml", gen_named_ml, "Machine learning", 5),
    ("named_ai", gen_named_ai, "Artificial intelligence", 5),
    ("named_web", gen_named_web, "Web development", 5),
    ("named_backend", gen_named_backend, "Backend development", 4),
    ("named_security", gen_named_security, "Cybersecurity and defensive security", 5),
    ("named_code_requirement", gen_named_code_requirement, "Code generation", 6),
    ("named_multistep", gen_named_multistep, "Multi-step instructions", 5),
    ("named_error", gen_named_error, "Error analysis", 5),
    ("named_science", gen_named_science, "Science", 5),
    ("named_gk", gen_named_general_knowledge, "General knowledge", 4),
    ("named_translation", gen_named_translation, "Translation", 4),
    ("named_logic", gen_named_logic, "Logical reasoning", 4),
    ("named_education", gen_named_education, "Education", 4),
    ("named_software", gen_named_software, "Software engineering", 4),
    ("named_programming", gen_named_programming, "Programming", 4),
    ("named_multiturn", gen_named_multiturn, "Multi-turn conversations", 4),
    ("named_biology", gen_named_biology, "Biology", 3),
]
