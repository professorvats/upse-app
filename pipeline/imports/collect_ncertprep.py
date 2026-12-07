"""Collect text-based solved past-paper questions with the publisher's chapter mapping."""

import hashlib
import json
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from bs4 import BeautifulSoup

CACHE = Path(__file__).resolve().parents[1] / ".cache" / "ncertprep"
CACHE.mkdir(parents=True, exist_ok=True)
BASE = "https://ncertprep.in"
INDEX = "/neet-previous-year-question-papers"


def page(path):
    f = CACHE / (hashlib.sha256(path.encode()).hexdigest() + ".html")
    if not f.exists():
        with requests.Session() as session:
            session.mount(
                "https://",
                HTTPAdapter(
                    max_retries=Retry(
                        total=3,
                        backoff_factor=1,
                        status_forcelist=[429, 500, 502, 503, 504],
                    )
                ),
            )
            r = session.get(
                BASE + path,
                timeout=30,
                headers={"User-Agent": "QuizBattle-Content-Pipeline/1.0"},
            )
            r.raise_for_status()
            f.write_bytes(r.content)
    return BeautifulSoup(f.read_text(), "html.parser").select_one("main")


def clean(el):
    for t in el.select("sup,sub"):
        t.replace_with(("^" if t.name == "sup" else "_") + "(" + t.get_text() + ")")
    for t in el.find_all("br"):
        t.replace_with(" ")
    return " ".join(el.get_text().split())


def collect(pair):
    path, paper = pair
    out = []
    for q in page(path).select(".pq[id]"):
        link = q.select_one(".qh a[href]")
        prompt = q.find("p", recursive=False)
        ans = q.select_one("details p b")
        if (
            not link
            or not prompt
            or not ans
            or q.select_one("img,table,math,svg")
            or link["href"] not in chapters
        ):
            continue
        options = [clean(li) for li in q.select("ol li")]
        label = re.fullmatch(r"([ABCD])\. (.+)", clean(ans))
        if not label or len(options) != 4:
            continue
        idx = ord(label[1]) - 65
        if options[idx] != label[2]:
            continue
        ans.extract()
        explanation = clean(q.select_one("details p"))
        stem = clean(prompt)
        if re.search(
            r"\b(?:figure|diagram|graph shown|image above)\b", stem, re.I
        ) or re.search(
            r"check against|official key (?:is|may be) (?:disputed|incorrect)|question (?:is|was) dropped",
            explanation,
            re.I,
        ):
            continue
        out.append(
            (
                link["href"],
                dict(
                    key=path[1:].replace("-question-paper", "") + "-" + q["id"],
                    prompt=stem,
                    options=options,
                    answer=idx,
                    explanation=explanation,
                    paper=paper,
                    year=int(re.search(r"(19|20)\d{2}", paper)[0]),
                    locator=BASE + path + "#" + q["id"],
                ),
            )
        )
    return out


if __name__ == "__main__":
    chapters = {}
    for course in ["physics", "biology", "chemistry"]:
        for grade in [11, 12]:
            path = f"/neet-{course}-class-{grade}"
            for a in page(path).select("a[href]"):
                if a["href"].startswith(path + "-"):
                    match = re.match(
                        r"(\d+)\. (.+?)(?=\d+ sections?\s*·)", a.get_text(strip=True)
                    )
                    if match:
                        chapters[a["href"]] = dict(
                            grade=grade,
                            course=course,
                            number=int(match[1]),
                            subject="science",
                            title=match[2],
                            url=BASE + a["href"],
                            index=BASE + path,
                        )
    papers = {
        a["href"]: a.get_text(strip=True)
        for a in page(INDEX).select('a[href$="-question-paper"]')
        if (year := re.search(r"(19|20)\d{2}", a.get_text())) and int(year[0]) < 2006
    }
    results = defaultdict(list)
    with ThreadPoolExecutor(4) as pool:
        for items in pool.map(collect, papers.items()):
            for chapter, q in items:
                results[chapter].append(q)
    with (CACHE / "collection.jsonl.tmp").open("w") as f:
        for chapter, questions in results.items():
            print(
                json.dumps(
                    dict(**chapters[chapter], questions=questions), ensure_ascii=False
                ),
                file=f,
            )
    (CACHE / "collection.jsonl.tmp").replace(CACHE / "collection.jsonl")
    print(len(results), "chapters and", sum(map(len, results.values())), "questions")
