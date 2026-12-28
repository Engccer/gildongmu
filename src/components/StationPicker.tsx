"use client";

import type { ReactNode } from "react";
import { transitDisplayLeg } from "@/lib/transit-display";
import type { TransitGuideLeg } from "@/lib/transit-guide";

/**
 * 역 선택 화면 — 세 흐름이 재사용한다: 승차 중 탑승 변경(A16 L3, "지금 어느 역에 계신가요?")과 "이미 탑승"
 * (A34 ②, "지금 어느 역을 지나고 계신가요?"),
 * 다시 길찾기의 출발역(E78). 질문·선택 응답만 다르고 행·취소·착지(heading)는 같다. 위치가
 * 아니라 목록인 근거(위원장 판정): 지하철 안에서는 GPS가 잡히지 않는다. ⚠ 버튼으로 펼친 것이라 region이
 * 아니라 heading이 발견 경로다(헌장 §3).
 */
export function StationPicker({
  prompt,
  promptRef,
  leg,
  isEn,
  onPick,
  onCancel,
  cancelLabel,
  children,
}: {
  prompt: string;
  promptRef: React.RefObject<HTMLHeadingElement | null>;
  leg: TransitGuideLeg;
  isEn: boolean;
  onPick: (index: number) => void;
  onCancel: () => void;
  cancelLabel: string;
  /** 취소 앞에 서는 버튼(목록에 없는 역 찾기). */
  children?: ReactNode;
}) {
  return (
    <div className="mt-2">
      <h4 ref={promptRef} tabIndex={-1} className="text-sm font-medium">
        {prompt}
      </h4>
      <ul className="mt-1 flex flex-wrap gap-2">
        {transitDisplayLeg(leg, null).stops.map((stop, index) => {
          // ⚠ **라벨은 표시(en 가능)이고 값은 인덱스**다 — 조회 쿼리는 훅이 인덱스로
          // viaStops의 한국어 원문을 되찾는다(조인/표시 분리, spec §3.5·§3.6).
          const label = stop.en ?? stop.ko;
          return (
            <li key={`${index}-${stop.ko}`}>
              <button
                type="button"
                onClick={() => onPick(index)}
                className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                // 한국어 라벨일 때만 ko 태그 — 영문 라벨에 붙이면 영어를 한국어 엔진이 읽는다.
                lang={isEn && !stop.en ? "ko" : undefined}
              >
                {label}
              </button>
            </li>
          );
        })}
      </ul>
      {children}
      <button
        type="button"
        onClick={onCancel}
        className="mt-2 min-h-11 rounded-md border border-gray-400 px-3 text-sm"
      >
        {cancelLabel}
      </button>
    </div>
  );
}
