"""회차별 응답률과 동일 과정의 점수 추이. 설문 원자료는 변경하지 않는다."""
from collections import defaultdict

import pandas as pd

from course_catalog import catalog, course_identity, identity_key, session_for


def score_distribution(series):
    values = pd.to_numeric(series, errors="coerce")
    return {"low": int(values.isin([1, 2]).sum()), "neutral": int(values.eq(3).sum()),
            "high": int(values.isin([4, 5]).sum()), "total": int(values.isin([1, 2, 3, 4, 5]).sum())}


def participation_and_trends(df, course_col, rating_cols, selected, survey):
    if not course_col:
        return {"rows": [], "attendees": None, "responses": len(df), "rate": None,
                "missing": 1, "excess": 0, "unlinked": 0}, []
    rows, observed_keys = [], set()
    for raw_course, group in df.groupby(df[course_col].fillna("").astype(str).str.strip()):
        course = raw_course or "강좌 미기재"
        meta = session_for(course, survey)
        date, name = course_identity(course)
        if meta:
            date, name = meta["date"], meta["name"]
        observed_keys.add(identity_key(date, name))
        values = pd.to_numeric(group[rating_cols].stack(), errors="coerce").dropna() if rating_cols else pd.Series(dtype=float)
        rows.append({"course": course, "name": name, "date": date,
                     "series": meta["series"] if meta else name,
                     "attendees": meta["attendees"] if meta else None,
                     "source": meta["source"] if meta else None,
                     "responses": int(len(group)),
                     "score": round(float(values.mean()), 2) if len(values) else None})

    # 참석기록만 있는 회차를 누락하지 않는다. 설문 미연결은 0건/0%로 추정하지 않는다.
    if not selected:
        for meta in catalog(survey):
            if identity_key(meta["date"], meta["name"]) not in observed_keys:
                rows.append({"course": meta["date"][5:].replace("-", "/") + " " + meta["name"],
                             "name": meta["name"], "date": meta["date"], "series": meta["series"],
                             "attendees": meta["attendees"], "source": meta["source"],
                             "responses": None, "score": None})

    # 추이는 선택한 회차와 동일한 과정의 전체 이력을 비교한다. 단계가 다른 과정은 섞지 않는다.
    families = {r["series"] for r in rows if r["course"] in selected}
    grouped = defaultdict(list)
    for row in rows:
        if row["date"] and row["score"] is not None and (not selected or row["series"] in families):
            grouped[row["series"]].append({k: row[k] for k in ("course", "date", "score", "responses")})
    trends = [{"name": name, "points": sorted(points, key=lambda p: p["date"])}
              for name, points in grouped.items() if len(points) >= 2]
    trends.sort(key=lambda series: (-len(series["points"]), series["name"]))

    scope = [r for r in rows if not selected or r["course"] in selected]
    for row in scope:
        row["status"] = "unlinked" if row["responses"] is None else "missing" if row["attendees"] is None else "excess" if row["responses"] > row["attendees"] else "ok"
        row["rate"] = round(row["responses"] / row["attendees"] * 100, 1) if row["status"] == "ok" and row["attendees"] else None
    scope.sort(key=lambda r: (r["date"] or "", r["name"]), reverse=True)
    missing = sum(r["status"] == "missing" for r in scope)
    excess = sum(r["status"] == "excess" for r in scope)
    unlinked = sum(r["status"] == "unlinked" for r in scope)
    attendees = sum(r["attendees"] for r in scope) if not missing else None
    responses = sum(r["responses"] or 0 for r in scope)
    return {"rows": scope, "attendees": attendees, "responses": responses,
            "rate": round(responses / attendees * 100, 1) if attendees and not missing and not excess and not unlinked else None,
            "missing": missing, "excess": excess, "unlinked": unlinked}, trends
