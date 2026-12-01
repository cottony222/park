// 필듀(PillDue) 시제품 v0.2 — 대외비
// 화면: 오늘 · 내 영양제 · 등록(검색) · 분석 · 마이
// 데이터: 식품의약품안전처 건강기능식품정보 일부(355개 제품).
// v0.2: 기기 안 암호화 저장(expo-secure-store), 시간대별 매일 섭취 알림(expo-notifications, 로컬 알림)
// 주의: 권장량·상한량은 기획 검토용 참고값이며 전문가 검증 전이다.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState, Modal, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
// 제품 데이터는 파일 맨 아래에 들어 있음 (Snack용 한 파일 버전)

// ---------- 디자인 ----------
const C = {
  bg: '#FFF8F2', card: '#FFFFFF', peach: '#FFE0CC', peachSoft: '#FFF0E6', point: '#F4A583',
  pointDark: '#E88A63', text: '#4A3228', sub: '#8A6F62', line: '#F1E2D7',
  red: '#C8463F', redSoft: '#FDE8E6', yellow: '#B98A12', yellowSoft: '#FFF4D6',
  green: '#4E8A5A', greenSoft: '#E6F2E8', cream: '#FFF4E8',
};
const TOP = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 54;

// ---------- 시간 슬롯 ----------
const SLOTS = [
  { k: 'fast', t: '기상 직후 · 공복' },
  { k: 'morning', t: '아침 식후' },
  { k: 'lunch', t: '점심 식후' },
  { k: 'dinner', t: '저녁 식후' },
  { k: 'bed', t: '취침 전' },
];
const slotName = (k) => (SLOTS.find((s) => s.k === k) || SLOTS[1]).t;

// 성분으로 기본 섭취 시간 제안 (기획서 §4-2 (5) 참고값)
function suggestSlot(p) {
  const s = new Set(p.i.map((x) => x[0]));
  if (s.has('프로바이오틱스')) return 'fast';
  if (s.has('철') && s.size <= 4) return 'fast';
  if (s.has('마그네슘') && s.size <= 4) return 'bed';
  if (s.has('칼슘') && s.size <= 4) return 'dinner';
  if (s.has('실리마린')) return 'dinner';
  if (s.has('EPA+DHA') || s.has('루테인') || s.has('코엔자임Q10')) return 'lunch';
  if (s.has('가르시니아 HCA')) return 'lunch';
  if (s.size <= 2 && s.has('비타민D')) return 'lunch';
  return 'morning';
}

// ---------- 1일 기준치(권장)와 상한 (참고값, 성인 기준, 검증 전) ----------
// rdi: 영양성분 기준치 수준, ul: 한국인 영양소 섭취기준 상한섭취량 수준
const REF = {
  '비타민D|μg': { rdi: 10, ul: 100 },
  '비타민C|mg': { rdi: 100, ul: 2000 },
  '아연|mg': { rdi: 8.5, ul: 35 },
  '비타민B6|mg': { rdi: 1.5, ul: 100 },
  '비타민A|μg RAE': { rdi: 700, ul: 3000 },
  '셀레늄|μg': { rdi: 55, ul: 400 },
  '마그네슘|mg': { rdi: 315, ul: 350, note: '상한은 보충제 기준' },
  '칼슘|mg': { rdi: 700, ul: 2500 },
  '철|mg': { rdi: 12, ul: 45 },
  '엽산|μg DFE': { rdi: 400, ul: 1000 },
  '비타민E|mg α-TE': { rdi: 11, ul: 540 },
  '나이아신|mg NE': { rdi: 15, ul: 35, note: '상한은 니코틴산 기준' },
  '비타민B1|mg': { rdi: 1.2 },
  '비타민B2|mg': { rdi: 1.4 },
  '비타민B12|μg': { rdi: 2.4 },
  '비타민K|μg': { rdi: 70 },
  '판토텐산|mg': { rdi: 5 },
  '비오틴|μg': { rdi: 30 },
};

// 같은 시간에 먹으면 흡수를 방해하는 조합 (기획서 §7-3 예시)
const CONFLICTS = [
  { a: '칼슘', b: '철', msg: '칼슘과 철분은 같이 먹으면 철 흡수가 줄어요. 2시간 이상 간격을 두세요.' },
  { a: '칼슘', b: '아연', msg: '칼슘과 아연은 흡수 경쟁이 있어요. 가능하면 다른 시간에 드세요.' },
];

// ---------- 저장 (기기 안) ----------
// 휴대폰: expo-secure-store(키체인/키스토어 암호화). 웹 미리보기: 브라우저 저장소.
const IS_WEB = Platform.OS === 'web';
const STORE_KEY = 'pilldue.v1';
const DEFAULT_TIMES = { fast: '07:30', morning: '08:30', lunch: '12:30', dinner: '18:30', bed: '22:30' };

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function loadState() {
  try {
    const raw = IS_WEB ? globalThis.localStorage?.getItem(STORE_KEY) : await SecureStore.getItemAsync(STORE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function saveState(state) {
  // 암호화 저장소는 값이 작을수록 안전해서 기록은 최근 14일만 남긴다
  const hist = Object.fromEntries(Object.entries(state.hist || {}).sort().slice(-14));
  const raw = JSON.stringify({ ...state, hist });
  try {
    if (IS_WEB) globalThis.localStorage?.setItem(STORE_KEY, raw);
    else await SecureStore.setItemAsync(STORE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

async function clearState() {
  try {
    if (IS_WEB) globalThis.localStorage?.removeItem(STORE_KEY);
    else await SecureStore.deleteItemAsync(STORE_KEY);
  } catch { /* 지울 것이 없으면 무시 */ }
}

// 연속 기록: 어제부터 거꾸로, 그날 등록한 영양제를 모두 챙긴 날 수 (오늘을 다 챙겼으면 오늘 포함)
function streakOf(hist, doneToday, totalToday) {
  let n = totalToday > 0 && doneToday >= totalToday ? 1 : 0;
  const d = new Date();
  for (let k = 1; k <= 30; k += 1) {
    d.setDate(d.getDate() - 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const h = hist[key];
    if (h && h[1] > 0 && h[0] >= h[1]) n += 1;
    else break;
  }
  return n;
}

// ---------- 알림 (로컬, 서버 없음) ----------
if (!IS_WEB) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

// 시간대마다 매일 알림 1개. 바뀔 때마다 전부 지우고 다시 예약한다.
async function syncNotifications(items, notif, byId) {
  if (IS_WEB) return { ok: false, reason: 'web' };
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!notif.on || !items.length) return { ok: true, count: 0 };
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return { ok: false, reason: 'perm' };
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('intake', { name: '섭취 알림', importance: Notifications.AndroidImportance.HIGH });
    }
    let count = 0;
    for (const s of SLOTS) {
      const list = items.filter((it) => it.slot === s.k);
      if (!list.length) continue;
      const [hour, minute] = (notif.times[s.k] || DEFAULT_TIMES[s.k]).split(':').map(Number);
      const names = list.map((it) => byId[it.pid]?.n).filter(Boolean);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `듀가 톡톡! ${s.t} 섭취 시간이야`,
          body: names.length > 2 ? `${names.slice(0, 2).join(', ')} 외 ${names.length - 2}개` : names.join(', '),
          data: { slot: s.k },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'intake' },
      });
      count += 1;
    }
    return { ok: true, count };
  } catch (e) {
    return { ok: false, reason: 'error', message: String(e?.message || e) };
  }
}

const shiftTime = (hhmm, delta) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (((h * 60 + m + delta) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

// ---------- 검색 ----------
const SYNONYM = {
  오메가: 'EPA+DHA', 오메가3: 'EPA+DHA', 유산균: '프로바이오틱스', 홍삼: '진세노사이드', 밀크씨슬: '실리마린',
  셀렌: '셀레늄', 철분: '철', 멀티: '멀티비타민', 종합: '멀티비타민', 다이어트: '가르시니아',
};
function search(q) {
  const raw = q.trim().toLowerCase();
  if (!raw) return PRODUCTS.slice(0, 30);
  const t = (SYNONYM[raw] || raw).toLowerCase();
  return PRODUCTS.filter(
    (p) => p.n.toLowerCase().includes(raw) || p.c.toLowerCase().includes(raw) || p.g.toLowerCase().includes(t)
      || p.i.some((x) => x[0].toLowerCase().includes(t)),
  ).slice(0, 60);
}

const fmt = (v) => (v >= 1e8 ? `${+(v / 1e8).toFixed(1)}억` : v >= 10000 ? v.toLocaleString('ko-KR') : `${+v.toFixed(2)}`);

// ---------- 마스코트 듀 (도형 스케치) ----------
function Dew({ size = 80, mood = 'smile' }) {
  const u = size / 10;
  const eye = mood === 'happy'
    ? { width: 1.2 * u, height: 0.6 * u, borderTopWidth: 0.26 * u, borderColor: '#3A2218', borderTopLeftRadius: u, borderTopRightRadius: u, top: 4.1 * u }
    : { width: 0.95 * u, height: 0.95 * u, borderRadius: u, backgroundColor: '#3A2218', top: 3.9 * u };
  return (
    <View style={{ width: 10 * u, height: 9.4 * u }}>
      <View style={[st.abs, { left: 0.1 * u, top: 1.3 * u, width: 2.3 * u, height: 2.3 * u, borderRadius: 2 * u, backgroundColor: '#FFD2BB' }]} />
      <View style={[st.abs, { left: 1.1 * u, top: 0.9 * u, width: 7.8 * u, height: 7.2 * u, borderRadius: 4 * u, backgroundColor: '#FFF4E8', borderWidth: 0.45 * u, borderColor: '#FFD2BB' }]} />
      <View style={[st.abs, { right: 0.1 * u, top: 1.3 * u, width: 2.3 * u, height: 2.3 * u, borderRadius: 2 * u, backgroundColor: '#FFD2BB', alignItems: 'center', justifyContent: 'center' }]}>
        <View style={{ width: 1.45 * u, height: 1.45 * u, borderRadius: u, backgroundColor: '#FFEFE0' }} />
        <View style={[st.abs, { left: 1.05 * u, top: 0.6 * u, width: 0.5 * u, height: 0.65 * u, borderLeftWidth: 0.14 * u, borderBottomWidth: 0.14 * u, borderColor: '#4A3228' }]} />
      </View>
      <View style={[st.abs, { left: 0, top: 4.3 * u, width: 2 * u, height: 2.7 * u, borderRadius: 2 * u, backgroundColor: '#FFF4E8', transform: [{ rotate: mood === 'wave' ? '35deg' : '8deg' }] }]} />
      <View style={[st.abs, { right: 0, top: 4.3 * u, width: 2 * u, height: 2.7 * u, borderRadius: 2 * u, backgroundColor: '#FFF4E8', transform: [{ rotate: '-8deg' }] }]} />
      <View style={[st.abs, { left: 2.2 * u, top: 7.6 * u, width: 2.4 * u, height: 1.8 * u, borderRadius: 2 * u, backgroundColor: '#FFF4E8' }]} />
      <View style={[st.abs, { right: 2.2 * u, top: 7.6 * u, width: 2.4 * u, height: 1.8 * u, borderRadius: 2 * u, backgroundColor: '#FFF4E8' }]} />
      <View style={[st.abs, eye, { left: mood === 'happy' ? 3.05 * u : 3.2 * u }]} />
      <View style={[st.abs, eye, { left: mood === 'happy' ? 5.75 * u : 5.9 * u }]} />
      <View style={[st.abs, { left: 2 * u, top: 5 * u, width: 1.6 * u, height: 1.05 * u, borderRadius: u, backgroundColor: '#FFB9A0', opacity: 0.8 }]} />
      <View style={[st.abs, { left: 6.4 * u, top: 5 * u, width: 1.6 * u, height: 1.05 * u, borderRadius: u, backgroundColor: '#FFB9A0', opacity: 0.8 }]} />
      {mood === 'neutral'
        ? <View style={[st.abs, { left: 4.4 * u, top: 5.5 * u, width: 1.2 * u, height: 0.2 * u, backgroundColor: '#3A2218', borderRadius: u }]} />
        : <View style={[st.abs, { left: 4.15 * u, top: 4.9 * u, width: 1.7 * u, height: 0.9 * u, borderBottomWidth: 0.22 * u, borderLeftWidth: 0.22 * u, borderRightWidth: 0.22 * u, borderColor: '#3A2218', borderBottomLeftRadius: u, borderBottomRightRadius: u, borderLeftColor: 'transparent', borderRightColor: 'transparent' }]} />}
    </View>
  );
}

function Bubble({ children }) {
  return <View style={st.bubble}><Text style={st.bubbleText}>{children}</Text></View>;
}

function Chip({ label, on, onPress, small }) {
  return (
    <Pressable onPress={onPress} style={[st.chip, on && st.chipOn, small && { paddingVertical: 4, paddingHorizontal: 9 }]}>
      <Text style={[st.chipText, on && { color: C.text, fontWeight: '700' }, small && { fontSize: 12 }]}>{label}</Text>
    </Pressable>
  );
}

function Btn({ label, onPress, ghost, disabled }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[st.btn, ghost && st.btnGhost, disabled && { opacity: 0.45 }]}>
      <Text style={[st.btnText, ghost && { color: C.text }]}>{label}</Text>
    </Pressable>
  );
}

// ---------- 분석 ----------
function analyze(items) {
  const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
  const totals = {};
  for (const it of items) {
    const p = byId[it.pid];
    if (!p) continue;
    for (const [std, amount, unit] of p.i) {
      const key = `${std}|${unit}`;
      totals[key] = totals[key] || { std, unit, total: 0, from: [] };
      totals[key].total += amount;
      totals[key].from.push(p.n);
    }
  }
  const rows = Object.values(totals).map((r) => {
    const ref = REF[`${r.std}|${r.unit}`];
    let level = 'ok';
    if (ref && ref.ul && r.total > ref.ul) level = 'over';
    else if (r.from.length >= 2) level = 'dup';
    return { ...r, ref, level };
  });
  rows.sort((a, b) => ({ over: 0, dup: 1, ok: 2 }[a.level] - { over: 0, dup: 1, ok: 2 }[b.level]) || b.from.length - a.from.length);

  const conflicts = [];
  for (const s of SLOTS) {
    const inSlot = items.filter((it) => it.slot === s.k).map((it) => byId[it.pid]).filter(Boolean);
    const has = (name) => inSlot.filter((p) => p.i.some((x) => x[0] === name));
    for (const c of CONFLICTS) {
      const A = has(c.a); const B = has(c.b);
      if (A.length && B.length && !(A.length === 1 && B.length === 1 && A[0] === B[0])) {
        conflicts.push({ slot: s.k, ...c, products: [...new Set([...A, ...B].map((p) => p.n))] });
      }
    }
  }
  return { rows, conflicts };
}

// ---------- 화면들 ----------
function TodayScreen({ items, checks, toggle, goAdd, addSample, byId, streak, notifOn, goNotif }) {
  const total = items.length;
  const done = items.filter((it) => checks[it.pid]).length;
  if (!total) {
    return (
      <ScrollView contentContainerStyle={st.page}>
        <Text style={st.h1}>오늘</Text>
        <View style={[st.card, { alignItems: 'center', paddingVertical: 28 }]}>
          <Dew size={120} mood="wave" />
          <Bubble>아직 등록한 영양제가 없어. 첫 번째 영양제를 알려줘!</Bubble>
          <View style={{ height: 14 }} />
          <Btn label="영양제 검색해서 등록하기" onPress={goAdd} />
          <View style={{ height: 8 }} />
          <Btn ghost label="예시 조합 담아 보기" onPress={addSample} />
          <Text style={st.foot}>멀티비타민, 오메가3, 칼슘 등 실제 제품 5개로 분석까지 볼 수 있어요.</Text>
        </View>
        <Text style={st.foot}>사진으로 성분표를 찍어 등록하는 기능은 다음 시제품에서 붙입니다.</Text>
      </ScrollView>
    );
  }
  const all = done === total;
  return (
    <ScrollView contentContainerStyle={st.page}>
      <Text style={st.h1}>오늘도 하나씩, 차근차근</Text>
      <View style={[st.card, st.row, { backgroundColor: C.peachSoft }]}>
        <View style={{ flex: 1 }}>
          <Text style={st.sub}>오늘 챙긴 영양제</Text>
          <Text style={st.big}>{done} / {total}</Text>
          {streak > 0 && <Text style={st.itemSub}>연속 {streak}일 기록 중</Text>}
          <View style={st.track}><View style={[st.fill, { width: `${(done / total) * 100}%` }]} /></View>
        </View>
        <Dew size={78} mood={all ? 'happy' : 'smile'} />
      </View>
      {all && <Bubble>섭취 기록 완료! 오늘도 나를 챙겼네.</Bubble>}
      {!notifOn && (
        <Pressable onPress={goNotif} style={[st.card, st.row]}>
          <Text style={{ fontSize: 18, marginRight: 8 }}>⏰</Text>
          <Text style={[st.itemSub, { flex: 1 }]}>듀가 시간 맞춰 알려줄까? 마이에서 섭취 알림을 켜 보세요.</Text>
          <Text style={{ color: C.pointDark, fontWeight: '700' }}>켜기</Text>
        </Pressable>
      )}
      {SLOTS.map((s) => {
        const list = items.filter((it) => it.slot === s.k);
        if (!list.length) return null;
        return (
          <View key={s.k} style={st.card}>
            <Text style={st.slotTitle}>{s.t}</Text>
            {list.map((it) => {
              const p = byId[it.pid];
              const on = !!checks[it.pid];
              return (
                <Pressable key={it.pid} onPress={() => toggle(it.pid)} style={st.checkRow}>
                  <View style={[st.box, on && st.boxOn]}>{on && <Text style={st.tick}>✓</Text>}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={[st.itemName, on && { color: C.sub, textDecorationLine: 'line-through' }]}>{p.n}</Text>
                    <Text style={st.itemSub}>{p.i.slice(0, 3).map((x) => x[0]).join(' · ')}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        );
      })}
    </ScrollView>
  );
}

function AddScreen({ open }) {
  const [q, setQ] = useState('');
  const res = useMemo(() => search(q), [q]);
  const quick = ['멀티비타민', '오메가3', '유산균', '비타민D', '홍삼', '마그네슘', '루테인', '밀크씨슬', '철분', '칼슘'];
  return (
    <ScrollView contentContainerStyle={st.page} keyboardShouldPersistTaps="handled">
      <Text style={st.h1}>영양제 등록</Text>
      <TextInput value={q} onChangeText={setQ} placeholder="제품명이나 성분으로 검색 (예: 오메가3, 비타민D)" placeholderTextColor={C.sub} style={st.input} />
      <View style={st.wrap}>{quick.map((w) => <Chip key={w} small label={w} on={q === w} onPress={() => setQ(w)} />)}</View>
      <Pressable style={[st.card, st.row, { opacity: 0.6 }]}>
        <Text style={{ fontSize: 20, marginRight: 8 }}>📷</Text>
        <Text style={[st.sub, { flex: 1 }]}>성분표 사진으로 등록 (다음 시제품에서 연결)</Text>
      </Pressable>
      <Text style={st.sub}>{q ? `검색 결과 ${res.length}개` : '등록 가능한 제품 예시'} · 국내 신고 건강기능식품</Text>
      {res.map((p) => (
        <Pressable key={p.id} onPress={() => open(p)} style={st.card}>
          <Text style={st.itemName}>{p.n}</Text>
          <Text style={st.itemSub}>{p.c}</Text>
          <View style={[st.wrap, { marginTop: 6 }]}>
            {p.i.slice(0, 4).map((x, k) => <Text key={k} style={st.ing}>{x[0]} {fmt(x[1])}{x[2]}</Text>)}
            {p.i.length > 4 && <Text style={st.ing}>+{p.i.length - 4}</Text>}
          </View>
        </Pressable>
      ))}
      {!res.length && <Text style={st.foot}>찾는 제품이 없어요. 시제품에는 355개 제품만 들어 있어요. 실제 앱에는 4만여 개가 들어갑니다.</Text>}
    </ScrollView>
  );
}

function MineScreen({ items, byId, remove, setSlot, goAnalysis, goAdd }) {
  return (
    <ScrollView contentContainerStyle={st.page}>
      <Text style={st.h1}>내 영양제 {items.length ? `${items.length}개` : ''}</Text>
      {!items.length && (
        <View style={[st.card, { alignItems: 'center' }]}>
          <Dew size={90} />
          <Bubble>아직 비어 있어. 등록 탭에서 찾아봐!</Bubble>
          <View style={{ height: 10 }} /><Btn label="등록하러 가기" onPress={goAdd} />
        </View>
      )}
      {items.map((it) => {
        const p = byId[it.pid];
        return (
          <View key={it.pid} style={st.card}>
            <View style={st.row}>
              <View style={{ flex: 1 }}>
                <Text style={st.itemName}>{p.n}</Text>
                <Text style={st.itemSub}>{p.c}</Text>
              </View>
              <Pressable onPress={() => remove(it.pid)}><Text style={{ color: C.red, fontSize: 13 }}>빼기</Text></Pressable>
            </View>
            <View style={[st.wrap, { marginTop: 8 }]}>
              {SLOTS.map((s) => <Chip key={s.k} small label={s.t} on={it.slot === s.k} onPress={() => setSlot(it.pid, s.k)} />)}
            </View>
          </View>
        );
      })}
      {items.length > 0 && <Btn label="성분 분석 보기" onPress={goAnalysis} />}
    </ScrollView>
  );
}

function AnalysisScreen({ items, autoFix }) {
  const { rows, conflicts } = useMemo(() => analyze(items), [items]);
  if (!items.length) {
    return (
      <ScrollView contentContainerStyle={st.page}>
        <Text style={st.h1}>내 조합 분석</Text>
        <View style={[st.card, { alignItems: 'center' }]}><Dew size={90} mood="neutral" /><Text style={st.sub}>영양제를 등록하면 성분 합계와 주의사항을 보여드려요.</Text></View>
      </ScrollView>
    );
  }
  const over = rows.filter((r) => r.level === 'over');
  const dup = rows.filter((r) => r.level === 'dup');
  return (
    <ScrollView contentContainerStyle={st.page}>
      <View style={st.row}><Text style={[st.h1, { flex: 1 }]}>내 조합 분석</Text><Dew size={40} mood="neutral" /></View>
      <View style={st.wrap}>
        <Text style={[st.badge, { backgroundColor: C.redSoft, color: C.red }]}>확인 필요 {over.length + conflicts.length}</Text>
        <Text style={[st.badge, { backgroundColor: C.yellowSoft, color: C.yellow }]}>조정 권장 {dup.length}</Text>
      </View>

      {over.map((r) => (
        <View key={r.std + r.unit} style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.red }]}>
          <Text style={st.alertTitle}>● {r.std} 하루 합계 {fmt(r.total)}{r.unit}</Text>
          <Text style={st.itemSub}>상한 {fmt(r.ref.ul)}{r.unit}을 넘었어요{r.ref.note ? ` (${r.ref.note})` : ''}. 들어 있는 제품: {r.from.join(', ')}</Text>
        </View>
      ))}
      {conflicts.map((c, k) => (
        <View key={k} style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.red }]}>
          <Text style={st.alertTitle}>● {slotName(c.slot)}에 {c.a} ↔ {c.b}</Text>
          <Text style={st.itemSub}>{c.msg}</Text>
          <Text style={st.itemSub}>해당 제품: {c.products.join(', ')}</Text>
          <View style={{ height: 8 }} /><Btn ghost label="시간표 자동으로 나누기" onPress={() => autoFix(c)} />
        </View>
      ))}
      {dup.map((r) => (
        <View key={r.std + r.unit} style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.yellow }]}>
          <Text style={[st.alertTitle, { color: C.yellow }]}>● {r.std} 중복 ({r.from.length}개 제품)</Text>
          <Text style={st.itemSub}>{r.from.join(', ')}에 모두 들어 있어요. 합계 {fmt(r.total)}{r.unit}{r.ref ? `, 1일 기준치의 ${Math.round((r.total / r.ref.rdi) * 100)}%` : ''}.</Text>
        </View>
      ))}
      {!over.length && !conflicts.length && !dup.length && (
        <View style={[st.card, { borderLeftWidth: 4, borderLeftColor: C.green }]}><Text style={[st.alertTitle, { color: C.green }]}>● 지금 조합에서 찾은 문제는 없어요</Text></View>
      )}

      <Text style={[st.slotTitle, { marginTop: 10 }]}>하루 성분 합계</Text>
      {rows.map((r) => {
        const ref = r.ref;
        const maxv = ref ? Math.max(ref.ul || ref.rdi * 2, r.total) : null;
        return (
          <View key={r.std + r.unit} style={[st.card, { paddingVertical: 10 }]}>
            <View style={st.row}><Text style={[st.itemName, { flex: 1 }]}>{r.std}</Text><Text style={st.itemSub}>{fmt(r.total)} {r.unit}</Text></View>
            {ref ? (
              <View style={[st.track, { marginTop: 6 }]}>
                <View style={[st.fill, { width: `${Math.min(100, (r.total / maxv) * 100)}%`, backgroundColor: r.level === 'over' ? C.red : C.point }]} />
                <View style={[st.mark, { left: `${(ref.rdi / maxv) * 100}%`, backgroundColor: C.green }]} />
                {ref.ul && <View style={[st.mark, { left: `${Math.min(99, (ref.ul / maxv) * 100)}%`, backgroundColor: C.red }]} />}
              </View>
            ) : <Text style={[st.itemSub, { marginTop: 4 }]}>기준치 정보 없음</Text>}
          </View>
        );
      })}
      <Text style={st.foot}>초록 선은 1일 기준치, 빨간 선은 상한이에요. 제품 표시량(1일 섭취량 기준)으로 계산했어요. 권장량·상한량은 기획 검토용 참고값이에요.{'\n'}건강정보이며 진단·처방을 대신하지 않아요. 약을 드신다면 의사·약사와 상담하세요.</Text>
    </ScrollView>
  );
}

function MyScreen({ notif, setNotif, notifStatus, onEnable, onReset, saved }) {
  const [confirm, setConfirm] = useState(false);
  const statusText = IS_WEB
    ? '웹 미리보기에서는 알림이 울리지 않아요. 휴대폰 Expo Go에서 확인하세요.'
    : notifStatus.reason === 'perm'
      ? '알림 권한이 꺼져 있어요. 휴대폰 설정에서 필듀(Expo Go) 알림을 허용해 주세요.'
      : notifStatus.reason === 'error'
        ? `알림 예약에 실패했어요: ${notifStatus.message}`
        : notif.on
          ? `매일 ${notifStatus.count || 0}개 시간대에 알려드려요.`
          : '알림이 꺼져 있어요.';
  return (
    <ScrollView contentContainerStyle={st.page}>
      <Text style={st.h1}>마이</Text>
      <View style={[st.card, st.row, { backgroundColor: C.peachSoft }]}>
        <View style={{ flex: 1 }}>
          <Text style={st.itemName}>내 정보는 내가 관리해요</Text>
          <Text style={st.itemSub}>저장 위치: {IS_WEB ? '이 브라우저 (미리보기)' : '이 기기 (암호화 저장)'}</Text>
          <Text style={st.itemSub}>{saved ? '자동 저장됨' : '저장 중…'}</Text>
        </View>
        <Dew size={64} />
      </View>
      <Bubble>네 정보는 이 휴대폰 안에만 있어.</Bubble>

      <View style={st.card}>
        <View style={st.row}>
          <Text style={[st.slotTitle, { flex: 1, marginBottom: 0 }]}>⏰ 섭취 알림</Text>
          <Switch value={notif.on} onValueChange={(v) => (v ? onEnable() : setNotif({ ...notif, on: false }))}
            trackColor={{ true: C.point, false: C.line }} thumbColor="#fff" activeThumbColor="#fff" />
        </View>
        <Text style={[st.itemSub, { marginBottom: 6 }]}>{statusText}</Text>
        {SLOTS.map((s) => (
          <View key={s.k} style={[st.row, { paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.line }]}>
            <Text style={[st.itemName, { flex: 1, fontSize: 14 }]}>{s.t}</Text>
            <Pressable onPress={() => setNotif({ ...notif, times: { ...notif.times, [s.k]: shiftTime(notif.times[s.k], -30) } })} style={st.step}><Text style={st.stepText}>−</Text></Pressable>
            <Text style={[st.itemName, { width: 58, textAlign: 'center' }]}>{notif.times[s.k]}</Text>
            <Pressable onPress={() => setNotif({ ...notif, times: { ...notif.times, [s.k]: shiftTime(notif.times[s.k], 30) } })} style={st.step}><Text style={st.stepText}>＋</Text></Pressable>
          </View>
        ))}
        <Text style={st.foot}>영양제를 등록한 시간대에만 알림이 가요. 시간은 30분씩 바꿀 수 있어요.</Text>
      </View>

      {['기본 정보 (성별·나이)', '건강 목표 · 복용약', '임신·수유 상태'].map((t) => (
        <View key={t} style={[st.card, st.row]}><Text style={[st.itemName, { flex: 1 }]}>{t}</Text><Text style={st.sub}>준비 중</Text></View>
      ))}
      <Pressable onPress={() => (confirm ? (onReset(), setConfirm(false)) : setConfirm(true))} style={[st.card, st.row, confirm && { borderColor: C.red }]}>
        <Text style={[st.itemName, { flex: 1, color: C.red }]}>{confirm ? '한 번 더 누르면 모두 지워져요' : '모든 데이터 삭제'}</Text>
        <Text style={st.sub}>{confirm ? '삭제' : ''}</Text>
      </Pressable>
      <Text style={st.foot}>필듀 시제품 v0.2 · 대외비{'\n'}제품 정보 출처: 식품의약품안전처 건강기능식품정보(공공데이터포털){'\n'}내 영양제, 체크 기록, 알림 설정은 이 기기에만 저장돼요.</Text>
    </ScrollView>
  );
}

function ProductSheet({ p, onClose, onAdd, added }) {
  const [slot, setSlot] = useState(p ? suggestSlot(p) : 'morning');
  if (!p) return null;
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={st.dim}>
        <View style={st.sheet}>
          <ScrollView>
            <View style={st.row}>
              <View style={{ flex: 1 }}>
                <Text style={st.h2}>{p.n}</Text>
                <Text style={st.itemSub}>{p.c} · {p.g}</Text>
              </View>
              <Pressable onPress={onClose}><Text style={{ fontSize: 22, color: C.sub }}>✕</Text></Pressable>
            </View>
            <Text style={[st.slotTitle, { marginTop: 14 }]}>성분 · 함량</Text>
            {p.i.map((x, k) => (
              <View key={k} style={st.ingRow}>
                <Text style={[st.itemName, { flex: 1 }]}>{x[0]}</Text>
                <Text style={st.itemName}>{fmt(x[1])} {x[2]}</Text>
                <Text style={[st.itemSub, { width: 78, textAlign: 'right' }]}>/ {x[3]}</Text>
              </View>
            ))}
            {!!p.s && <><Text style={[st.slotTitle, { marginTop: 12 }]}>섭취 방법</Text><Text style={st.itemSub}>{p.s}</Text></>}
            <Text style={[st.slotTitle, { marginTop: 12 }]}>언제 먹을까요?</Text>
            <View style={st.wrap}>{SLOTS.map((s) => <Chip key={s.k} label={s.t} on={slot === s.k} onPress={() => setSlot(s.k)} />)}</View>
            <Text style={st.foot}>성분에 맞춰 시간을 미리 골라 뒀어요. 바꿀 수 있어요.</Text>
            <Btn label={added ? '이미 내 영양제에 있어요' : '내 영양제에 추가'} disabled={added} onPress={() => onAdd(p, slot)} />
            <Text style={st.foot}>출처: 식품의약품안전처 건강기능식품정보. 표시량은 제품 신고 기준이에요.</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ---------- 앱 ----------
const TABS = [
  { k: 'today', t: '오늘', i: '☀︎' },
  { k: 'mine', t: '내 영양제', i: '◫' },
  { k: 'add', t: '등록', i: '＋' },
  { k: 'analysis', t: '분석', i: '◎' },
  { k: 'my', t: '마이', i: '☺︎' },
];

export default function App() {
  const byId = useMemo(() => Object.fromEntries(PRODUCTS.map((p) => [p.id, p])), []);
  const [tab, setTab] = useState('today');
  const [items, setItems] = useState([]);       // [{pid, slot}]
  const [checks, setChecks] = useState({});      // 오늘 체크 {pid: true}
  const [day, setDay] = useState(today());
  const [hist, setHist] = useState({});          // {날짜: [챙긴 수, 전체 수]}
  const [notif, setNotif] = useState({ on: false, times: DEFAULT_TIMES });
  const [notifStatus, setNotifStatus] = useState({ ok: true, count: 0 });
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(true);
  const [sheet, setSheet] = useState(null);
  const [toast, setToast] = useState('');
  const stateRef = useRef(null);
  stateRef.current = { items, checks, day, hist };

  // 날짜가 바뀌면 어제 기록을 남기고 오늘 체크를 비운다
  const rollDay = () => {
    const now = today();
    const cur = stateRef.current;
    if (cur.day === now) return;
    const done = cur.items.filter((it) => cur.checks[it.pid]).length;
    setHist((h) => ({ ...h, [cur.day]: [done, cur.items.length] }));
    setChecks({});
    setDay(now);
  };

  // 처음 켤 때 기기에서 불러오기
  useEffect(() => {
    (async () => {
      const s = await loadState();
      if (s) {
        const its = (s.items || []).map(([pid, slot]) => ({ pid, slot })).filter((x) => byId[x.pid]);
        const h = { ...(s.hist || {}) };
        let ch = Object.fromEntries((s.done || []).map((id) => [id, true]));
        if (s.day && s.day !== today()) {             // 마지막으로 연 날이 오늘이 아니면
          h[s.day] = [its.filter((it) => ch[it.pid]).length, its.length];
          ch = {};
        }
        setItems(its);
        setChecks(ch);
        setHist(h);
        if (s.notif) setNotif({ on: !!s.notif.on, times: { ...DEFAULT_TIMES, ...(s.notif.times || {}) } });
      }
      setDay(today());
      setLoaded(true);
    })();
  }, [byId]);

  // 바뀔 때마다 기기에 저장
  useEffect(() => {
    if (!loaded) return;
    setSaved(false);
    const state = {
      v: 1, day,
      items: items.map((x) => [x.pid, x.slot]),
      done: Object.keys(checks).filter((k) => checks[k]),
      hist, notif,
    };
    saveState(state).then(setSaved);
  }, [loaded, items, checks, day, hist, notif]);

  // 영양제나 알림 설정이 바뀌면 알림 다시 예약
  useEffect(() => {
    if (!loaded) return;
    syncNotifications(items, notif, byId).then(setNotifStatus);
  }, [loaded, items, notif, byId]);

  // 앱으로 돌아올 때 날짜 확인, 알림을 누르면 오늘 탭으로
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') rollDay(); });
    let resp;
    if (!IS_WEB) resp = Notifications.addNotificationResponseReceivedListener(() => setTab('today'));
    return () => { sub.remove(); resp?.remove(); };
  }, []);

  const enableNotif = async () => {
    if (IS_WEB) { setNotif((n) => ({ ...n, on: true })); return; }
    try {
      const cur = await Notifications.getPermissionsAsync();
      const res = cur.granted ? cur : await Notifications.requestPermissionsAsync();
      if (!res.granted) { setNotifStatus({ ok: false, reason: 'perm' }); say('알림 권한을 허용해 주세요'); return; }
      setNotif((n) => ({ ...n, on: true }));
      say('섭취 알림을 켰어요');
    } catch (e) {
      setNotifStatus({ ok: false, reason: 'error', message: String(e?.message || e) });
    }
  };
  const resetAll = async () => {
    await clearState();
    if (!IS_WEB) { try { await Notifications.cancelAllScheduledNotificationsAsync(); } catch { /* 없음 */ } }
    setItems([]); setChecks({}); setHist({}); setNotif({ on: false, times: DEFAULT_TIMES });
    say('모든 데이터를 지웠어요');
  };
  const streak = streakOf(hist, items.filter((it) => checks[it.pid]).length, items.length);

  const say = (m) => { setToast(m); setTimeout(() => setToast(''), 1800); };
  const add = (p, slot) => {
    setItems((xs) => (xs.some((x) => x.pid === p.id) ? xs : [...xs, { pid: p.id, slot }]));
    setSheet(null); say(`${slotName(slot)}에 추가했어요`);
  };
  const addSample = () => {
    const pick = (g, pred = () => true) => PRODUCTS.find((p) => p.g === g && pred(p));
    const sample = [
      pick('멀티비타민', (p) => p.i.some((x) => x[0] === '철')) || pick('멀티비타민'),
      pick('오메가3', (p) => p.i.some((x) => x[0] === '비타민D')) || pick('오메가3'),
      pick('비타민D'), pick('칼슘'), pick('유산균'),
    ].filter(Boolean);
    setItems(sample.map((p) => ({ pid: p.id, slot: p.g === '칼슘' ? 'morning' : suggestSlot(p) })));
    setChecks({}); say('예시 조합을 담았어요. 분석 탭도 확인해 보세요');
  };
  const autoFix = (c) => {
    setItems((xs) => xs.map((x) => {
      if (x.slot !== c.slot) return x;
      const p = byId[x.pid];
      const hasA = p.i.some((i) => i[0] === c.a); const hasB = p.i.some((i) => i[0] === c.b);
      if (hasA && !hasB) return { ...x, slot: 'dinner' };
      if (hasB && !hasA) return { ...x, slot: c.slot === 'fast' ? 'morning' : 'fast' };
      return x;
    }));
    say('시간표를 나눴어요');
  };

  return (
    <View style={st.root}>
      <View style={{ flex: 1 }}>
        {tab === 'today' && <TodayScreen items={items} checks={checks} byId={byId} streak={streak} notifOn={notif.on} goNotif={() => setTab('my')} toggle={(id) => { rollDay(); setChecks((c) => ({ ...c, [id]: !c[id] })); }} goAdd={() => setTab('add')} addSample={addSample} />}
        {tab === 'mine' && <MineScreen items={items} byId={byId} remove={(id) => setItems((xs) => xs.filter((x) => x.pid !== id))} setSlot={(id, s) => setItems((xs) => xs.map((x) => (x.pid === id ? { ...x, slot: s } : x)))} goAnalysis={() => setTab('analysis')} goAdd={() => setTab('add')} />}
        {tab === 'add' && <AddScreen open={setSheet} />}
        {tab === 'analysis' && <AnalysisScreen items={items} autoFix={autoFix} />}
        {tab === 'my' && <MyScreen notif={notif} setNotif={setNotif} notifStatus={notifStatus} onEnable={enableNotif} onReset={resetAll} saved={saved} />}
      </View>
      {!!toast && <View style={st.toast}><Text style={{ color: '#fff' }}>{toast}</Text></View>}
      <View style={st.tabbar}>
        {TABS.map((t) => (
          <Pressable key={t.k} onPress={() => setTab(t.k)} style={st.tab}>
            {t.k === 'add'
              ? <View style={st.plus}><Text style={{ color: C.text, fontSize: 22, fontWeight: '700' }}>＋</Text></View>
              : <Text style={{ fontSize: 18, color: tab === t.k ? C.pointDark : C.sub }}>{t.i}</Text>}
            <Text style={[st.tabText, tab === t.k && { color: C.pointDark, fontWeight: '700' }]}>{t.t}</Text>
          </Pressable>
        ))}
      </View>
      {sheet && <ProductSheet key={sheet.id} p={sheet} onClose={() => setSheet(null)} onAdd={add} added={items.some((x) => x.pid === sheet.id)} />}
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  abs: { position: 'absolute' },
  page: { padding: 16, paddingTop: TOP, paddingBottom: 40 },
  h1: { fontSize: 24, fontWeight: '800', color: C.text, marginBottom: 12 },
  h2: { fontSize: 19, fontWeight: '800', color: C.text },
  big: { fontSize: 28, fontWeight: '800', color: C.text, marginVertical: 4 },
  sub: { fontSize: 13, color: C.sub, marginBottom: 6 },
  foot: { fontSize: 12, color: C.sub, marginVertical: 10, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  card: { backgroundColor: C.card, borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.line },
  bubble: { alignSelf: 'center', backgroundColor: C.card, borderWidth: 1, borderColor: C.peach, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 14, marginVertical: 8, maxWidth: 320 },
  bubbleText: { color: C.text, fontSize: 14, textAlign: 'center' },
  chip: { borderWidth: 1, borderColor: C.line, backgroundColor: C.card, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 12 },
  chipOn: { backgroundColor: C.peach, borderColor: C.point },
  chipText: { color: C.sub, fontSize: 13 },
  btn: { backgroundColor: C.point, borderRadius: 14, paddingVertical: 14, alignItems: 'center', alignSelf: 'stretch' },
  btnGhost: { backgroundColor: C.card, borderWidth: 1, borderColor: C.point },
  btnText: { color: C.text, fontWeight: '800', fontSize: 15 },
  input: { backgroundColor: C.card, borderWidth: 1, borderColor: C.peach, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: C.text, marginBottom: 10 },
  track: { height: 10, backgroundColor: C.cream, borderRadius: 6, overflow: 'visible', marginTop: 6 },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: C.point, borderRadius: 6 },
  mark: { position: 'absolute', top: -3, bottom: -3, width: 2, borderRadius: 1 },
  slotTitle: { fontSize: 15, fontWeight: '800', color: C.text, marginBottom: 6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 10 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: C.point, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.point },
  tick: { color: C.text, fontWeight: '900' },
  itemName: { fontSize: 15, color: C.text, fontWeight: '600' },
  itemSub: { fontSize: 12.5, color: C.sub, marginTop: 2, lineHeight: 18 },
  ing: { fontSize: 12, color: C.text, backgroundColor: C.peachSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  ingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.line, gap: 8 },
  badge: { fontSize: 12.5, fontWeight: '700', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  alertTitle: { fontSize: 15, fontWeight: '800', color: C.red, marginBottom: 4 },
  tabbar: { flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingBottom: Platform.OS === 'ios' ? 24 : 8, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 11, color: C.sub, marginTop: 2 },
  plus: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.point, alignItems: 'center', justifyContent: 'center', marginTop: -16 },
  dim: { flex: 1, backgroundColor: 'rgba(74,50,40,0.35)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 30 },
  step: { width: 34, height: 30, borderRadius: 8, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card },
  stepText: { fontSize: 16, color: C.text, fontWeight: '700' },
  toast: { position: 'absolute', bottom: 90, alignSelf: 'center', backgroundColor: 'rgba(74,50,40,0.9)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
});


// 자동 생성: scripts/make_data.py
// 출처: 식품의약품안전처 건강기능식품정보 (공공데이터포털), 시제품용 일부 발췌
const PRODUCTS = [{"id":"200400200142236","g":"멀티비타민","n":"The 에센셜 멀티비타민미네랄","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 3정을 물과 함께 섭취하십시오.","i":[["칼슘",210.0,"mg","1800mg"],["마그네슘",94.5,"mg","1800mg"],["비타민C",100.0,"mg","1800mg"],["아연",21.0,"mg","1800mg"],["나이아신",22.0,"mg NE","1800mg"],["비타민E",5.0,"mg α-TE","1800mg"],["철",6.0,"mg","1800mg"],["비타민B1",8.0,"mg","1800mg"],["크롬",24.0,"μg","1800mg"],["판토텐산",10.0,"mg","1800mg"],["비오틴",90.0,"μg","1800mg"],["몰리브덴",20.0,"μg","1800mg"]]},{"id":"200400200142235","g":"멀티비타민","n":"데일리 에너지 올인원 끌올팩","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 1포(4정)를 물과 함께 섭취하십시오.[비타민정제 (1,000mg x 1정), 밀크씨슬정제(700mg x …","i":[["비타민C",100.0,"mg","4g"],["비타민B6",60.0,"mg","4g"],["비타민B1",48.0,"mg","4g"],["비타민B2",56.0,"mg","4g"],["비타민E",11.0,"mg α-TE","4g"],["철",12.0,"mg","4g"],["비오틴",150.0,"μg","4g"],["크롬",30.0,"μg","4g"],["몰리브덴",25.0,"μg","4g"],["요오드",150.0,"μg","4g"],["비타민B12",96.0,"μg","4g"],["망간",3.0,"mg","4g"]]},{"id":"200400200024194","g":"멀티비타민","n":"여에스더 멀티비타민 미네랄 Essential","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민A",606.0,"μg RAE","1000mg"],["비타민B1",50.0,"mg","1000mg"],["비타민B2",1.7,"mg","1000mg"],["비타민B6",2.2,"mg","1000mg"],["비타민B12",20.0,"μg","1000mg"],["비타민C",100.0,"mg","1000mg"],["비타민D",10.0,"μg","1000mg"],["비타민E",13.6,"mg α-TE","1000mg"],["비타민K",70.0,"μg","1000mg"],["나이아신",15.0,"mg","1000mg"],["판토텐산",7.0,"mg","1000mg"],["엽산",600.0,"μg DFE","1000mg"]]},{"id":"20240028080649","g":"멀티비타민","n":"비오틴 플러스 맥스 남성용","c":"콜마비앤에이치(주)세종3공장","s":"1일 1회, 1회 4정을 물과 함께 섭취하십시오","i":[["옥타코사놀",20.0,"mg","2,400 mg"],["비타민B1",100.0,"mg","2,400 mg"],["비타민B2",1.4,"mg","2,400 mg"],["비타민B6",0.45,"mg","2,400 mg"],["비타민B12",2.4,"μg","2,400 mg"],["비타민C",100.0,"mg","2,400 mg"],["비타민D",10.0,"μg","2,400 mg"],["비타민E",11.0,"mg α-TE","2,400 mg"],["나이아신",15.0,"mg NE","2,400 mg"],["판토텐산",180.0,"mg","2,400 mg"],["엽산",340.0,"μg DFE","2,400 mg"],["비오틴",1000.0,"μg","2,400 mg"]]},{"id":"20130020008712","g":"멀티비타민","n":"슬림데이 그린팝","c":"(주)오투바이오","s":"1일 2회, 1회 1정씩 씹어드십시오.","i":[["가르시니아 HCA",1000.0,"mg","6,400mg"],["비타민C",100.0,"mg","6,400mg"],["나이아신",15.0,"mg","6,400mg"],["아연",8.5,"mg","6,400mg"],["비타민D",10.0,"μg","6,400mg"],["판토텐산",5.0,"mg","6,400mg"],["비타민B1",1.2,"mg","6,400mg"],["비타민B2",1.4,"mg","6,400mg"],["비타민B6",1.5,"mg","6,400mg"]]},{"id":"200700170353355","g":"멀티비타민","n":"올인원 멀티비타민","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["비타민C",30.0,"mg","1600mg"],["마그네슘",94.5,"mg","1600mg"],["판토텐산",4.0,"mg","1600mg"],["칼슘",210.0,"mg","1600mg"],["비타민B6",1.5,"mg","1600mg"],["비타민B2",1.4,"mg","1600mg"],["비타민B1",1.2,"mg","1600mg"],["비타민B12",2.4,"μg","1600mg"],["비타민E",3.3,"mg α-TE","1600mg"],["나이아신",15.0,"mg NE","1600mg"],["아연",8.5,"mg","1600mg"],["비타민D",10.0,"μg","1600mg"]]},{"id":"202600181284","g":"멀티비타민","n":"고려비타 올인원 멀티비타민","c":"주식회사 비에스바이오","s":"1일 1회, 1회 1포(1포 : 마그네슘정제 1100mg x 1정, 비타민군정제 700mg x 1정, 비타민미네랄정제 100…","i":[["마그네슘",315.0,"mg","4000mg"],["밀크씨슬(카르두스 마리아누스)",130.0,"mg","4000mg"],["비타민B6",65.0,"mg","4000mg"],["비타민B1",48.0,"mg","4000mg"],["비타민B2",56.0,"mg","4000mg"],["나이아신",45.0,"mg NE","4000mg"],["판토텐산",25.0,"mg","4000mg"],["비타민B12",24.0,"μg","4000mg"],["엽산",680.0,"μg DFE","4000mg"],["비오틴",150.0,"μg","4000mg"],["비타민E",11.0,"mg","4000mg"],["비타민D",10.0,"μg","4000mg"]]},{"id":"201000190041606","g":"멀티비타민","n":"프리미엄 덴티인사","c":"엔피케이바이오 주식회사","s":"1일 1회, 1회 1정을 물과 함께 섭취","i":[["총 플라보노이드",20.0,"mg","1,300mg"],["비타민C",100.0,"mg","1,300mg"],["비타민D",10.0,"μg","1,300mg"],["아연",8.5,"mg","1,300mg"],["셀레늄",55.0,"μg","1,300mg"],["칼슘",210.0,"mg","1,300mg"]]},{"id":"200400200142227","g":"멀티비타민","n":"플로메르 포맘 스텝2","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 1포(1정, 3캡슐)를 물과 함께 섭취하십시오.[비타민정제 (850mg x 1정), 프로바이오틱스캡슐(32…","i":[["비타민C",110.0,"mg","2.31g"],["철",35.0,"mg","2.31g"],["비타민E",12.0,"mg α-TE","2.31g"],["나이아신",17.0,"mg NE","2.31g"],["요오드",150.0,"μg","2.31g"],["아연",10.5,"mg","2.31g"],["크롬",25.0,"μg","2.31g"],["몰리브덴",25.0,"μg","2.31g"],["망간",3.5,"mg","2.31g"],["비타민A",300.0,"μg RAE","2.31g"],["판토텐산",6.0,"mg","2.31g"],["셀레늄",64.0,"μg","2.31g"]]},{"id":"200400200083516","g":"멀티비타민","n":"바디엔 펩타이드","c":"주식회사 노바렉스","s":"1일 1회, 1회 1포를 물에 타서 섭취하십시오.","i":[["Gly-Thr-Trp-Tyr",31.0,"mg","40000mg"],["식이섬유",4200.0,"mg","40000mg"],["칼슘",210.0,"mg","40000mg"],["마그네슘",94.5,"mg","40000mg"],["비타민E",11.0,"mg α-TE","40000mg"],["철",12.0,"mg","40000mg"],["아연",34.0,"mg","40000mg"],["비타민A",3150.0,"μg RAE","40000mg"],["비타민D",70.0,"μg","40000mg"],["비타민B2",26.6,"mg","40000mg"],["비타민B6",25.5,"mg","40000mg"],["나이아신",30.0,"mg NE","40000mg"]]},{"id":"20190009483966","g":"멀티비타민","n":"하루틴 리포좀 멀티비타민 밸런스","c":"우리바이오(주)","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민A",210.0,"μg RAE","500 mg"],["비타민D",3.0,"μg","500 mg"],["비타민E",3.3,"mg α-TE","500 mg"],["비타민B1",0.36,"mg","500 mg"],["비타민B2",0.42,"mg","500 mg"],["나이아신",4.5,"mg NE","500 mg"],["판토텐산",1.5,"mg","500 mg"],["비타민B6",0.45,"mg","500 mg"],["엽산",120.0,"μg DFE","500 mg"],["비타민B12",0.72,"μg","500 mg"],["비오틴",9.0,"μg","500 mg"],["비타민C",30.0,"mg","500 mg"]]},{"id":"20040020071512","g":"멀티비타민","n":"슬림 버니 레드 픽","c":"에프엔바이오(주)","s":"1일 2회, 1회 1정을 씹어드십시오","i":[["가르시니아 HCA",1100.0,"mg","6,400mg"],["비타민C",100.0,"mg","6,400mg"],["나이아신",15.0,"mg NE","6,400mg"],["아연",8.5,"mg","6,400mg"],["판토텐산",5.0,"mg","6,400mg"],["비타민D",10.0,"μg","6,400mg"],["비타민B6",1.5,"mg","6,400mg"],["비타민B1",1.2,"mg","6,400mg"],["비타민B2",1.4,"mg","6,400mg"]]},{"id":"20240028080645","g":"멀티비타민","n":"하겐리서치 멀티비타민 맥스","c":"콜마비앤에이치(주)세종3공장","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["비타민A",700.0,"μg RAE","2,200 mg"],["비타민B1",100.0,"mg","2,200 mg"],["비타민B2",50.0,"mg","2,200 mg"],["비타민B6",30.0,"mg","2,200 mg"],["비타민B12",500.0,"μg","2,200 mg"],["비타민C",100.0,"mg","2,200 mg"],["비타민D",50.0,"μg","2,200 mg"],["비타민E",11.0,"mg α-TE","2,200 mg"],["비타민K",70.0,"μg","2,200 mg"],["나이아신",15.0,"mg NE","2,200 mg"],["판토텐산",50.0,"mg","2,200 mg"],["엽산",680.0,"μg DFE","2,200 mg"]]},{"id":"20230029284271","g":"멀티비타민","n":"알고케어 종합비타민 보틀","c":"(주)웰레스트","s":"1일 1회, 1회 12정을 충분한 물과 함께 섭취하십시오.","i":[["비타민C",200.0,"mg","660mg"],["나이아신",22.5,"mg NE","660mg"],["판토텐산",20.0,"mg","660mg"],["철",6.0,"mg","660mg"],["비타민E",4.4,"mg α-TE","660mg"],["비타민B1",12.0,"mg","660mg"],["크롬",24.0,"μg","660mg"],["아연",8.5,"mg","660mg"],["몰리브덴",20.0,"μg","660mg"],["비타민K",28.0,"μg","660mg"],["망간",2.4,"mg","660mg"],["비타민B2",4.2,"mg","660mg"]]},{"id":"201000190041605","g":"멀티비타민","n":"컴플리트 맨 이지(EASY)","c":"엔피케이바이오 주식회사","s":"1일 1회, 1회 2정을 물과 함께 섭취","i":[["비타민C",100.0,"mg","1,700mg"],["비타민B1",24.0,"mg","1,700mg"],["나이아신",22.5,"mg NE","1,700mg"],["비타민B6",22.5,"mg","1,700mg"],["비타민B2",25.2,"mg","1,700mg"],["판토텐산",25.0,"mg","1,700mg"],["비오틴",120.0,"μg","1,700mg"],["엽산",600.0,"μg DFE","1,700mg"],["비타민B12",36.0,"μg","1,700mg"],["비타민A",700.0,"μg RAE","1,700mg"],["비타민D",10.0,"μg","1,700mg"],["비타민E",11.0,"mg α-TE","1,700mg"]]},{"id":"20190009483957","g":"멀티비타민","n":"하루틴 리포좀 멀티비타민 골드","c":"우리바이오(주)","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민A",210.0,"μg RAE","500 mg"],["비타민D",3.0,"μg","500 mg"],["비타민E",3.3,"mg α-TE","500 mg"],["비타민B1",0.36,"mg","500 mg"],["비타민B2",0.42,"mg","500 mg"],["나이아신",4.5,"mg NE","500 mg"],["판토텐산",1.5,"mg","500 mg"],["비타민B6",0.45,"mg","500 mg"],["엽산",120.0,"μg DFE","500 mg"],["비타민B12",0.72,"μg","500 mg"],["비오틴",9.0,"μg","500 mg"],["비타민C",30.0,"mg","500 mg"]]},{"id":"20190009483952","g":"멀티비타민","n":"하루틴 리포좀 멀티비타민 플러스","c":"우리바이오(주)","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민A",210.0,"μg RAE","500 mg"],["비타민D",3.0,"μg","500 mg"],["비타민E",3.3,"mg α-TE","500 mg"],["비타민B1",0.36,"mg","500 mg"],["비타민B2",0.42,"mg","500 mg"],["나이아신",4.5,"mg NE","500 mg"],["판토텐산",1.5,"mg","500 mg"],["비타민B6",0.45,"mg","500 mg"],["엽산",120.0,"μg DFE","500 mg"],["비타민B12",0.72,"μg","500 mg"],["비오틴",9.0,"μg","500 mg"],["비타민C",30.0,"mg","500 mg"]]},{"id":"20200016052467","g":"멀티비타민","n":"BTGIN 데일리비타","c":"주식회사 상상바이오","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민A",700.0,"μg RAE","600mg"],["비타민B1",1.2,"mg","600mg"],["비타민B2",1.4,"mg","600mg"],["나이아신",15.0,"mg NE","600mg"],["판토텐산",5.0,"mg","600mg"],["비타민B6",1.5,"mg","600mg"],["비오틴",30.0,"μg","600mg"],["엽산",340.0,"μg DFE","600mg"],["비타민B12",2.4,"μg","600mg"],["비타민C",100.0,"mg","600mg"],["비타민D",10.0,"μg","600mg"],["비타민E",11.0,"mg α-TE","600mg"]]},{"id":"20190004553501","g":"멀티비타민","n":"업비타 멀티비타민 이뮨샷","c":"주식회사 네추럴웨이 포천 제2공장","s":"뚜껑을 개봉하여, 정제 2정을 액상과 함께 섭취 or 물과 함께 섭취 (1일 1회, 1회 1병)","i":[["마그네슘",94.5,"mg","22,200mg"],["비타민C",100.0,"mg","22,200mg"],["셀레늄",55.0,"μg","22,200mg"],["비타민E",11.0,"mg α-TE","22,200mg"],["철",12.0,"mg","22,200mg"],["크롬",30.0,"μg","22,200mg"],["몰리브덴",25.0,"μg","22,200mg"],["아연",8.5,"mg","22,200mg"],["망간",3.0,"mg","22,200mg"],["비타민A",700.0,"μg RAE","22,200mg"],["판토텐산",5.0,"mg","22,200mg"],["비타민D",10.0,"μg","22,200mg"]]},{"id":"200400200142217","g":"멀티비타민","n":"관절건강엔 글루코사민 맥스","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["글루코사민황산염",1.5,"g","2.4g"],["비타민C",100.0,"mg","2.4g"],["아연",8.5,"mg","2.4g"],["비타민D",20.0,"μg","2.4g"],["비타민B6",1.5,"mg","2.4g"],["비타민B1",1.2,"mg","2.4g"]]},{"id":"20040016020362","g":"멀티비타민","n":"멀티비타민앤미네랄 샤인머스캣맛","c":"(주)케이지앤에프","s":"1일 3회, 1회 1정씩 씹어서 섭취하십시오.","i":[["비타민B1",0.6,"mg","3000mg"],["비타민B2",0.7,"mg","3000mg"],["비타민E",3.3,"mg α-TE","3000mg"],["비타민B6",0.6,"mg","3000mg"],["나이아신",4.5,"mg","3000mg"],["비타민C",30.0,"mg","3000mg"],["비타민A",210.0,"μg RAE","3000mg"],["비타민D",5.0,"μg","3000mg"],["아연",4.25,"mg","3000mg"],["셀레늄",27.5,"μg","3000mg"]]},{"id":"20040016020361","g":"멀티비타민","n":"멀티비타민앤미네랄 파인애플맛","c":"(주)케이지앤에프","s":"1일 3회, 1회 1정씩 씹어서 섭취하십시오.","i":[["비타민B1",0.6,"mg","3000mg"],["비타민B2",0.7,"mg","3000mg"],["비타민E",3.3,"mg α-TE","3000mg"],["비타민B6",0.6,"mg","3000mg"],["나이아신",4.5,"mg","3000mg"],["비타민C",30.0,"mg","3000mg"],["비타민A",210.0,"μg RAE","3000mg"],["비타민D",5.0,"μg","3000mg"],["아연",4.25,"mg","3000mg"],["셀레늄",27.5,"μg","3000mg"]]},{"id":"20150010018176","g":"멀티비타민","n":"올 뉴 분홍이 시즌4+","c":"(주)케비젠","s":"1일 3회, 1회 1정을 물과 함께 섭취하십시오.","i":[["가르시니아 HCA",750.0,"mg","3,600 mg"],["비타민C",50.0,"mg","3,600 mg"],["셀레늄",30.0,"μg","3,600 mg"],["비타민E",14.0,"mg α-TE","3,600 mg"],["철",3.7,"mg","3,600 mg"],["나이아신",10.0,"mg NE","3,600 mg"],["몰리브덴",30.0,"μg","3,600 mg"],["아연",5.0,"mg","3,600 mg"],["망간",1.5,"mg","3,600 mg"],["판토텐산",3.0,"mg","3,600 mg"],["구리",1.0,"mg","3,600 mg"],["비타민B6",2.0,"mg","3,600 mg"]]},{"id":"20220011370501","g":"멀티비타민","n":"활성엽산 비타폴릭","c":"동서바이오팜(주) 안성공장","s":"1일 1회, 1회 1 정을 충분한 물과 함께 섭취하십시오.","i":[["비타민B6",3.0,"mg","270 mg"],["비타민B12",10.0,"μg","270 mg"],["비타민C",50.0,"mg","270 mg"],["비타민D",25.0,"μg","270 mg"],["비오틴",30.0,"μg","270 mg"],["엽산",1054.0,"μg DFE","270 mg"],["아연",12.5,"mg","270 mg"]]},{"id":"200400200083508","g":"멀티비타민","n":"엔에스 올인원 에센셜 포 맨","c":"주식회사 노바렉스","s":"1일 1회, 1회 1포(1포 : 오메가3+루테인연질 1190mg X 1C, 마그네슘+밀크씨슬정제 1200mg X 1T, 비타…","i":[["EPA+DHA",600.0,"mg","3690mg"],["루테인",10.0,"mg","3690mg"],["비타민E",11.0,"mg α-TE","3690mg"],["비타민D",10.0,"μg","3690mg"],["마그네슘",315.0,"mg","3690mg"],["실리마린",130.0,"mg","3690mg"],["철",12.0,"mg","3690mg"],["셀레늄",55.0,"μg","3690mg"],["아연",17.0,"mg","3690mg"],["크롬",30.0,"μg","3690mg"],["망간",3.0,"mg","3690mg"],["구리",0.8,"mg","3690mg"]]},{"id":"200700170353348","g":"멀티비타민","n":"EastBuy Men's Nutritionpack 30+ 이스트바이 남…","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["비타민A",300.0,"μg RAE","2900mg"],["비타민D",3.0,"μg","2900mg"],["비타민E",3.3,"mg α-TE","2900mg"],["비타민K",70.0,"μg","2900mg"],["비타민B1",1.2,"mg","2900mg"],["비타민B2",1.4,"mg","2900mg"],["나이아신",15.0,"mg NE","2900mg"],["판토텐산",5.0,"mg","2900mg"],["비타민B6",1.5,"mg","2900mg"],["비오틴",30.0,"μg","2900mg"],["엽산",400.0,"μg DFE","2900mg"],["비타민B12",2.4,"μg","2900mg"]]},{"id":"200700170353347","g":"멀티비타민","n":"EGUOO 어린이 멀티비타민 구미","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1개를 잘 씹어서 섭취하십시오.","i":[["비타민E",9.0,"mg α-TE","3g"],["비타민C",30.0,"mg","3g"],["아연",2.0,"mg","3g"],["비오틴",30.0,"μg","3g"],["셀레늄",30.0,"μg","3g"],["비타민A",300.0,"μg RAE","3g"],["비타민B1",0.7,"mg","3g"],["비타민B6",0.7,"mg","3g"],["비타민B2",0.7,"mg","3g"],["비타민D",10.0,"μg","3g"]]},{"id":"200700170353344","g":"멀티비타민","n":"EastBuy Men's Nutritionpack 40+ 이스트바이 남…","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["비타민A",300.0,"μg RAE","3590mg"],["비타민D",3.0,"μg","3590mg"],["비타민E",3.3,"mg α-TE","3590mg"],["비타민K",70.0,"μg","3590mg"],["비타민B1",1.2,"mg","3590mg"],["비타민B2",1.4,"mg","3590mg"],["나이아신",15.0,"mg NE","3590mg"],["판토텐산",5.0,"mg","3590mg"],["비타민B6",1.5,"mg","3590mg"],["비오틴",30.0,"μg","3590mg"],["엽산",400.0,"μg DFE","3590mg"],["비타민B12",2.4,"μg","3590mg"]]},{"id":"200700170353343","g":"멀티비타민","n":"EastBuy Men's Nutritionpack 50+ 이스트바이 남…","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["비타민A",300.0,"μg RAE","3040mg"],["비타민D",3.0,"μg","3040mg"],["비타민E",3.3,"mg α-TE","3040mg"],["비타민K",70.0,"μg","3040mg"],["비타민B1",1.2,"mg","3040mg"],["비타민B2",1.4,"mg","3040mg"],["나이아신",15.0,"mg NE","3040mg"],["판토텐산",5.0,"mg","3040mg"],["비타민B6",1.5,"mg","3040mg"],["비오틴",30.0,"μg","3040mg"],["엽산",400.0,"μg DFE","3040mg"],["비타민B12",2.4,"μg","3040mg"]]},{"id":"200700170353345","g":"멀티비타민","n":"EastBuy Women's Nutritionpack 40+ 이스트바이…","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["비타민A",300.0,"μg RAE","3140mg"],["비타민D",3.0,"μg","3140mg"],["비타민E",3.3,"mg α-TE","3140mg"],["비타민K",70.0,"μg","3140mg"],["비타민B1",1.2,"mg","3140mg"],["비타민B2",1.4,"mg","3140mg"],["나이아신",15.0,"mg NE","3140mg"],["판토텐산",5.0,"mg","3140mg"],["비타민B6",1.5,"mg","3140mg"],["비오틴",30.0,"μg","3140mg"],["엽산",400.0,"μg DFE","3140mg"],["비타민B12",2.4,"μg","3140mg"]]},{"id":"200400200083507","g":"멀티비타민","n":"보고케어 멀티밸런스","c":"주식회사 노바렉스","s":"1일 1회, 1회 2정(1정당 900mg)을 물과 함께 섭취하십시오.","i":[["칼슘",210.0,"mg","1800mg"],["마그네슘",100.0,"mg","1800mg"],["비타민C",100.0,"mg","1800mg"],["비타민E",11.0,"mg α-TE","1800mg"],["철",12.0,"mg","1800mg"],["셀레늄",55.0,"μg","1800mg"],["나이아신",15.0,"mg NE","1800mg"],["몰리브덴",25.0,"μg","1800mg"],["비타민D",25.0,"μg","1800mg"],["아연",8.5,"mg","1800mg"],["망간",3.0,"mg","1800mg"],["요오드",150.0,"μg","1800mg"]]},{"id":"20190009483949","g":"멀티비타민","n":"하루틴 리포좀 멀티비타민 데일리","c":"우리바이오(주)","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취 하십시오.","i":[["비타민A",210.0,"μg RAE","500 mg"],["비타민D",3.0,"μg","500 mg"],["비타민E",3.3,"mg α-TE","500 mg"],["비타민B1",0.36,"mg","500 mg"],["비타민B2",0.42,"mg","500 mg"],["나이아신",4.5,"mg NE","500 mg"],["판토텐산",1.5,"mg","500 mg"],["비타민B6",0.45,"mg","500 mg"],["엽산",120.0,"μg DFE","500 mg"],["비타민B12",0.72,"μg","500 mg"],["비오틴",9.0,"μg","500 mg"],["비타민C",30.0,"mg","500 mg"]]},{"id":"200400200083502","g":"멀티비타민","n":"For Mama(포 마마)","c":"주식회사 노바렉스","s":"1일 1회, 1회 1포(1포 : 비타민미네랄정제 750mg X 2T, 활성엽산정제 500mg X 1T, 연질캡슐 400mg …","i":[["마그네슘",320.0,"mg","2800mg"],["철",36.0,"mg","2800mg"],["비타민C",110.0,"mg","2800mg"],["셀레늄",64.0,"μg","2800mg"],["비타민E",12.0,"mg α-TE","2800mg"],["아연",10.5,"mg","2800mg"],["비타민D",25.0,"μg","2800mg"],["망간",3.5,"mg","2800mg"],["구리",0.78,"mg","2800mg"],["나이아신",18.0,"mg NE","2800mg"],["요오드",240.0,"μg","2800mg"],["판토텐산",6.0,"mg","2800mg"]]},{"id":"200400200083505","g":"멀티비타민","n":"엔지엔 S.E.Y 리헬씨 올팩","c":"주식회사 노바렉스","s":"1일 1회, 1회 1포(1포 : 코엔자임Q10루테인연질캡슐 500mg X 1C, 칼슘마그네슘비타민D정제 1200mg X 1T…","i":[["코엔자임Q10",100.0,"mg","4250mg"],["루테인",20.0,"mg","4250mg"],["아스타잔틴",6.0,"mg","4250mg"],["칼슘",210.0,"mg","4250mg"],["마그네슘",105.0,"mg","4250mg"],["비타민D",10.0,"μg","4250mg"],["비타민C",100.0,"mg","4250mg"],["나이아신",75.0,"mg NE","4250mg"],["비타민B12",48.0,"μg","4250mg"],["요오드",150.0,"μg","4250mg"],["철",12.0,"mg","4250mg"],["판토텐산",25.0,"mg","4250mg"]]},{"id":"200700170353340","g":"멀티비타민","n":"EastBuy Women's Nutritionpack 30+ 이스트바이…","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포을(를) 물과 함께 섭취하십시오.","i":[["비타민A",300.0,"μg RAE","3050mg"],["비타민D",3.0,"μg","3050mg"],["비타민E",3.3,"mg α-TE","3050mg"],["비타민K",70.0,"μg","3050mg"],["비타민B1",1.2,"mg","3050mg"],["비타민B2",1.4,"mg","3050mg"],["나이아신",15.0,"mg NE","3050mg"],["판토텐산",5.0,"mg","3050mg"],["비타민B6",1.5,"mg","3050mg"],["비오틴",30.0,"μg","3050mg"],["엽산",400.0,"μg DFE","3050mg"],["비타민B12",2.4,"μg","3050mg"]]},{"id":"200700170353341","g":"멀티비타민","n":"EastBuy Women's Nutritionpack 50+ 이스트바이…","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포을(를) 물과 함께 섭취하십시오.","i":[["비타민A",300.0,"μg RAE","2990mg"],["비타민D",3.0,"μg","2990mg"],["비타민E",3.3,"mg α-TE","2990mg"],["비타민K",70.0,"μg","2990mg"],["비타민B1",1.2,"mg","2990mg"],["비타민B2",1.4,"mg","2990mg"],["나이아신",15.0,"mg NE","2990mg"],["판토텐산",5.0,"mg","2990mg"],["비타민B6",1.5,"mg","2990mg"],["비오틴",30.0,"μg","2990mg"],["엽산",400.0,"μg DFE","2990mg"],["비타민B12",2.4,"μg","2990mg"]]},{"id":"200400150832610","g":"멀티비타민","n":"데일리 멀티비타민미네랄","c":"주식회사한미양행","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취","i":[["비타민A",350.0,"μg RAE","800 mg"],["비타민D",5.0,"μg","800 mg"],["비타민E",5.5,"mg α-TE","800 mg"],["비타민K",28.0,"μg","800 mg"],["비타민B1",3.0,"mg","800 mg"],["비타민B2",3.0,"mg","800 mg"],["나이아신",20.0,"mg NE","800 mg"],["판토텐산",4.0,"mg","800 mg"],["비타민B6",3.0,"mg","800 mg"],["엽산",400.0,"μg DFE","800 mg"],["비타민B12",2.4,"μg","800 mg"],["비오틴",30.0,"μg","800 mg"]]},{"id":"20040016020360","g":"멀티비타민","n":"멀티비타민앤미네랄 블루레몬맛","c":"(주)케이지앤에프","s":"1일 3회, 1회 1정씩 씹어서 섭취하십시오.","i":[["비타민B1",0.6,"mg","3000mg"],["비타민B2",0.7,"mg","3000mg"],["비타민E",3.3,"mg α-TE","3000mg"],["비타민B6",0.6,"mg","3000mg"],["나이아신",4.5,"mg","3000mg"],["비타민C",30.0,"mg","3000mg"],["비타민A",210.0,"μg RAE","3000mg"],["비타민D",5.0,"μg","3000mg"],["아연",4.25,"mg","3000mg"],["셀레늄",27.5,"μg","3000mg"]]},{"id":"200400200201626","g":"멀티비타민","n":"동국 프로칼슘 치아건강","c":"엠에스바이오텍(주)","s":"1일 1회, 1회 1정을 씹어서 섭취하십시오.","i":[["비타민C",50.0,"mg","1100 mg"],["비타민D",10.0,"μg","1100 mg"],["셀레늄",55.0,"μg","1100 mg"],["아연",8.5,"mg","1100 mg"],["칼슘",210.0,"mg","1100 mg"],["총 플라보노이드",1.0,"mg","1100 mg"]]},{"id":"20180012056125","g":"멀티비타민","n":"멀티비타민미네랄","c":"(주)서흥헬스케어 2공장","s":"1일 1회, 1회 3정을 충분한 물과 함께 섭취하십시오","i":[["비타민B1",1.62,"mg","3g"],["비타민B2",1.72,"mg","3g"],["나이아신",17.2,"mg NE","3g"],["비타민B6",2.35,"mg","3g"],["판토텐산",6.96,"mg","3g"],["엽산",914.0,"μg DFE","3g"],["비오틴",161.0,"μg","3g"],["셀레늄",108.0,"μg","3g"],["크롬",108.0,"μg","3g"],["아연",10.8,"mg","3g"],["칼슘",360.0,"mg","3g"],["비타민C",100.0,"mg","3g"]]},{"id":"200400200062242","g":"멀티비타민","n":"잇몸탄탄","c":"(주)서흥","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["마그놀린",6.75,"mg","0.9g"],["비타민C",100.0,"mg","0.9g"],["셀레늄",55.0,"μg","0.9g"],["아연",8.5,"mg","0.9g"],["망간",3.0,"mg","0.9g"],["비타민D",10.0,"μg","0.9g"],["비타민K",70.0,"μg","0.9g"]]},{"id":"20040016020359","g":"멀티비타민","n":"멀티비타민앤미네랄 딸기맛","c":"(주)케이지앤에프","s":"1일 3회, 1회 1정씩 씹어서 섭취하십시오.","i":[["비타민B1",0.6,"mg","3000mg"],["비타민B2",0.7,"mg","3000mg"],["비타민E",3.3,"mg α-TE","3000mg"],["비타민B6",0.6,"mg","3000mg"],["나이아신",4.5,"mg","3000mg"],["비타민C",30.0,"mg","3000mg"],["비타민A",210.0,"μg RAE","3000mg"],["비타민D",5.0,"μg","3000mg"],["아연",4.25,"mg","3000mg"],["셀레늄",27.5,"μg","3000mg"]]},{"id":"20190016024167","g":"멀티비타민","n":"맥스데이 멀티부스터","c":"주식회사 뉴트리플래닛","s":"1일 1회, 1회 2정 또는 1일 2회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민A",750.0,"μg RAE","2,200mg"],["비타민D",50.0,"μg","2,200mg"],["비타민E",30.0,"mg α-TE","2,200mg"],["비타민C",300.0,"mg","2,200mg"],["비타민B1",50.0,"mg","2,200mg"],["비타민B2",50.0,"mg","2,200mg"],["나이아신",50.0,"mg","2,200mg"],["비타민B6",30.0,"mg","2,200mg"],["판토텐산",50.0,"mg","2,200mg"],["엽산",680.0,"μg DFE","2,200mg"],["비타민B12",300.0,"μg","2,200mg"],["비오틴",300.0,"μg","2,200mg"]]},{"id":"20130020008704","g":"멀티비타민","n":"메가블릿 올인원 포 맨","c":"(주)오투바이오","s":"1일 1회, 1회 1포를 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","3,875mg"],["비타민D",10.0,"μg","3,875mg"],["비타민E",11.0,"mg α-TE","3,875mg"],["실리마린",130.0,"mg","3,875mg"],["마그네슘",315.0,"mg","3,875mg"],["비타민B1",60.0,"mg","3,875mg"],["비타민B2",70.0,"mg","3,875mg"],["나이아신",45.0,"mg NE","3,875mg"],["판토텐산",25.0,"mg","3,875mg"],["비타민B6",78.0,"mg","3,875mg"],["엽산",400.0,"μg DFE","3,875mg"],["비타민B12",24.0,"μg","3,875mg"]]},{"id":"20172880193528","g":"멀티비타민","n":"카테킨 400","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["비타민B12",2.4,"μg","1,200mg"],["판토텐산",5.0,"mg","1,200mg"],["비타민B6",1.5,"mg","1,200mg"],["비타민C",100.0,"mg","1,200mg"],["비타민E",11.0,"mg α-TE","1,200mg"],["셀레늄",55.0,"μg","1,200mg"],["아연",8.5,"mg","1,200mg"],["비타민D",10.0,"μg","1,200mg"],["비타민A",700.0,"μg RAE","1,200mg"],["나이아신",15.0,"mg NE","1,200mg"],["비타민B2",1.4,"mg","1,200mg"],["비타민B1",1.2,"mg","1,200mg"]]},{"id":"2024002814913","g":"멀티비타민","n":"프리미엄 아연 플러스","c":"(주)바이오스트림","s":"1일 2회, 1회 2정을 물과 함께 섭취하십시오.","i":[["비타민C",400.0,"mg","3200mg"],["아연",8.5,"mg","3200mg"],["나이아신",15.0,"mg","3200mg"],["비타민E",3.3,"mg α-TE","3200mg"],["비타민D",15.0,"μg","3200mg"],["비타민B6",1.5,"mg","3200mg"],["비타민B1",1.2,"mg","3200mg"],["비타민K",70.0,"μg","3200mg"],["비타민B2",1.4,"mg","3200mg"],["엽산",680.0,"μg DFE","3200mg"]]},{"id":"20040017039662","g":"멀티비타민","n":"올인원 데일리 멀티비타민","c":"(주)코리아화인에프티","s":"1일 1회 1정(900 mg)을 씹어서 섭취하십시오.","i":[["비타민D",4.0,"μg","900 mg"],["비타민B1",0.61,"mg","900 mg"],["판토텐산",2.58,"mg","900 mg"],["비타민B6",0.78,"mg","900 mg"],["비타민C",47.0,"mg","900 mg"],["아연",4.7,"mg","900 mg"]]},{"id":"200600200033310","g":"멀티비타민","n":"뷰어블리 올 인라이즈","c":"콜마비앤에이치(주)음성공장","s":"1일 1회, 1회 1병을 상부 캡을 눌러 분말과 액상을 충분히 혼합하여 섭취하십시오","i":[["식이섬유",4.2,"g","22.7g"],["비타민A",700.0,"μg RAE","22.7g"],["비타민B1",2.4,"mg","22.7g"],["비타민B2",2.8,"mg","22.7g"],["비타민B6",3.0,"mg","22.7g"],["비타민B12",2.4,"μg","22.7g"],["비타민C",100.0,"mg","22.7g"],["비타민D",10.0,"μg","22.7g"],["비타민E",11.0,"mg α-TE","22.7g"],["비타민K",70.0,"μg","22.7g"],["나이아신",15.0,"mg NE","22.7g"],["판토텐산",10.0,"mg","22.7g"]]},{"id":"200700170353324","g":"멀티비타민","n":"올퓨어 멀티비타민 구미 플러스+","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 2개를 잘 씹어서 섭취하십시오.","i":[["비타민C",100.0,"mg","8g"],["아연",5.0,"mg","8g"],["나이아신",10.0,"mg NE","8g"],["비타민E",7.0,"mg α-TE","8g"],["비오틴",30.0,"μg","8g"],["셀레늄",35.0,"μg","8g"],["비타민B6",1.5,"mg","8g"],["비타민B2",1.4,"mg","8g"],["비타민B1",1.0,"mg","8g"],["비타민D",5.0,"μg","8g"],["망간",2.5,"mg","8g"]]},{"id":"200700170353321","g":"멀티비타민","n":"종합 멀티비타민 미네랄","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["비타민A",700.0,"μg RAE","600mg"],["비타민D",10.0,"μg","600mg"],["비타민E",11.0,"mg α-TE","600mg"],["비타민K",70.0,"μg","600mg"],["비타민B1",1.2,"mg","600mg"],["비타민B2",1.4,"mg","600mg"],["나이아신",15.0,"mg NE","600mg"],["판토텐산",5.0,"mg","600mg"],["비타민B6",1.5,"mg","600mg"],["비오틴",30.0,"μg","600mg"],["엽산",400.0,"μg DFE","600mg"],["비타민B12",2.4,"μg","600mg"]]},{"id":"200400200062255","g":"오메가3","n":"rTG 오메가3","c":"(주)서흥","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",0.5,"g","0.85g"]]},{"id":"200600200033320","g":"오메가3","n":"비타잉식물성초임계알티지(rTG)오메가3플러스","c":"콜마비앤에이치(주)음성공장","s":"1일 1회, 1회 2캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","880 mg"],["비타민D",10.0,"μg","880 mg"],["비타민E",3.3,"mg α-TE","880 mg"]]},{"id":"200600200081521","g":"오메가3","n":"식물성 오메가3 900","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",900.0,"mg","1300mg"]]},{"id":"200400170061966","g":"오메가3","n":"퓨어원 식물성 초임계알티지오메가3","c":"(주)알피바이오","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",940.0,"mg","1,264 mg"],["비타민E",5.0,"mg α-TE","1,264 mg"],["비타민D",10.0,"μg","1,264 mg"]]},{"id":"200400200142233","g":"오메가3","n":"식물성알티지오메가3","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","1,040mg"],["비타민E",11.0,"mg α-TE","1,040mg"]]},{"id":"2020001620280","g":"오메가3","n":"에버그린 초임계 식물성 알티지 오메가3","c":"주식회사 바이오360","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","1020mg"],["비타민E",3.3,"mg α-TE","1020mg"]]},{"id":"200400170061965","g":"오메가3","n":"퓨어리서치 메가 알티지오메가3","c":"(주)알피바이오","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",1000.0,"mg","1,251 mg"]]},{"id":"200400200142225","g":"오메가3","n":"플로메르 포맘 스텝1","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 1포(1정, 3캡슐)를 물과 함께 섭취하십시오.[비타민정제 (750mg x 1정), 프로바이오틱스캡슐(32…","i":[["비타민C",110.0,"mg","2.21g"],["비타민E",12.0,"mg α-TE","2.21g"],["나이아신",17.0,"mg NE","2.21g"],["요오드",150.0,"μg","2.21g"],["6, 아연",10.5,"mg","2.21g"],["크롬",25.0,"μg","2.21g"],["몰리브덴",25.0,"μg","2.21g"],["망간",3.5,"mg","2.21g"],["비타민A",300.0,"μg RAE","2.21g"],["판토텐산",6.0,"mg","2.21g"],["셀레늄",64.0,"μg","2.21g"],["구리",0.78,"mg","2.21g"]]},{"id":"200700170353356","g":"오메가3","n":"파인(FINE) 리듬 츄어블 오메가3","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 2캡슐을 씹어서 섭취하십시오.","i":[["EPA+DHA",1000.0,"mg","1700mg"]]},{"id":"200400200024185","g":"오메가3","n":"혈행마스터 퍼펙트써큘 올인원솔루션","c":"코스맥스바이오(주)","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오. 1일 2회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["카테킨",300.0,"mg","2600mg"],["코엔자임Q10",100.0,"mg","2600mg"],["코로솔산",1.3,"mg","2600mg"],["EPA+DHA",600.0,"mg","2600mg"],["비타민B6",1.5,"mg","2600mg"],["비타민B12",65.0,"μg","2600mg"],["비타민E",11.0,"mg α-TE","2600mg"],["엽산",400.0,"μg DFE","2600mg"],["크롬",200.0,"μg","2600mg"]]},{"id":"200400200073455","g":"오메가3","n":"마이핏 V 식물성 초임계 알티지 오메가3","c":"(주)한국씨엔에스팜","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","1,030mg"],["비타민E",11.0,"mg α-TE","1,030mg"]]},{"id":"200400200073451","g":"오메가3","n":"써큐시안 블러드케어","c":"(주)한국씨엔에스팜","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",900.0,"mg","1,600mg"],["코엔자임Q10",100.0,"mg","1,600mg"],["총 모나콜린 K",4.0,"mg","1,600mg"],["비타민A",210.0,"μg RAE","1,600mg"],["엽산",204.0,"μg DFE","1,600mg"],["아연",2.55,"mg","1,600mg"]]},{"id":"20172880236480","g":"오메가3","n":"피쉬오일 오메가3 1200","c":"주식회사 코스팜","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",1200.0,"mg","2,200 mg"],["비타민E",11.0,"mg α-TE","2,200 mg"]]},{"id":"201200190071304","g":"오메가3","n":"미노바이오 초임계 알티지 오메가3 프리미엄 1000","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",1000.0,"mg","1252mg"],["비타민D",15.0,"μg","1252mg"]]},{"id":"200600200033318","g":"오메가3","n":"이피에이 초임계 식물성 오메가3","c":"콜마비앤에이치(주)음성공장","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",1000.0,"mg","1,335 mg"]]},{"id":"2024002023390","g":"오메가3","n":"코큐텐 오메가3","c":"(주)비오팜2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",500.0,"mg","1,000 mg"],["코엔자임Q10",100.0,"mg","1,000 mg"]]},{"id":"200400170061962","g":"오메가3","n":"기억력 개선 온가족 말랑츄 오메가3","c":"(주)알피바이오","s":"1일 1회, 1회 1캡슐을 씹어서 또는 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",980.0,"mg","1,256 mg"],["비타민E",3.3,"mg α-TE","1,256 mg"]]},{"id":"200700170353364","g":"오메가3","n":"혈행 초임계알티지오메가3","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","1001mg"]]},{"id":"20040016020363","g":"오메가3","n":"오큐메이트 rTG","c":"(주)케이지앤에프","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",900.0,"mg","1800mg"],["루테인",20.0,"mg","1800mg"],["비타민A",700.0,"μg","1800mg"],["비타민D",10.0,"μg","1800mg"],["비타민E",11.0,"mg α-TE","1800mg α-TE"]]},{"id":"20190016024170","g":"오메가3","n":"옵티메가","c":"주식회사 뉴트리플래닛","s":"1일 2회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",510.0,"mg","2,800mg"]]},{"id":"20130020008710","g":"오메가3","n":"꽉꽉 데일리 혈행관리 시그니처 장용성 rTG 오메가3","c":"(주)오투바이오","s":"1일1회 1회1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","1,000mg"]]},{"id":"200600200081505","g":"오메가3","n":"혈행엔 알티지 오메가3 PLUS","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","880mg"],["비타민E",11.0,"mg α-TE","880mg"]]},{"id":"20040020028861","g":"오메가3","n":"루테인&오메가3 9종 복합 기능성","c":"(주)유니쎌팜","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["루테인",20.0,"mg","1,050mg"],["EPA+DHA",600.0,"mg","1,050mg"],["비타민A",840.0,"μg RAE","1,050mg"],["비타민E",13.2,"mg α-TE","1,050mg"],["베타카로틴",1.26,"mg","1,050mg"],["비타민B2",1.4,"mg","1,050mg"],["비타민B6",0.75,"mg","1,050mg"],["아연",2.7,"mg","1,050mg"],["셀레늄",25.0,"μg","1,050mg"]]},{"id":"200400200024183","g":"오메가3","n":"오메가3이지","c":"코스맥스바이오(주)","s":"1일 1회, 1회 4캡슐을 충분한 물과 함께 섭취하십시오. 1일 2회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",837.0,"mg","1000mg"],["비타민E",10.0,"mg α-TE","1000mg"]]},{"id":"200600200081503","g":"오메가3","n":"한알진심","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","927mg"],["all-trans-라이코펜",5.7,"mg","927mg"],["비타민D",10.0,"μg","927mg"]]},{"id":"20240028080637","g":"오메가3","n":"오마비디유씨","c":"콜마비앤에이치(주)세종3공장","s":"1일 1회, 1팩(정제2, 경질캡슐1, 연질캡슐1)을 물과 함께 섭취하십시오.","i":[["마그네슘",150.0,"mg","4,115 mg"],["비타민B1",50.0,"mg","4,115 mg"],["비타민B2",50.0,"mg","4,115 mg"],["비타민B6",20.0,"mg","4,115 mg"],["비타민B12",24.0,"μg","4,115 mg"],["비타민C",300.0,"mg","4,115 mg"],["비타민D",25.0,"μg","4,115 mg"],["나이아신",25.0,"mg NE","4,115 mg"],["판토텐산",150.0,"mg","4,115 mg"],["엽산",680.0,"μg DFE","4,115 mg"],["비오틴",100.0,"μg","4,115 mg"],["프로바이오틱스",5000000000.0,"CFU","4,115 mg"]]},{"id":"2024002023389","g":"오메가3","n":"루테인 오메가3","c":"(주)비오팜2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",500.0,"mg","900 mg"],["루테인",10.0,"mg","900 mg"]]},{"id":"200400200024182","g":"오메가3","n":"오메가3이지미니","c":"코스맥스바이오(주)","s":"1일 2회, 1회 4캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",669.0,"mg","800mg"],["비타민E",8.0,"mg α-TE","800mg"]]},{"id":"200400200083506","g":"오메가3","n":"브레인 포스파티딜세린 앤 코큐텐 오메가3 올인원팩","c":"주식회사 노바렉스","s":"1일 1회, 1회 1포(오메가연질캡슐 1050mg X 1C, 은행잎연질캡슐 600mg X 1C, 정제 700mg X 2T)를…","i":[["EPA+DHA",600.0,"mg","3050mg"],["플라보놀 배당체",36.0,"mg","3050mg"],["코엔자임Q10",100.0,"mg","3050mg"],["코로솔산",1.3,"mg","3050mg"],["포스파티딜세린",300.0,"mg","3050mg"]]},{"id":"200600200033315","g":"오메가3","n":"알티지부스터오메가3","c":"콜마비앤에이치(주)음성공장","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",1000.0,"mg","1,256 mg"],["비타민E",3.3,"mg α-TE","1,256 mg"]]},{"id":"200400200062245","g":"오메가3","n":"HIGH PURITY PLUS FISH OIL (HK)","c":"(주)서흥","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",675.0,"mg","0.827g"],["비타민D",13.5,"μg","0.827g"],["비타민A",150.0,"μg RAE","0.827g"]]},{"id":"20040020013474","g":"오메가3","n":"The 빛날휘 관절솔루션","c":"(주)한국인삼공사","s":"1일 1회 1병(액상 40 mL + 캡슐 500 mg x 2캡슐)을 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",9.0,"mg","46.648 g"],["쉬잔드린",5.0,"mg","46.648 g"],["마그네슘",94.5,"mg","46.648 g"],["EPA+DHA",73.0,"mg","46.648 g"],["셀레늄",55.0,"μg","46.648 g"],["망간",3.0,"mg","46.648 g"],["비타민E",11.0,"mg α-TE","46.648 g"]]},{"id":"200400200142214","g":"오메가3","n":"담백루틴 에센스 초임계 알티지오메가3","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 3캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",500.0,"mg","900 mg"]]},{"id":"200600200081500","g":"오메가3","n":"보고케어 혈행밸런스","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 2캡슐(1캡슐 당 550mg)을 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","1100mg"],["비타민E",11.0,"mg α-TE","1100mg"]]},{"id":"20210016229149","g":"오메가3","n":"알티지 오메가3 햇살","c":"엔피케이바이오 주식회사 2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",950.0,"mg","1,360mg"]]},{"id":"200700170353338","g":"오메가3","n":"신스바이오 오메가3 츄어블 더 골드","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 2캡슐을 씹어서 섭취하십시오.","i":[["EPA+DHA",1000.0,"mg","1800mg"]]},{"id":"200400200024176","g":"오메가3","n":"오메가코어","c":"코스맥스바이오(주)","s":"1일 2회, 1회 3캡슐을 충분한 물과 함께 섭취하십시오. 1일 1회, 1회 6캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",712.0,"mg","900mg"],["비타민E",6.6,"mg α-TE","900mg"]]},{"id":"200700170353336","g":"오메가3","n":"혈행건강프로젝트 365 초임계 알티지 오메가3","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","1020mg"],["비타민E",11.0,"mg-a-TE","1020mg"]]},{"id":"20190009483943","g":"오메가3","n":"건조한 눈엔 알티지 오메가3 루테인","c":"우리바이오(주)","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["EPA+DHA",600.0,"mg","1,150 mg"],["루테인",20.0,"mg","1,150 mg"],["비타민A",800.0,"μg RAE","1,150 mg"]]},{"id":"200600200081496","g":"오메가3","n":"rTG알티지오메가3","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 2캡슐(1캡슐당 837mg)을 물과 함께 섭취하십시오.","i":[["EPA+DHA",1000.0,"mg","1674mg"],["비타민E",3.3,"mg α-TE","1674mg"]]},{"id":"20180012174548","g":"유산균","n":"갱년기 여성 건강엔","c":"(주)메디오젠 충주공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",1000000000.0,"CFU","500mg"],["소포리코사이드",43.75,"mg","500mg"]]},{"id":"20130020024569","g":"유산균","n":"다이어트 유산균 분말","c":"(주)서흥헬스케어","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","2.5g"],["아연",8.5,"mg","2.5g"],["나이아신",7.5,"mg NE","2.5g"],["크롬",9.0,"μg","2.5g"],["판토텐산",2.5,"mg","2.5g"],["비타민B6",1.5,"mg","2.5g"],["비타민D",3.0,"μg","2.5g"],["비오틴",9.0,"μg","2.5g"],["비타민B2",0.7,"mg","2.5g"],["비타민B1",0.4,"mg","2.5g"]]},{"id":"20172880193541","g":"유산균","n":"비피더스 유산균 & 나이아신 B3","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",1000000000.0,"CFU","300mg"],["나이아신",4.5,"mg NE","300mg"]]},{"id":"20110018024174","g":"유산균","n":"웰빙한닙 비움날씬 다이어트&유산균17","c":"한국네츄럴팜","s":"1일 1회, 1회 2캡슐(800mg)를 충분한 물과 함께 섭취하십시오","i":[["카테킨",0.3,"g","800mg"],["프로바이오틱스",100000000.0,"CFU","800mg"]]},{"id":"200600200033319","g":"유산균","n":"프로 생유산균 100억","c":"콜마비앤에이치(주)음성공장","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","2 g"]]},{"id":"20190009483969","g":"유산균","n":"남재현 박사의 프리미엄 체지방 다이어트","c":"우리바이오(주)","s":"1일 1회, 1회 1포(2정, 1캡슐)를 물과 함께 섭취하십시오.[바나바정제(500mg x 1정), 모로실정제(700mg x…","i":[["코로솔산",1.3,"mg","1,500mg"],["Cyanidin-3-O-glucoside",2.1,"mg","1,500mg"],["나이아신",15.0,"mg NE","1,500mg"],["판토텐산",5.0,"mg","1,500mg"],["비타민B6",1.5,"mg","1,500mg"],["비타민B1",1.2,"mg","1,500mg"],["비타민B2",1.4,"mg","1,500mg"],["프로바이오틱스",500000000.0,"CFU","1,500mg"]]},{"id":"200700170353359","g":"유산균","n":"장플랜 90","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 그대로 또는 물과 함께 섭취하십시오.","i":[["자일로올리고당",700.0,"mg","2000mg"],["프로바이오틱스",10000000000.0,"CFU","2000mg"]]},{"id":"200400200024193","g":"유산균","n":"에브리 채움","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1포(40g)를 물(200ml)에 타서 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","40g"],["조단백질",12.0,"g","40g"],["칼슘",250.0,"mg","40g"]]},{"id":"20180012174547","g":"유산균","n":"유한 관절유산균","c":"(주)메디오젠 충주공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","350mg"]]},{"id":"20040017014689","g":"유산균","n":"유한m 메가 당케어 혈당&유산균","c":"(주)뉴팜","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["프로바이오틱스",100000000.0,"CFU","250mg"],["코로솔산",1.3,"mg","250mg"]]},{"id":"20040017014690","g":"유산균","n":"장 유산균 프로바이오틱스 100","c":"(주)뉴팜","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","400 mg"]]},{"id":"201200190071311","g":"유산균","n":"허니즈 이너 프로바이오틱스","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",1000000000.0,"CFU","500mg"]]},{"id":"20180012056128","g":"유산균","n":"다이어트엔 락티스컷 CAB 701","c":"(주)서흥헬스케어 2공장","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["프로바이오틱스",100000000000.0,"CFU","1.4g"]]},{"id":"20130020008713","g":"유산균","n":"블피젠 프로바이오틱스","c":"(주)오투바이오","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",1000000000.0,"CFU","400mg"]]},{"id":"20180012174546","g":"유산균","n":"아이힐 비너스 유산균","c":"(주)메디오젠 충주공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",2000000000.0,"CFU","500mg"],["아연",2.65,"mg","500mg"]]},{"id":"20180012174545","g":"유산균","n":"여에스더 유산균 & 덴탈 care","c":"(주)메디오젠 충주공장","s":"1일 2회, 1회 1정을 씹어서 섭취하십시오.","i":[["프로바이오틱스",100000000.0,"CFU","2g"],["칼슘",210.0,"mg","2g"]]},{"id":"200400200024186","g":"유산균","n":"옵티젠 마스터 컬렉션 프로바이오틱스 트리플팩","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1포(3캡슐)를 충분한 물과 함께 섭취하십시오.","i":[["프로바이오틱스",4000000000.0,"CFU","1200mg"],["아연",8.5,"mg","1200mg"],["프로바이오틱스",3000000000.0,"CFU","1200mg"],["비타민B1",1.2,"mg","1200mg"],["비타민B6",1.5,"mg","1200mg"]]},{"id":"200400200142228","g":"유산균","n":"이너 유산균 프로바이오틱스 미니","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",5000000000.0,"CFU","180mg"]]},{"id":"20040015162567","g":"유산균","n":"바이오시스 유산균","c":"(주)허브큐어","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","300 mg"]]},{"id":"20180012174544","g":"유산균","n":"Ever 1 에버원 프로바이오틱스","c":"(주)메디오젠 충주공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","350mg"]]},{"id":"20172880193536","g":"유산균","n":"관절엔 조인트웍스","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","330 mg"],["프로바이오틱스",100000000.0,"CFU","330 mg"]]},{"id":"2009001702393","g":"유산균","n":"덴마크 프로바이오틱스 데일리","c":"(주)빅솔 반월공장","s":"1일 1회, 1회 1캡슐(160mg)을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","160 mg"]]},{"id":"20200016052472","g":"유산균","n":"천연스토리 칼슘+마그네슘+비타민D+비타민K+프로바이오틱스","c":"주식회사 상상바이오","s":"1일 1회, 1회 1포를 충분한 물과 함께 섭취하십시오.","i":[["칼슘",210.0,"mg","2,000mg"],["마그네슘",94.5,"mg","2,000mg"],["비타민K",45.0,"μg","2,000mg"],["비타민D",50.0,"μg","2,000mg"],["프로바이오틱스",1000000000.0,"CFU","2,000mg"]]},{"id":"200700170353367","g":"유산균","n":"드시모네 다이어트 유산균","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 2캡슐 또는 1일 2회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",50000000000.0,"CFU","600mg"]]},{"id":"200400170061963","g":"유산균","n":"트루락 날씬다이어트 비피더스 B3","c":"(주)알피바이오","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오","i":[["프로바이오틱스",5000000000.0,"CFU","450mg"],["판토텐산",1.5,"mg","450mg"],["비타민B1",0.36,"mg","450mg"]]},{"id":"202600284327","g":"유산균","n":"밸런스업 시크릿케어 유산균 PLUS+","c":"주식회사 노바웰스","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",1000000000.0,"CFU","410mg"]]},{"id":"2025002875933","g":"유산균","n":"이너케어 VL8 유산균","c":"주식회사 대현에벤에셀 당진지점","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["프로바이오틱스",100000000.0,"CFU","500mg"],["셀레늄",16.5,"μg","500mg"],["아연",2.55,"mg","500mg"]]},{"id":"20180012174543","g":"유산균","n":"인비터치 피어나라 IN:B TOUCH PIENARA","c":"(주)메디오젠 충주공장","s":"1일 1회, 1회 1포를 직접 섭취하거나 물과 함께 섭취하십시오.","i":[["프로바이오틱스",2000000000.0,"CFU","3g"],["히알루론산",180.0,"mg","3g"],["비타민E",5.5,"mg α-TE","3g"]]},{"id":"20100016005469","g":"유산균","n":"Mylacto Sleepbiome","c":"주식회사 락토메이슨","s":"1일 1회, 1회 1캡슐(450 mg)을 물, 음료 등과 같이 섭취한다.","i":[["프로바이오틱스",10000000000.0,"CFU","450mg"]]},{"id":"200700170353360","g":"유산균","n":"아이마음 인덱스 프로바이오틱스","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 2포를 그대로 또는 물과 함께 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","5,000mg"],["프락토올리고당",3000.0,"mg","5,000mg"]]},{"id":"20100016005467","g":"유산균","n":"보령 이너락 핑크 유산균","c":"주식회사 락토메이슨","s":"1일 1회, 1회 1캡슐(500 mg)을 물과 같이 섭취한다.","i":[["프로바이오틱스",5000000000.0,"CFU","500 mg"],["아연",8.5,"mg","500 mg"],["셀레늄",55.0,"μg","500 mg"],["비타민D",10.0,"μg","500 mg"]]},{"id":"20040017014688","g":"유산균","n":"장편한가","c":"(주)뉴팜","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["아연",10.0,"mg","400 mg"],["프로바이오틱스",10000000000.0,"CFU","400 mg"]]},{"id":"20140017002710","g":"유산균","n":"일동 유산균 블렌드 비(B)","c":"일동바이오사이언스(주)","s":"건강기능식품 원료로 사용","i":[["프로바이오틱스",200000000000.0,"CFU","g"]]},{"id":"20172880193532","g":"유산균","n":"것시스 B프로 다이어트 유산균","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["프로바이오틱스",5000000000.0,"CFU","300mg"],["프로바이오틱스",100000000.0,"CFU","300mg"],["판토텐산",5.0,"mg","300mg"],["비타민B1",1.2,"mg","300mg"],["비타민B2",1.4,"mg","300mg"]]},{"id":"200400200083501","g":"유산균","n":"바이오코어 300억 유산균","c":"주식회사 노바렉스","s":"1일 1회, 1회 2포(1포당 2000mg)를 섭취하십시오.","i":[["프로바이오틱스",30000000000.0,"CFU","4000mg"],["아연",10.2,"mg","4000mg"],["비타민D",12.0,"μg","4000mg"]]},{"id":"2023002721175","g":"유산균","n":"7종 키즈 혼합유산균 WB-3,000","c":"위바이옴 익산공장","s":"식품 및 건강기능식품 제조 시 일일 섭취량에 적합한 양을 사용","i":[["프로바이오틱스",300000000000.0,"CFU","g"]]},{"id":"2024001757518","g":"유산균","n":"덴마크유산균 비피더스 350B","c":"척척바이오랩(주)","s":"건강기능식품의 원료로 사용","i":[["프로바이오틱스",350000000000.0,"CFU","g"]]},{"id":"20160006007150","g":"유산균","n":"올컷 322 듀얼핏 다이어트 유산균","c":"(주)종근당바이오","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취","i":[["프로바이오틱스",1000000000.0,"CFU","330 mg"],["에이코사펜타엔산",6.0,"mg","330mg"]]},{"id":"200700170353342","g":"유산균","n":"유산균&정상적인 면역기능에 필요한 아연+","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포씩 입안에서 녹여서 섭취하십시오.","i":[["프로바이오틱스",1000000000.0,"CFU","2,000mg"],["비타민D",10.0,"μg","2,000mg"],["셀레늄",55.0,"μg","2,000mg"],["아연",8.55,"mg","2,000mg"]]},{"id":"20160006007149","g":"유산균","n":"인지력건강 프로젝트365 뇌 유산균","c":"(주)종근당바이오","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취","i":[["프로바이오틱스",5000000000.0,"CFU","280 mg"],["프로바이오틱스",5000000000.0,"CFU","280 mg"]]},{"id":"20040020060120","g":"홍삼","n":"액티브 홍삼스틱","c":"주식회사 동진제약","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",3.0,"mg","10g"]]},{"id":"20040017055177","g":"홍삼","n":"고려홍삼정 컴파운드케이 플러스","c":"농업회사법인 고려홍삼원 주식회사","s":"1일 1회, 1회 1병(20g)을 그대로 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",3.0,"mg","20g"]]},{"id":"200400151071395","g":"홍삼","n":"에스트로우먼 갱년기 여성 케어 회화나무열매추출물 대두이소플라본 홍삼 비…","c":"(주)유유헬스케어","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["소포리코사이드",43.75,"mg","1,000mg"],["대두이소플라본",37.0,"mg","1,000mg"],["진세노사이드 Rg1+Rb1+Rg3",3.0,"mg","1,000mg"],["비타민K",70.0,"μg","1,000mg"],["비타민D",10.0,"μg","1,000mg"],["아연",2.55,"mg","1,000mg"]]},{"id":"2004002002571","g":"홍삼","n":"휴럼 하루한포 6년근 고려홍삼 진세노사이드14","c":"주식회사 휴럼","s":"1일 1회, 1회 1포(10g)을 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",14.0,"mg","10 g"]]},{"id":"20040017055142","g":"홍삼","n":"발효홍삼농축액","c":"농업회사법인 고려홍삼원 주식회사","s":"건강기능식품 원료로 사용","i":[["진세노사이드 Rg1+Rb1+Rg3",20.0,"mg","g"]]},{"id":"2020001635769","g":"홍삼","n":"홍삼농축액23","c":"농업회사법인(주)글로벌금산진생","s":"건강기능식품의 원료로 사용","i":[["진세노사이드 Rg1+Rb1+Rg3",23.0,"mg","g"]]},{"id":"20130015151170","g":"홍삼","n":"발효홍삼액 본(本)플러스","c":"주식회사웰파인","s":"1일 1회, 1회 1포(60 mL)를 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",6.0,"mg","60 mL"]]},{"id":"20040017038331","g":"홍삼","n":"홍삼 에너지 부스터 샷","c":"케이지랩 주식회사","s":"1일 1회, 1회 1병 / 뚜껑을 개봉하여 정제를 액상과 함께 섭취 또는 물과 함께 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",5.0,"mg","23.32g"],["마그네슘",315.0,"mg","23.32g"],["비타민B1",3.6,"mg","23.32g"],["비타민B2",4.2,"mg","23.32g"],["비타민B6",4.5,"mg","23.32g"],["비타민C",100.0,"mg","23.32g"],["비타민D",10.0,"μg","23.32g"]]},{"id":"20040015039284","g":"홍삼","n":"홍삼정 에브리원 블루","c":"고려인삼과학주식회사","s":"1일1회, 1회 1포(10mL)씩 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",48.0,"mg","10mL"]]},{"id":"2015001204926","g":"홍삼","n":"LTVD로스팅 홍삼농축액23","c":"농업회사법인(주)크레타바이오","s":"건강기능식품 원료로 사용","i":[["진세노사이드 Rg1+Rb1+Rg3",23.0,"mg","g"]]},{"id":"20040020031607","g":"홍삼","n":"보령 6년근 홍삼정 스틱 골드","c":"대동고려삼(주)","s":"1일 1회, 1회당 1포(10g) 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",7.0,"mg","10g 이상의 80%"]]},{"id":"20040017038329","g":"홍삼","n":"엑소NAD+루트라스 프라임","c":"케이지랩 주식회사","s":"1일 2회, 1회 2캡슐을 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",6.5,"mg","2,400mg"],["코엔자임Q10",90.0,"mg","2,400mg"]]},{"id":"20130020024568","g":"홍삼","n":"홍삼앰플골드","c":"(주)서흥헬스케어","s":"1일 1회, 1회 1병을 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",7.0,"mg","20mL"]]},{"id":"2015000801716","g":"홍삼","n":"코삼","c":"신화제약(주)","s":"1일2회, 1회1정(800mg)을 섭취","i":[["진세노사이드 Rg1+Rb1+Rg3",3.0,"mg","1,600mg"]]},{"id":"2011002012134","g":"홍삼","n":"홍삼농축액 25","c":"주식회사 케이바이오","s":"건강기능식품 원료로 사용","i":[["진세노사이드 Rg1+Rb1+Rg3",25.0,"mg","g"]]},{"id":"202500263387","g":"홍삼","n":"굿셀 브레인 프리미엄","c":"(주)고려원팜","s":"1일 2회, 1회 2정를 물과 함께 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",2.4,"mg","2,080mg"],["MSM(디메틸설폰)",1500.0,"mg","2,080mg"],["망간",0.9,"mg","2,080mg"],["비타민D",3.0,"μg","2,080mg"],["비타민B2",0.42,"mg","2,080mg"]]},{"id":"2026000316813","g":"홍삼","n":"홍삼정 스틱","c":"신비바이오","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",10.0,"mg","12 g"]]},{"id":"20040020013473","g":"홍삼","n":"The 빛날휘 트리플솔루션","c":"(주)한국인삼공사","s":"1일 1회 1병을 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",9.0,"mg","40 mL"],["쉬잔드린",5.0,"mg","40 mL"],["마그네슘",94.5,"mg","40 mL"]]},{"id":"20040015094304","g":"홍삼","n":"삼성하루홍삼스틱 프리미엄","c":"(주)화인내츄럴","s":"1일 1회, 1회 1포(10g)를 그대로 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",7.0,"mg","10g"]]},{"id":"20040020013472","g":"홍삼","n":"The 빛날휘 인지솔루션","c":"(주)한국인삼공사","s":"1일 1회 1병(액상 40 mL + 정제 500 mg x 2정)을 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",9.0,"mg","46.648 g"],["쉬잔드린",5.0,"mg","46.648 g"],["마그네슘",94.5,"mg","46.648 g"],["가스트로딘",16.65,"mg","46.648 g"],["비타민E",11.0,"mg α-TE","46.648 g"],["아연",8.5,"mg","46.648 g"],["엽산",400.0,"μg DFE","46.648 g"]]},{"id":"20190016403225","g":"홍삼","n":"re:Prime Energy Jelly","c":"(주)휴온스엔","s":"1일 1회, 1회 1포(20g)를 씹어서 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",7.5,"mg","20g"]]},{"id":"20040017055176","g":"홍삼","n":"고려홍삼정 컴파운드케이","c":"농업회사법인 고려홍삼원 주식회사","s":"1일 3회, 1회 1g을 온수 또는 냉수에 타거나 직접 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",35.6,"mg","3g"]]},{"id":"20040020013471","g":"홍삼","n":"에브리타임 샷 골든 포뮬러","c":"(주)한국인삼공사","s":"1일 1회 1병 섭취","i":[["진세노사이드 Rg1+Rb1+Rg3",11.6,"mg","20 mL"]]},{"id":"20040020013470","g":"홍삼","n":"활삼면역샷","c":"(주)한국인삼공사","s":"1일 1회 1병 섭취","i":[["진세노사이드 Rg1+Rb1+Rg3",4.0,"mg","40 mL"]]},{"id":"20190009483938","g":"홍삼","n":"러블리엘 리멤버 365 골드 에디션","c":"우리바이오(주)","s":"1일 2회, 1회 1정을 충분한 물과 함께 섭취 하십시오.","i":[["비타민E",3.4,"mg α-TE","1,100 mg"],["플라보놀 배당체",28.8,"mg","1,100 mg"],["진세노사이드 Rg1+Rb1+Rg3",3.0,"mg","1,100mg"]]},{"id":"2014002002395","g":"홍삼","n":"HKJ 홍삼액 365 골드","c":"주식회사 나우랩팩토리","s":"1일 1회,1회 1포(70ml)를 섭취하십시오.","i":[["진세노사이드 Rg1+Rb1+Rg3",3.0,"mg","70ml 의 80%"]]},{"id":"2023002910331","g":"홍삼","n":"피로면역혈액흐름엔고려6년근홍삼정","c":"(주)대한홍삼진흥원","s":"1일 3회, 1회에 동봉된 스푼(1스푼 5g정도)을 이용하여 1스푼(5g)을 그대로 또는 냉ㆍ온수에 타서 섭취하십시오","i":[["진세노사이드 Rg1+Rb1+Rg3",12.0,"mg","15g"]]},{"id":"200400200201622","g":"홍삼","n":"6년근 홍삼 생유산균","c":"엠에스바이오텍(주)","s":"1일 1회, 1회 1포를 그대로 혹은 물과 함께 섭취하십시오.","i":[["프로바이오틱스",10000000000.0,"CFU","2 g"],["진세노사이드 Rg1+Rb1+Rg3",3.0,"mg","2 g"]]},{"id":"20040015039283","g":"홍삼","n":"고려홍삼농축액 16 (원료)","c":"고려인삼과학주식회사","s":"","i":[["진세노사이드 Rg1+Rb1+Rg3",16.0,"mg","g"]]},{"id":"20150002152139","g":"홍삼","n":"홍삼진샷","c":"(주)한국인삼공사","s":"1일 1회 1병 섭취","i":[["진세노사이드 Rg1+Rb1+Rg3",3.3,"mg","25 mL"]]},{"id":"20200016052480","g":"비타민D","n":"케이 관절탄탄옵티MSM 1500","c":"주식회사 상상바이오","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["MSM(디메틸설폰)",1500.0,"mg","2,400mg"],["비타민D",25.0,"μg","2,400mg"]]},{"id":"201000190041608","g":"비타민D","n":"힘찬관절 MSM 2000","c":"엔피케이바이오 주식회사","s":"1일 1회, 1회 2정씩 물과 함께 섭취","i":[["MSM(디메틸설폰)",2000.0,"mg","2,200mg"],["비타민D",10.0,"μg","2,200mg"]]},{"id":"20230029284275","g":"비타민D","n":"광동 초임계 비타민K2(MK7) 위드 리포좀 비타민D3 2000IU 스…","c":"(주)웰레스트","s":"1일 1회 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민K",140.0,"μg","550mg"],["비타민D",50.0,"μg","550mg"]]},{"id":"20220011370509","g":"비타민D","n":"비타민D & 아연","c":"동서바이오팜(주) 안성공장","s":"1일 1회, 1회 1 정을 충분한 물과 함께 섭취하십시오.","i":[["비타민D",50.0,"μg","300 mg"],["아연",8.5,"mg","300 mg"]]},{"id":"200400200024196","g":"비타민D","n":"크런치 비타민D 4000IU","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1정을 씹어서 섭취하십시오.","i":[["비타민D",100.0,"μg","620mg"]]},{"id":"20190009105451","g":"비타민D","n":"코오롱 엠에스엠(MSM) 1500","c":"(주)세종바이오팜","s":"1일 3회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["MSM(디메틸설폰)",1500.0,"mg","1,521mg"],["비타민D",14.0,"μg","1,521mg"]]},{"id":"20200016052475","g":"비타민D","n":"KoreanVita Vitamin D3 K2 코리안비타 비타민 D3 K2","c":"주식회사 상상바이오","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민D",100.0,"μg","500mg"],["비타민K",70.0,"μg","500mg"]]},{"id":"200400151071394","g":"비타민D","n":"관절엔 튼튼 뮤코다당단백 [콘드로이친]","c":"(주)유유헬스케어","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["뮤코다당·단백",1200.0,"mg","1,800 mg"],["비타민D",10.0,"μg","1,800 mg"]]},{"id":"200700170353369","g":"비타민D","n":"Magnesium Liquid Stick","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포(25ml)을 섭취하십시오.","i":[["비타민D",10.0,"μg","25ml"],["비타민B6",1.61,"mg","25ml"]]},{"id":"20190009483963","g":"비타민D","n":"리포좀 비타민C&D 골드","c":"우리바이오(주)","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오","i":[["비타민C",500.0,"mg","1,100 mg"],["비타민D",50.0,"μg","1,100 mg"]]},{"id":"20240028080644","g":"비타민D","n":"비타블로썸 콘드로이친 뮤코다당·단백 2000","c":"콜마비앤에이치(주)세종3공장","s":"1일 1회, 1회 3정을 물과 함께 섭취하십시오.","i":[["뮤코다당·단백",2000.0,"mg","3,000 mg"],["비타민D",20.0,"μg","3,000 mg"]]},{"id":"20040020028863","g":"비타민D","n":"데일리 프리미엄 비타민D 2000IU","c":"(주)유니쎌팜","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["비타민D",50.0,"μg","150mg"]]},{"id":"200600200081512","g":"비타민D","n":"OK 닥터 비타민D 2000IU","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["비타민D",50.0,"μg","130mg"]]},{"id":"202100187428","g":"비타민D","n":"이레네","c":"(주)엔푸드","s":"1일 1회, 1회 1포(20g)를 잘 씹어서 섭취하십시오.","i":[["비타민D",10.0,"μg","20 g"],["셀레늄",55.0,"μg","20 g"]]},{"id":"20210016229151","g":"비타민D","n":"네이처온 비타민D 5000","c":"엔피케이바이오 주식회사 2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취","i":[["비타민D",125.0,"μg","300mg"]]},{"id":"20210016229150","g":"비타민D","n":"비타민D 2000IU","c":"엔피케이바이오 주식회사 2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취","i":[["비타민D",50.0,"μg","200mg"]]},{"id":"200600200033316","g":"비타민D","n":"락티브 하트 톡 비타민D 2000IU","c":"콜마비앤에이치(주)음성공장","s":"1일 1회, 1회 1캡슐을 씹어서 섭취하십시오.","i":[["비타민D",50.0,"μg","300 mg"]]},{"id":"200600200033313","g":"비타민D","n":"네추럴라이즈 비타민D3 5000IU","c":"콜마비앤에이치(주)음성공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["비타민D",125.0,"μg","170 mg"]]},{"id":"200400200024177","g":"비타민D","n":"비타민D3 4000IU","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["비타민D",100.0,"μg","100mg"]]},{"id":"200400200024179","g":"비타민D","n":"비타민K2D3","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민D",50.0,"μg","500mg"],["비타민K",180.0,"μg","500mg"]]},{"id":"20200016052482","g":"비타민C","n":"KoreanVita Vitamin C 코리안비타 비타민C","c":"주식회사 상상바이오","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민C",1000.0,"mg","1,200mg"]]},{"id":"2020001150812","g":"비타민C","n":"닥터리치 비타C너지 1000","c":"주식회사 한성헬시온","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민C",1000.0,"mg","1,080mg"]]},{"id":"200700170353354","g":"비타민C","n":"리포좀 비타민C 1000","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["비타민C",1000.0,"mg","5000mg"],["셀레늄",0.055,"mg","5000mg"],["아연",8.5,"mg","5000mg"]]},{"id":"202600284083","g":"비타민C","n":"베이온진 비타민C 1000","c":"주식회사 한울바이오","s":"1일 1회, 1회 1포를 그대로 섭취하거나 물과 함께 섭취하십시오.","i":[["비타민C",1000.0,"mg","2 g"]]},{"id":"200400200142231","g":"비타민C","n":"비타민C","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["비타민C",1100.0,"mg","1,300mg"]]},{"id":"20200016052473","g":"비타민C","n":"BTGIN 비타민C","c":"주식회사 상상바이오","s":"1일 1회, 1회 1포를 직접 입에 털어넣어 섭취하십시오.","i":[["비타민C",500.0,"mg","2,000mg"]]},{"id":"20190009483965","g":"비타민C","n":"리포좀 비타민C 부스터","c":"우리바이오(주)","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["비타민C",500.0,"mg","1,100 mg"]]},{"id":"20220011370505","g":"비타민C","n":"부스트 비타민C 3000","c":"동서바이오팜(주) 안성공장","s":"1일 1회, 1회 1포를 직접 또는 충분한 물과 함께 섭취하십시오..","i":[["비타민C",3000.0,"mg","3,000 mg"]]},{"id":"20180012466108","g":"비타민C","n":"익스트림 비타민C 3000","c":"맥널티바이오(주)","s":"1일 1회, 1회 3스푼(3,000mg)을 물과 함께 섭취","i":[["비타민C",3000.0,"mg","3,000mg"]]},{"id":"202600036876","g":"비타민C","n":"태극비타민C1000","c":"고려인삼과학(주) 2공장","s":"1일 1회 , 1회 1정(1063mg)을 충분한 물과 함께 섭취하십시오","i":[["비타민C",1000.0,"mg","1063mg"]]},{"id":"20040017013110","g":"비타민C","n":"먹기좋은 비타민C1000","c":"(주)녹십초알로에","s":"(1정:560mg) 1일 1회, 1회 2정을 충분한 물과 함께 섭취하십시오","i":[["비타민C",1000.0,"mg","1.12g"]]},{"id":"202600284328","g":"비타민C","n":"비타민C 3000MG","c":"주식회사 노바웰스","s":"1일 1회, 1회 1포를 그대로 혹은 물과 함께 섭취하십시오.","i":[["비타민C",3000.0,"mg","3g"]]},{"id":"201200190071305","g":"비타민C","n":"비토노 WJ-LEE 메가 비타민C 3,000 mg","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["비타민C",3000.0,"mg","3000mg"]]},{"id":"2014002002886","g":"비타민C","n":"비타씨Q","c":"(주)보고신약 논산공장","s":"1일 1회, 1회 100mL을 섭취하십시오.","i":[["비타민C",1000.0,"mg","100 mL"]]},{"id":"2024001757519","g":"비타민C","n":"일양 메가 이뮨 비타C","c":"척척바이오랩(주)","s":"1일 1회, 1회 1포(3g)를 직접 또는 물과 함께 섭취하십시오.","i":[["비타민C",2000.0,"mg","3g"],["아연",8.5,"mg","3g"],["셀레늄",55.0,"μg","3g"]]},{"id":"200400200083504","g":"비타민C","n":"지속성 리포좀 비타민C","c":"주식회사 노바렉스","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["비타민C",500.0,"mg","900mg"]]},{"id":"2006001510995","g":"비타민C","n":"더 웨이크 비타민C 1000 골드","c":"(주)삼진GNF","s":"1일 1회 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민C",1000.0,"mg","1,100mg"]]},{"id":"200400200024172","g":"비타민C","n":"유한 리포좀 비들렛 비타민C","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["비타민C",500.0,"mg","800mg"]]},{"id":"20040017013109","g":"비타민C","n":"비타민C1000MG비타민D1000IU","c":"(주)녹십초알로에","s":"(1정:575mg) 1일 1회, 1회 2정을 충분한 물과 함께 섭취하십시오","i":[["비타민C",1000.0,"mg","1,150mg"],["비타민D",25.0,"μg","1,150mg"]]},{"id":"20180003915226","g":"비타민C","n":"비타민C3000","c":"(주)팜투팜2공장","s":"1일 1회, 1회 1포를 그대로 또는 물과 함께 섭취하십시오.","i":[["비타민C",3000.0,"mg","3.04g"]]},{"id":"20172880193543","g":"마그네슘","n":"마그네슘 스피드샷","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["마그네슘",150.0,"mg","20 mL"],["비타민B6",1.5,"mg","20 mL"]]},{"id":"20190009105452","g":"마그네슘","n":"진짜 쎈 마그네슘 닥터","c":"(주)세종바이오팜","s":"1일 1회, 1회 1정씩 충분한 물과 함께 섭취하십시오.","i":[["마그네슘",239.0,"mg","1000mg"],["아연",8.5,"mg","1,000mg"],["비타민B6",1.5,"mg","1,000mg"],["비타민B2",1.2,"mg","1,000mg"]]},{"id":"202600284082","g":"마그네슘","n":"칼슘 플러스 프리미엄(Calcium Plus Premium)","c":"주식회사 한울바이오","s":"1일 1회, 1회 1포를 그대로 섭취하거나 물과 함께 섭취하십시오.","i":[["마그네슘",100.0,"mg","3,200 mg"],["칼슘",210.0,"mg","3,200 mg"],["비타민D",10.0,"μg","3,200 mg"]]},{"id":"20130015151174","g":"마그네슘","n":"젖산 마그네슘 액상스틱","c":"주식회사웰파인","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["비타민B6",12.0,"mg","20 mL"],["마그네슘",160.0,"mg","20 mL"]]},{"id":"2025001786813","g":"마그네슘","n":"젖산마그네슘 100%","c":"주식회사 황금구렁이","s":"1일 1회, 1회 2캡슐(1,000 mg) 을 물과 함께 섭취하십시오.","i":[["마그네슘",100.0,"mg","1000 mg"]]},{"id":"202500240395","g":"마그네슘","n":"젖산마그네슘 영양제","c":"다원바이오","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["마그네슘",350.0,"mg","1.2g"],["비타민B1",2.0,"mg","1.2g"],["비타민B2",2.1,"mg","1.2g"],["비타민B6",2.0,"mg","1.2g"]]},{"id":"200400200142232","g":"마그네슘","n":"로사테아","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["로사빈(Rosavin)",6.6,"mg","1400mg"],["L-테아닌",200.0,"mg","1400mg"],["마그네슘",94.5,"mg","1400mg"],["비타민D",10.0,"μg","1400mg"]]},{"id":"200400200201629","g":"마그네슘","n":"건기남의 뼈건강 칼마디K2","c":"엠에스바이오텍(주)","s":"1일 1회, 1회 2정을 충분한 물과 함께 섭취하십시오.","i":[["마그네슘",175.0,"mg","2700 mg"],["비타민D",25.0,"μg","2700 mg"],["비타민K",100.0,"μg","2700 mg"],["칼슘",350.0,"mg","2700 mg"]]},{"id":"20040020046719","g":"마그네슘","n":"리포좀 마그네슘 플러스","c":"한국바이오팜(주)에이치피","s":"1일 2회, 1회 1정을 물과 함께 섭취한다.","i":[["마그네슘",160.0,"mg","1,600mg"],["비타민B6",1.5,"mg","1,600mg"]]},{"id":"200400200142224","g":"마그네슘","n":"엠에스 마그네슘300","c":"광동헬스바이오(주) 2공장","s":"1일 2회, 1회 1정을 물과 함께 섭취하십시오.","i":[["마그네슘",300.0,"mg","2,200mg"],["비타민B1",50.0,"mg","2,200mg"],["비타민B6",10.0,"mg","2,200mg"],["비타민B2",10.0,"mg","2,200mg"]]},{"id":"200700170353370","g":"마그네슘","n":"EGUOO 올인원 뼈 서포트","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["칼슘",300.0,"mg","2600mg"],["마그네슘",120.0,"mg","2600mg"],["비타민D",25.0,"μg","2600mg"],["비타민K",50.0,"μg","2600mg"]]},{"id":"20220010222178","g":"마그네슘","n":"마시는 젖산마그네슘 에너지샷","c":"(주)한미양행 선유공장","s":"1일 1회, 1회 1포를 직접 섭취.","i":[["마그네슘",165.0,"mg","20 g"],["아연",8.5,"mg","20 g"]]},{"id":"20160006005101","g":"마그네슘","n":"뼈건강 칼마디 칼슘·마그네슘·비타민D 이지","c":"고려은단 헬스케어(주)","s":"1일 1회, 1회 2정(1,660 mg)을 물과 함께 섭취하십시오.","i":[["칼슘",350.0,"mg","1,660 mg"],["마그네슘",175.0,"mg","1,660 mg"],["비타민D",10.0,"μg","1,660 mg"]]},{"id":"200400170212023","g":"마그네슘","n":"일양 신경근육 마그네슘 800mg정","c":"(주)비오팜","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["마그네슘",210.0,"mg","800 mg"],["비타민B6",1.5,"mg","800 mg"]]},{"id":"2021001868149","g":"마그네슘","n":"젖산마그네슘 데일리샷","c":"엔에이치바이오","s":"1일 1회, 1회 1포(25g)를 그대로 섭취하십시오.","i":[["마그네슘",230.0,"mg","25g"],["비타민B6",12.7,"mg","25g"]]},{"id":"200400150832629","g":"마그네슘","n":"젖산마그네슘 플러스+셀렌","c":"주식회사한미양행","s":"1일 2회, 1회 1정을 충분한 물과 함께 섭취.","i":[["마그네슘",94.5,"mg","2,000 mg"],["셀레늄",110.0,"μg","2,000 mg"]]},{"id":"20200016052471","g":"마그네슘","n":"KoreanVita Magnesium 코리안비타 마그네슘","c":"주식회사 상상바이오","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["마그네슘",315.0,"mg","800mg"]]},{"id":"2021001868152","g":"마그네슘","n":"김오곤원장 프리미엄 데일리 젖산마그네슘","c":"엔에이치바이오","s":"1일 1회, 1회 1포(20g)를 그대로 섭취하십시오.","i":[["마그네슘",200.0,"mg","20g"],["비타민B6",12.7,"mg","20g"]]},{"id":"2021001868148","g":"마그네슘","n":"서울랩스 액상 젖산마그네슘 액티브 영양제","c":"엔에이치바이오","s":"1일 1회, 1회 1포(20g)를 그대로 섭취하십시오.","i":[["마그네슘",200.0,"mg","20g"],["비타민B6",12.7,"mg","20g"]]},{"id":"20160012278224","g":"마그네슘","n":"홍삼6 마그네슘 샷","c":"에스에스바이오팜(주)","s":"1일 1회, 1회 1병을 섭취하십시오.","i":[["마그네슘",250.0,"mg","25ml의 80~150%"],["아연",10.0,"mg","25ml"]]},{"id":"2021001868146","g":"마그네슘","n":"마시는 젖산마그네슘 스피드샷 파워","c":"엔에이치바이오","s":"1일 1회, 1회 1포(20g)를 그대로 섭취하십시오.","i":[["마그네슘",160.0,"mg","20g"],["비타민B1",3.6,"mg","20g"],["비타민B2",4.5,"mg","20g"],["비타민B6",4.5,"mg","20g"]]},{"id":"20090016001194","g":"마그네슘","n":"김소형원방 젖산 마그네슘 골드 스틱","c":"농업회사법인(주)힐링팜","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["마그네슘",160.0,"mg","15g"]]},{"id":"20230029284269","g":"마그네슘","n":"뼈에 좋은 칼슘 마그네슘 비타민D 아연","c":"(주)웰레스트","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["칼슘",210.0,"mg","1000mg"],["마그네슘",126.0,"mg","1000mg"],["아연",8.5,"mg","1000mg"],["비타민D",12.8,"μg","1000mg"]]},{"id":"2026000316816","g":"마그네슘","n":"원데이 칼마디","c":"신비바이오","s":"1일 2회, 1회 1포를 섭취하십시오.","i":[["칼슘",210.0,"mg","4 g"],["마그네슘",100.0,"mg","4 g"],["비타민D",5.0,"μg","4 g"]]},{"id":"20190004553502","g":"마그네슘","n":"힙스 코지샷 릴렉스","c":"주식회사 네추럴웨이 포천 제2공장","s":"뚜껑을 개봉하여, 정제 2정을 액상과 함께 섭취 or 물과 함께 섭취 (1일 1회, 1회 1병)","i":[["L-테아닌",200.0,"mg","28,700mg"],["판토텐산",10.0,"mg","28,700mg"],["비타민B6",5.0,"mg","28,700mg"],["마그네슘",150.0,"mg","28,700mg"]]},{"id":"201200190071310","g":"루테인","n":"루테도스 루테인 지아잔틴 24mg 아스타잔틴 6mg","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오","i":[["루테인",20.0,"mg","160mg"],["총 지아잔틴",4.0,"mg","160mg"],["아스타잔틴",6.0,"mg","160mg"]]},{"id":"20140020012262","g":"루테인","n":"영진 눈케어 간건강 면역당당 활력충만 뼈건강","c":"(주)아오스","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","800 mg"],["루테인",10.0,"mg","800 mg"],["아연",3.0,"mg","800 mg"],["비타민B6",1.5,"mg","800 mg"],["비타민B1",1.2,"mg","800 mg"],["비타민B2",1.4,"mg","800 mg"],["비타민D",3.0,"μg","800 mg"]]},{"id":"20040020028864","g":"루테인","n":"전립선건강 눈건강","c":"(주)유니쎌팜","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오","i":[["루테인",20.0,"mg","1,000mg"],["로르산",70.0,"mg","1,000mg"],["옥타코사놀",10.0,"mg","1,000mg"],["비타민B2",0.42,"mg","1,000mg"],["아연",8.0,"mg","1,000mg"],["비타민A",210.0,"μg RAE","1,000mg"],["비타민D",5.0,"μg","1,000mg"],["비타민E",5.0,"mg α-TE","1,000mg"]]},{"id":"200600200081518","g":"루테인","n":"더작 루테인지아잔틴 아스타잔틴","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["루테인",16.6667,"mg","153mg"],["총 지아잔틴",3.3333,"mg","153mg"],["아스타잔틴",6.0,"mg","153mg"],["비타민E",3.85,"mg α-TE","153mg"],["비타민A",350.0,"μg RAE","153mg"]]},{"id":"200600200081516","g":"루테인","n":"Mine Tree 루테인지아잔틴","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["루테인",16.6667,"mg","83.33mg"],["총지아잔틴",3.3333,"mg","83.33mg"]]},{"id":"20180003915229","g":"루테인","n":"메가루테인&비타민A스틱","c":"(주)팜투팜2공장","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["루테인",20.0,"mg","2g"],["비타민A",819.0,"μg RAE","2g"]]},{"id":"20190009483959","g":"루테인","n":"아이릴렉스 루테인지아잔틴 아스타잔틴","c":"우리바이오(주)","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["루테인",16.67,"mg","500 mg"],["아스타잔틴",6.0,"mg","500 mg"],["비타민E",11.0,"mg α-TE","500 mg"],["비타민A",700.0,"μg RAE","500 mg"],["비타민B1",1.2,"mg","500 mg"],["비타민B2",1.4,"mg","500 mg"]]},{"id":"200600200081515","g":"루테인","n":"유한 아이포르테 루테인지아잔틴 프리미엄","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["루테인",16.6667,"mg","500mg"],["총지아잔틴",3.3333,"mg","500mg"],["비타민C",30.0,"mg","500mg"],["셀레늄",55.0,"μg","500mg"],["비타민E",11.0,"mg α-TE","500mg"],["아연",8.5,"mg","500mg"],["비타민A",700.0,"μg RAE","500mg"]]},{"id":"200400150832618","g":"루테인","n":"루테인지아잔틴 아스타잔틴 미니 솔루션","c":"주식회사한미양행","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취.","i":[["루테인",16.7,"mg","150 mg"],["총지아잔틴",3.3,"mg","150 mg"],["아스타잔틴",6.0,"mg","150 mg"],["비타민A",700.0,"μg RAE","150 mg"],["비타민D",10.0,"μg","150 mg"]]},{"id":"200400150832616","g":"루테인","n":"눈건강엔 루테인 지아잔틴 아스타잔틴","c":"주식회사한미양행","s":"1일 1회, 1회 1캡슐 물과 함께 섭취.","i":[["루테인",16.67,"mg","500 mg"],["총지아잔틴",3.33,"mg","500 mg"],["아스타잔틴",6.0,"mg","500 mg"],["아연",8.5,"mg","500 mg"],["셀레늄",55.0,"μg","500 mg"]]},{"id":"200600200081504","g":"루테인","n":"눈건강케어 루테인지아잔틴","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["루테인",16.6667,"mg","500mg"],["총 지아잔틴",3.3333,"mg","500mg"],["비타민E",11.0,"mg α-TE","500mg"],["셀레늄",16.5,"μg","500mg"],["나이아신",15.0,"mg NE","500mg"],["판토텐산",5.0,"mg","500mg"],["아연",2.55,"mg","500mg"],["망간",0.9,"mg","500mg"],["비타민A",700.0,"μg RAE","500mg"],["비타민B6",1.5,"mg","500mg"],["비타민B1",1.2,"mg","500mg"],["비타민B2",1.4,"mg","500mg"]]},{"id":"201200190071301","g":"루테인","n":"루테인지아잔틴 미니 식물성캡슐","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1캡슐 물과 함께 섭취하십시오","i":[["루테인",16.6667,"mg","150mg"],["총 지아잔틴",3.3333,"mg","150mg"]]},{"id":"201200190071302","g":"루테인","n":"식물성 루테인지아잔틴엔 탑 눈건강 미니","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오","i":[["루테인",16.6667,"mg","150mg"],["총 지아잔틴",3.3333,"mg","150mg"],["비타민E",3.3,"mg α-TE","150mg"],["비타민A",700.0,"μg RAE","150mg"]]},{"id":"200400150832617","g":"루테인","n":"아이포커스 루테인 지아잔틴 아스타잔틴 플러스","c":"주식회사한미양행","s":"1일 1회, 1회 1캡슐 물과 함께 섭취.","i":[["루테인",16.67,"mg","500 mg"],["총지아잔틴",3.33,"mg","500 mg"],["아스타잔틴",6.0,"mg","500 mg"],["아연",8.5,"mg","500 mg"],["셀레늄",55.0,"μg","500 mg"]]},{"id":"20172880193533","g":"루테인","n":"연세 전립선건강 눈건강 골드","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1 캡슐을 물과 함께 섭취하십시오.","i":[["로르산",115.0,"mg","580 mg"],["루테인",20.0,"mg","580 mg"],["옥타코사놀",10.0,"mg","580 mg"],["아연",12.0,"mg","580 mg"],["비타민B1",6.0,"mg","580 mg"],["비타민B2",7.0,"mg","580 mg"]]},{"id":"20130020008708","g":"루테인","n":"아이 5번 (EYE no.5)","c":"(주)오투바이오","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["비타민C",500.0,"mg","1800mg"],["비타민E",273.0,"mg α-TE","1800mg"],["루테인",10.0,"mg","1800mg"],["구리",2.0,"mg","1800mg"],["아연",25.0,"mg","1800mg"]]},{"id":"200600200081501","g":"루테인","n":"유한 눈건강 루테인지아잔틴","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["루테인",16.6667,"mg","500mg"],["총지아잔틴",3.3333,"mg","500mg"],["비타민C",30.0,"mg","500mg"],["셀레늄",55.0,"μg","500mg"],["비타민E",11.0,"mg α-TE","500mg"],["아연",8.5,"mg","500mg"],["비타민A",700.0,"μg RAE","500mg"]]},{"id":"200400200073447","g":"루테인","n":"안테스틴 루테인 아스타잔틴","c":"(주)한국씨엔에스팜","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["루테인",10.0,"mg","500 mg"],["아스타잔틴",4.0,"mg","500 mg"],["비타민C",30.0,"mg","500 mg"],["비타민E",11.0,"mg α-TE","500 mg"],["아연",8.5,"mg","500mg"]]},{"id":"2024002023388","g":"루테인","n":"영진 쏘팔ㆍ루테인 밀크씨슬 프리미엄","c":"(주)비오팜2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","1,000 mg"],["로르산",80.0,"mg","1,000 mg"],["루테인",10.0,"mg","1,000 mg"],["아연",2.55,"mg","1,000 mg"]]},{"id":"200400150832612","g":"루테인","n":"아이케어 루테인비타민A","c":"주식회사한미양행","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취","i":[["루테인",20.0,"mg","500 mg"],["비타민A",210.0,"μg RAE","500 mg"]]},{"id":"200700170353337","g":"루테인","n":"눈 루테인지아잔틴","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["루테인",18.1818,"mg","300mg"],["총 지아잔틴",1.8182,"mg","300mg"],["비타민E",11.0,"mg α-TE","300mg"],["셀레늄",0.055,"mg","300mg"],["아연",8.5,"mg","300mg"],["베타카로틴",0.42,"mg","300mg"]]},{"id":"20172880193529","g":"루테인","n":"닥터파이토 루테인 지아잔틴 아스타잔틴","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1 캡슐을 물과 함께 섭취하십시오.","i":[["루테인",20.0,"mg","500 mg"],["총 지아잔틴",4.0,"mg","500 mg"],["아스타잔틴",6.0,"mg","500 mg"],["베타카로틴",0.42,"mg","500 mg"],["비타민E",3.3,"mg α-TE","500 mg"],["비타민B1",0.36,"mg","500 mg"],["비타민B2",0.42,"mg","500 mg"],["비타민D",3.0,"μg","500 mg"],["엽산",120.0,"μg DFE","500 mg"]]},{"id":"200700170353335","g":"루테인","n":"비타민루테인","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["루테인",20.0,"mg","500mg"],["비타민A",700.0,"μg RAE","500mg"],["비타민D",10.0,"μg","500mg"],["비타민C",40.0,"mg","500mg"]]},{"id":"20190009483944","g":"루테인","n":"프리미엄 눈건강 루테인","c":"우리바이오(주)","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["루테인",20.0,"mg","150 mg"]]},{"id":"200600200081494","g":"루테인","n":"웰라이프 루테인지아잔틴 미니","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["루테인",16.6667,"mg","100mg"],["총 지아잔틴",3.3333,"mg","100mg"]]},{"id":"20160007515154","g":"밀크씨슬","n":"헤파녹스 캡슐","c":"주식회사 셀메드 1공장","s":"1일 2회, 1회 4캡슐을 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","3,200 mg"]]},{"id":"20220011370498","g":"밀크씨슬","n":"간에는 밀크씨슬","c":"동서바이오팜(주) 안성공장","s":"1일 1회, 1회 1정을 충분한 물과함께 섭취하십시오.","i":[["실리마린",130.0,"mg","900 mg"],["비타민B1",1.2,"mg","900 mg"],["비타민B2",1.4,"mg","900 mg"],["나이아신",15.0,"mg NE","900 mg"],["판토텐산",5.0,"mg","900 mg"],["비타민B6",1.5,"mg","900 mg"],["엽산",680.0,"μg DFE","900 mg"],["아연",8.5,"mg","900 mg"],["셀레늄",55.0,"μg","900 mg"]]},{"id":"20160012278226","g":"밀크씨슬","n":"리포좀 밀크씨슬 PPC","c":"에스에스바이오팜(주)","s":"1일 2회, 1회 2캡슐을 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","2000mg"]]},{"id":"20190004553504","g":"밀크씨슬","n":"활력칸 밀크씨슬 B포스","c":"주식회사 네추럴웨이 포천 제2공장","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","750mg"],["비타민B6",15.0,"mg","750mg"],["비타민B1",12.0,"mg","750mg"],["비타민B2",14.0,"mg","750mg"],["비오틴",300.0,"μg","750mg"],["비타민B12",24.0,"μg","750mg"]]},{"id":"2014002002887","g":"밀크씨슬","n":"간건강 에너지Q","c":"(주)보고신약 논산공장","s":"뚜껑을 개봉하여 정제 2정을 액상과 함께 섭취하십시오.(1일 1회, 1회 1병)","i":[["실리마린",130.0,"mg","55,200mg"],["아연",8.5,"mg","55,200mg"],["망간",3.0,"mg","55,200mg"],["셀레늄",55.0,"μg","55,200mg"],["나이아신",15.0,"mg NE","55,200mg"],["비타민C",500.0,"mg","55,200mg"]]},{"id":"20200016052466","g":"밀크씨슬","n":"BTGIN 간건강","c":"주식회사 상상바이오","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","600mg"],["비타민B1",1.2,"mg","600mg"],["비타민B2",1.4,"mg","600mg"],["나이아신",15.0,"mg NE","600mg"],["판토텐산",5.0,"mg","600mg"],["비타민B6",1.5,"mg","600mg"]]},{"id":"202600036873","g":"밀크씨슬","n":"닥터삼프리미엄","c":"고려인삼과학(주) 2공장","s":"1일 2회, 1회 2정(1000mg) 씩 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","2000mg"],["비타민C",350.0,"mg","2000mg"],["인삼",3.6,"mg","2000mg"]]},{"id":"200600200081507","g":"밀크씨슬","n":"볼트","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1병(1병 : 액상 25ml(26700mg) X 1AMP, 밀크씨슬정제 500mg X 1T, MR-10정제…","i":[["나이아신",15.0,"mg NE","28000mg"],["비타민B6",1.5,"mg","28000mg"],["비타민B1",1.2,"mg","28000mg"],["비타민B2",1.4,"mg","28000mg"],["실리마린",130.0,"mg","28000mg"],["아연",8.5,"mg","28000mg"],["판토텐산",5.0,"mg","28000mg"],["비오틴",30.0,"μg","28000mg"],["비타민B12",2.4,"μg","28000mg"],["엽산",400.0,"μg DFE","28000mg"],["Luteolin",0.024,"mg","28000mg"],["Isoorientin",0.072,"mg","28000mg"]]},{"id":"200600200081508","g":"밀크씨슬","n":"하루틴 메가B 울트라샷","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1병(정제 500mg X 2T, 액상 25ml(26500mg) X 1AMP)을 섭취하십시오.","i":[["실리마린",130.0,"mg","27500mg"],["판토텐산",25.0,"mg","27500mg"],["비타민B6",7.5,"mg","27500mg"],["비타민B1",6.0,"mg","27500mg"],["비타민B2",7.0,"mg","27500mg"],["비타민B12",12.0,"μg","27500mg"],["나이아신",75.0,"mg NE","27500mg"]]},{"id":"200400200083509","g":"밀크씨슬","n":"스완슨 밀크씨슬","c":"주식회사 노바렉스","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","700mg"],["비타민E",11.0,"mg α-TE","700mg"],["비타민B6",15.0,"mg","700mg"],["비타민B1",12.0,"mg","700mg"],["비타민B2",14.0,"mg","700mg"],["비타민D",10.0,"μg","700mg"]]},{"id":"2025002875932","g":"밀크씨슬","n":"간케어 프라임 밀크씨슬","c":"주식회사 대현에벤에셀 당진지점","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","500mg"],["비타민B6",1.5,"mg","500mg"],["비타민B1",1.2,"mg","500mg"],["비타민B2",1.4,"mg","500mg"]]},{"id":"200400200073443","g":"밀크씨슬","n":"간건강을 위한 프리미엄 밀크씨슬","c":"(주)한국씨엔에스팜","s":"1일 1회, 1회 1포를 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","800mg"]]},{"id":"20190009483942","g":"밀크씨슬","n":"가네센","c":"우리바이오(주)","s":"1일 2회, 1회 1정을 충분한 물과 함께 섭취하십시오","i":[["실리마린",130.0,"mg","2,400 mg"]]},{"id":"20150010018173","g":"밀크씨슬","n":"다이어트 블랙맨","c":"(주)케비젠","s":"1일 2회, 1회 1정을 물과 함께 섭취하십시오.","i":[["카테킨",300.0,"mg","2,000 mg"],["실리마린",130.0,"mg","2,000 mg"],["비타민C",50.0,"mg","2,000 mg"],["셀레늄",16.5,"μg","2,000 mg"],["비타민E",3.3,"mg α-TE","2,000 mg"]]},{"id":"200700170353328","g":"밀크씨슬","n":"간 밀크씨슬","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","700mg"],["비타민B1",1.2,"mg","700mg"],["비타민B2",1.4,"mg","700mg"],["비타민B6",1.5,"mg","700mg"]]},{"id":"200400200083493","g":"밀크씨슬","n":"트루바이타민 액티브","c":"주식회사 노바렉스","s":"1일 1회, 1회 1포(1포 : 비타민C정제 650mg X 1T, 비타민B군정제 450mg X 1T, 밀크씨슬정제 800mg…","i":[["비타민C",500.0,"mg","2150mg"],["비타민B6",60.0,"mg","2150mg"],["비타민B1",48.0,"mg","2150mg"],["비타민B2",56.0,"mg","2150mg"],["실리마린",130.0,"mg","2150mg"],["나이아신",22.5,"mg NE","2150mg"],["판토텐산",20.0,"mg","2150mg"],["비타민B12",9.6,"μg","2150mg"],["아연",8.5,"mg","2150mg"],["셀레늄",55.0,"μg","2150mg"],["엽산",600.0,"μg DFE","2150mg"],["비오틴",120.0,"μg","2150mg"]]},{"id":"20220011370474","g":"밀크씨슬","n":"프리미엄 간건강 영양제 독일산 밀크씨슬 케어","c":"동서바이오팜(주) 안성공장","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","450mg"],["나이아신",13.5,"mg NE","450mg"],["판토텐산",4.6,"mg","450mg"],["비타민B6",1.4,"mg","450mg"],["비타민B1",1.1,"mg","450mg"],["비타민B2",1.2,"mg","450mg"]]},{"id":"20040016020354","g":"밀크씨슬","n":"건강엔 밀크씨슬","c":"(주)케이지앤에프","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","500mg"]]},{"id":"200400170212007","g":"밀크씨슬","n":"DAICLO 밀크씨슬","c":"(주)비오팜","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","500 mg"]]},{"id":"20140020012254","g":"밀크씨슬","n":"한국 청간보 프리미엄","c":"(주)아오스","s":"1일 2회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","1,100mg"],["비타민C",60.0,"mg","1,100mg"]]},{"id":"202600039951","g":"밀크씨슬","n":"뱅카오 리벡스","c":"(주)동양허브메디푸드","s":"1일 1회 1포(15g)를 그대로 섭취하십시오","i":[["실리마린",130.0,"mg","15g"]]},{"id":"20040017014682","g":"밀크씨슬","n":"간건강케어 밀크씨슬","c":"(주)뉴팜","s":"1일 1회, 1회 2정을 충분한 물과 함께 섭취하십시오.","i":[["실리마린",130.0,"mg","1,000mg"]]},{"id":"200400200201617","g":"밀크씨슬","n":"간 튼튼 밀크씨슬 솔루션 13","c":"엠에스바이오텍(주)","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["구리",0.8,"mg","500 mg"],["나이아신",15.0,"mg NE","500 mg"],["망간",3.0,"mg","500mg"],["비오틴",30.0,"μg","500 mg"],["비타민B1",1.2,"mg","500 mg"],["비타민B2",1.4,"mg","500 mg"],["비타민B6",1.5,"mg","500 mg"],["비타민B12",2.4,"μg","500 mg"],["셀레늄",55.0,"μg","500 mg"],["아연",8.5,"mg","500 mg"],["엽산",400.0,"μg DFE","500 mg"],["판토텐산",5.0,"mg","500 mg"]]},{"id":"20040020046717","g":"밀크씨슬","n":"여에스더 밀크씨슬 Daily","c":"한국바이오팜(주)에이치피","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취한다.","i":[["실리마린",130.0,"mg","700mg"],["비타민B1",1.2,"mg","700mg"],["비타민B2",1.4,"mg","700mg"],["비타민B6",1.5,"mg","700mg"]]},{"id":"20190009483927","g":"밀크씨슬","n":"하루틴 리포좀 멀티비타민 올인원 팩","c":"우리바이오(주)","s":"1일 1회, 1회 1포(2정, 2캡슐)를 물과 함께 섭취하십시오 [정제1 (1,000mg x 1정), 정제2 (500mg x…","i":[["비타민B1",7.2,"mg","2,700 mg"],["비타민B2",8.4,"mg","2,700 mg"],["비타민B6",9.0,"mg","2,700 mg"],["비타민B12",18.0,"μg","2,700 mg"],["나이아신",90.0,"mg NE","2,700 mg"],["판토텐산",30.0,"mg","2,700 mg"],["엽산",1152.0,"μg DFE","2,700 mg"],["비오틴",225.0,"μg","2,700 mg"],["비타민A",420.0,"μg RAE","2,700 mg"],["비타민C",66.0,"mg","2,700 mg"],["비타민D",6.0,"μg","2,700 mg"],["비타민E",6.6,"mg α-TE","2,700 mg"]]},{"id":"200400200024195","g":"칼슘","n":"NAG 칼슘","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1포(25g)를 섭취하십시오.","i":[["N-아세틸글루코사민",500.0,"mg","25g"],["칼슘",400.0,"mg","25g"]]},{"id":"20200016052476","g":"칼슘","n":"KoreanVita Calcium 코리안비타 칼슘","c":"주식회사 상상바이오","s":"1일 1회, 1회 2정을 충분한 물과 함께 섭취하십시오.","i":[["칼슘",500.0,"mg","2,000mg"]]},{"id":"200400150832621","g":"칼슘","n":"동국보감 호관력(力) 프리미엄","c":"주식회사한미양행","s":"1일 1회, 1회 1포를 직접 섭취.","i":[["N-아세틸글루코사민",500.0,"mg","70 mL"],["MSM(디메틸설폰)",2000.0,"mg","70 mL"],["칼슘",210.0,"mg","70 mL"]]},{"id":"200400200201627","g":"칼슘","n":"R-N 로얄 포뮬러-N 밸런스","c":"엠에스바이오텍(주)","s":"1일 1회, 1회 1포를 그대로 혹은 기호에 맞춰 희석하여 섭취하십시오.","i":[["마그네슘",94.5,"mg","15 g"],["비타민D",10.0,"μg","15 g"],["칼슘",210.0,"mg","15 g"]]},{"id":"20172880236476","g":"칼슘","n":"뼈건강 칼마디아 칼슘 마그네슘 비타민D 아연","c":"주식회사 코스팜","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["칼슘",300.0,"mg","1,350 mg"],["마그네슘",150.0,"mg","1,350 mg"],["아연",6.0,"mg","1,350 mg"],["비타민D",10.0,"μg","1,350 mg"]]},{"id":"2026000210912","g":"칼슘","n":"칼마디아밸런스","c":"상아생명과학주식회사 F1","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["칼슘",300.0,"mg","2g"],["마그네슘",150.0,"mg","2g"],["아연",8.5,"mg","2g"],["비타민D",10.0,"μg","2g"]]},{"id":"200400200083500","g":"칼슘","n":"보고케어 칼마디밸런스","c":"주식회사 노바렉스","s":"1일 1회, 1회 3정(1정당 1200mg)을 물과 함께 섭취하십시오.","i":[["칼슘",700.0,"mg","3600mg"],["마그네슘",315.0,"mg","3600mg"],["비타민D",10.0,"μg","3600mg"]]},{"id":"20130020008706","g":"칼슘","n":"칼슘 로얄 골드(Calcium Royal Gold)","c":"(주)오투바이오","s":"1일 3회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["칼슘",250.0,"mg","1,200mg"],["마그네슘",125.0,"mg","1,200mg"],["비타민D",10.0,"μg","1,200mg"]]},{"id":"20090016001192","g":"칼슘","n":"흑진기 점프업","c":"농업회사법인(주)힐링팜","s":"1일 1회, 1회 1포를 씹어서 섭취하십시오.","i":[["비타민D",10.0,"μg","20g"],["아연",8.5,"mg","20g"],["칼슘",210.0,"mg","20g"]]},{"id":"200700170353334","g":"칼슘","n":"칼슘 플러스","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포(18ml)를 섭취하십시오.","i":[["칼슘",400.0,"mg","18ml"],["아연",4.0,"mg","18ml"],["비타민D",10.0,"μg","18ml"],["비타민K",24.0,"μg","18ml"]]},{"id":"20130020008705","g":"칼슘","n":"관절명가 프리미엄 골드","c":"(주)오투바이오","s":"1일 1회, 1회 1포(70g)를 섭취하십시오.","i":[["MSM(디메틸설폰)",2000.0,"mg","70 g"],["칼슘",220.0,"mg","70 g"],["N-아세틸글루코사민",608.0,"mg","70 g"]]},{"id":"20172880193527","g":"칼슘","n":"연세 관절 케어","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["칼슘",210.0,"mg","70 mL"],["MSM(디메틸설폰)",1.5,"g","70 mL"]]},{"id":"202600181282","g":"칼슘","n":"닥터아람 데일리+ 칼마디 K2","c":"주식회사 비에스바이오","s":"1일 2회, 1회 2정(4000mg)을 충분한 물과 함께 섭취하십시오","i":[["칼슘",700.0,"mg","4000mg"],["마그네슘",315.0,"mg","4000mg"],["비타민K",70.0,"mg","4000mg"],["비타민D",10.0,"mg","4000mg"]]},{"id":"20090016001190","g":"칼슘","n":"하이픽 칼마디케이 스틱 요구르트맛","c":"농업회사법인(주)힐링팜","s":"1일 1회, 1회 1포를 씹어서 섭취하십시오.","i":[["비타민D",10.0,"μg","20g"],["비타민K",70.0,"μg","20g"],["칼슘",210.0,"mg","20g"],["마그네슘",94.5,"mg","20g"]]},{"id":"200400200062238","g":"칼슘","n":"Nature's Bay Calcium DK","c":"(주)서흥","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["칼슘",300.0,"mg","1.4g"],["비타민A",250.0,"μg RAE","1.4g"],["비타민D",10.0,"μg","1.4g"]]},{"id":"200700170353327","g":"칼슘","n":"DAILY WISE 칼슘 마그네슘 비타민D·K","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["마그네슘",105.0,"mg","950mg"],["칼슘",210.0,"mg","950mg"],["비타민K",70.0,"μg","950mg"],["비타민D",10.0,"μg","950mg"]]},{"id":"200400170171376","g":"칼슘","n":"듀오락 골드 얌얌","c":"(주)쎌바이오텍","s":"1일 1회, 1회 2정(2.4g)을 씹어서 섭취하십시오.","i":[["칼슘",210.0,"mg","2.4g"],["아연",8.5,"mg","2.4g"],["비타민D",10.0,"μg","2.4g"]]},{"id":"20040016020357","g":"칼슘","n":"건강엔 칼슘 마그네슘 비타민D 아연","c":"(주)케이지앤에프","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["칼슘",300.0,"mg","1350mg"],["마그네슘",150.0,"mg","1350mg"],["아연",8.5,"mg","1350mg"],["비타민D",10.0,"μg","1350mg"]]},{"id":"200700170353306","g":"칼슘","n":"뼈 칼슘마그네슘비타민D","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["마그네슘",105.0,"mg","950mg"],["칼슘",210.0,"mg","950mg"],["비타민D",10.0,"μg","950mg"]]},{"id":"200400200024163","g":"칼슘","n":"액티바이타 K2칼마디 젤리","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1포(20g)를 씹어서 섭취하십시오.","i":[["비타민D",20.0,"μg","20g"],["비타민K",30.0,"μg","20g"],["칼슘",210.0,"mg","20g"],["마그네슘",100.0,"mg","20g"]]},{"id":"20210006483109","g":"철분","n":"마시는 비헴철 액상철분 플러스","c":"주식회사 한국고려홍삼","s":"1일 1회, 1회 1포(8g)씩 섭취하십시오","i":[["철",12.0,"mg","8g"]]},{"id":"20200016052468","g":"철분","n":"오른태","c":"주식회사 상상바이오","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["비타민C",30.0,"mg","1,100mg"],["철",12.0,"mg","1,100mg"],["비오틴",30.0,"μg","1,100mg"]]},{"id":"20240028080638","g":"철분","n":"lalavita gentle iron","c":"콜마비앤에이치(주)세종3공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["요오드",100.0,"μg","250 mg"],["철",30.0,"mg","250 mg"]]},{"id":"200400200073450","g":"철분","n":"어린이 철분제 비타민C 플러스","c":"(주)한국씨엔에스팜","s":"1일 1회, 1회 2정을 씹거나 녹여서 섭취하십시오.","i":[["철",16.0,"mg","1,600 mg"],["비타민C",50.0,"mg","1,600 mg"]]},{"id":"20190009483948","g":"철분","n":"건기남의 액티브 철분 수용성 헴철","c":"우리바이오(주)","s":"1일 1회, 1회 2캡슐을 물과 함께 섭취하십시오.","i":[["철",15.0,"mg","860 mg"]]},{"id":"201200190071298","g":"철분","n":"프리솔라 액상 철분 40mg","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["철",40.0,"mg","8g"]]},{"id":"20130015151166","g":"철분","n":"리포퍼 액상 철분","c":"주식회사웰파인","s":"1일 1회, 1회 1포(10 g)를 섭취하십시오.","i":[["철",12.0,"mg","10 g"]]},{"id":"20230029284265","g":"철분","n":"철분 헤모케어","c":"(주)웰레스트","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["철",25.0,"mg","500mg"],["비타민C",30.0,"mg","500mg"]]},{"id":"20040015094301","g":"철분","n":"퀸즈 리포퍼 액상 철분제","c":"(주)화인내츄럴","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["철",12.0,"mg","8g"]]},{"id":"20040017015493","g":"철분","n":"닥터하우 철분제 바나나맛","c":"(주)휴온스엔","s":"1일 1회, 1회 1포씩 충분한 물과 함께 섭취하십시오.","i":[["철",12.0,"mg","3,000mg"],["엽산",420.0,"μg DFE","3,000mg"],["비타민B12",30.0,"μg","3,000mg"]]},{"id":"200400200024168","g":"철분","n":"아이마음헴철츄어블크런치","c":"코스맥스바이오(주)","s":"1일 1회, 1회 3정을 씹어서 섭취하십시오. 1일 3회, 1회 1정을 씹어서 섭취하십시오.","i":[["비타민C",50.0,"mg","1920mg"],["엽산",200.0,"μg DFE","1920mg"],["철",7.0,"mg","1920mg"]]},{"id":"20040017015491","g":"철분","n":"헤모케어 철분 앤 비타민C","c":"(주)휴온스엔","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["철",30.0,"mg","600mg"],["비타민C",100.0,"mg","600mg"]]},{"id":"201200190071293","g":"철분","n":"밀리윌리 락토 듀얼 액상 철분","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["철",8.0,"mg","8ml"],["아연",4.0,"mg","8ml"],["비타민B6",0.7,"mg","8ml"]]},{"id":"200400150832597","g":"철분","n":"쑥쑥튼튼 키즈 철분&비타민C 츄어블","c":"주식회사한미양행","s":"1일 2회, 1회 1정을 씹어서 섭취.","i":[["비타민C",100.0,"mg","2,000 mg"],["철",12.0,"mg","2,000 mg"]]},{"id":"20172880193513","g":"철분","n":"대원헬스 철분35","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["비타민C",30.0,"mg","500mg"],["철",35.0,"mg","500mg"]]},{"id":"20040020046718","g":"철분","n":"여에스더 비헴철 리포퍼 철분 Daily(Lyuh Esther Lipof…","c":"한국바이오팜(주)에이치피","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["철",12.0,"mg","500mg"],["비타민C",100.0,"mg","500mg"]]},{"id":"200400200024152","g":"철분","n":"닥터에디션 키즈 철분 츄어블","c":"코스맥스바이오(주)","s":"1일 1회, 1회 2정을 씹거나 녹여서 섭취하십시오. 1일 2회, 1회 1정을 씹거나 녹여서 섭취하십시오.","i":[["철",6.0,"mg","2000mg"]]},{"id":"2025002875925","g":"철분","n":"디어허 철분엽산","c":"주식회사 대현에벤에셀 당진지점","s":"1일 1회, 1회 1정을 충분한 물과 함께 섭취하십시오.","i":[["철",12.0,"mg","550mg"],["비타민B12",2.4,"μg","550mg"],["비타민D",5.0,"μg","550mg"],["엽산",400.0,"μg DFE","550mg"]]},{"id":"200400200073435","g":"철분","n":"YDY 액티브헴철","c":"(주)한국씨엔에스팜","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오.","i":[["비타민B12",50.0,"μg","1,000 mg"],["구리",0.8,"mg","1,000 mg"],["엽산",680.0,"μg DFE","1,000 mg"],["철",12.0,"mg","1,000 mg"]]},{"id":"200400200142201","g":"철분","n":"광동 리포좀 철분제","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 1정을 물과 함께 섭취하십시오.","i":[["철",20.0,"mg","600mg"],["비타민C",100.0,"mg","600mg"],["비타민B12",500.0,"μg","600mg"],["엽산",800.0,"μg DFE","600mg"]]},{"id":"20172880193540","g":"코엔자임Q10","n":"당화정(糖和精)","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["살라시놀(salacinol)",1.7,"mg","1,600mg"],["코엔자임Q10",90.0,"mg","1,600mg"],["플라보놀 배당체",28.0,"mg","1,600mg"]]},{"id":"200400200083519","g":"코엔자임Q10","n":"에버콜라겐 코큐","c":"주식회사 노바렉스","s":"1일 1회, 1회 2정(1정당 750mg)을 섭취하십시오.","i":[["Gly-Pro-Hyp",30.0,"mg","1500mg"],["코엔자임Q10",90.0,"mg","1500mg"]]},{"id":"200400200024190","g":"코엔자임Q10","n":"헬시부트 맨즈부스터 밸런스","c":"코스맥스바이오(주)","s":"1일 1회, 1회 1포(2정, 1캡슐)를 충분한 물과 함께 섭취하십시오.","i":[["총 지방족 알코올",5.0,"mg","1300mg"],["비타민B1",1.2,"mg","1300mg"],["비타민B2",1.4,"mg","1300mg"],["비타민B6",1.5,"mg","1300mg"],["비오틴",300.0,"μg","1300mg"],["코엔자임Q10",100.0,"mg","1300mg"],["옥타코사놀",10.0,"mg","1300mg"],["로르산",70.0,"mg","1300mg"],["아연",8.5,"mg","1300mg"]]},{"id":"201200190071307","g":"코엔자임Q10","n":"코큐도스 코엔자임Q10 코큐텐 100mg","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오","i":[["코엔자임Q10",100.0,"mg","300mg"]]},{"id":"200400200142220","g":"코엔자임Q10","n":"Bio Coenzyme Q10","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["코엔자임Q10",100.0,"mg","750mg"],["비타민C",80.0,"mg","750mg"],["비타민E",30.0,"mg α-TE","750mg"],["비타민A",700.0,"μg RAE","750mg"],["셀레늄",32.0,"μg","750mg"]]},{"id":"200400170061964","g":"코엔자임Q10","n":"코큐텐 츄어블","c":"(주)알피바이오","s":"1일 1회, 1회 3캡슐을 씹어서 섭취하십시오.","i":[["코엔자임Q10",100.0,"mg","1,350 mg"],["3 셀렌",55.0,"μg","1,350 mg"],["비타민E",15.0,"mg α-TE","1,350 mg"]]},{"id":"20172880193535","g":"코엔자임Q10","n":"프롬바이오 코엔자임Q10","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["코엔자임Q10",100.0,"mg","500 mg"],["나이아신",15.0,"mg NE","500 mg"],["판토텐산",5.0,"mg","500 mg"],["비타민B1",1.2,"mg","500 mg"],["비타민B2",1.4,"mg","500 mg"],["비타민B6",1.5,"mg","500 mg"],["아연",2.55,"mg","500 mg"],["셀레늄",16.5,"μg","500 mg"]]},{"id":"200600200033317","g":"코엔자임Q10","n":"건기남의 코엔자임Q10 미니","c":"콜마비앤에이치(주)음성공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["코엔자임Q10",100.0,"mg","250 mg"]]},{"id":"200600200081513","g":"코엔자임Q10","n":"웰라이프 코큐텐 맥스","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["코엔자임Q10",100.0,"mg","500mg"],["셀레늄",55.0,"μg","500mg"],["비타민E",11.0,"mg α-TE","500mg"],["아연",8.5,"mg","500mg"],["비타민B12",25.0,"μg","500mg"],["엽산",400.0,"μg DFE","500mg"]]},{"id":"200600200081506","g":"코엔자임Q10","n":"일동 코큐텐 프라임","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오.","i":[["코엔자임Q10",100.0,"mg","700mg"],["셀레늄",16.5,"μg","700mg"],["비타민E",10.0,"mg α-TE","700mg"],["아연",2.55,"mg","700mg"],["비타민A",700.0,"μg RAE","700mg"]]},{"id":"201200190071299","g":"코엔자임Q10","n":"코엔자임Q10 플러스 리포좀비타민C","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1캡슐을 물과 함께 섭취하십시오","i":[["비타민C",100.0,"mg","700mg"],["코엔자임Q10",100.0,"mg","700mg"],["비타민E",5.5,"mg α-TE","700mg"],["비타민A",350.0,"μg RAE","700mg"]]},{"id":"200400200024184","g":"코엔자임Q10","n":"프리맥 맥스업","c":"코스맥스바이오(주)","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취하십시오. 1일 2회, 1회 1캡슐을 충분한 물과 함께 섭취하십시오.","i":[["코엔자임Q10",100.0,"mg","1,200mg"],["총 모나콜린 K",8.0,"mg","1,200mg"],["비타민B6",0.45,"mg","1,200mg"],["비타민B12",60.0,"μg","1,200mg"],["엽산",120.0,"μg DFE","1,200mg"],["마그네슘",94.5,"mg","1,200mg"]]},{"id":"200400150832615","g":"코엔자임Q10","n":"코엔자임Q10 비타민 플러스","c":"주식회사한미양행","s":"1일 1회, 1회 1캡슐을 충분한 물과 함께 섭취.","i":[["코엔자임Q10",100.0,"mg","500 mg"],["비타민B1",1.2,"mg","500 mg"],["비타민B2",1.4,"mg","500 mg"],["나이아신",15.0,"mg NE","500 mg"],["판토텐산",5.0,"mg","500 mg"],["비타민B6",1.5,"mg","500 mg"],["아연",2.55,"mg","500 mg"],["셀레늄",16.5,"μg","500 mg"]]},{"id":"20190009483946","g":"코엔자임Q10","n":"혈당·혈압·혈행·콜레스테롤 블러드 올인원 케어","c":"우리바이오(주)","s":"1일 1회, 1회 2캡슐을 충분한 물과 함께 섭취 하십시오","i":[["코엔자임Q10",100.0,"mg","1,200mg"],["코로솔산",1.3,"mg","1,200mg"],["플라보놀 배당체",36.0,"mg","1,200mg"],["총 모나콜린 K",8.0,"mg","1,200mg"]]},{"id":"20220011370478","g":"코엔자임Q10","n":"혈압·콜레스테롤엔코엔자임Q10/홍국","c":"동서바이오팜(주) 안성공장","s":"1일 1회, 1회 2정을 물과 함께 섭취하십시오.","i":[["카테킨",300.0,"mg","1,800mg"],["총 모나콜린 K",8.0,"mg","1,800 mg"],["폴라보놀배당체",36.0,"mg","18,00mg"],["코엔자임Q10",100.0,"mg","1,800mg"],["코로솔산",1.3,"mg","1,800mg"]]},{"id":"20172880236483","g":"가르시니아","n":"빠질라카노 알파블렌드","c":"주식회사 코스팜","s":"1일 2회, 1회 1포를 물(150~180 mL)에 넣고 잘 저은 후 섭취하십시오.","i":[["가르시니아 HCA",750.0,"mg","6.6 g"],["나이아신",15.0,"mg NE","6.6 g"],["판토텐산",5.2,"mg","6.6 g"],["비타민B1",3.3,"mg","6.6 g"]]},{"id":"2021001874210","g":"가르시니아","n":"이아소","c":"(주)엔푸드","s":"1일 1회, 1회 1포(20g)를 잘 씹어서 섭취하십시오.","i":[["프락토올리고당",3.0,"g","20 g"],["가르시니아 HCA",750.0,"mg","20 g"]]},{"id":"200700170353357","g":"가르시니아","n":"다이어트 쏙 컷팅젤리 복숭아맛","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 잘 씹어서 섭취하십시오.","i":[["비타민B1",1.2,"mg","20g"],["비타민B2",1.4,"mg","20g"],["나이아신",15.0,"mg NE","20g"],["비타민B6",1.5,"mg","20g"],["식이섬유",4200.0,"mg","20g"],["가르시니아 HCA",750.0,"mg","20g"]]},{"id":"200700170353353","g":"가르시니아","n":"다이어트 쏙 컷팅젤리 포도맛","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 잘 씹어서 섭취하십시오.","i":[["비타민B1",1.2,"mg","20g"],["비타민B2",1.4,"mg","20g"],["나이아신",15.0,"mg NE","20g"],["비타민B6",1.5,"mg","20g"],["식이섬유",4200.0,"mg","20g"],["가르시니아 HCA",750.0,"mg","20g"]]},{"id":"202600244671","g":"가르시니아","n":"빼다방 블랙 다이어트 가르시니아","c":"동원바이오 주식회사","s":"1일 2회, 1회 1포를 물에 타서 섭취하십시오.","i":[["가르시니아 HCA",750.0,"mg","3g"]]},{"id":"200700170353368","g":"가르시니아","n":"다이어트 쏙 컷팅젤리 망고맛","c":"코스맥스엔비티(주)","s":"1일 1회, 1회 1포를 잘 씹어서 섭취하십시오.","i":[["비타민B1",1.2,"mg","20g"],["비타민B2",1.4,"mg","20g"],["나이아신",15.0,"mg NE","20g"],["비타민B6",1.5,"mg","20g"],["식이섬유",4200.0,"mg","20g"],["가르시니아 HCA",750.0,"mg","20g"]]},{"id":"20110017019204","g":"가르시니아","n":"마일드 다이어트 스위트 아메리카노맛","c":"주식회사 아람","s":"1일 2회, 1회 1포를 따듯한 물 100ml(종이컵의 2/3정도)에 잘 섞어서 섭취하십시오","i":[["가르시니아 HCA",750.0,"mg","6g"]]},{"id":"2026000316821","g":"가르시니아","n":"젤리야 다이어트","c":"신비바이오","s":"1일 1회, 1회 1포를 충분히 씹어서 섭취하십시오.","i":[["식이섬유",4.2,"g","20g"],["가르시니아 HCA",750.0,"mg","20g"]]},{"id":"20180003915228","g":"가르시니아","n":"슬림 다이어트컷 아메리카노맛","c":"(주)팜투팜2공장","s":"1일 2회, 1회 2포를 물에 타서 섭취하십시오.","i":[["가르시니아 HCA",840.0,"mg","14g"],["식이섬유",5.1,"g","14g"]]},{"id":"200600200081514","g":"가르시니아","n":"옥스이글 골드 민서르 OXEAGLE GOLD MINCEUR","c":"주식회사 노바렉스2공장","s":"1일 1회, 1회 1병(1병 : 액상 25ml(27700mg) X 1AMP, 정제 500mg X 1T)을 섭취하십시오.","i":[["가르시니아 HCA",750.0,"mg","28200mg"],["비타민B6",2.25,"mg","28200mg"],["코로솔산",1.3,"mg","28200mg"],["셀레늄",55.0,"μg","28200mg"],["나이아신",15.0,"mg NE","28200mg"],["크롬",30.0,"μg","28200mg"],["아연",8.5,"mg","28200mg"],["판토텐산",5.0,"mg","28200mg"],["비타민D",10.0,"μg","28200mg"],["비타민B1",1.8,"mg","28200mg"]]},{"id":"20220011370503","g":"가르시니아","n":"다이어트 한 잔 슬림 S 프레소 디카페인 커피맛","c":"동서바이오팜(주) 안성공장","s":"1일 2회, 1회 1포를 물에 타서 섭취하십시오.","i":[["가르시니아 HCA",750.0,"mg","3,000 mg"],["비타민B1",1.2,"mg","3,000 mg"],["나이아신",15.0,"mg NE","3,000 mg"],["판토텐산",5.0,"mg","3,000 mg"]]},{"id":"20220011370502","g":"가르시니아","n":"다이어트 한 잔 슬림S프레소 더블","c":"동서바이오팜(주) 안성공장","s":"1일 2회, 1회 1포를 물에 타서 섭취하십시오.","i":[["가르시니아 HCA",750.0,"mg","5,000 mg"],["나이아신",15.0,"mg NE","5,000 mg"],["판토텐산",5.0,"mg","5,000 mg"],["비타민B6",1.5,"mg","5,000 mg"],["비타민B1",1.2,"mg","5,000 mg"],["비타민B2",1.4,"mg","5,000 mg"]]},{"id":"202500282507","g":"가르시니아","n":"변했어 다이어트","c":"케이바이오젠(주)","s":"1일 2회, 1회1포를 충분한 물과 함께 섭취하십시오.","i":[["식이섬유",5.0,"g","10g"],["가르시니아 HCA",960.0,"mg","10g"]]},{"id":"200400200142213","g":"가르시니아","n":"듀얼케어 다이어트 플랜&유산균","c":"광동헬스바이오(주) 2공장","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["가르시니아 HCA",750.0,"mg","3g"],["프로바이오틱스",100000000.0,"CFU","3g"]]},{"id":"20240028080631","g":"가르시니아","n":"보령 마시는 가르시니아 다이어트 모로오렌지맛","c":"콜마비앤에이치(주)세종3공장","s":"1일 1회, 1회 1포를 물에 희석하여 섭취하십시오.","i":[["가르시니아 HCA",750.0,"mg","6 g"],["비타민B1",1.5,"mg","6 g"],["비타민B6",1.2,"mg","6 g"],["나이아신",4.5,"mg NE","6 g"],["판토텐산",5.0,"mg","6 g"]]},{"id":"200400170212025","g":"콜라겐","n":"닥터 쎈 모발피부 콜라겐영양제","c":"(주)비오팜","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["Gly-Pro-Val-Gly-Pro-Ser",2.8,"mg","3,000 mg"]]},{"id":"200400170212024","g":"콜라겐","n":"모발 콜라겐 영양제 플러스","c":"(주)비오팜","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["Gly-Pro-Val-Gly-Pro-Ser",2.8,"mg","3,000 mg"]]},{"id":"200400170212026","g":"콜라겐","n":"저분자 모발 콜라겐 파워 365","c":"(주)비오팜","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["Gly-Pro-Val-Gly-Pro-Ser",2.8,"mg","3,000 mg"]]},{"id":"20172880193542","g":"콜라겐","n":"저분자 모발콜라겐 엘라스틴 비오틴 3X","c":"대원헬스케어 주식회사 2공장","s":"1일 1회, 1회 1포를 흔들어 섭취하십시오.","i":[["Gly-Pro-Val-Gly-Pro-Ser",2.8,"mg","20 mL"],["Glycine, L-valylglycyl-L-prolyl-(VGPG)",1.76,"mg","20 mL"],["비오틴",60.0,"μg","20 mL"]]},{"id":"20040016037339","g":"콜라겐","n":"콜라겐 비오틴 듀오","c":"아미코젠(주)문산제2공장","s":"1일 1회, 1회 1포를 직접 섭취하십시오","i":[["Gly-Pro-Hyp(GPH)",32.9,"mg","3,500 mg"],["비타민C",200.0,"mg","3,500 mg"],["비타민E",11.0,"mg α-TE","3,500 mg"],["비오틴",1500.0,"μg","3,500 mg"],["판토텐산",10.0,"mg","3,500 mg"],["아연",8.5,"mg","3,500 mg"]]},{"id":"2024002023392","g":"콜라겐","n":"모발 콜라겐 프리미엄 GOLD","c":"(주)비오팜2공장","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["Gly-Pro-Val-Gly-Pro-Ser",2.8,"mg","3,000 mg"]]},{"id":"20180003915230","g":"콜라겐","n":"저분자 모발콜라겐 비오틴 어린콜라겐 플러스","c":"(주)팜투팜2공장","s":"1일1회, 1회 3정을 섭취하십시오.","i":[["비타민C",30.0,"mg","2,400mg"],["비오틴",1000.0,"μg","2,400mg"],["셀레늄",350.0,"μg","2,400mg"]]},{"id":"20190016024173","g":"콜라겐","n":"글로우 히알콜라겐 4X","c":"주식회사 뉴트리플래닛","s":"1일 1회, 1회 1포를 섭취하십시오.","i":[["비오틴",300.0,"μg","20 g"],["셀레늄",55.0,"μg","20 g"],["Gly-Pro-Val-Gly-Pro-Ser",2.8,"mg","20 g"],["히알루론산",240.0,"mg","20 g"]]},{"id":"201200190071306","g":"콜라겐","n":"저분자 어린 콜라겐 비오틴 비타민C","c":"(주)한풍네이처팜","s":"1일 1회, 1회 1포를 물과 함께 섭취하십시오.","i":[["Gly-Pro-Val-Gly-Pro-Ser",2.8,"mg","4000mg"],["비타민C",30.0,"mg","4000mg"],["비오틴",90.0,"μg","4000mg"]]},{"id":"2021001868142","g":"콜라겐","n":"모발콜라겐 스킨&헤어ㆍ비오틴","c":"엔에이치바이오","s":"1일 1회, 1회 1포(20g)를 섭취하십시오.","i":[["Gly-Pro-Val-Gly-Pro-Ser",2.8,"mg","20g"],["아연",8.5,"mg","20g"],["셀레늄",55.0,"μg","20g"],["비오틴",1.2,"mg","20g"]]}];
