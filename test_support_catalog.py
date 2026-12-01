import unittest

import pandas as pd

import analyzer
from course_catalog import course_label, session_for


CODEX = "AI가 일하게 만드는 Codex 실무 과정"
WEB = "바이브코딩을 활용한 웹서비스 제작과 품질 검증"
SESSION1 = "[SESSION 1] AI 리서치 에이전트 제작ㅣ09:00~13:00"
SESSION2 = "[SESSION 2] AI 데이터 분석 웹서비스 만들기ㅣ14:00~18:00"


class SupportCatalogTests(unittest.TestCase):
    def test_undated_courses_sort_by_verified_jira_date(self):
        df = pd.DataFrame({"수강한 교육을 선택해 주세요": [SESSION2, CODEX, SESSION1, WEB]})
        self.assertEqual(analyzer.get_courses(df, survey="support"), [WEB, CODEX, SESSION1, SESSION2])
        self.assertEqual(course_label(WEB, "support"), "9/30 · " + WEB)

    def test_known_support_attendance_and_dates(self):
        df = pd.DataFrame({"수강한 교육을 선택해 주세요": [WEB] * 25})
        p = analyzer.analyze(df, courses=[WEB], survey="support")["participation"]
        self.assertEqual(p["rate"], 86.2)
        self.assertEqual(p["attendees"], 29)
        self.assertEqual(p["rows"][0]["date"], "2026-09-30")

    def test_split_session_attendance_uses_user_confirmed_counts(self):
        self.assertEqual(session_for(SESSION1, "support")["attendees"], 26)
        self.assertEqual(session_for(SESSION2, "support")["attendees"], 26)

    def test_date_alias_does_not_duplicate_catalog_rows(self):
        df = pd.DataFrame({"수강한 교육을 선택해 주세요": [WEB, CODEX, SESSION1, SESSION2]})
        p = analyzer.analyze(df, survey="support")["participation"]
        self.assertEqual(len(p["rows"]), 8)
        self.assertEqual(p["unlinked"], 4)
        self.assertIsNone(session_for(WEB, "training"))


if __name__ == "__main__":
    unittest.main()
