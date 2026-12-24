import { db } from './firebase';
import { DEFAULT_CAMP_NAMES, DEFAULT_ROUTE_CHANGES, routeIdentity } from './route-changes';

// 배차표(구글 시트)를 읽어 오는 공용 도구 — 스케줄 화면, 홈 화면, 배차 변환기가 같이 씁니다.

// 노선 이름 기본값 (관리자가 스케줄 화면의 '노선 이름 관리'에서 바꾸면 settings/schedule.routeColumns에 저장됩니다)
export const DEFAULT_ROUTE_COLUMNS = ['503AB', '503CD', '402CD', '001CD', '901CD', '452ABCD', '454ABD', '452D+454B', '303CD'];

// 배차표의 날짜 표기("11월16일")
export const csvDateLabel = (d) => `${d.getMonth() + 1}월${d.getDate()}일`;

// settings/schedule 문서에서 노선 변경표와 캠프 이름을 꺼냅니다 (저장된 것이 없으면 기본값)
export const readRouteSettings = (data = {}) => ({
    routeChanges: Array.isArray(data.routeChanges) ? data.routeChanges : DEFAULT_ROUTE_CHANGES,
    campNames: { ...DEFAULT_CAMP_NAMES, ...(data.campNames || {}) },
});

// 출근일의 PDD(배송일)는 다음 날입니다
export const pddOf = (d) => {
    const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};

// CSV → 칸 배열. "김성훈,김대건"처럼 따옴표 안에 쉼표가 있는 칸도 한 칸으로 읽습니다.
const splitCsv = (csv) => {
    const rows = [[]];
    let cell = '', quoted = false;
    const endCell = () => { rows[rows.length - 1].push(cell.trim()); cell = ''; };
    for (let i = 0; i < csv.length; i++) {
        const ch = csv[i];
        if (quoted) {
            if (ch !== '"') cell += ch;
            else if (csv[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') endCell();
        else if (ch === '\n') { endCell(); rows.push([]); }
        else if (ch !== '\r') cell += ch;
    }
    endCell();
    return rows;
};

// 노선마다 시트의 몇 번째 열인지 찾습니다. 머리글 이름(옛 이름·새 이름 모두)으로 먼저 맞추고,
// 못 찾은 노선은 예전처럼 D열부터의 순서로 봅니다. 단, 그 열이 다른 노선의 것이면 비워 둡니다.
const matchColumns = (header, routeNames, changes) => {
    const ids = header.map((h) => routeIdentity(h, changes));
    const found = routeNames.map((name) => ids.indexOf(routeIdentity(name, changes), 3));
    const taken = new Set(found);
    return found.map((col, i) => (col >= 0 ? col : taken.has(3 + i) ? -1 : 3 + i));
};

// 시트 CSV → [{ csvDate: '11월16일', route: '503AB', driver: '홍길동' }, ...]
// keepEmpty: 시트에서 비어 있는 칸도 driver ''로 돌려줍니다.
export const parseScheduleCsv = (csv, routeColumns, changes = DEFAULT_ROUTE_CHANGES, { keepEmpty = false } = {}) => {
    const result = [];
    let columns = matchColumns([], routeColumns, changes);
    splitCsv(csv).forEach((cols) => {
        const first = cols[0].replace(/\s+/g, '');
        if (first === '출근일') { columns = matchColumns(cols, routeColumns, changes); return; }
        const m = first.match(/^(\d+)월(\d+)일/); // "1월1일"
        if (!m) return;
        const csvDate = `${Number(m[1])}월${Number(m[2])}일`;
        routeColumns.forEach((route, i) => {
            if (columns[i] < 0) return;
            const driver = cols[columns[i]] || '';
            if (driver || keepEmpty) result.push({ csvDate, route, driver });
        });
    });
    return result;
};

// 배차 칸의 이름("홍길동", "홍길동,김철수")이 이 사람을 가리키는지 — 서버 알림(이름 매칭)과 같은 기준
export const cellHasDriver = (cell, name) => {
    if (!cell || !name) return false;
    const target = name.trim();
    return cell.split(/[,/+&]/).map((s) => s.trim()).filter(Boolean)
        .some((token) => token === target || (token.length >= 2 && (target.includes(token) || token.includes(target))));
};

let cache = null; // { at, promise }

// 배차표 불러오기 (5분 동안은 다시 받지 않고 재사용)
export const loadSchedule = ({ force = false } = {}) => {
    if (!force && cache && Date.now() - cache.at < 5 * 60 * 1000) return cache.promise;
    const promise = (async () => {
        const doc = await db.collection('settings').doc('schedule').get();
        const data = doc.exists ? doc.data() : {};
        const routeColumns = Array.isArray(data.routeColumns) && data.routeColumns.length > 0 ? data.routeColumns : DEFAULT_ROUTE_COLUMNS;
        const { routeChanges } = readRouteSettings(data);
        if (!data.csvUrl) return { linked: false, routeColumns, routeChanges, rows: [] };
        const res = await fetch(data.csvUrl);
        const csv = await res.text();
        return { linked: true, routeColumns, routeChanges, rows: parseScheduleCsv(csv, routeColumns, routeChanges) };
    })();
    cache = { at: Date.now(), promise };
    promise.catch(() => { if (cache && cache.promise === promise) cache = null; });
    return promise;
};
