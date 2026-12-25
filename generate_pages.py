#!/usr/bin/env python3
"""Generate all.html and day-12.html .. day-22.html from one shared template."""
import os

DAYS = [f'2026-10-{d:02d}' for d in range(12, 23)]
AR_NUM = {12: '12', 13: '13', 14: '14', 15: '15', 16: '16', 17: '17',
          18: '18', 19: '19', 20: '20', 21: '21', 22: '22'}

TEMPLATE = """<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{title} — ماراثون جامعات حول العالم</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="style.css" />
</head>
<body data-day="{key}">
  <div class="wrap">
    <div class="topbar">
      <div class="brand"><span class="dot">📊</span> إحصائيات ماراثون جامعات حول العالم</div>
      <div>
        <a class="back-link" href="index.html">قائمة المشاركين</a>
        <a class="back-link" href="all.html">📊 الكل</a>
      </div>
    </div>

    <nav class="navdays" aria-label="أيام الحدث">
{days_nav}
      <a href="all.html" data-key="all">🗂️ الكل (12–22)</a>
    </nav>

    <header class="hero">
      <div class="eyebrow">✨ الفئة الأولى — أكثر من 1000 تعديل</div>
      <h1 id="pageTitle">{title}</h1>
      <p class="subtitle" id="pageSubtitle">{subtitle}</p>
    </header>

    <div id="loading" class="loading">جارٍ تحميل البيانات من <code>activity.json</code> ...</div>

    <div id="main" style="display:none">
      <section class="stats" id="stats"></section>
      <section class="charts" id="userCharts"></section>
      <section id="trend"></section>
      <section id="advanced"></section>
      <section id="profiles"></section>
      <section id="users"></section>
      <section id="glossary"></section>
      <div id="contacts"></div>
    </div>

    <footer id="footer"></footer>
  </div>
  <script src="app.js"></script>
</body>
</html>
"""


def nav_links():
    links = []
    for d in DAYS:
        n = int(d[8:10])
        links.append(f'      <a href="day-{n}.html" data-key="{d}">{n} أكتوبر</a>')
    return '\n'.join(links)


def build():
    days_nav = nav_links()
    for d in DAYS:
        n = int(d[8:10])
        html = TEMPLATE.format(
            key=d,
            title=f'{AR_NUM[n]} أكتوبر 2026',
            subtitle='بيانات هذا اليوم (بتوقيت الكويت UTC+3) — المستخدمون في الفئة الأولى',
            days_nav=days_nav,
        )
        with open(f'day-{n}.html', 'w', encoding='utf-8') as f:
            f.write(html)

    html = TEMPLATE.format(
        key='all',
        title='كل أيام الحدث (12–22 أكتوبر 2026)',
        subtitle='الإحصائيات الكاملة لجميع أيام الحدث (بتوقيت الكويت UTC+3) — المستخدمون في الفئة الأولى',
        days_nav=days_nav,
    )
    with open('all.html', 'w', encoding='utf-8') as f:
        f.write(html)
    print('generated: all.html, ' + ', '.join(f'day-{int(d[8:10])}.html' for d in DAYS))


if __name__ == '__main__':
    build()
