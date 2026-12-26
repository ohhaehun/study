# 공부 플래너

공부 시간을 재고 할 일을 관리하는 플래너입니다. 아이패드나 휴대폰의 홈 화면에 추가하면 전체 화면 앱으로 열립니다.

- 점 숫자 전체 화면 타이머: 스톱워치, 뽀모도로, 모의시험
- 할 일, 한 달 달력, D-day, 과목별 기록
- 잔잔한 피아노 자동 연주, 가진 음악 파일을 피아노로 편곡

할 일과 기록은 쓰는 기기의 브라우저에만 저장되고 이 저장소에는 올라오지 않습니다.

## AI 계획

클로드 앱에 요청을 붙여 넣고 답을 가져오거나, 본인의 클로드 API 키를 넣어 앱 안에서 바로 쓸 수 있습니다. 키는 쓰는 기기에만 저장되고 `api.anthropic.com`으로만 전송됩니다. 이 저장소에는 키가 없으며, 코드에 키를 적어 올리면 안 됩니다.

## 출처

- 피아노 녹음: Salamander Grand Piano V3, Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- 음 알아듣기: [Basic Pitch](https://github.com/spotify/basic-pitch-ts), Spotify AB, Apache License 2.0
- 클로드 연결: [@anthropic-ai/sdk](https://github.com/anthropics/anthropic-sdk-typescript) 1.25.0, Apache License 2.0 (`vendor/`)
