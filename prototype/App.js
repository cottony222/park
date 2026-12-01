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
import PRODUCTS from './src/products';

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
