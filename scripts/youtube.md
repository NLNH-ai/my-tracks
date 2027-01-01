# 유튜브 주간 통계

1. 현황판의 기존·신규 유튜브 채널을 쇼츠 편성표와 로그인된 YouTube의 [모든 채널](https://www.youtube.com/channel_switcher) 화면에 대조한다. 소유가 확인된 새 채널과 공개 쇼츠 편수를 갱신한다. 핸들이 바뀌어도 채널 ID가 같으면 같은 행을 쓴다. 보관·삭제와 수동 메모는 유지한다.
2. 현황판 저장 전 my-tracks-login에서 Node로 `await require('./scripts/youtube.cjs').refreshYoutube(next,Tracks.today())`를 실행한다. 이 함수는 next.sites를 메모리에서만 갱신하고 누락 목록을 반환한다. Playwright가 필요하면 NODE_PATH에 기존 Codex 런타임의 node_modules 경로를 사용한다. 공개 페이지에서 채널 전체의 누적 조회수와 구독자 수를 읽는다.
3. 계정 화면의 구독자 수를 우선 대조한다. 수집 실패나 비공개·반올림 수치는 접근 가능한 Studio의 현재 구독자 수, 전체 기간 조회수 또는 채널 추가 정보에서 확인한다. 채널 ID를 확인해 각 행의 `youtube={id,history}`에 `history[한국 일요일 날짜]={subscribers,views}`로 절대값을 기록한다. 같은 날의 확인된 값은 교정만 하고 과거 일자는 보존한다. ‘구독자 없음’처럼 명시된 0만 0으로 기록한다. 조회수에 최근 28일, 쇼츠만의 합계, 영상별 반올림 수치를 쓰지 않는다.
4. 미확인 필드는 생략하고 일부 누락으로 다른 채널 갱신을 중단하지 않는다. 접근 권한·공개 설정은 변경하지 않는다. Tracks.validate 후 다른 변경과 함께 암호화해 저장하고 서버에서 재확인한다. [채널별 성장](https://nlnh-ai.github.io/my-tracks/#sites/youtube) 화면에서 정확히 7일 전 대비 구독자와 누적 조회수 증감·증감률을 검증하고 주요 변화와 누락을 주간 결과에 요약한다. 전주 기준값이 없으면 비교를 생략하고 기준값이 0이면 증감량만 쓴다.
