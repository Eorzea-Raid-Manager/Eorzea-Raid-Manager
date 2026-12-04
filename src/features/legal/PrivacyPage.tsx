import { APP_NAME, CONTACT_EMAIL, CONTACT_INGAME, OPERATOR_NAME } from '@/lib/config'
import { LegalLayout } from './LegalLayout'

const rows: [string, string, string][] = [
  ['가입·로그인', '이메일, 비밀번호(암호화되어 저장), 닉네임', '계정 생성과 본인 확인'],
  ['카카오 로그인(선택)', '카카오 계정의 닉네임(이메일은 받지 않음)과 카카오가 부여하는 회원 식별 값', '카카오 계정으로 가입·로그인'],
  ['프로필(선택)', '캐릭터 이름, 서버, 주 직업, 소개, 프로필 사진', '공대원에게 보여 주는 정보'],
  ['서비스 이용', '공대 소속과 권한, 일정, 참석 응답, 로스터, 레이드 기록, 공지, 알림', '서비스 제공'],
  ['신고', '신고 사유와 내용, 신고자 계정', '신고 처리'],
  ['문의·버그 신고', '문의 내용, 첨부한 이미지, (선택) 보고 있던 화면 주소와 브라우저 종류, 계정', '문의 처리와 답변'],
  ['방문 통계', '접속 페이지 주소, 유입 경로, 방문 국가, 브라우저 종류 (쿠키를 쓰지 않고 개인을 식별하지 않음)', '사이트 이용 현황 파악'],
  ['디스코드 연동(선택)', '공대장이 입력한 웹훅 주소', '공대 채널로 알림 전송'],
  ['디스코드 개인 알림(선택)', '이용자가 입력한 디스코드 사용자 ID', '디스코드 DM으로 알림 전송, 본인 확인 코드 전송'],
]

export function PrivacyPage() {
  return (
    <LegalLayout title="개인정보 처리방침">
      <section>
        <p>
          {OPERATOR_NAME}(이하 “운영자”)은 {APP_NAME}(이하 “서비스”)를 제공하면서 이용자의 개인정보를 아래와 같이 처리합니다.
        </p>
      </section>
      <section>
        <h2>1. 수집하는 정보와 이용 목적</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-y border-elevated text-left">
            <thead className="text-xs text-muted">
              <tr><th className="py-2 pr-3 font-normal">구분</th><th className="py-2 pr-3 font-normal">항목</th><th className="py-2 font-normal">목적</th></tr>
            </thead>
            <tbody className="divide-y divide-elevated align-top">
              {rows.map(([a, b, c]) => <tr key={a}><td className="py-2.5 pr-3 font-medium">{a}</td><td className="py-2.5 pr-3">{b}</td><td className="py-2.5">{c}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-muted">서비스 이용 중 접속 기록(로그인 시각)이 자동으로 생성될 수 있습니다.</p>
      </section>
      <section>
        <h2>2. 보유 기간</h2>
        <p>
          개인정보는 탈퇴할 때까지 보유하며, 탈퇴하면 지체 없이 삭제합니다. 다만 아래 정보는 목적에 필요한 기간 동안만 따로 보관한 뒤 자동으로 삭제합니다.
        </p>
        <ul>
          <li>신고 기록: 처리가 끝난 날부터 1년 보관 후 삭제합니다. 법령상 요구가 있으면 그 기간만큼 연장합니다.</li>
          <li>문의·버그 신고: 문의 처리를 위해 문의 내용과 첨부 파일을 수집하며, 처리가 끝난 날부터 1년 보관 후 첨부 파일과 함께 삭제합니다. 탈퇴하면 함께 삭제됩니다.</li>
          <li>메일 인증을 하지 않은 계정: 가입한 지 3일이 지나도 인증과 로그인이 없으면 계정과 이메일 주소를 자동으로 삭제합니다.</li>
          <li>디스코드 개인 알림 전송 기록: 전송 후 7일 뒤 삭제합니다. 연동을 해제하거나 탈퇴하면 입력한 디스코드 사용자 ID도 함께 삭제합니다.</li>
          <li>삭제한 공지: 삭제한 날부터 30일 뒤 완전히 삭제합니다.</li>
          <li>삭제를 요청한 공대: 요청 후 3일 동안 보관하며, 공대장이 취소하지 않으면 공대의 모든 기록이 삭제됩니다.</li>
          <li>탈퇴한 이용자의 참석·장비 분배 기록: 계정과의 연결과 이름을 지워 누구의 기록인지 알 수 없는 상태로 공대 통계와 분배 내역에만 남습니다.</li>
        </ul>
        <p className="mt-2">운영 처리 기록에는 이메일을 남기지 않습니다.</p>
      </section>
      <section>
        <h2>3. 제3자 제공</h2>
        <p>이용자의 개인정보를 제3자에게 팔거나 넘기지 않습니다. 단, 법령에 따라 수사기관이 적법한 절차로 요청하는 경우는 예외입니다.</p>
        <p className="mt-2">공대 안의 일정, 닉네임, 참석 여부 등은 같은 공대의 공대원에게 보입니다. 공대장이 디스코드 연동을 켜면 일정 알림 내용이 공대장이 지정한 디스코드 채널로 전송됩니다. 이용자가 개인 알림을 연동하면 알림 제목과 내용이 디스코드를 통해 해당 이용자에게 전달됩니다.</p>
        <p className="mt-2">장비 분배 기록에서 아이템 아이콘을 보여 줄 때 XIVAPI(v2.xivapi.com)의 이미지 서버에서 아이콘을 불러옵니다. 이때 이용자의 접속 정보(IP 주소 등)가 해당 서버에 전달될 수 있으며, 서비스는 이미지 파일을 저장하지 않습니다.</p>
      </section>
      <section>
        <h2>4. 처리 위탁</h2>
        <p>서비스 운영을 위해 아래 업체에 처리를 맡기며, 해당 업체의 서버는 해외에 있을 수 있습니다.</p>
        <ul>
          <li>Supabase: 계정 인증, 데이터 저장</li>
          <li>Resend: 가입 인증·비밀번호 재설정 메일 발송 (이메일 주소)</li>
          <li>Vercel: 웹사이트 호스팅</li>
        </ul>
      </section>
      <section>
        <h2>5. 이용자의 권리</h2>
        <ul>
          <li>프로필 화면에서 본인 정보를 열람하고 수정할 수 있습니다.</li>
          <li>계정 설정에서 직접 탈퇴해 모든 정보를 삭제할 수 있습니다. 공대장은 다른 공대원이 있는 공대를 먼저 넘겨야 합니다.</li>
          <li>그 밖의 요청은 아래 문의처로 연락해 주세요.</li>
        </ul>
      </section>
      <section>
        <h2>6. 안전성 확보 조치</h2>
        <p>비밀번호는 암호화되어 저장되고, 데이터베이스는 행 단위 접근 제어로 공대원만 해당 공대 정보를 볼 수 있도록 제한합니다. 통신은 HTTPS로 암호화됩니다.</p>
      </section>
      <section>
        <h2>7. 개인정보 보호책임자</h2>
        <p>
          책임자: {OPERATOR_NAME}<br />
          이메일: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a><br />
          인게임: {CONTACT_INGAME}
        </p>
      </section>
      <section>
        <h2>8. 방침의 변경</h2>
        <p>방침을 바꾸면 시행일과 함께 이 페이지에 알립니다. 중요한 변경은 서비스 화면에서 따로 안내합니다.</p>
      </section>
    </LegalLayout>
  )
}
