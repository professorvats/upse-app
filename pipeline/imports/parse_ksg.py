#!/usr/bin/env python3
"""Parses the two KSG "10,000 PT Questions" PDFs into JSON: one record per question with its set,
number, options, key and the exam year the book tags it with.

    python3 -I parse_ksg.py ksg_10000_part_1.pdf ksg_10000_part_2.pdf > ksg.json

Only questions whose prompt carries a [YYYY] tag are previous-year papers; the rest are KSG's own.
"""
import json
import re
import sys

LETTERS = 'abcd'
KEY_HEADING = re.compile(r'Answer\s*Key\s*(?:Test)?\s*[-–]?\s*(\d+)', re.I)
SET_HEADING = re.compile(r'^Test\s*[-–]\s*(\d+)\s*$', re.I)
ANSWER_OR_NUMBER = re.compile(r'(\d{1,3})[\s.]*\(?([a-dA-D])\)?')
YEAR_TAG = re.compile(r'\[(?:UPSC\s*)?((?:19|20)\d{2})\s*(?:[-–]\s*)?([IVX]{1,3}|Pre|PT)?\s*\]')
PAGE_NUMBER = re.compile(r'^Page \d+$')


DROP = (re.compile(r'^10000 PT Questions'), re.compile(r'^www\.ksgindia\.com$'),
        re.compile(r'^DELHI VN:'), re.compile(r'^\|? ?BENGALURU:'), PAGE_NUMBER, re.compile(r'^Page$'), re.compile(r'^\d{3}$'))


NUMBER = re.compile(r'^\d{1,3}\.(?![\d.])')


def column_lines(page):
    """Pages are set in one, two or three newspaper columns, so words are grouped by page position
    rather than read in file order, which interleaves neighbouring questions."""
    words = []
    for element in page.iter():
        if element.tag.endswith('}word'):
            words.append((float(element.get('xMin')), float(element.get('xMax')), float(element.get('yMin')),
                          element.text or ''))
    # The running header and footer are thrown out by height before anything else.
    tops = [y for x, _, y, text in words if text == '10000']
    bottoms = [y for _, _, y, text in words if text == 'VN:']
    if tops:
        words = [word for word in words if word[2] > tops[0] + 20]
    if bottoms:
        words = [word for word in words if word[2] < bottoms[0] - 2]
    if not words:
        return []
    # A column opens where question numbers line up in a gutter that no word crosses.
    marks = {}
    for x, x_max, _, text in words:
        if NUMBER.match(text):
            marks.setdefault(round(x), []).append(x_max)
    starts = [min(word[0] for word in words)]
    for x in sorted(marks):
        if len(marks[x]) < 2 or x <= starts[-1] + 25:
            continue
        if any(word[0] < x - 1 < word[1] for word in words):
            continue
        starts.append(x)
    columns = {}
    for x, _, y, text in words:
        index = max((position for position, start in enumerate(starts) if x >= start - 6), default=0)
        columns.setdefault(starts[index], []).append((y, x, text))
    lines = []
    for start in starts:
        rows = {}
        for y, x, text in columns[start]:
            rows.setdefault(round(y), []).append((x, text))
        for y in sorted(rows):
            line = ' '.join(text for _, text in sorted(rows[y])).strip()
            # A question number hangs left of the column's text; a numbered statement does not.
            if NUMBER.match(line) and rows[y][0][0] > start + 1.5:
                line = ' ' + line
            if line and not any(pattern.match(line) for pattern in DROP):
                lines.append(line)
    return lines


def read(pdf):
    """The PDF as one text line per printed line, columns in reading order, pages split by \f."""
    import subprocess
    xml = subprocess.run(['pdftotext', '-bbox-layout', pdf, '-'], capture_output=True, check=True).stdout
    import xml.etree.ElementTree as ET
    root = ET.fromstring(xml)
    pages = []
    for page in root.iter():
        if page.tag.endswith('}page'):
            pages.append('\n'.join(column_lines(page)))
    return '\n\f\n'.join(pages)


DOTLESS_NUMBER = re.compile(r'^(\d{1,3})\s+(?=\S)')


def marker(line):
    """`12. Which of` starts a question; a few numbers lost their full stop in the PDF (`9 Consider`)."""
    match = re.match(r'^(\d{1,3})\.(?![\d.])\s*(.*)$', line.strip())
    if match:
        return int(match.group(1)), match.group(2)
    match = DOTLESS_NUMBER.match(line.strip())
    return (int(match.group(1)), match.group(0)[match.group(1).__len__():].strip()) if match else None


def has_options(text):
    return all(f'({letter})' in text for letter in LETTERS)


def split_questions(lines):
    """Cuts a run of lines at each `N.` that continues the sequence. Numbered statements inside a
    question are indented and so arrive with leading spaces, which keeps them out of the cut."""
    questions = []
    expected = 1
    current = None
    for line in lines:
        hung_left = not line.startswith(' ')
        found = marker(line.strip())
        if found and found[0] == expected and (hung_left or (current is not None and has_options(' '.join(current[1])))):
            if current:
                questions.append(current)
            current = [found[0], []]
            expected += 1
            line = found[1]
        if current is not None and line:
            current[1].append(line)
    if current:
        questions.append(current)
    return questions


def parse_key(lines):
    """The key is a grid of question numbers and single letters: either row by row (`1 d 26 A`) or,
    in columns, every number in one block and every letter in the next. Stray digits are ignored."""
    key = {}
    loose = []
    for line in lines:
        if re.fullmatch(r'\d{1,3}', line):
            loose.append(('n', int(line)))
        elif re.fullmatch(r'[a-dA-D]', line):
            loose.append(('l', line.lower()))
        else:
            for number, letter in ANSWER_OR_NUMBER.findall(line):
                key.setdefault(int(number), letter.lower())
    numbers = [value for kind, value in loose if kind == 'n']
    letters = [value for kind, value in loose if kind == 'l']
    if len(numbers) >= 5 and len(numbers) == len(letters) and numbers == list(range(1, len(numbers) + 1)):
        return dict(zip(numbers, letters))
    if key and all(number in key for number in range(1, max(key) + 1)):
        return key
    return None


def parse_test(number, body, key_lines):
    key = parse_key(key_lines)
    questions = []
    for position, (index, parts) in enumerate(split_questions(body)):
        text = re.sub(r'\s+', ' ', ' '.join(part.lstrip() for part in parts)).strip()
        options_at = text.find('(a)')
        stem = text[:options_at] if options_at > 0 else text
        year = None
        paper = None
        found = None
        for found in YEAR_TAG.finditer(stem):
            pass
        if found:
            year = int(found.group(1))
            numeral = found.group(2)
            paper = f'UPSC CSE Prelims GS Paper {numeral.upper()}' if numeral else 'UPSC CSE Prelims GS Paper I'
            stem = (stem[:found.start()] + stem[found.end():]).strip()
        options = {}
        for offset, letter in enumerate(LETTERS):
            start = text.find(f'({letter})') + 3
            end = text.find(f'({LETTERS[offset + 1]})') if offset < 3 else len(text)
            options[letter] = text[start:end].strip() if start >= 3 else None
        answer = key.get(index) if key else None
        questions.append({
            'set': number, 'number': index, 'position': position, 'prompt': stem.strip(),
            'options': [options[letter] for letter in LETTERS], 'answer': answer,
            'paper': paper, 'paperYear': year,
        })
    return questions


def parse(text, part):
    lines = text.split('\n')
    boundaries = []
    for index, line in enumerate(lines):
        found = SET_HEADING.match(line.lstrip())
        if found:
            boundaries.append((int(found.group(1)), index + 1, 'set'))
    tests = []
    starts = {index_: number for number, index_, _ in boundaries}
    keys = []
    for index, line in enumerate(lines):
        found = KEY_HEADING.search(line.lstrip())
        if found:
            keys.append((int(found.group(1)), index))
    key_ends = [min([index_ for _, index_, _ in boundaries if index_ > at] or [len(lines)]) for _, at in keys]
    for order, (number, key_at) in enumerate(keys):
        body_start = starts.get(number)
        if body_start is None:
            body_start = key_ends[order - 1] if order else 0
        body_start = min(body_start, key_at)
        tests.extend(parse_test(number, lines[body_start:key_at], lines[key_at + 1:key_ends[order]]))
    return tests


def main():
    questions = []
    for part, path in enumerate(sys.argv[1:], start=1):
        parsed = parse(read(path), part)
        for question in parsed:
            question['locator'] = f'Part {part}, Set {question["set"]}, Q{question["number"]}'
        sets = sorted({question['set'] for question in parsed})
        print(f'part {part}: {len(parsed)} questions, {len(sets)} sets', file=sys.stderr)
        for number in sets:
            items = [question for question in parsed if question['set'] == number]
            missing = sum(1 for question in items if question['answer'] is None)
            broken = sum(1 for question in items if None in question['options'] or len(question['prompt']) < 12)
            if len(items) != 100 or missing or broken:
                print(f'  set {number}: {len(items)} questions, {missing} without key, {broken} malformed', file=sys.stderr)
        questions.extend(parsed)
    json.dump(questions, sys.stdout, ensure_ascii=False)


if __name__ == '__main__':
    main()
