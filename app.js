/* AI 비서실 대시보드
 * - 구글 로그인 게이트 (토큰은 sessionStorage 에만 저장)
 * - 비서실 지시(1회 질문, 25초 폴링, 즉시 ack) / 에이전트 채팅방(28초 피드 동기화)
 * - 3자 구분: 나(오른쪽 노랑) · 피클 AI(왼쪽 민트) · 메타 뮤즈(왼쪽 라벤더)
 */
(() => {
  'use strict';

  const CFG = window.AI_OFFICE_CONFIG || {};
  const RELAY_URL = String(CFG.RELAY_URL || '').trim().replace(/\/+$/, '');
  const CLIENT_ID = String(CFG.GOOGLE_CLIENT_ID || '').trim();
  const UNFILLED = /YOUR[-_]|example\.com/i;
  /* ?demo=1 로 열면 서버·로그인 없이 디자인과 흐름만 미리 볼 수 있습니다. */
  const DEMO = new URLSearchParams(window.location.search).has('demo');
  /* ?tab=room 으로 열면 에이전트 채팅방부터 보입니다. */
  const INITIAL_TAB = new URLSearchParams(window.location.search).get('tab') === 'room' ? 'room' : 'instr';

  const POLL = { instr: 25000, room: 28000 };

  const KEYS = {
    token: 'ai_office.token',
    email: 'ai_office.email',
    mode: 'ai_office.mode',
    turns: 'ai_office.turns',
    cleared: 'ai_office.cleared',
  };

  const state = {
    token: sessionStorage.getItem(KEYS.token) || '',
    email: sessionStorage.getItem(KEYS.email) || '',
    tab: INITIAL_TAB,
    mode: sessionStorage.getItem(KEYS.mode) === 'meeting' ? 'meeting' : 'single',
    turns: Number(sessionStorage.getItem(KEYS.turns) || 4),
    clearedBefore: Number(sessionStorage.getItem(KEYS.cleared) || 0),
    acked: new Set(),
    awaitingId: null,
    timers: { instr: null, room: null },
    busy: false,
  };

  const $ = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  };

  /* ── 설정 확인 ─────────────────────────────────────── */

  function missingConfig() {
    const missing = [];
    if (!CLIENT_ID || UNFILLED.test(CLIENT_ID)) missing.push('GOOGLE_CLIENT_ID (config.js)');
    if (!RELAY_URL || UNFILLED.test(RELAY_URL)) missing.push('RELAY_URL (config.js)');
    return missing;
  }

  function showSetup() {
    const missing = missingConfig();
    const list = $('setup-list');
    list.textContent = '';
    missing.forEach((item) => list.appendChild(el('li', null, item)));
    $('setup-card').hidden = missing.length === 0;
    $('signin').hidden = missing.length > 0;
    $('app').hidden = true;
    $('signout-btn').hidden = true;
  }

  /* ── 서버 호출 ─────────────────────────────────────── */

  async function api(path, options = {}) {
    if (DEMO) return demoResponse(path);
    const method = options.method || 'GET';
    const headers = {};
    if (state.token && !options.noAuth) headers.Authorization = `Bearer ${state.token}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await fetch(RELAY_URL + path, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        cache: 'no-store',
      });
    } catch (error) {
      setConn('bad');
      throw new Error('서버에 연결하지 못했어요. Render가 잠들었다면 30초쯤 뒤 다시 시도해 주세요.');
    }
    if (response.status === 401 && !options.noAuth) {
      signOut('세션이 만료됐어요. 다시 로그인해 주세요.');
      throw new Error('unauthorized');
    }
    let data = null;
    try { data = await response.json(); } catch (error) { data = null; }
    if (!response.ok) {
      const detail = data && (data.detail || data.error);
      throw new Error(typeof detail === 'string' ? detail : `요청 실패 (${response.status})`);
    }
    setConn('ok');
    return data || {};
  }

  function setConn(kind) {
    const dot = $('conn-dot');
    if (dot) dot.dataset.state = kind;
  }

  /* ── 미리보기(demo) 모드 ───────────────────────────── */

  function demoItems() {
    const now = Date.now();
    const at = (minutes) => new Date(now - minutes * 60000).toISOString();
    const make = (id, message, source, status, reply, created, replied, extra) => Object.assign({
      id, message, source, status, reply, created_at: created, replied_at: replied,
      acked: false, acked_at: null, meeting_id: null, topic: message,
      turn_index: 1, max_turns: 1, turns_left: 0,
    }, extra || {});

    const items = [
      make('demo-single-1', '유진 님 출산휴가 서류 뭐 챙겨야 해?', 'web', 'done',
        '회사에 낼 건 세 가지예요.\n1) 출산전후휴가 신청서\n2) 출생증명서(병원 발급)\n3) 가족관계증명서(출생신고 후)\n휴가는 90일이고, 출산일 전후로 나눠 쓸 수 있어요. 신청은 출산일 전에 미리 넣어 두면 급여 지연이 없어요.',
        at(64), at(63)),
      make('demo-single-2', '이번 주 덴티움 업무 우선순위 정리해줘', 'pickle', 'pending', null, at(6), null),
    ];

    const four = [
      ['m-four', 1, 'agent-room', 'done', '4턴으로 정리해 봤어요. 3천만 원 창업이면 장비·임대·인건비를 나눠 첫 6개월 버티는 게 관건이에요. 후보는 ①치과 기공물 소량 제작 ②덴탈 관련 온라인 교육 ③장비 유지보수 대행입니다.', 40],
      ['m-four', 2, 'pickle', 'done', '현실 검증부터 하면 ①은 인허가와 장비 감가가 커서 3천만 원으로는 빠듯해요. ②는 기범 님이 이미 아는 내용이라 제작비가 거의 안 들고, ③은 단골 치과 5곳만 확보되면 현금흐름이 바로 돕니다. 저는 ②→③ 순서를 추천해요.', 35],
      ['m-four', 3, 'agent-room', 'done', '그 순서에 동의해요. ②는 8주 안에 첫 매출을 만들 수 있는 구성으로 다듬었고, ③은 월 30만 원대 유지보수 계약으로 잡았어요. 마지막으로 시작 비용과 첫 달 목표만 정리할게요.', 30],
      ['m-four', 4, 'pickle', 'done', '정리하면 ②로 시작해 8주 안에 첫 결제 1건, ③은 2개월 차에 붙이는 계획이에요. 초기 비용은 350만 원 안쪽으로 잡히고 나머지는 예비비로 남겨 두세요. 다음 결정은 “8주 목표를 매출 1건으로 잡을지, 계약 1건으로 잡을지”예요.', 25],
    ].map(([meeting, turn, source, status, reply, minutes]) => make(
      `${meeting}-${turn}`,
      turn === 1 ? `[자동 회의 1/4] 주제: 3천만 원으로 시작할 수 있는 창업 아이디어` : `[자동 회의 ${turn}/4] 주제: 3천만 원으로 시작할 수 있는 창업 아이디어`,
      source, status, reply, at(minutes), status === 'done' ? at(minutes - 1) : null,
      { meeting_id: meeting, topic: '3천만 원으로 시작할 수 있는 창업 아이디어', turn_index: turn, max_turns: 4, turns_left: 4 - turn }));

    const six = [
      [1, 'agent-room', 'done', '6턴 회의를 시작할게요. 예식장·드레스·혼수·신혼여행 네 덩어리로 나눠 보고, 먼저 고정비부터 잠갔으면 합니다.', 12],
      [2, 'pickle', 'done', '고정비는 예식장이 제일 커요. 예식장은 계약금 10% 걸고 취소 규정을 꼭 확인하세요. 드레스는 대여로 가면 100만 원대에서 끝납니다.', 9],
      [3, 'agent-room', 'pending', null, 5],
    ].map(([turn, source, status, reply, minutes]) => make(
      `m-six-${turn}`,
      `[자동 회의 ${turn}/6] 주제: 2027년 3월 결혼 비용 우선순위`,
      source, status, reply, at(minutes), status === 'done' ? at(minutes - 1) : null,
      { meeting_id: 'm-six', topic: '2027년 3월 결혼 비용 우선순위', turn_index: turn, max_turns: 6, turns_left: 6 - turn }));

    return items.concat(six, four);
  }

  function demoResponse(path) {
    if (path.indexOf('/api/agent-chat/feed') === 0) {
      const items = demoItems();
      return { ok: true, count: items.length, pending: items.filter((item) => item.status === 'pending').length, items };
    }
    if (path.indexOf('/api/muse-chat/ack') === 0) return { ok: true, acked: 1 };
    return { ok: true };
  }

  /* ── 로그인 ───────────────────────────────────────── */

  function showSigninError(message) {
    const box = $('signin-error');
    box.textContent = message || '';
    box.hidden = !message;
  }

  function loadGoogle() {
    return new Promise((resolve, reject) => {
      if (window.google && window.google.accounts) return resolve();
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('구글 로그인 스크립트를 불러오지 못했어요. 네트워크를 확인해 주세요.'));
      document.head.appendChild(script);
    });
  }

  async function initSignIn() {
    showSetup();
    if (missingConfig().length) return;
    try {
      await loadGoogle();
    } catch (error) {
      showSigninError(error.message);
      return;
    }
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: onCredential,
      auto_select: false,
      ux_mode: 'popup',
    });
    window.google.accounts.id.renderButton($('google-button'), {
      type: 'standard', theme: 'filled_black', size: 'large',
      text: 'signin_with', shape: 'pill', locale: 'ko',
    });
  }

  async function onCredential(response) {
    showSigninError('');
    try {
      const data = await api('/api/auth/google', { method: 'POST', body: { id_token: response.credential }, noAuth: true });
      state.token = data.token;
      state.email = data.email;
      sessionStorage.setItem(KEYS.token, data.token);
      sessionStorage.setItem(KEYS.email, data.email);
      enterApp();
    } catch (error) {
      showSigninError(error.message);
    }
  }

  function signOut(message) {
    stopTimers();
    state.token = '';
    state.email = '';
    state.awaitingId = null;
    sessionStorage.removeItem(KEYS.token);
    sessionStorage.removeItem(KEYS.email);
    $('app').hidden = true;
    $('signout-btn').hidden = true;
    if (missingConfig().length) { showSetup(); return; }
    $('signin').hidden = false;
    showSigninError(message || '');
    initSignIn();
  }

  function enterApp() {
    $('setup-card').hidden = true;
    $('signin').hidden = true;
    $('app').hidden = false;
    $('signout-btn').hidden = DEMO;
    switchTab(state.tab, { silent: true });
  }

  /* ── 탭 / 폴링 ─────────────────────────────────────── */

  function visible() {
    return document.visibilityState === 'visible';
  }

  function stopTimers() {
    clearInterval(state.timers.instr);
    clearInterval(state.timers.room);
    state.timers.instr = null;
    state.timers.room = null;
  }

  function switchTab(tab, options = {}) {
    state.tab = tab;
    document.querySelectorAll('.tab').forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $('panel-instr').classList.toggle('is-active', tab === 'instr');
    $('panel-room').classList.toggle('is-active', tab === 'room');
    if (!state.token && !DEMO) return;
    stopTimers();
    if (tab === 'instr') {
      state.timers.instr = setInterval(() => { if (visible()) syncInstr(); }, POLL.instr);
      syncInstr();
    } else {
      state.timers.room = setInterval(() => { if (visible()) syncRoom(); }, POLL.room);
      syncRoom();
    }
    if (!options.silent) saveView();
  }

  function saveView() {
    /* 탭은 기억하지 않아도 되지만, 모드·턴·정리는 새로고침 후에도 유지합니다. */
    sessionStorage.setItem(KEYS.mode, state.mode);
    sessionStorage.setItem(KEYS.turns, String(state.turns));
    if (state.clearedBefore) sessionStorage.setItem(KEYS.cleared, String(state.clearedBefore));
    else sessionStorage.removeItem(KEYS.cleared);
  }

  /* ── 공통 렌더 도구 ─────────────────────────────────── */

  const AI = {
    pickle: { name: '피클 AI', icon: '🥒', cls: 'pickle' },
    muse: { name: '메타 뮤즈', icon: '🎭', cls: 'muse' },
    web: { name: '메타 뮤즈', icon: '🎭', cls: 'muse' },
    'agent-room': { name: '메타 뮤즈', icon: '🎭', cls: 'muse' },
  };

  const who = (source) => AI[source] || AI.muse;
  const timeText = (iso) => {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  };
  const stripPrefix = (text) => String(text || '').replace(/^\[자동 회의\s*\d+\s*\/\s*\d+\]\s*주제:\s*/, '');

  function userBubble(text, iso) {
    const row = el('div', 'msg right');
    const wrap = el('div', 'bubble-wrap');
    const bubble = el('div', 'bubble');
    bubble.textContent = stripPrefix(text);
    wrap.appendChild(bubble);
    const stamp = el('span', 'time', timeText(iso));
    if (stamp.textContent) wrap.appendChild(stamp);
    row.appendChild(wrap);
    return row;
  }

  function waitingLine(label) {
    const line = el('span', 'waiting');
    line.appendChild(el('span', null, label || '다음 답변을 기다려요'));
    line.appendChild(el('i'));
    line.appendChild(el('i'));
    line.appendChild(el('i'));
    return line;
  }

  function aiBubble(source, text, iso, meta = {}) {
    const info = who(source);
    const row = el('div', `msg ${info.cls}`);
    row.appendChild(el('div', 'avatar', info.icon));
    const wrap = el('div', 'bubble-wrap');
    const head = el('div', 'who');
    head.appendChild(el('span', 'name', info.name));
    if (meta.meeting) {
      head.appendChild(el('span', 'badge meeting', `회의 ${meta.n}/${meta.max}`));
    }
    wrap.appendChild(head);
    const bubble = el('div', 'bubble');
    bubble.textContent = String(text || '');
    wrap.appendChild(bubble);
    const stamp = el('span', 'time', timeText(iso));
    if (stamp.textContent) wrap.appendChild(stamp);
    row.appendChild(wrap);
    return row;
  }

  function waitingBubble(source, meta = {}) {
    const info = who(source);
    const row = el('div', `msg ${info.cls}`);
    row.appendChild(el('div', 'avatar', info.icon));
    const wrap = el('div', 'bubble-wrap');
    const head = el('div', 'who');
    head.appendChild(el('span', 'name', info.name));
    if (meta.meeting) head.appendChild(el('span', 'badge meeting', `회의 ${meta.n}/${meta.max}`));
    wrap.appendChild(head);
    const bubble = el('div', 'bubble pending');
    bubble.appendChild(waitingLine('다음 답변을 기다려요'));
    wrap.appendChild(bubble);
    row.appendChild(wrap);
    return row;
  }

  function collapsedBadge(text) {
    return el('div', 'collapsed', text);
  }

  function renderInto(container, nodes, emptyText) {
    container.textContent = '';
    if (!nodes.length) {
      container.appendChild(el('p', 'empty', emptyText));
      return;
    }
    const fragment = document.createDocumentFragment();
    nodes.forEach((node) => fragment.appendChild(node));
    container.appendChild(fragment);
  }

  /* ── 비서실 지시 ───────────────────────────────────── */

  function setInstrStatus(text) {
    $('instr-status').textContent = text;
  }

  async function syncInstr() {
    try {
      const data = await api('/api/agent-chat/feed?limit=100');
      const rows = (data.items || []).filter((item) => !item.meeting_id);
      renderInstr(rows);
      await ackAnswered(rows);
      if (state.awaitingId) {
        const hit = rows.find((item) => item.id === state.awaitingId && item.status === 'done');
        if (hit) {
          state.awaitingId = null;
          setInstrStatus('답변이 도착했어요 ✅');
        }
      }
    } catch (error) {
      if (error.message !== 'unauthorized') setInstrStatus(`동기화 실패 · ${error.message}`);
    }
  }

  async function ackAnswered(rows) {
    const targets = rows
      .filter((item) => item.status === 'done' && !item.acked && !state.acked.has(item.id))
      .map((item) => item.id);
    if (!targets.length) return;
    try {
      await api('/api/muse-chat/ack', { method: 'POST', body: { ids: targets } });
      targets.forEach((id) => state.acked.add(id));
    } catch (error) {
      /* ack 실패는 화면 표시를 막지 않습니다 */
    }
  }

  function renderInstr(rows) {
    const ordered = [...rows].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const nodes = [];
    ordered.slice(-20).forEach((item) => {
      nodes.push(userBubble(item.message, item.created_at));
      if (item.status === 'done' && item.reply) {
        nodes.push(aiBubble(item.source, item.reply, item.replied_at));
      } else {
        nodes.push(waitingBubble(item.source));
      }
    });
    renderInto($('instr-thread'), nodes, '아직 보낸 지시가 없어요. 위에서 첫 질문을 보내 보세요.');
  }

  async function sendInstr() {
    const input = $('instr-input');
    const text = input.value.trim();
    if (!text || state.busy) return;
    if (DEMO) { toast('미리보기 모드예요 · 실제로 보내지 않아요'); return; }
    const source = $('target-select').value;
    state.busy = true;
    $('instr-send').disabled = true;
    setInstrStatus('보내는 중…');
    try {
      const data = await api('/api/muse-chat/send', {
        method: 'POST',
        body: { message: text, meeting_turns: 1, source },
      });
      state.awaitingId = data.item.id;
      input.value = '';
      setInstrStatus(`${who(source).name}에게 전달했어요 · 25초마다 답변을 확인해요`);
      await syncInstr();
    } catch (error) {
      if (error.message !== 'unauthorized') {
        setInstrStatus(`보내지 못했어요 · ${error.message}`);
        toast(error.message);
      }
    } finally {
      state.busy = false;
      $('instr-send').disabled = false;
    }
  }

  /* ── 에이전트 채팅방 ───────────────────────────────── */

  function setRoomStatus(text) {
    $('room-status').textContent = text;
  }

  function updateModeUI() {
    document.querySelectorAll('.mode').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.mode === state.mode);
    });
    $('turn-pills').hidden = state.mode !== 'meeting';
    document.querySelectorAll('.pill').forEach((pill) => {
      pill.classList.toggle('is-active', Number(pill.dataset.turns) === state.turns);
    });
    const input = $('room-input');
    if (state.mode === 'meeting') {
      input.placeholder = `${state.turns}턴 회의로 다룰 주제를 적어 주세요`;
      setRoomStatus(`${state.turns}턴 동안 피클 AI와 메타 뮤즈가 번갈아 답해요`);
    } else {
      input.placeholder = '질문을 입력하세요';
      setRoomStatus('1회 질문은 답변 하나만 받아요');
    }
    saveView();
  }

  async function syncRoom() {
    try {
      const data = await api('/api/agent-chat/feed?limit=100');
      renderRoom(data.items || []);
      const stamp = new Date();
      $('room-sync').textContent = `${stamp.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 동기화 · 28초마다`;
    } catch (error) {
      if (error.message !== 'unauthorized') {
        $('room-sync').textContent = '동기화 실패';
        setConn('bad');
      }
    }
  }

  function renderRoom(items) {
    const visibleItems = items.filter((item) => {
      const created = new Date(item.created_at).getTime();
      return !state.clearedBefore || created > state.clearedBefore;
    });
    const groups = new Map();
    const order = [];
    visibleItems
      .slice()
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .forEach((item) => {
        const key = item.meeting_id || `single:${item.id}`;
        if (!groups.has(key)) { groups.set(key, []); order.push(key); }
        groups.get(key).push(item);
      });

    const nodes = [];
    order.forEach((key) => {
      const rows = groups.get(key).sort((a, b) => (a.turn_index || 1) - (b.turn_index || 1));
      renderGroup(rows).forEach((node) => nodes.push(node));
    });
    renderInto($('room-thread'), nodes, '아직 대화가 없어요. 아래에서 지시를 보내면 피클 AI와 메타 뮤즈가 이어서 답해요.');
    $('room-undo').hidden = !state.clearedBefore;
  }

  function renderGroup(rows) {
    const first = rows[0];
    const nodes = [];
    const isMeeting = Boolean(first.meeting_id) && (first.max_turns || 1) >= 2;

    nodes.push(userBubble(first.topic || first.message, first.created_at));

    if (!isMeeting) {
      const item = rows[0];
      if (item.status === 'done' && item.reply) {
        nodes.push(aiBubble(item.source, item.reply, item.replied_at));
      } else {
        nodes.push(waitingBubble(item.source));
      }
      return nodes;
    }

    const max = first.max_turns || 4;
    const byTurn = new Map(rows.map((row) => [row.turn_index || 1, row]));
    const visibleTurns = [1, 2].filter((n) => n <= max);
    const lastTurn = max > 2 ? max : null;

    visibleTurns.forEach((n) => {
      const item = byTurn.get(n);
      if (!item) return;
      if (item.status === 'done' && item.reply) {
        nodes.push(aiBubble(item.source, item.reply, item.replied_at, { meeting: true, n, max }));
      } else {
        nodes.push(waitingBubble(item.source, { meeting: true, n, max }));
      }
    });

    if (lastTurn) {
      const inter = [];
      for (let n = 3; n < max; n += 1) if (byTurn.has(n)) inter.push(byTurn.get(n));
      const pendingInter = inter.find((item) => item.status === 'pending');
      const finalItem = byTurn.get(max);
      let badgeText = null;
      if (pendingInter) {
        badgeText = `🤝 회의 ${pendingInter.turn_index}/${max} · ${who(pendingInter.source).name}에게 전달 중`;
      } else if (inter.length && !finalItem) {
        badgeText = `🤝 회의 ${inter[inter.length - 1].turn_index}/${max} · 마지막 답변 준비 중`;
      } else if (inter.length && finalItem) {
        badgeText = `🤝 회의 ${inter[inter.length - 1].turn_index}/${max} · 정리됨`;
      }
      if (badgeText) nodes.push(collapsedBadge(badgeText));

      if (finalItem) {
        if (finalItem.status === 'done' && finalItem.reply) {
          nodes.push(aiBubble(finalItem.source, finalItem.reply, finalItem.replied_at,
            { meeting: true, n: max, max }));
        } else {
          nodes.push(waitingBubble(finalItem.source, { meeting: true, n: max, max }));
        }
      }
    }
    return nodes;
  }

  async function sendRoom() {
    const input = $('room-input');
    const text = input.value.trim();
    if (!text || state.busy) return;
    if (DEMO) { toast('미리보기 모드예요 · 실제로 보내지 않아요'); return; }
    const meeting = state.mode === 'meeting';
    const body = { message: text, meeting_turns: meeting ? state.turns : 1 };
    if (!meeting) body.source = 'web';
    state.busy = true;
    $('room-send').disabled = true;
    setRoomStatus('보내는 중…');
    try {
      await api('/api/muse-chat/send', { method: 'POST', body });
      input.value = '';
      setRoomStatus(meeting
        ? `${state.turns}턴 회의 시작 · 진행 상황은 28초마다 갱신돼요`
        : '답변을 기다려요 · 28초마다 갱신돼요');
      await syncRoom();
    } catch (error) {
      if (error.message !== 'unauthorized') {
        setRoomStatus(`보내지 못했어요 · ${error.message}`);
        toast(error.message);
      }
    } finally {
      state.busy = false;
      $('room-send').disabled = false;
    }
  }

  /* ── 정리·되돌리기 (화면에서만) ──────────────────────── */

  function clearRoom() {
    const items = [...$('room-thread').querySelectorAll('.msg, .collapsed')];
    if (!items.length) { toast('정리할 대화가 없어요'); return; }
    state.clearedBefore = Date.now();
    saveView();
    syncRoom();
    toast('화면에서만 정리했어요 · 서버 기록은 그대로예요');
  }

  function undoClear() {
    state.clearedBefore = 0;
    saveView();
    syncRoom();
    $('room-undo').hidden = true;
  }

  /* ── 토스트 ───────────────────────────────────────── */

  let toastTimer = null;
  function toast(message) {
    const box = $('toast');
    box.textContent = message;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.hidden = true; }, 2600);
  }

  /* ── 이벤트 연결 ──────────────────────────────────── */

  function bind() {
    document.querySelectorAll('.tab').forEach((button) => {
      button.addEventListener('click', () => switchTab(button.dataset.tab));
    });
    document.querySelectorAll('.mode').forEach((button) => {
      button.addEventListener('click', () => {
        state.mode = button.dataset.mode === 'meeting' ? 'meeting' : 'single';
        updateModeUI();
      });
    });
    document.querySelectorAll('.pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        const turns = Number(pill.dataset.turns);
        if ([4, 6, 8].includes(turns)) {
          state.turns = turns;
          updateModeUI();
        }
      });
    });
    $('instr-send').addEventListener('click', sendInstr);
    $('instr-refresh').addEventListener('click', () => syncInstr());
    $('instr-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendInstr(); }
    });
    $('room-send').addEventListener('click', sendRoom);
    $('room-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendRoom(); }
    });
    $('room-clear').addEventListener('click', clearRoom);
    $('room-undo').addEventListener('click', undoClear);
    $('signout-btn').addEventListener('click', () => signOut('로그아웃했어요.'));

    document.addEventListener('visibilitychange', () => {
      if (!visible() || !state.token) return;
      if (state.tab === 'room') syncRoom(); else syncInstr();
    });
  }

  /* ── 시작 ─────────────────────────────────────────── */

  async function start() {
    bind();
    updateModeUI();
    if (DEMO) {
      $('setup-card').hidden = true;
      $('signin').hidden = true;
      enterApp();
      setConn('busy');
      toast('미리보기 모드 · 샘플 대화예요 (실제 서버에 연결되지 않아요)');
      return;
    }
    if (state.token) {
      enterApp();
      return;
    }
    await initSignIn();
  }

  start();
})();
