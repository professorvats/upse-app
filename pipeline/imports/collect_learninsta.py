"""Collect publisher-keyed questions from Learn Insta's English school subject indexes.
Run from any directory with Python, requests and beautifulsoup4 installed.
"""

import hashlib
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

import requests
from bs4 import BeautifulSoup

CACHE = Path(__file__).resolve().parents[1] / ".cache" / "learninsta"
BASE = "https://www.learninsta.com/"
SUBJECTS = {
    "history": "history",
    "geography": "geography",
    "civics": "polity",
    "political-science": "polity",
    "economics": "economy",
    "maths": "school-maths",
    "science": "science",
    "biology": "science",
    "physics": "science",
    "chemistry": "science",
    "social-science": None,
}
CACHE.mkdir(exist_ok=True, parents=True)


def article(url):
    path = CACHE / (hashlib.sha256(url.encode()).hexdigest() + ".html")
    if not path.exists():
        for attempt in range(3):
            try:
                r = requests.get(
                    url,
                    timeout=25,
                    headers={"User-Agent": "QuizBattle-Content-Pipeline/1.0"},
                )
                if r.status_code == 404:
                    return None
                r.raise_for_status()
                r.encoding = "utf-8"
                page = r.text
                if "entry-content" not in page:
                    raise ValueError("missing article")
                path.write_text(page)
                break
            except (requests.RequestException, ValueError):
                if attempt == 2:
                    print("Unavailable:", url, flush=True)
                    return None
                time.sleep(2**attempt)
    return BeautifulSoup(path.read_text(), "html.parser").select_one(
        "article .entry-content"
    )


def norm(value):
    return " ".join(value.split())


def chapters(index):
    grade, slug, url = index
    root = article(url)
    if not root:
        return []
    results = {}
    for a in root.select("a[href]"):
        href = a["href"]
        if urlparse(href).netloc != "www.learninsta.com" or "mcq" not in href:
            continue
        match = re.search(
            r"class-" + str(grade) + r"-([a-z-]+?)-chapter-(\d+)(?:/|-[a-z-]+/)$", href
        )
        if not match:
            continue
        subject = match[1]
        if subject not in SUBJECTS or not SUBJECTS[subject]:
            if slug == "social-science" or not SUBJECTS[slug]:
                continue
            subject = slug
        title = re.sub(
            r"\s+(?:MCQs?\s+Questions?\s+for\s+)?Class\s+\d+.*$",
            "",
            norm(a.get_text(" ", strip=True)),
            flags=re.I,
        )
        if len(title) < 3 or title.lower().startswith(("mcq", "class ")):
            title = re.sub(
                r"^.*?Chapter\s+\d+\s*", "", a.get("title", ""), flags=re.I
            ).split(" with Answers")[0]
        if not title:
            continue
        results[href] = dict(
            grade=grade,
            subject=SUBJECTS[subject],
            course=match[1],
            title=title,
            number=int(match[2]),
            url=href,
            index=url,
        )
    return list(results.values())


def lines(el):
    for br in el.find_all("br"):
        br.replace_with("\n")
    for tag in el.find_all(["sup", "sub"]):
        tag.replace_with(
            ("^" if tag.name == "sup" else "_") + "(" + tag.get_text() + ")"
        )
    return el.get_text().strip()


def questions(chapter):
    root = article(chapter["url"])
    if not root:
        return None
    rows = []
    for answer_block in root.find_all("details"):
        prompt_block = answer_block.find_previous("p")
        if (
            not prompt_block
            or prompt_block.find(["img", "table", "math", "svg"])
            or prompt_block.find_parent("details")
        ):
            continue
        match = re.fullmatch(
            r"(?:Question\s*)?(\d+)\s*[.:)]\s*(.+)", lines(prompt_block), re.I | re.S
        )
        if not match:
            continue
        pieces = re.split(r"(?:^|\n)\s*\(([a-dA-D])\)\s*", match[2])
        if len(pieces) != 9 or "".join(pieces[1::2]).lower() != "abcd":
            continue
        prompt = norm(pieces[0])
        opts = [norm(opt) for opt in pieces[2::2]]
        if re.search(
            r"\b(?:shown|figure|diagram|pictured|underlined|pictured|table below|in the passage|map below)\b|\\(?:frac|begin|mathrm|left|right)|\$\$",
            " ".join([prompt, *opts]),
            re.I,
        ):
            continue
        keytext = "\n".join(lines(p) for p in answer_block.select("p"))
        key = re.search(
            r"Answer\s*[:：]\s*(?:Option\s*)?\(([a-d])\)\s*([^\n]*)", keytext, re.I
        )
        if not key:
            continue
        idx = ord(key[1].lower()) - ord("a")
        clean = lambda v: re.sub(r"[^\w]+", " ", v.casefold()).strip()
        if key[2].strip() and clean(key[2]) != clean(opts[idx]):
            continue
        explanation = re.sub(
            r"^\s*Explanation\s*[:：]?\s*", "", keytext[key.end() :].strip(), flags=re.I
        )
        rows.append(
            dict(
                key=match[1],
                prompt=prompt,
                options=opts,
                answer=idx,
                explanation=explanation,
            )
        )
    return dict(**chapter, questions=rows)


if __name__ == "__main__":
    indexes = [
        (g, s, f"{BASE}mcq-questions-for-class-{g}-{s}-with-answers/")
        for g in range(12, 5, -1)
        for s in (
            [
                "history",
                "geography",
                "political-science",
                "economics",
                "maths",
                "biology",
                "physics",
                "chemistry",
            ]
            if g >= 11
            else [
                "social-science",
                "science",
                "maths",
                "history",
                "geography",
                "civics",
                "economics",
            ]
        )
    ]
    with ThreadPoolExecutor(5) as pool:
        pages = {c["url"]: c for group in pool.map(chapters, indexes) for c in group}
        print("Chapter links:", len(pages), flush=True)
        with (CACHE / "collection.jsonl.tmp").open("w") as f:
            for i, data in enumerate(pool.map(questions, pages.values())):
                if data and data["questions"]:
                    print(json.dumps(data, ensure_ascii=False), file=f, flush=True)
                if i % 100 == 0:
                    print("Processed", i, "chapters", flush=True)
        (CACHE / "collection.jsonl.tmp").replace(CACHE / "collection.jsonl")
