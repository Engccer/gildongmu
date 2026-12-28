"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { prefersEnglish } from "@/lib/data-locale";
import { ENGLISH_ADDRESS_MAX_COUNT, ENGLISH_ADDRESS_MAX_LENGTH } from "@/lib/english-address-limits";

/**
 * 보이는 줄의 한국어 주소를 영문으로 바꿔 준다(비-ko 화면만, ko는 호출 0). 돌려주는 함수는 영문이 없으면 undefined다.
 *
 * - `visible`은 지금 보이는 줄의 주소 전부다. 이 결과(`resultKey` = `useNearbyFetch.doneSeq`)에서 이미 물은 주소는 빼고
 *   새로 보인 것만 묻는다. 실패한 묶음도 다시 묻지 않는다(다음 새로고침이 다시 묻는다).
 * - 받은 값에 결과 번호를 붙여 둔다. 번호가 다르면 읽지 않고, 옛 번호는 새 값을 덮지 못한다.
 * - 화면이 바뀌어도 앞 묶음의 요청을 끊지 않는다(「더 보기」가 처음 10곳의 응답을 버리면 안 된다).
 * - 통지하지 않는다. 목록은 이 응답을 기다리지 않는다.
 */
export function useEnglishAddresses(
  visible: readonly string[],
  resultKey: number,
): (korean: string) => string | undefined {
  const enabled = prefersEnglish(useLocale());
  const [received, setReceived] = useState<{ key: number; english: Record<string, string> }>({
    key: resultKey,
    english: {},
  });
  const asked = useRef<{ key: number; addresses: Set<string> }>({ key: resultKey, addresses: new Set() });
  const wanted = JSON.stringify(
    enabled ? visible.filter((a) => a.trim() && a.length <= ENGLISH_ADDRESS_MAX_LENGTH) : [],
  );

  useEffect(() => {
    if (asked.current.key !== resultKey) asked.current = { key: resultKey, addresses: new Set() };
    const already = asked.current.addresses;
    const fresh = [...new Set(JSON.parse(wanted) as string[])].filter((a) => !already.has(a));
    for (let i = 0; i < fresh.length; i += ENGLISH_ADDRESS_MAX_COUNT) {
      const batch = fresh.slice(i, i + ENGLISH_ADDRESS_MAX_COUNT);
      batch.forEach((a) => already.add(a));
      void ask(batch).then((english) =>
        setReceived((prev) => {
          if (prev.key > resultKey) return prev;
          return { key: resultKey, english: prev.key === resultKey ? { ...prev.english, ...english } : english };
        }),
      );
    }
  }, [wanted, resultKey]);

  return (korean) => (enabled && received.key === resultKey ? received.english[korean] : undefined);
}

/** 한 묶음 조회. 실패는 빈 결과다(그 줄들은 한국어 주소로 남는다). */
async function ask(batch: string[]): Promise<Record<string, string>> {
  try {
    const query = new URLSearchParams(batch.map((a) => ["address", a]));
    const res = await fetch(`/api/address/english?${query}`, { cache: "no-store" });
    if (!res.ok) return {};
    const { englishAddresses } = (await res.json()) as { englishAddresses: (string | null)[] };
    return Object.fromEntries(batch.flatMap((a, i) => (englishAddresses[i] ? [[a, englishAddresses[i]]] : [])));
  } catch {
    return {};
  }
}
