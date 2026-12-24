// 노선 변경표 — "며칠(PDD)부터 어느 노선이 어느 노선으로 바뀌는지"만 적어 두면
// 배차 변환기·스케줄·홈 화면이 날짜를 보고 알아서 새 노선/캠프 이름을 씁니다.
// 원래 노선 설정은 건드리지 않으므로 변경 전 날짜는 예전 이름 그대로 나옵니다.
// 저장 위치: settings/schedule 의 routeChanges, campNames (없으면 아래 기본값)

// 쿠팡 공지의 캠프 코드 → 업로드 파일에 쓰는 캠프명
export const DEFAULT_CAMP_NAMES = { FJAN1: 'F_장안1', GUR2: '구리2', SDG1: '성동1' };

const pairs = (fromNo, toNo, letters, fromCamp, toCamp) =>
    letters.split('').map((l) => ({ from: fromNo + l, to: toNo + l, fromCamp, toCamp }));

export const DEFAULT_ROUTE_CHANGES = [
    {
        pdd: '2026-12-30',
        items: [
            ...pairs('452', '852', 'ABCD', 'FJAN1', 'FJAN1'),
            ...pairs('454', '854', 'ABD', 'FJAN1', 'FJAN1'),
            ...pairs('001', '501', 'CD', 'GUR2', 'SDG1'),
            ...pairs('901', '591', 'CD', 'GUR2', 'SDG1'),
        ],
    },
];

const FAR = '9999-12-31';
const active = (changes, pdd) => changes.filter((c) => c.pdd <= pdd).sort((a, b) => a.pdd.localeCompare(b.pdd));

// 라우트 하나(예: 캠프 '구리2', 코드 '001C')가 그 날짜에 실제로 무엇인지
export const resolveRoute = (camp, code, pdd, changes, campNames) => {
    let cur = { camp, code };
    active(changes, pdd).forEach((c) => {
        const hit = c.items.find((i) => i.from === cur.code && (campNames[i.fromCamp] || i.fromCamp) === cur.camp);
        if (hit) cur = { camp: campNames[hit.toCamp] || hit.toCamp, code: hit.to };
    });
    return cur;
};

// 노선 이름표('452D+454B')를 그 날짜의 이름('852D+854B')으로
export const routeLabelAt = (label, pdd, changes) => active(changes, pdd).reduce(
    (name, c) => name.replace(/(\d{3})([A-Z]+)/g, (whole, no, letters) => {
        const next = letters.split('').map((l) => c.items.find((i) => i.from === no + l)?.to);
        if (next.some((n) => !n)) return whole;
        const nos = new Set(next.map((n) => n.slice(0, 3)));
        return nos.size === 1 ? next[0].slice(0, 3) + next.map((n) => n.slice(3)).join('') : whole;
    }), label);

// 한 주의 표 머리글: 주 중간에 바뀌면 '452ABCD → 852ABCD'
export const routeLabelBetween = (label, firstPdd, lastPdd, changes) => {
    const a = routeLabelAt(label, firstPdd, changes);
    const b = routeLabelAt(label, lastPdd, changes);
    return a === b ? a : `${a} → ${b}`;
};

// 옛 이름이든 새 이름이든 같은 노선이면 같은 값 (시트 머리글과 맞춰 볼 때 사용)
export const routeIdentity = (label, changes) =>
    routeLabelAt(String(label || '').toUpperCase().replace(/[\s_]/g, ''), FAR, changes);

// 쿠팡 공지 표를 그대로 붙여넣은 글 → { pdd, items }
export const parseChangeNotice = (text, today = new Date()) => {
    const items = [];
    const row = /([A-Z]{2,6}\d)\s+(\d{3})_?([A-Z])\s+S-\s*[A-Z]+\d\s+([A-Z]{2,6}\d)\s+(\d{3})_?([A-Z])(?![A-Z0-9])/g;
    for (const m of String(text).matchAll(row)) {
        const item = { from: m[2] + m[3], to: m[5] + m[6], fromCamp: m[1], toCamp: m[4] };
        if (!items.some((i) => i.from === item.from && i.fromCamp === item.fromCamp)) items.push(item);
    }
    let pdd = '';
    const d = String(text).match(/PDD\s*:?\s*(?:(\d{4})[-/.])?(\d{1,2})[-/.](\d{1,2})/i);
    if (d) {
        let year = d[1] ? Number(d[1]) : today.getFullYear();
        // 12월에 받은 1월 공지처럼 이미 반년 넘게 지난 날짜면 내년으로 봅니다
        if (!d[1] && today - new Date(year, Number(d[2]) - 1, Number(d[3])) > 183 * 86400000) year += 1;
        pdd = `${year}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}`;
    }
    return { pdd, items };
};

// 노선 설정 한 줄의 라우트들('452A,452B,452C')을 그 날짜 기준으로 → { camp, codes: ['852A', ...] }
export const resolveCodes = (camp, codes, pdd, changes, campNames) => {
    const list = codes.map((c) => c.trim()).filter(Boolean).map((c) => resolveRoute(camp, c, pdd, changes, campNames));
    return { camp: list[0]?.camp || camp, codes: list.map((r) => r.code) };
};

// 그날 이 노선이 맡을 라우트. 전체코드가 있는 노선(452ABCD, 454ABD)은 평소 빼 두는 라우트(452D, 454B)를
// 그날 맡은 다른 노선(452D+454B)이 없으면 — 비어 있거나 휴무면 — 함께 맡습니다.
export const codesForDay = (route, workingRoutes) => {
    const split = (text) => (text || '').split(',').map((c) => c.trim()).filter(Boolean);
    const own = split(route.code);
    if (!route.fullCode) return own;
    const covered = new Set(workingRoutes.filter((r) => r.key !== route.key).flatMap((r) => split(r.code)));
    return split(route.fullCode).filter((c) => own.includes(c) || !covered.has(c));
};

// 캠프별 기사 명단을 그 날짜 기준 캠프로. 캠프의 노선이 모두 한 캠프로 옮겨 가면 명단도 같이 옮깁니다.
export const campDriversAt = (campDrivers, routes, pdd, changes, campNames) => {
    const result = {};
    Object.entries(campDrivers).forEach(([camp, names]) => {
        const targets = new Set(routes.filter((r) => r.camp === camp)
            .map((r) => resolveCodes(camp, r.code.split(','), pdd, changes, campNames).camp));
        const target = targets.size === 1 ? [...targets][0] : camp;
        result[target] = Array.from(new Set([...(result[target] || []), ...names]));
    });
    return result;
};

// 새로 저장할 변경을 기존 변경표에 합칩니다. 같은 날짜·같은 노선은 새것으로 바꿉니다.
export const mergeChange = (changes, { pdd, items }) => {
    const old = changes.find((c) => c.pdd === pdd);
    const kept = (old ? old.items : []).filter((o) => !items.some((n) => n.from === o.from && n.fromCamp === o.fromCamp));
    return [...changes.filter((c) => c.pdd !== pdd), { pdd, items: [...kept, ...items] }].sort((a, b) => a.pdd.localeCompare(b.pdd));
};
