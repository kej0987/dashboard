"""2026 회차별 최종 참석인원. EK-72·EK-70 하위 이슈 및 담당자 확인 기준.

수료인원 = 최종 참석인원(담당자 확인). 모집목표·신청인원은 사용하지 않는다.
날짜 범위 과정은 설문에 사용된 종료일로 연결한다. 자동 Jira 동기화 자료는 아니다.
"""
import re


AUTOMATION = "바이브코딩을 활용한 업무자동화 step."
MARKETING = "마케팅 AI 에이전트 제작 step."


def _session(date, name, attendees, issue, series=None):
    return {"date": "2026-" + date, "name": name, "attendees": attendees,
            "source": "https://elicer.atlassian.net/browse/" + issue,
            "series": series or name}


TRAINING_SESSIONS = [
    _session("01-07", "AI 헬피챗을 활용한 보고서 작성법", 24, "EK-76"),
    _session("02-11", "n8n을 활용한 업무자동화 워크플로우제작", 23, "EK-58"),
    _session("02-26", "[기초]생성AI 한접시 맛보기", 12, "EK-46", "생성AI 기초"),
    _session("03-05", "[심화]생성AI 한접시 소화하기", 12, "EK-47", "생성AI 심화"),
    _session("03-28", "Tableau를 활용한 데이터분석 및 시각화 실무", 22, "EK-71"),
    _session("04-03", "생성AI 한접시 소화하기", 22, "EK-73", "생성AI 심화"),
    _session("04-29", "AI 비즈니스 전략 & 데이터 기반 의사결정", 22, "EK-75"),
    _session("05-30", AUTOMATION + "1", 16, "EK-308"),
    _session("05-30", AUTOMATION + "2", 14, "EK-308"),
    _session("06-10", MARKETING + "1", 12, "EK-391"),
    _session("06-12", AUTOMATION + "1", 20, "EK-368"),
    _session("06-17", MARKETING + "2", 12, "EK-436"),
    _session("06-20", AUTOMATION + "3", 10, "EK-367"),
    _session("06-24", MARKETING + "3", 12, "EK-514"),
    _session("06-26", "생성AI 한접시 소화하기(심화)", 20, "EK-369", "생성AI 심화"),
    _session("07-01", MARKETING + "4", 12, "EK-525"),
    _session("07-08", MARKETING + "5", 12, "EK-536"),
    _session("07-15", MARKETING + "6", 12, "EK-539"),
    _session("07-15", AUTOMATION + "1", 17, "EK-591"),  # 7/8~15 과정의 종료일
    _session("07-25", AUTOMATION + "1", 13, "EK-592"),
    _session("08-01", AUTOMATION + "1", 22, "EK-664"),
    _session("08-01", AUTOMATION + "2", 17, "EK-664"),
    _session("08-05", "생성AI 한접시 맛보기(기초)", 19, "EK-689", "생성AI 기초"),
    _session("08-25", AUTOMATION + "1", 22, "EK-709"),
    _session("09-01", "AI 콘텐츠 제작 첫걸음", 30, "EK-726"),
    _session("11-18", AUTOMATION + "1", 17, "EK-813"),
    _session("11-18", AUTOMATION + "2", 17, "EK-813"),
    _session("11-25", AUTOMATION + "3", 12, "EK-842"),
]


SUPPORT_SESSIONS = [
    _session("01-29", "노코드 툴을 활용한 앱 개발 교육", 82, "EK-36"),
    _session("03-26", "AX Literacy 360: AI 기본법·윤리·데이터 리터러시 올인원", 42, "EK-48"),  # 최종 인원 정정
    _session("04-22", "실무자를 위한 SonarQube 코드 품질 개선 교육", 18, "EK-199"),
    _session("06-25", "바이브코딩으로 완성하는 AI 서비스 개발과 품질 관리", 45, "EK-290"),
    # 담당자 확인: 각 26명. Jira 제목의 합계 54명 대신 확인된 값(총 52명)을 적용한다.
    _session("08-20", "[SESSION 1] AI 리서치 에이전트 제작ㅣ09:00~13:00", 26, "EK-653"),
    _session("08-20", "[SESSION 2] AI 데이터 분석 웹서비스 만들기ㅣ14:00~18:00", 26, "EK-653"),
    _session("09-29", "AI가 일하게 만드는 Codex 실무 과정", 24, "EK-616"),
    _session("09-30", "바이브코딩을 활용한 웹서비스 제작과 품질 검증", 29, "EK-730"),
]


def course_identity(course):
    match = re.match(r"^(\d{1,2})\s*/\s*(\d{1,2})\s*(?:\([^)]*\))?\s*(.*)$", course.strip())
    if not match:
        return None, course.strip()
    month, day, name = match.groups()
    return f"2026-{int(month):02d}-{int(day):02d}", name.strip()


def identity_key(date, name):
    return date, re.sub(r"\s+", "", name).casefold()


def catalog(survey):
    return {"training": TRAINING_SESSIONS, "support": SUPPORT_SESSIONS}.get(survey, [])


def session_for(course, survey):
    date, name = course_identity(course)
    key = identity_key(date, name)
    matches = [r for r in catalog(survey)
               if identity_key(r["date"], r["name"]) == key
               or (date is None and identity_key(None, r["name"]) == key)]
    # 날짜 없는 이름이 여러 회차에 반복되면 어느 회차인지 추정하지 않는다.
    return matches[0] if len(matches) == 1 else None


def course_label(course, survey):
    meta = session_for(course, survey)
    date, _ = course_identity(course)
    if meta and date is None:
        _, month, day = meta["date"].split("-")
        return f"{int(month)}/{int(day)} · {course}"
    return course
