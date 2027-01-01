/* ============================================================
   오키도키 붕어빵 — Firebase 웹 앱 설정 (유일하게 수정하는 설정 파일)

   [설정 방법]
   1. https://console.firebase.google.com 에서 프로젝트를 만듭니다.
   2. 프로젝트 설정(⚙️) > 내 앱 > 앱 추가(웹 </>) 로 웹 앱을 등록합니다.
   3. 화면에 나오는 firebaseConfig 객체 값을 아래 "REPLACE_WITH_..." 부분에
      그대로 붙여넣습니다. (measurementId 는 없어도 됩니다.)
   4. firebaseConfig 안의 "REPLACE_WITH_..." 가 하나라도 남아 있으면
      앱은 자동으로 "데모 모드"(이 브라우저에만 저장)로 동작합니다.
      모든 값을 채우면 Firebase Firestore + Authentication 실연동 모드로 바뀝니다.
   5. Firebase 콘솔 > Authentication > Sign-in method 에서
      "이메일/비밀번호" 를 사용 설정하고, Users 탭에서 관리자 계정을 추가하세요.
      (비밀번호는 이 파일에 적지 마세요 — Firebase 콘솔에서만 관리합니다.)
   ============================================================ */

export const firebaseConfig = {
  apiKey: "REPLACE_WITH_FIREBASE_API_KEY",
  authDomain: "REPLACE_WITH_FIREBASE_PROJECT_ID.firebaseapp.com",
  projectId: "REPLACE_WITH_FIREBASE_PROJECT_ID",
  storageBucket: "REPLACE_WITH_FIREBASE_PROJECT_ID.appspot.com",
  messagingSenderId: "REPLACE_WITH_FIREBASE_MESSAGING_SENDER_ID",
  appId: "REPLACE_WITH_FIREBASE_APP_ID"
};

/* Firebase JS SDK (ES Module CDN) 버전 — https://www.gstatic.com/firebasejs/<버전>/ */
export const FIREBASE_SDK_VERSION = "10.12.5";

/* firebaseConfig 가 아직 플레이스홀더(또는 비어 있음)인지 확인합니다. */
export function isFirebaseConfigured() {
  if (!firebaseConfig || typeof firebaseConfig !== "object") return false;
  const required = ["apiKey", "authDomain", "projectId", "appId"];
  for (const key of required) {
    const value = firebaseConfig[key];
    if (typeof value !== "string" || value.trim() === "") return false;
    if (value.includes("REPLACE_WITH")) return false;
  }
  for (const value of Object.values(firebaseConfig)) {
    if (typeof value === "string" && value.includes("REPLACE_WITH")) return false;
  }
  return true;
}
