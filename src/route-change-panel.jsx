import React, { useState } from 'react';
import { notify, confirmDialog } from './ui-feedback';
import { mergeChange, parseChangeNotice } from './route-changes';

// 노선 변경 예정 — 쿠팡 공지 표를 붙여넣으면 PDD 날짜부터 새 노선·캠프가 자동으로 쓰입니다.
const ItemList = ({ items, nameOf }) => (
    <div className="flex flex-wrap gap-2">
        {items.map((i) => (
            <span key={`${i.fromCamp}-${i.from}`} className="px-3 py-1.5 bg-soft border border-gray-200 rounded-lg text-[12.5px] font-bold text-gray-700">
                {i.from} → <span className="text-brand">{i.to}</span>
                {i.fromCamp !== i.toCamp && <span className="text-amber-700"> ({nameOf(i.fromCamp)} → {nameOf(i.toCamp)})</span>}
            </span>
        ))}
    </div>
);

export const RouteChangePanel = ({ changes, campNames, onSave }) => {
    const [text, setText] = useState('');
    const [pdd, setPdd] = useState('');
    const [names, setNames] = useState({});
    const parsed = parseChangeNotice(text);
    const usedCamps = Array.from(new Set([...changes.flatMap((c) => c.items), ...parsed.items].flatMap((i) => [i.fromCamp, i.toCamp])));
    const allNames = { ...campNames, ...names };
    const nameOf = (code) => (allNames[code] || '').trim() || code;
    const date = pdd || parsed.pdd;

    const cleanNames = () => Object.fromEntries(Object.entries(allNames).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const save = async (nextChanges, message) => {
        if (!await onSave(nextChanges, cleanNames())) return false;
        setNames({});
        notify(message);
        return true;
    };
    const handleAdd = async () => {
        if (!parsed.items.length) return notify('붙여넣은 글에서 노선 표를 찾지 못했습니다. 공지의 표 전체를 복사해 주세요.');
        if (!date) return notify('적용 시작일(PDD)을 골라 주세요.');
        const missing = parsed.items.flatMap((i) => [i.fromCamp, i.toCamp]).find((c) => !(allNames[c] || '').trim());
        if (missing) return notify(`${missing} 캠프의 한글 이름을 아래에 적어 주세요.`);
        if (await save(mergeChange(changes, { pdd: date, items: parsed.items }), `${date}부터 노선 ${parsed.items.length}개가 자동으로 바뀝니다.`)) { setText(''); setPdd(''); }
    };
    const handleDelete = async (c) => {
        if (await confirmDialog(`${c.pdd}부터 적용되는 노선 변경 ${c.items.length}개를 지울까요?\n지우면 예전 노선 이름으로 돌아갑니다.`)) save(changes.filter((x) => x !== c), '노선 변경을 지웠습니다.');
    };

    return (
        <div className="bg-white rounded-2xl border border-gray-100 p-5 space-y-5">
            <div>
                <h3 className="font-extrabold text-gray-800">🔁 노선 변경 예정</h3>
                <p className="text-[13px] text-gray-500 mt-1">쿠팡 공지의 표를 복사해 붙여넣으세요. PDD(업무일) 날짜부터 새 노선과 캠프로 바뀌고, 그 전 날짜는 예전 이름으로 나옵니다.</p>
            </div>

            {changes.map((c) => (
                <div key={c.pdd} className="space-y-2">
                    <div className="flex items-center gap-3">
                        <span className="text-sm font-extrabold text-ink">PDD {c.pdd}부터</span>
                        <button onClick={() => handleDelete(c)} className="text-xs font-bold text-red-500 hover:text-red-700">삭제</button>
                    </div>
                    <ItemList items={c.items} nameOf={nameOf} />
                </div>
            ))}

            <div className="space-y-3">
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label="쿠팡 노선 변경 공지" placeholder="여기에 공지 표를 붙여넣기 (PDD 날짜 줄까지 같이 복사하면 날짜도 자동으로 들어갑니다)" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:border-blue-500" />
                {text.trim() && (parsed.items.length ? <ItemList items={parsed.items} nameOf={nameOf} /> : <p className="text-[13px] font-bold text-red-500">노선 표를 찾지 못했습니다.</p>)}
                <div className="flex flex-wrap items-center gap-3">
                    <label className="text-xs font-bold text-gray-500 flex items-center gap-2">적용 시작일(PDD)
                        <input type="date" value={date} onChange={(e) => setPdd(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm font-bold outline-none focus:border-blue-500" />
                    </label>
                    <button onClick={handleAdd} className="px-5 py-2.5 bg-brand hover:bg-blue-700 text-white rounded-lg text-sm font-bold">변경 저장</button>
                </div>
            </div>

            {usedCamps.length > 0 && (
                <div className="space-y-2">
                    <p className="text-xs font-bold text-gray-500">캠프 이름 (쿠팡 업로드 파일의 '캠프명'에 그대로 들어갑니다)</p>
                    <div className="flex flex-wrap items-center gap-3">
                        {usedCamps.map((code) => (
                            <label key={code} className="flex items-center gap-2 text-xs font-bold text-gray-500">{code}
                                <input value={allNames[code] || ''} onChange={(e) => setNames({ ...names, [code]: e.target.value })} className="px-3 py-2 border border-gray-200 rounded-lg text-sm font-bold w-28 outline-none focus:border-blue-500" />
                            </label>
                        ))}
                        <button onClick={() => save(changes, '캠프 이름을 저장했습니다.')} className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-sm font-bold">이름 저장</button>
                    </div>
                </div>
            )}
        </div>
    );
};
