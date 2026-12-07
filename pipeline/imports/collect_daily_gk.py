"""Read individually dated English quizzes published in GKToday's post sitemap."""

import gzip, hashlib, json, os, re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import requests
from lxml import etree
from collect_gktoday import CACHE, download, parse_rows

BASE = "https://www.gktoday.in/"


def sitemap(url):
    r = requests.get(url, timeout=30)
    r.raise_for_status()
    return etree.fromstring(r.content).xpath('//*[local-name()="loc"]/text()')


def collect(url):
    path = CACHE / (hashlib.sha256(url.encode()).hexdigest() + ".json.gz")
    if path.exists():
        return
    doc = download(url)
    title = " ".join(doc.xpath("string(//h1)").split())
    match = re.search(
        r"\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+[\d\s–,\-&]+\b((?:19|20)\d{2})\b",
        title,
        re.I,
    )
    if not match:
        return
    month, year = match[1].title(), int(match[2])
    label = f"{month} {year}"
    rows = parse_rows(doc, url, title, year)
    tmp = path.with_suffix(".tmp")
    with gzip.open(tmp, "wt") as f:
        json.dump(
            dict(
                course="current-affairs",
                topic=label,
                base=BASE
                + "quizbase/current-affairs-quiz-"
                + month.lower()
                + "-"
                + str(year),
                url=url,
                rows=rows,
            ),
            f,
        )
    os.replace(tmp, path)


if __name__ == "__main__":
    indexes = [
        u for u in sitemap(BASE + "wp-sitemap.xml") if "/wp-sitemap-posts-post-" in u
    ]
    with ThreadPoolExecutor(max_workers=5) as pool:
        urls = {
            u
            for entries in pool.map(sitemap, indexes)
            for u in entries
            if re.search(r"/(?:daily-|gk-)?current-affairs-quiz-", u)
        }
        print("Dated quiz pages:", len(urls), flush=True)
        list(pool.map(collect, sorted(urls)))
