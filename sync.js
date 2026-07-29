/* gym-log 동기화 레이어
 * 원칙: 로컬 IndexedDB가 durable 원장. Supabase는 기기 간 공유용.
 *       충돌은 updated(epoch ms) 기준 Last-Write-Wins. 삭제는 deleted=true tombstone.
 * index.html 에서 Sync.init({...}) 로 로컬 DB 훅을 주입해 사용.
 */
"use strict";
window.Sync = (function () {
  let client = null;
  let session = null;
  let hooks = null;          // { getAllLocal, putLocal, onRemoteChange }
  const listeners = new Set(); // status change 콜백
  let syncing = false;

  const TABLE = "gym_records";

  function emit() {
    const st = status();
    listeners.forEach(fn => { try { fn(st); } catch (_) {} });
  }
  function status() {
    return {
      configured: !!client,
      signedIn: !!session,
      email: session?.user?.email || null,
      online: navigator.onLine,
      syncing,
    };
  }
  function onStatus(fn) { listeners.add(fn); fn(status()); return () => listeners.delete(fn); }

  /* 로컬 rec <-> DB row 매핑 */
  function toRow(rec) {
    return {
      id: rec.id,
      user_id: session.user.id,
      name: rec.name ?? null,
      city: rec.city ?? null,
      dist: rec.dist ?? null,
      inbody: !!rec.inbody,
      note: rec.note ?? null,
      photos: rec.photos || [],
      created: rec.created ?? null,
      updated: rec.updated ?? null,
      deleted: !!rec.deleted,
    };
  }
  function fromRow(row) {
    return {
      id: row.id,
      name: row.name || "",
      city: row.city || "",
      dist: row.dist || "",
      inbody: !!row.inbody,
      note: row.note || "",
      photos: Array.isArray(row.photos) ? row.photos : [],
      created: row.created || 0,
      updated: row.updated || 0,
      deleted: !!row.deleted,
    };
  }

  /* 초기화: 설정이 채워져 있으면 클라이언트 생성 + 세션 복원 */
  async function init(h) {
    hooks = h;
    const cfg = window.GYMLOG_CONFIG || {};
    const url = cfg.SUPABASE_URL, key = cfg.SUPABASE_ANON_KEY;
    if (!url || !key || url.indexOf("__") === 0 || key.indexOf("__") === 0) {
      // 아직 설정 안 됨 → 동기화 비활성(로컬 전용으로 계속 동작)
      emit();
      return;
    }
    client = window.supabase.createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    const { data } = await client.auth.getSession();
    session = data?.session || null;
    client.auth.onAuthStateChange((_e, s) => {
      session = s || null;
      emit();
      if (session) fullSync().catch(console.warn);
    });
    // 온라인 복귀 / 앱 포그라운드 시 동기화
    window.addEventListener("online", () => { emit(); if (session) fullSync().catch(console.warn); });
    window.addEventListener("offline", emit);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && session) fullSync().catch(console.warn);
    });
    emit();
    if (session) fullSync().catch(console.warn);
  }

  /* 이메일로 6자리 코드 요청 */
  async function requestCode(email) {
    if (!client) throw new Error("동기화가 설정되지 않았습니다.");
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    if (error) throw error;
  }
  /* 코드 검증 → 로그인 */
  async function verifyCode(email, code) {
    if (!client) throw new Error("동기화가 설정되지 않았습니다.");
    const { data, error } = await client.auth.verifyOtp({ email, token: code.trim(), type: "email" });
    if (error) throw error;
    session = data.session;
    emit();
    await fullSync();
  }
  async function signOut() {
    if (!client) return;
    await client.auth.signOut();
    session = null;
    emit();
  }

  /* 단건 즉시 push (best-effort). 실패하면 다음 fullSync가 회수. */
  async function pushOne(rec) {
    if (!client || !session || !navigator.onLine) return;
    try {
      const { error } = await client.from(TABLE).upsert(toRow(rec), { onConflict: "id" });
      if (error) console.warn("pushOne", error.message);
    } catch (e) { console.warn("pushOne", e); }
  }

  /* 양방향 reconcile */
  async function fullSync() {
    if (!client || !session || !navigator.onLine || syncing) return;
    syncing = true; emit();
    try {
      const { data: rows, error } = await client.from(TABLE).select("*");
      if (error) throw error;
      const remoteMap = new Map((rows || []).map(r => [r.id, fromRow(r)]));
      const localAll = await hooks.getAllLocal();          // deleted 포함
      const localMap = new Map(localAll.map(r => [r.id, r]));
      const ids = new Set([...localMap.keys(), ...remoteMap.keys()]);
      const toPush = [];
      for (const id of ids) {
        const l = localMap.get(id), r = remoteMap.get(id);
        if (l && !r) { toPush.push(l); }
        else if (!l && r) { await hooks.putLocal(r); }
        else {
          const lu = l.updated || 0, ru = r.updated || 0;
          if (ru > lu) await hooks.putLocal(r);
          else if (lu > ru) toPush.push(l);
        }
      }
      if (toPush.length) {
        const { error: upErr } = await client.from(TABLE).upsert(toPush.map(toRow), { onConflict: "id" });
        if (upErr) throw upErr;
      }
      hooks.onRemoteChange();
    } catch (e) {
      console.warn("fullSync", e.message || e);
    } finally {
      syncing = false; emit();
    }
  }

  return { init, onStatus, status, requestCode, verifyCode, signOut, pushOne, fullSync };
})();
