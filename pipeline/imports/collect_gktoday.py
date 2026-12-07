"""Collect dated current-affairs quizzes from GKToday's public monthly archives."""

import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import gzip, hashlib, json, os, re
from collect_examveda import CACHE as EXAM_CACHE, by_class, download, text

CACHE = EXAM_CACHE.parent / "gktoday"
CACHE.mkdir(exist_ok=True)
ROOT = "https://www.gktoday.in/quizbase/current-affairs-quiz-"


def parse_rows(doc, url, context, year):
    rows = []
    for stem in by_class(doc, "wp_quiz_question"):
        box = stem.getparent()
        try:
            num = by_class(stem, "quesno")[0]
            num.drop_tree()
            opts = re.split(
                r"\[([ABCD])\]\s*", text(by_class(box, "wp_quiz_question_options")[0])
            )
            if opts[1::2] != list("ABCD"):
                continue
            choices = [o.strip() for o in opts[2::2]]
            match = re.fullmatch(
                r"Correct Answer:\s*([ABCD])\s*\[(.+)\]",
                text(by_class(box, "ques_answer")[0]),
            )
            if not match:
                continue
            answer = "ABCD".index(match[1])
            if choices[answer].casefold() != match[2].strip().casefold():
                continue
            hint = by_class(box, "answer_hint")[0]
            if any(e.xpath(".//img|.//table|.//svg") for e in [box]):
                continue
            qid = re.search(
                r"ques_answer_(\d+)",
                by_class(box, "wp_basic_quiz_answer")[0].get("class", ""),
            )[1]
            rows.append(
                dict(
                    key=qid,
                    prompt=text(stem),
                    options=choices,
                    answer=answer,
                    explanation=re.sub(r"^Notes:\s*", "", text(hint)),
                    url=url,
                    context=context,
                    year=year,
                )
            )
        except (IndexError, TypeError):
            continue
    return rows


def collect(job):
    year, month, page = job
    month_name = calendar.month_name[month]
    base = f"{ROOT}{month_name.lower()}-{year}"
    url = base + (f"?pageno={page}" if page > 1 else "")
    path = CACHE / (hashlib.sha256(url.encode()).hexdigest() + ".json.gz")
    if path.exists():
        with gzip.open(path, "rt") as f:
            data = json.load(f)
    else:
        doc = download(url)
        title = doc.xpath("string(//title)")
        rows = []
        if str(year) in title and month_name.lower() in title.lower():
            rows = parse_rows(doc, url, f"Current affairs · {month_name} {year}", year)
        max_page = (
            re.search(r"Page 1 of (\d+)", doc.text_content())
            if rows and page == 1
            else None
        )
        data = dict(
            course="current-affairs",
            topic=f"{month_name} {year}",
            base=base,
            url=url,
            rows=rows,
            pages=int(max_page[1]) if max_page else 1,
        )
        tmp = path.with_suffix(".tmp")
        with gzip.open(tmp, "wt") as f:
            json.dump(data, f)
        os.replace(tmp, path)
    return [(year, month, n) for n in range(2, data["pages"] + 1)] if page == 1 else []


if __name__ == "__main__":
    today = date.today()
    first = [
        (y, m, 1)
        for y in range(2015, today.year + 1)
        for m in range(1, 13)
        if (y, m) <= (today.year, today.month)
    ]
    with ThreadPoolExecutor(max_workers=4) as pool:
        rest = [j for jobs in pool.map(collect, first) for j in jobs]
        list(pool.map(collect, rest))
