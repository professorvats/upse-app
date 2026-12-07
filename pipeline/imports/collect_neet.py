"""Collect class-mapped, text-only NEET PYQs, publisher explanations and exam references."""

import hashlib
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from bs4 import BeautifulSoup, NavigableString

CACHE = Path(__file__).resolve().parents[1] / ".cache" / "neetcoaching"
CACHE.mkdir(parents=True, exist_ok=True)
BASE = "https://neetcoaching.com"


def page(url):
    path = CACHE / (hashlib.sha256(url.encode()).hexdigest() + ".html")
    if not path.exists():
        for attempt in range(3):
            try:
                r = requests.get(
                    url,
                    timeout=35,
                    headers={"User-Agent": "QuizBattle-Content-Pipeline/1.0"},
                )
                r.raise_for_status()
                if b"<main" not in r.content:
                    raise ValueError("missing article")
                path.write_bytes(r.content)
                break
            except (ValueError, requests.RequestException):
                if attempt == 2:
                    raise
                time.sleep(2**attempt)
    return BeautifulSoup(path.read_text(), "html.parser")


def math_text(el):
    if isinstance(el, NavigableString):
        return str(el)
    children = [
        math_text(c)
        for c in el.children
        if str(c).strip() and getattr(c, "name", None) != "annotation"
    ]
    if el.name in ("msub", "msup") and len(children) == 2:
        return (
            children[0] + ("^" if el.name == "msup" else "_") + "(" + children[1] + ")"
        )
    if el.name == "msubsup" and len(children) == 3:
        return children[0] + "_(" + children[1] + ")^(" + children[2] + ")"
    if el.name == "mfrac" and len(children) == 2:
        return "(" + children[0] + ")/(" + children[1] + ")"
    if el.name == "msqrt":
        return "√(" + "".join(children) + ")"
    if el.name not in (
        "math",
        "semantics",
        "mrow",
        "mi",
        "mn",
        "mo",
        "mtext",
        "mstyle",
        "mspace",
        "mpadded",
        "mphantom",
    ):
        raise ValueError(el.name)
    return "".join(children)


def readable(el):
    for m in el.find_all("math"):
        m.replace_with(math_text(m))
    for br in el.find_all("br"):
        br.replace_with("\n")
    for tag in el.find_all(["sup", "sub"]):
        tag.replace_with(
            ("^" if tag.name == "sup" else "_") + "(" + tag.get_text() + ")"
        )
    return " ".join(el.get_text().split())


def collect(c):
    items = []
    for q in page(c["url"]).select(".q[id]"):
        if q.select_one("img,svg,table"):
            continue
        try:
            stem = readable(q.select_one(".q-stem"))
            opts = [readable(x) for x in q.select(".q-opts li")]
            label = q.select_one(".q-key strong")
            match = (
                re.fullmatch(r"Answer: \(([1-4])\)", label.get_text(strip=True))
                if label
                else None
            )
            exp = q.select_one(".q-exp")
            if (
                len(opts) != 4
                or not match
                or not exp
                or re.search(
                    r"\b(?:diagram|figure|shown below|following graph|given graph|in the graph)\b",
                    stem,
                    re.I,
                )
            ):
                continue
            idx = int(match[1]) - 1
            label.extract()
            if readable(q.select_one(".q-key")).strip() != opts[idx]:
                continue
            paper = q.select_one(".q-paper").get_text(strip=True)
            items.append(
                dict(
                    key=q["id"],
                    prompt=stem,
                    options=opts,
                    answer=idx,
                    explanation=re.sub(r"^Why:\s*", "", readable(exp)),
                    paper=paper,
                    year=int(re.search(r"20\d{2}", paper)[0]),
                )
            )
        except ValueError:
            continue
    return dict(**c, questions=items)


if __name__ == "__main__":
    index = BASE + "/neet/pyq/"
    chapters = []
    for row in page(index).select("main tr"):
        a = row.select_one("td a[href]")
        grade = re.search(r"Class (11|12)\b", row.get_text(" ", strip=True))
        if not a or not grade:
            continue
        course = a["href"].split("/")[3]
        chapters.append(
            dict(
                grade=int(grade[1]),
                course=course,
                subject="science",
                number=1
                + sum(
                    c["grade"] == int(grade[1]) and c["course"] == course
                    for c in chapters
                ),
                title=a.get_text(strip=True),
                url=BASE + a["href"],
                index=index,
            )
        )
    with ThreadPoolExecutor(4) as pool, (CACHE / "collection.jsonl.tmp").open("w") as f:
        for c in pool.map(collect, chapters):
            if c["questions"]:
                print(json.dumps(c, ensure_ascii=False), file=f, flush=True)
    (CACHE / "collection.jsonl.tmp").replace(CACHE / "collection.jsonl")
